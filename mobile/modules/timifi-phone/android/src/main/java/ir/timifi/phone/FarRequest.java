package ir.timifi.phone;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.util.Log;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * A request the user made on the web or another device. A look-up is answered here. Everything else
 * becomes a notification, and nothing happens until the user taps it.
 */
public final class FarRequest extends BroadcastReceiver {
  private static final String CHANNEL = "phone-requests";

  @Override
  public void onReceive(Context context, Intent intent) {
    byte[] body = intent.getByteArrayExtra("rawData");
    String channel = intent.getStringExtra("subtype");
    if (body == null || channel == null || !channel.startsWith("wp:")) return;
    later(
        this,
        () -> {
          try {
            handle(context, new JSONObject(PushLink.read(context, channel, body)));
          } catch (Exception e) {
            // Never the content, which may name a person.
            Log.w("Timifi", "Request not used: " + e.getClass().getSimpleName());
          }
          PushLink.received(context, intent.getExtras());
        });
  }

  private static void later(BroadcastReceiver receiver, Runnable work) {
    PendingResult result = receiver.goAsync();
    new Thread(
            () -> {
              try {
                work.run();
              } finally {
                result.finish();
              }
            })
        .start();
  }

  private static NotificationManager board(Context context) {
    return context.getSystemService(NotificationManager.class);
  }

  static void dismiss(Context context, String job) {
    board(context).cancel(job, 1);
  }

  private static void handle(Context context, JSONObject ask) throws JSONException {
    String job = UUID.fromString(ask.getString("job")).toString();
    if (ask.optBoolean("cancel")) {
      dismiss(context, job);
      return;
    }
    String tool = ask.getString("tool");
    JSONObject args = ask.optJSONObject("args");
    boolean open =
        !tool.equals("contacts")
            || context.checkSelfPermission(Manifest.permission.READ_CONTACTS)
                == PackageManager.PERMISSION_GRANTED;
    if (args != null && open) {
      String result = new Phone(context, null).run(tool, args.toString(), true);
      if (answer(context, ask, !new JSONObject(result).has("error"), result)) return;
    }
    show(context, job, tool, ask);
  }

