package ir.timifi.phone;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import expo.modules.kotlin.Promise;
import java.util.Set;

// Own the engine only while this panel is speaking. Never select a network voice.
final class ReadAloud {
  private final Handler main = new Handler(Looper.getMainLooper());
  private TextToSpeech engine;
  private Promise active;
  private Runnable timeout;

  void stop() { main.post(() -> finish(active, "stopped")); }

  private void finish(Promise p, String status) {
    if (p == null || active != p) return;
    active = null;
    if (timeout != null) main.removeCallbacks(timeout);
    if (engine != null) {
      try { engine.stop(); engine.shutdown(); } catch (RuntimeException ignored) {}
      engine = null;
    }
    p.resolve(status);
  }

  void play(Context context, String text, String language, Promise p) {
    main.post(() -> {
      finish(active, "stopped");
      active = p;
      timeout = () -> finish(p,"missing");
      main.postDelayed(timeout, 7000);
      try {
        engine = new TextToSpeech(context.getApplicationContext(),
          status -> main.post(() -> start(p, status, text, language)));
      } catch (RuntimeException ex) { finish(p, "missing"); }
    });
  }

  private void start(Promise p, int status, String text, String language) {
    if (active != p) return;
    main.removeCallbacks(timeout);
    try {
      if (status != TextToSpeech.SUCCESS || text.isEmpty()) { finish(p,"missing"); return; }
      Set<Voice> voices = engine.getVoices();
      Voice best = null;
      if (voices != null) for (Voice v : voices) {
        if (!language.equals(v.getLocale().getLanguage()) || v.isNetworkConnectionRequired()
          || v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
        if (best == null || v.getQuality() > best.getQuality()) best = v;
      }
      if (best == null || engine.setVoice(best) != TextToSpeech.SUCCESS ||
          !best.equals(engine.getVoice())) { finish(p,"missing"); return; }
      engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
        @Override public void onStart(String id) {}
        @Override public void onDone(String id) {
          if ("last".equals(id)) main.post(() -> finish(p,"done"));
        }
        @Override public void onError(String id) { main.post(() -> finish(p,"error")); }
      });
      int limit = Math.min(3000, TextToSpeech.getMaxSpeechInputLength());
      while (!text.isEmpty()) {
        int end = Math.min(text.length(), limit);
        if (end < text.length()) {
          int space = text.lastIndexOf(' ', end);
          if (space > end / 2) end = space;
          if (Character.isHighSurrogate(text.charAt(end-1))) end--;
        }
        String part = text.substring(0,end);
        text = text.substring(end).trim();
        if (engine.speak(part, TextToSpeech.QUEUE_ADD, null, text.isEmpty() ? "last" : "part") == TextToSpeech.ERROR) {
          finish(p,"error"); return;
        }
      }
    } catch (RuntimeException ex) { finish(p,"error"); }
  }
}
