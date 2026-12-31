package ir.timifi.phone;

import android.app.Activity;
import android.app.PendingIntent;
import android.app.role.RoleManager;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.provider.AlarmClock;
import android.provider.CalendarContract;
import android.provider.CallLog;
import android.provider.ContactsContract.CommonDataKinds.Email;
import android.provider.Settings;
import android.telephony.SmsManager;
import android.view.KeyEvent;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * One request of the assistant on this phone. Answers are JSON for the model: names and refs, never
 * a full number or address of a contact.
 */
final class Phone {
  /** A request this phone cannot do. The message is written for the model. */
  private static final class Refused extends Exception {
    Refused(String message) {
      super(message);
    }
  }

  private static final class Target {
    final String name;
    final String address;

    Target(String name, String address) {
      this.name = name;
      this.address = address;
    }
  }

  private static final Uri PHONES =
      android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI;
  private final Context context;
  private final Activity activity;

  Phone(Context context, Activity activity) {
    this.context = context;
    this.activity = activity;
  }

  String run(String name, String input, boolean allowed) throws JSONException {
    try {
      JSONObject in = new JSONObject(input);
      switch (name) {
        case "contacts":
          return contacts(in.getString("query")).toString();
        case "calls":
          return calls(in.optInt("limit", 10)).toString();
        case "call":
          return done(call(in.getString("to"), allowed));
        case "sms":
          return done(sms(in.getString("to"), in.getString("text"), allowed));
        case "email":
          return done(email(in));
        case "apps":
          return apps(in.getString("query")).toString();
        case "open":
          return done(open(in.getString("app")));
        case "alarm":
          return done(alarm(in));
        case "timer":
          return done(timer(in));
        case "agenda":
          return agenda(in.getString("from"), in.getString("to")).toString();
        case "event":
          return done(event(in));
        case "map":
          start(
              new Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(in.getString("query")))));
          return done("The maps app is open with this place.");
        case "media":
          return done(media(in.getString("command")));
        case "volume":
          return done(volume(in.getInt("level")));
        case "torch":
          return done(torch(in.getBoolean("on")));
        case "settings":
          return done(settings(in.getString("page")));
        case "status":
          return status().toString();
        default:
          throw new Refused("This version of the app cannot do that.");
      }
    } catch (Refused e) {
      return failed(e.getMessage());
    } catch (ActivityNotFoundException e) {
      return failed("No app on this phone can do that.");
    } catch (SecurityException e) {
      return failed("The user has not given the app permission for that.");
    } catch (JSONException e) {
      return failed("The input is not valid.");
    } catch (Exception e) {
      return failed("The phone could not do that.");
    }
  }

  /** What the person sees before confirming. This stays on the screen of the phone. */
  Map<String, String> who(String ref) {
    Map<String, String> out = new LinkedHashMap<>();
    try {
      Target t = number(ref);
      out.put("name", t.name);
      out.put("number", t.address);
    } catch (Refused | SecurityException e) {
      out.put("error", "شمارهٔ این مخاطب پیدا نشد.");
    }
    return out;
  }

  boolean isAssistant() {
    if (Build.VERSION.SDK_INT >= 29) {
      RoleManager roles = context.getSystemService(RoleManager.class);
      return roles != null && roles.isRoleHeld(RoleManager.ROLE_ASSISTANT);
    }
    String chosen = Settings.Secure.getString(context.getContentResolver(), "assistant");
    return chosen != null && chosen.startsWith(context.getPackageName() + "/");
  }

  void openApp(String room) {
    Intent app = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
    if (app == null) return;
    // No intent filter declares this address, so only the app itself can use it.
    app.setAction(Intent.ACTION_VIEW).setData(Uri.parse("timifi-assist://room/" + Uri.encode(room) + "?at=" + System.currentTimeMillis()));
    start(app);
  }

  private static String done(String what) throws JSONException {
    return new JSONObject().put("done", what).toString();
  }

  private static String failed(String why) throws JSONException {
    return new JSONObject().put("error", why).toString();
  }

  private void start(Intent intent) {
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    (activity != null ? activity : context).startActivity(intent);
  }

  // Spelling differs between keyboards, so compare a plain form.
  private static String plain(String s) {
    StringBuilder out = new StringBuilder();
    for (char c : (s == null ? "" : s).toLowerCase(Locale.ROOT).toCharArray()) {
      if (c == 'ي' || c == 'ى') c = 'ی';
      else if (c == 'ك') c = 'ک';
      else if (c == 'أ' || c == 'إ' || c == 'آ') c = 'ا';
      if (Character.isDigit(c)) out.append(Character.digit(c, 10));
      else if (Character.isLetter(c)) out.append(c);
      else if (c != '\u200c' && Character.getType(c) != Character.NON_SPACING_MARK) out.append(' ');
    }
    return out.toString().trim();
  }

  /** 2 when every word fits, 1 when one of them does. */
  private static int fit(String value, String query) {
    String name = plain(value);
    if (query.isEmpty() || name.isEmpty()) return 0;
    if (name.replace(" ", "").contains(query.replace(" ", ""))) return 2;
    int found = 0;
    String[] words = query.split("\\s+");
    for (String word : words) if (name.contains(word)) found++;
    return found == words.length ? 2 : found > 0 ? 1 : 0;
  }

  private static String ending(String number) {
    String digits = number == null ? "" : number.replaceAll("\\D", "");
    return digits.length() < 5 ? "" : digits.substring(digits.length() - 2);
  }

  private JSONObject contacts(String text) throws JSONException {
    String query = plain(text);
    Map<Long, JSONObject> people = new LinkedHashMap<>();
    Map<Long, Integer> rank = new LinkedHashMap<>();
    for (boolean mail : new boolean[] {false, true})
      try (Cursor c =
          context
              .getContentResolver()
              .query(
                  mail ? Email.CONTENT_URI : PHONES,
                  new String[] {"_id", "contact_id", "display_name", "data1", "data2", "data3"},
                  null,
                  null,
                  "display_name")) {
        while (c != null && c.moveToNext()) {
          int fit = fit(c.getString(2), query);
          if (fit == 0) continue;
          long id = c.getLong(1);
          JSONObject person = people.get(id);
          if (person == null) {
            person = new JSONObject().put("name", c.getString(2)).put("phones", new JSONArray());
            person.put("emails", new JSONArray());
            people.put(id, person);
            rank.put(id, fit);
          }
          String value = c.getString(3);
          CharSequence label =
              mail
                  ? Email.getTypeLabel(context.getResources(), c.getInt(4), c.getString(5))
                  : android.provider.ContactsContract.CommonDataKinds.Phone.getTypeLabel(
                      context.getResources(), c.getInt(4), c.getString(5));
          JSONObject entry =
              new JSONObject().put("ref", (mail ? "e" : "p") + c.getLong(0)).put("label", label);
          if (!mail) entry.put("ends", ending(value));
          person.getJSONArray(mail ? "emails" : "phones").put(entry);
        }
      }
    int best = 0;
    for (int r : rank.values()) best = Math.max(best, r);
    JSONArray list = new JSONArray();
    int more = 0;
    for (Map.Entry<Long, JSONObject> p : people.entrySet()) {
      if (rank.get(p.getKey()) != best) continue;
      if (list.length() < 12) list.put(p.getValue());
      else more++;
    }
    return new JSONObject().put("people", list).put("more", more);
  }

  private JSONObject calls(int limit) throws JSONException {
    JSONArray list = new JSONArray();
    try (Cursor c =
        context
            .getContentResolver()
            .query(
                CallLog.Calls.CONTENT_URI,
                new String[] {"_id", "name", "number", "date", "type", "duration"},
                null,
                null,
                "date DESC")) {
      while (c != null && c.moveToNext() && list.length() < limit) {
        String name = c.getString(1);
        int type = c.getInt(4);
        list.put(
            new JSONObject()
                .put("ref", "l" + c.getLong(0))
                .put("name", name == null || name.isEmpty() ? "not in contacts" : name)
                .put("ends", ending(c.getString(2)))
                .put("time", clock().format(new Date(c.getLong(3))))
                .put(
                    "type",
                    type == CallLog.Calls.MISSED_TYPE
                        ? "missed"
                        : type == CallLog.Calls.OUTGOING_TYPE
                            ? "outgoing"
                            : type == CallLog.Calls.INCOMING_TYPE ? "incoming" : "other")
                .put("seconds", c.getLong(5)));
      }
    }
    return new JSONObject().put("calls", list);
  }

  private Target row(Uri table, String ref, String name, String value) throws Refused {
    long id;
    try {
      id = Long.parseLong(ref.substring(1));
    } catch (NumberFormatException e) {
      throw new Refused("Unknown ref. Look it up again.");
    }
    try (Cursor c =
        context
            .getContentResolver()
            .query(
                ContentUris.withAppendedId(table, id), new String[] {name, value}, null, null, null)) {
      if (c == null || !c.moveToFirst() || c.getString(1) == null)
        throw new Refused("Unknown ref. Look it up again.");
      return new Target(c.getString(0) == null ? "" : c.getString(0), c.getString(1));
    }
  }

  private Target number(String ref) throws Refused {
    String to = ref.trim();
    Target t =
        to.matches("p\\d+")
            ? row(PHONES, to, "display_name", "data1")
            : to.matches("l\\d+")
                ? row(CallLog.Calls.CONTENT_URI, to, "name", "number")
                : new Target("", to);
    StringBuilder digits = new StringBuilder();
    for (char c : t.address.toCharArray()) {
      if (Character.isDigit(c)) digits.append(Character.digit(c, 10));
      else if (c == '+' && digits.length() == 0) digits.append(c);
      // A code such as call forwarding must never be dialed as if it were a person.
      else if (" -()./\u00a0\u200e\u200f\u202a\u202c".indexOf(c) < 0)
        throw new Refused("This is not a phone number or a ref.");
    }
    if (!digits.toString().matches("\\+?\\d{3,15}"))
      throw new Refused("This is not a phone number or a ref.");
    return new Target(t.name, digits.toString());
  }

  private String call(String to, boolean allowed) throws Refused {
    Uri line = Uri.fromParts("tel", number(to).address, null);
    if (allowed)
      try {
        start(new Intent(Intent.ACTION_CALL, line));
        return "The call has started. Whether anyone answered is unknown.";
      } catch (SecurityException ignored) {
        // For example an emergency number. The dialer is always possible.
      }
    start(new Intent(Intent.ACTION_DIAL, line));
    return "The number is in the dialer. The user has to press the call button.";
  }

  private String sms(String to, String text, boolean allowed) throws Refused {
    String number = number(to).address;
    if (!allowed || !context.getPackageManager().hasSystemFeature(PackageManager.FEATURE_TELEPHONY)) {
      start(
          new Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", number, null))
              .putExtra("sms_body", text));
      return "A draft is open in the messages app. It has not been sent, the user has to send it.";
    }
    SmsManager sender =
        Build.VERSION.SDK_INT >= 31
            ? context.getSystemService(SmsManager.class)
            : SmsManager.getDefault();
    ArrayList<String> parts = sender.divideMessage(text);
    CountDownLatch waiting = new CountDownLatch(parts.size());
    AtomicInteger errors = new AtomicInteger();
    String action = context.getPackageName() + ".SMS_SENT." + System.nanoTime();
    BroadcastReceiver receiver =
        new BroadcastReceiver() {
          @Override
          public void onReceive(Context c, Intent i) {
            if (getResultCode() != Activity.RESULT_OK) errors.incrementAndGet();
            waiting.countDown();
          }
        };
    if (Build.VERSION.SDK_INT >= 33)
      context.registerReceiver(receiver, new IntentFilter(action), Context.RECEIVER_NOT_EXPORTED);
    else context.registerReceiver(receiver, new IntentFilter(action));
    try {
      ArrayList<PendingIntent> receipts = new ArrayList<>();
      for (int i = 0; i < parts.size(); i++)
        receipts.add(
            PendingIntent.getBroadcast(
                context,
                i,
                new Intent(action).setPackage(context.getPackageName()),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_ONE_SHOT));
      sender.sendMultipartTextMessage(number, null, parts, receipts, null);
      boolean all = waiting.await(25, TimeUnit.SECONDS);
      if (errors.get() > 0)
        throw new Refused("The network did not accept the SMS, or only a part of it.");
      return all
          ? "The SMS was sent. Delivery is not confirmed."
          : "The SMS was handed to the network, but there is no confirmation yet. Do not send it again.";
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return "The SMS may have been sent. Do not send it again.";
    } finally {
      context.unregisterReceiver(receiver);
    }
  }

  private String email(JSONObject in) throws Refused {
    String to = in.optString("to").trim();
    if (to.matches("e\\d+")) to = row(Email.CONTENT_URI, to, "display_name", "data1").address;
    if (!to.isEmpty() && !to.matches("[^\\s@,;?&]+@[^\\s@,;?&]+"))
      throw new Refused("This is not an email address or a ref.");
    start(
        new Intent(
            Intent.ACTION_SENDTO,
            Uri.parse(
                "mailto:"
                    + Uri.encode(to, "@")
                    + "?subject="
                    + Uri.encode(in.optString("subject"))
                    + "&body="
                    + Uri.encode(in.optString("body")))));
    return "A draft is open in the email app. It has not been sent, the user has to send it.";
  }

  private JSONObject apps(String text) throws JSONException {
    String query = plain(text);
    PackageManager packages = context.getPackageManager();
    List<ResolveInfo> all =
        packages.queryIntentActivities(
            new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0);
    JSONArray list = new JSONArray();
    for (int wanted = 2; wanted > 0 && list.length() == 0; wanted--)
      for (ResolveInfo app : all) {
        String name = String.valueOf(app.loadLabel(packages));
        String id = app.activityInfo.packageName;
        if (list.length() < 12 && Math.max(fit(name, query), fit(id, query)) == wanted)
          list.put(new JSONObject().put("ref", id).put("name", name));
      }
    return new JSONObject().put("apps", list);
  }

  private String open(String id) throws Refused {
    Intent app = context.getPackageManager().getLaunchIntentForPackage(id);
    if (app == null) throw new Refused("This app is not installed. Look it up with apps.");
    start(app);
    return "The app is open.";
  }

  private String alarm(JSONObject in) throws JSONException {
    Intent alarm =
        new Intent(AlarmClock.ACTION_SET_ALARM)
            .putExtra(AlarmClock.EXTRA_HOUR, in.getInt("hour"))
            .putExtra(AlarmClock.EXTRA_MINUTES, in.getInt("minute"))
            .putExtra(AlarmClock.EXTRA_SKIP_UI, true);
    if (in.has("label")) alarm.putExtra(AlarmClock.EXTRA_MESSAGE, in.getString("label"));
    JSONArray days = in.optJSONArray("days");
    if (days != null) {
      ArrayList<Integer> list = new ArrayList<>();
      for (int i = 0; i < days.length(); i++) list.add(days.getInt(i));
      alarm.putExtra(AlarmClock.EXTRA_DAYS, list);
    }
    start(alarm);
    return "The clock app received the alarm.";
  }

  private String timer(JSONObject in) throws JSONException {
    Intent timer =
        new Intent(AlarmClock.ACTION_SET_TIMER)
            .putExtra(AlarmClock.EXTRA_LENGTH, in.getInt("seconds"))
            .putExtra(AlarmClock.EXTRA_SKIP_UI, true);
    if (in.has("label")) timer.putExtra(AlarmClock.EXTRA_MESSAGE, in.getString("label"));
    start(timer);
    return "The clock app received the timer.";
  }

  private static SimpleDateFormat clock() {
    SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US);
    format.setLenient(false);
    return format;
  }

  private static long time(String value) throws Refused {
    try {
      return clock().parse(value).getTime();
    } catch (java.text.ParseException e) {
      throw new Refused("This time does not exist.");
    }
  }

  private JSONObject agenda(String from, String to) throws JSONException, Refused {
    long start = time(from), end = time(to);
    if (end <= start) throw new Refused("The end must be after the start.");
    Uri.Builder range = CalendarContract.Instances.CONTENT_URI.buildUpon();
    ContentUris.appendId(range, start);
    ContentUris.appendId(range, end);
    JSONArray list = new JSONArray();
    try (Cursor c =
        context
            .getContentResolver()
            .query(
                range.build(),
                new String[] {"title", "begin", "end", "allDay", "eventLocation"},
                "visible=1",
                null,
                "begin")) {
      while (c != null && c.moveToNext() && list.length() < 40)
        list.put(
            new JSONObject()
                .put("title", c.getString(0))
                .put("start", clock().format(new Date(c.getLong(1))))
                .put("end", clock().format(new Date(c.getLong(2))))
                .put("allDay", c.getInt(3) == 1)
                .put("place", c.getString(4)));
    }
    return new JSONObject().put("events", list);
  }

  private String event(JSONObject in) throws JSONException, Refused {
    long start = time(in.getString("start"));
    long end = in.has("end") ? time(in.getString("end")) : start + 3600000;
    if (end <= start) throw new Refused("The end must be after the start.");
    start(
        new Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
            .putExtra("title", in.getString("title"))
            .putExtra("eventLocation", in.optString("place"))
            .putExtra("description", in.optString("note"))
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, end));
    return "The event is open in the calendar app. The user has to save it.";
  }

  private String media(String command) {
    AudioManager audio = context.getSystemService(AudioManager.class);
    int key =
        command.equals("play")
            ? KeyEvent.KEYCODE_MEDIA_PLAY
            : command.equals("pause")
                ? KeyEvent.KEYCODE_MEDIA_PAUSE
                : command.equals("next")
                    ? KeyEvent.KEYCODE_MEDIA_NEXT
                    : KeyEvent.KEYCODE_MEDIA_PREVIOUS;
    audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, key));
    audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, key));
    return "The command went to the player. If nothing was playing, nothing happens.";
  }

  private String volume(int level) {
    AudioManager audio = context.getSystemService(AudioManager.class);
    int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
    audio.setStreamVolume(
        AudioManager.STREAM_MUSIC, Math.round(max * level / 100f), AudioManager.FLAG_SHOW_UI);
    return "The media volume is set.";
  }

  private String torch(boolean on) throws Exception {
    CameraManager cameras = context.getSystemService(CameraManager.class);
    for (String id : cameras.getCameraIdList()) {
      CameraCharacteristics about = cameras.getCameraCharacteristics(id);
      if (!Boolean.TRUE.equals(about.get(CameraCharacteristics.FLASH_INFO_AVAILABLE))) continue;
      cameras.setTorchMode(id, on);
      return on ? "The flashlight is on." : "The flashlight is off.";
    }
    throw new Refused("This phone has no flashlight.");
  }

  private String settings(String page) throws Refused {
    String action;
    switch (page) {
      case "main":
        action = Settings.ACTION_SETTINGS;
        break;
      case "internet":
        action = Settings.ACTION_WIRELESS_SETTINGS;
        break;
      case "bluetooth":
        action = Settings.ACTION_BLUETOOTH_SETTINGS;
        break;
      case "location":
        action = Settings.ACTION_LOCATION_SOURCE_SETTINGS;
        break;
      case "display":
        action = Settings.ACTION_DISPLAY_SETTINGS;
        break;
      case "sound":
        action = Settings.ACTION_SOUND_SETTINGS;
        break;
      case "battery":
        action = Intent.ACTION_POWER_USAGE_SUMMARY;
        break;
      case "storage":
        action = Settings.ACTION_INTERNAL_STORAGE_SETTINGS;
        break;
      case "apps":
        action = Settings.ACTION_MANAGE_ALL_APPLICATIONS_SETTINGS;
        break;
      case "notifications":
        action = "android.settings.NOTIFICATION_SETTINGS";
        break;
      case "language":
        action = Settings.ACTION_LOCALE_SETTINGS;
        break;
      case "date":
        action = Settings.ACTION_DATE_SETTINGS;
        break;
      default:
        throw new Refused("This page is not known.");
    }
    start(new Intent(action));
    return "The settings page is open. The user makes the change there.";
  }

  private JSONObject status() throws JSONException {
    BatteryManager battery = context.getSystemService(BatteryManager.class);
    AudioManager audio = context.getSystemService(AudioManager.class);
    int ringer = audio.getRingerMode();
    return new JSONObject()
        .put("battery", battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY))
        .put("charging", battery.isCharging())
        .put(
            "volume",
            100
                * audio.getStreamVolume(AudioManager.STREAM_MUSIC)
                / Math.max(1, audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)))
        .put(
            "ringer",
            ringer == AudioManager.RINGER_MODE_SILENT
                ? "silent"
                : ringer == AudioManager.RINGER_MODE_VIBRATE ? "vibrate" : "normal")
        .put("time", clock().format(new Date()));
  }
}