  private static void show(Context context, String job, String tool, JSONObject ask)
      throws JSONException {
    SharedPreferences saved = PushLink.saved(context);
    JSONObject words = new JSONObject(saved.getString("words", "{}"));
    JSONObject titles = words.optJSONObject("titles");
    String title = ask.getString("title");
    if (titles != null) title = titles.optString(title, title);
    String text = ask.optString("text");
    // A long text is read in the app before it is sent.
    boolean ready = !ask.optBoolean("long");
    if (tool.equals("call") || tool.equals("sms")) {
      Map<String, String> who = new Phone(context, null).who(ask.optString("to"));
      String number = who.get("number");
      if (number == null) ready = false;
      else {
        String name = who.get("name");
        boolean known = name != null && !name.isEmpty();
        title = words.optString(tool, title + " {name}").replace("{name}", known ? name : number);
        if (tool.equals("call") && known) text = number;
      }
    } else if (tool.equals("open")) text = label(context, ask.optString("app"));

    long version = ask.getLong("version");
    int left = Math.max(1, Math.min(300, ask.optInt("left", 300)));
    Uri place =
        Uri.parse(
            "timifi-assist://phone/"
                + UUID.fromString(ask.getString("room"))
                + "/"
                + job
                + "/"
                + version
                + "?at="
                + System.currentTimeMillis());
    boolean channels = Build.VERSION.SDK_INT >= 26;
    if (channels)
      board(context)
          .createNotificationChannel(
              new NotificationChannel(
                  CHANNEL,
                  words.optString("channel", "Timifi"),
                  NotificationManager.IMPORTANCE_HIGH));
    int icon =
        context
            .getResources()
            .getIdentifier("notification_icon", "drawable", context.getPackageName());
    if (icon == 0) icon = android.R.drawable.ic_menu_call;
    Notification.Builder card = builder(context, channels, icon).setContentTitle(title);
    if (!text.isEmpty())
      card.setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text));
    card.setContentIntent(app(context, place))
        .setAutoCancel(true)
        .setCategory(Notification.CATEGORY_REMINDER)
        // The lock screen may hide the name and the text, as the owner of the phone chose.
        .setVisibility(Notification.VISIBILITY_PRIVATE)
        .setPublicVersion(
            builder(context, channels, icon)
                .setContentTitle(words.optString("hidden", "Timifi"))
                .build());
    if (channels) card.setTimeoutAfter(left * 1000L);
    else card.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
    if (ready) {
      // Another app can also open an address here. Only this notification knows the word.
      String go = UUID.randomUUID().toString();
      remember(saved, job + ":" + version, go);
      String label = tool.equals("call") ? "callNow" : tool.equals("sms") ? "send" : "run";
      card.addAction(
          action(
              words.optString(label, "OK"),
              app(context, place.buildUpon().appendQueryParameter("go", go).build())));
    }
    Intent no =
        new Intent(context, No.class)
            .setData(Uri.parse("timifi-assist://no/" + job + "/" + version))
            .putExtra("job", job)
            .putExtra("version", version)
            .putExtra("device", ask.getString("device"))
            .putExtra("ticket", ask.getString("ticket"));
    card.addAction(
        action(
            words.optString("no", "No"),
            PendingIntent.getBroadcast(
                context,
                0,
                no,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)));
    board(context).notify(job, 1, card.build());
  }

  @SuppressWarnings("deprecation")
  private static Notification.Builder builder(Context context, boolean channels, int icon) {
    return (channels
            ? new Notification.Builder(context, CHANNEL)
            : new Notification.Builder(context))
        .setSmallIcon(icon);
  }

  private static Notification.Action action(String label, PendingIntent go) {
    return new Notification.Action.Builder((android.graphics.drawable.Icon) null, label, go)
        .build();
  }

  private static PendingIntent app(Context context, Uri place) {
    Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
    if (open == null) open = new Intent().setPackage(context.getPackageName());
    open.setAction(Intent.ACTION_VIEW).setData(place).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    return PendingIntent.getActivity(
        context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }

  private static String label(Context context, String app) {
    PackageManager all = context.getPackageManager();
    try {
      return all.getApplicationLabel(all.getApplicationInfo(app, 0)).toString();
    } catch (PackageManager.NameNotFoundException e) {
      return app;
    }
  }

  private static void remember(SharedPreferences saved, String step, String go) {
    SharedPreferences.Editor edit = saved.edit();
    // Steps last five minutes. Old words have no use.
    for (String key : saved.getAll().keySet())
      if (key.startsWith("go:")
          && Long.parseLong(key.substring(key.lastIndexOf(':') + 1))
              < System.currentTimeMillis() - 86400000L) edit.remove(key);
    edit.putString("go:" + step, go).commit();
  }

  /** True once, for the tap on the notification of exactly this step. */
  static synchronized boolean tapped(Context context, String step, String go) {
    SharedPreferences saved = PushLink.saved(context);
    if (go.isEmpty() || !go.equals(saved.getString("go:" + step, null))) return false;
    return saved.edit().remove("go:" + step).commit();
  }

  private static boolean answer(Context context, JSONObject ask, boolean ok, String result) {
    try {
      return post(
          PushLink.saved(context).getString("api", ""),
          ask.getString("job"),
          new JSONObject()
              .put("ticket", ask.getString("ticket"))
              .put("device", ask.getString("device"))
              .put("version", ask.getLong("version"))
              .put("ok", ok)
              .put("result", result));
    } catch (JSONException e) {
      return false;
    }
  }

  private static boolean post(String api, String job, JSONObject body) {
    if (!api.startsWith("https://") || body.toString().length() > 9000) return false;
    HttpURLConnection line = null;
    try {
      line = (HttpURLConnection) new URL(api + "/v1/phone/" + job).openConnection();
      line.setConnectTimeout(4000);
      line.setReadTimeout(4000);
      line.setInstanceFollowRedirects(false);
      line.setRequestMethod("POST");
      line.setRequestProperty("Content-Type", "application/json");
      line.setDoOutput(true);
      try (OutputStream out = line.getOutputStream()) {
        out.write(body.toString().getBytes(StandardCharsets.UTF_8));
      }
      int code = line.getResponseCode();
      // Already answered or too late, so there is nothing left to ask.
      return code == 200 || code == 409;
    } catch (IOException e) {
      return false;
    } finally {
      if (line != null) line.disconnect();
    }
  }

  /** The user said no on the notification. */
  public static final class No extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
      String job = intent.getStringExtra("job");
      if (job == null) return;
      dismiss(context, job);
      later(
          this,
          () -> {
            try {
              JSONObject ask =
                  new JSONObject()
                      .put("job", job)
                      .put("ticket", intent.getStringExtra("ticket"))
                      .put("device", intent.getStringExtra("device"))
                      .put("version", intent.getLongExtra("version", 0));
              answer(context, ask, false, "{\"error\":\"The user said no.\"}");
            } catch (JSONException ignored) {
              // The request ends by itself after five minutes.
            }
          });
    }
  }
}
