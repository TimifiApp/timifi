package ir.timifi.phone;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Message;
import android.os.Messenger;
import android.os.RemoteException;
import android.util.Base64;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Web push for this app, straight from Google Play services. It uses the public key of the server,
 * so it needs no Firebase project. The method follows the embedded distributor of UnifiedPush.
 */
final class PushLink {
  private static final String GMS = "com.google.android.gms";
  private static final int WEB = Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP;

  private PushLink() {}

  static SharedPreferences saved(Context context) {
    return context.getSharedPreferences("timifi-link", Context.MODE_PRIVATE);
  }

  /** The address and keys the server needs. Waits for Google, so never on the main thread. */
  static synchronized String link(Context context, String server, String api, String words)
      throws IOException, GeneralSecurityException, JSONException {
    SharedPreferences saved = saved(context);
    // A channel belongs to one server key. The same channel gives the same address again.
    if (!saved.contains("own") || !server.equals(saved.getString("server", ""))) {
      if (saved.contains("channel")) unlink(context);
      KeyPairGenerator maker = KeyPairGenerator.getInstance("EC");
      maker.initialize(new ECGenParameterSpec("secp256r1"));
      KeyPair pair = maker.generateKeyPair();
      byte[] auth = new byte[16];
      new SecureRandom().nextBytes(auth);
      saved
          .edit()
          .putString("server", server)
          .putString("channel", UUID.randomUUID().toString())
          .putString("own", Base64.encodeToString(pair.getPrivate().getEncoded(), WEB))
          .putString("point", Base64.encodeToString(Sealed.point((ECPublicKey) pair.getPublic()), WEB))
          .putString("auth", Base64.encodeToString(auth, WEB))
          .commit();
    }
    saved.edit().putString("api", api).putString("words", words).commit();
    String channel = saved.getString("channel", "");
    Bundle answer = ask(context, 1, false, registration(channel, server, false));
    String id = answer == null ? null : answer.getString("registration_id");
    String[] parts = id == null ? new String[0] : id.split(":", 3);
    if (parts.length != 3) throw new IOException("Google Play services did not answer");
    return new JSONObject()
        .put("endpoint", "https://fcm.googleapis.com/fcm/send/" + parts[2])
        .put(
            "keys",
            new JSONObject()
                .put("p256dh", saved.getString("point", ""))
                .put("auth", saved.getString("auth", "")))
        .toString();
  }

  /** Nothing that arrives after this can be read. */
  static synchronized void unlink(Context context) {
    SharedPreferences saved = saved(context);
    String channel = saved.getString("channel", null);
    String server = saved.getString("server", "");
    saved.edit().clear().commit();
    if (channel == null) return;
    try {
      ask(context, 1, false, registration(channel, server, true));
    } catch (IOException ignored) {
      // The keys are gone and the server forgets the address too.
    }
  }

  static String read(Context context, String channel, byte[] body)
      throws GeneralSecurityException {
    SharedPreferences saved = saved(context);
    if (channel == null || !channel.equals("wp:" + saved.getString("channel", "")))
      throw new GeneralSecurityException("Unknown channel");
    return Sealed.open(
        body,
        KeyFactory.getInstance("EC")
            .generatePrivate(new PKCS8EncodedKeySpec(Base64.decode(saved.getString("own", ""), WEB))),
        Base64.decode(saved.getString("point", ""), WEB),
        Base64.decode(saved.getString("auth", ""), WEB));
  }

  /** Without this Google counts the message as lost and may slow down the next ones. */
  static void received(Context context, Bundle message) {
    Bundle data = new Bundle();
    data.putString("google.message_id", message.getString("google.message_id"));
    if (message.containsKey("google.product_id"))
      data.putInt("google.product_id", message.getInt("google.product_id"));
    data.putBoolean("supports_message_handled", true);
    try {
      ask(context, 2, true, data);
    } catch (IOException ignored) {
      // Only a receipt.
    }
  }

  private static Bundle registration(String channel, String server, boolean delete) {
    Bundle b = new Bundle();
    b.putString("scope", "GCM");
    b.putString("sender", server);
    b.putString("subscription", server);
    b.putString("X-subscription", server);
    b.putString("subtype", "wp:" + channel);
    b.putString("X-subtype", "wp:" + channel);
    b.putString("kid", (delete ? "2:" : "0:") + channel);
    if (delete) b.putString("delete", "1");
    return b;
  }

  private static Bundle ask(Context any, int what, boolean oneWay, Bundle data)
      throws IOException {
    Context context = any.getApplicationContext();
    CountDownLatch answered = new CountDownLatch(1);
    AtomicReference<Bundle> answer = new AtomicReference<>();
    Messenger back =
        new Messenger(
            new Handler(Looper.getMainLooper()) {
              @Override
              public void handleMessage(Message m) {
                answer.set(m.getData().getBundle("data"));
                answered.countDown();
              }
            });
    ServiceConnection connection =
        new ServiceConnection() {
          @Override
          public void onServiceConnected(ComponentName name, IBinder binder) {
            try {
              if (!"android.os.IMessenger".equals(binder.getInterfaceDescriptor())) {
                answered.countDown();
                return;
              }
              Bundle envelope = new Bundle();
              envelope.putBoolean("oneWay", oneWay);
              envelope.putString("pkg", context.getPackageName());
              envelope.putBundle("data", data);
              Message m = Message.obtain();
              m.what = what;
              m.arg1 = 1;
              m.replyTo = back;
              m.setData(envelope);
              new Messenger(binder).send(m);
            } catch (RemoteException e) {
              answered.countDown();
            }
          }

          @Override
          public void onServiceDisconnected(ComponentName name) {
            answered.countDown();
          }

          @Override
          public void onNullBinding(ComponentName name) {
            answered.countDown();
          }
        };
    boolean bound = false;
    try {
      bound =
          context.bindService(
              new Intent("com.google.android.c2dm.intent.REGISTER").setPackage(GMS),
              connection,
              Context.BIND_AUTO_CREATE);
      if (!bound) throw new IOException("No Google Play services");
      answered.await(oneWay ? 3 : 10, TimeUnit.SECONDS);
      return answer.get();
    } catch (SecurityException e) {
      throw new IOException("No Google Play services", e);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return null;
    } finally {
      try {
        context.unbindService(connection);
      } catch (IllegalArgumentException ignored) {
        // It was never bound.
      }
    }
  }
}
