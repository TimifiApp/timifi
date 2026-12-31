package ir.timifi.phone

import android.app.*
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.ActivityResultRegistryOwner
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import android.util.Base64
import android.view.WindowManager
import expo.modules.kotlin.Promise
import java.io.ByteArrayOutputStream
import java.lang.ref.WeakReference
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

// A single foreground snapshot, initiated only by the panel's button.
// Android grants each projection separately. Never write a screen image to disk.
class ScreenPhoto : Service() {
  private class Pending(activity: Activity, val promise: Promise) {
    val owner = WeakReference(activity)
    val id = UUID.randomUUID().toString()
    val alpha = activity.window.attributes.alpha
    val dim = activity.window.attributes.dimAmount
    var launcher: ActivityResultLauncher<Intent>? = null
    var granted = false
  }

  companion object {
    private val main = Handler(Looper.getMainLooper())
    private var pending: Pending? = null

    // The panel is fully transparent while the picture is taken, and Android may never give
    // window focus to an invisible window. The activity state says the same without that.
    private fun shown(host: Activity?, state: Lifecycle.State = Lifecycle.State.STARTED) =
      host != null && !host.isFinishing && !host.isDestroyed &&
        (host as? LifecycleOwner)?.lifecycle?.currentState?.isAtLeast(state) == true

    private fun finish(p: Pending, photo: Map<String, String>? = null, error: Boolean = false, code: String = "SCREEN") {
      if (pending !== p) return
      pending = null
      main.removeCallbacksAndMessages(p)
      p.launcher?.unregister()
      p.launcher = null
      val host = p.owner.get()
      if (host != null && !host.isDestroyed && !host.isFinishing) {
        host.window.attributes = host.window.attributes.apply {
          alpha = p.alpha
          dimAmount = p.dim
        }
      }
      if (error) p.promise.reject(code, "Screen unavailable", null)
      else p.promise.resolve(photo)
    }

    fun ask(host: Activity?, promise: Promise) {
      main.post {
        if (host == null || host.javaClass.simpleName != "AssistActivity" ||
          !shown(host, Lifecycle.State.RESUMED) || pending != null) {
          promise.reject("SCREEN_FOCUS", "Panel unavailable", null)
          return@post
        }
        val p = Pending(host, promise)
        pending = p
        try {
          val manager = host.getSystemService(MediaProjectionManager::class.java)
          val request = if (Build.VERSION.SDK_INT >= 34) {
            manager.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay())
          } else manager.createScreenCaptureIntent()
          host.window.attributes = host.window.attributes.apply { alpha = 0f; dimAmount = 0f }
          // The result belongs to this overlay, even if Expo's current activity
          // changes while Android's picker is in front.
          val registry = (host as ActivityResultRegistryOwner).activityResultRegistry
          val launcher = registry.register("timifi.snapshot." + p.id, ActivityResultContracts.StartActivityForResult()) {
            if (pending === p) result(p, it.resultCode, it.data)
          }
          p.launcher = launcher
          main.postAtTime({ finish(p, error = true) }, p, SystemClock.uptimeMillis() + 60000)
          launcher.launch(request)
        } catch (_: Exception) { finish(p, error = true) }
      }
    }

    private fun result(p: Pending, code: Int, data: Intent?) {
      if (p.granted) return
      if (code != Activity.RESULT_OK || data == null) {
        finish(p, error = code != Activity.RESULT_CANCELED)
        return
      }
      p.granted = true
      val granted = SystemClock.uptimeMillis()
      // The result often arrives before the panel is back. Wait for it, and after a moment
      // accept a panel that is on the screen but still in transition. Never capture without it.
      fun start() {
        if (pending !== p) return
        val host = p.owner.get()
        val now = SystemClock.uptimeMillis()
        if (host == null || host.isFinishing || host.isDestroyed || now >= granted + 4000) {
          finish(p, error = true, code = "SCREEN_FOCUS")
          return
        }
        if (!shown(host, if (now < granted + 1500) Lifecycle.State.RESUMED else Lifecycle.State.STARTED)) {
          main.postAtTime({ start() }, p, now + 100)
          return
        }
        try {
          val intent = Intent(host, ScreenPhoto::class.java)
            .putExtra("key", p.id).putExtra("permission", data)
          if (Build.VERSION.SDK_INT >= 26) host.startForegroundService(intent) else host.startService(intent)
        } catch (_: Exception) { finish(p, error = true) }
      }
      main.postAtTime({ start() }, p, SystemClock.uptimeMillis() + 350)
    }
  }

  override fun onBind(intent: Intent?) = null
  private var current: Pending? = null
  private var projection: MediaProjection? = null
  private var display: VirtualDisplay? = null
  private var reader: ImageReader? = null
  private val timeout = Runnable { stop() }
  private fun release() {
    display?.release()
    display = null
    reader?.close()
    reader = null
    projection?.stop()
    projection = null
  }

  private fun stop(photo: Map<String, String>? = null) {
    val p = current ?: return
    current = null
    main.removeCallbacks(timeout)
    release()
    finish(p, photo, photo == null)
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onDestroy() {
    stop()
    super.onDestroy()
  }

  @Suppress("DEPRECATION")
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val p = pending
    if (current != null) return START_NOT_STICKY
    if (p == null || intent == null || !p.granted || p.id != intent.getStringExtra("key")) {
      stopSelf()
      return START_NOT_STICKY
    }
    current = p
    try {
      val channel = "timifi.snapshot"
      val label = if (java.util.Locale.getDefault().language == "fa") "گرفتن یک تصویر از صفحه" else "Taking a single screenshot"
      val builder = if (Build.VERSION.SDK_INT >= 26) {
        getSystemService(NotificationManager::class.java).createNotificationChannel(
          NotificationChannel(channel, label, NotificationManager.IMPORTANCE_LOW))
        Notification.Builder(this, channel)
      } else Notification.Builder(this)
      val notice = builder.setSmallIcon(android.R.drawable.ic_menu_camera).setContentTitle("Timifi")
        .setContentText(label).setOngoing(true).build()
      if (Build.VERSION.SDK_INT >= 29) startForeground(28413, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
      else startForeground(28413, notice)
      check(shown(p.owner.get()) && pending === p)
      val data = requireNotNull(intent.getParcelableExtra<Intent>("permission"))
      val screen = requireNotNull(getSystemService(MediaProjectionManager::class.java)
        .getMediaProjection(Activity.RESULT_OK, data))
      projection = screen
      screen.registerCallback(object : MediaProjection.Callback() {
        override fun onStop() { if (projection === screen) stop() }
      }, main)
      val metrics = resources.displayMetrics
      val bounds = if (Build.VERSION.SDK_INT >= 30) getSystemService(WindowManager::class.java).maximumWindowMetrics.bounds else null
      val w = bounds?.width() ?: metrics.widthPixels
      val h = bounds?.height() ?: metrics.heightPixels
      val scale = minOf(1.0, 1660.0 / max(w, h))
      val width = max(1, (w * scale).roundToInt())
      val height = max(1, (h * scale).roundToInt())
      val input = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
      reader = input
      main.postDelayed(timeout, 8000)
      input.setOnImageAvailableListener({ source ->
        if (reader !== source) return@setOnImageAvailableListener
        try {
          check(shown(p.owner.get()) && pending === p)
          val picture = source.acquireLatestImage()?.use { frame ->
            val plane = frame.planes[0]
            check(plane.pixelStride == 4)
            val packed = packedRgba(plane.buffer, frame.width, frame.height, plane.rowStride)
            Bitmap.createBitmap(frame.width, frame.height, Bitmap.Config.ARGB_8888).apply {
              copyPixelsFromBuffer(packed)
            }
          } ?: return@setOnImageAvailableListener
          // The single frame is ours. End projection before encoding the preview.
          main.removeCallbacks(timeout)
          release()
          Thread {
            val photo = try {
              val ratio = 112.0 / max(width, height)
              val thumb = Bitmap.createScaledBitmap(picture, max(1,(width * ratio).roundToInt()), max(1,(height * ratio).roundToInt()), true)
              val data64 = encode(picture, 84)
              val preview = encode(thumb, 58)
              thumb.recycle()
              mapOf("data" to data64, "preview" to preview)
            } catch (_: Exception) { null } finally { picture.recycle() }
            main.post { if (current === p) stop(photo) }
          }.start()
        } catch (_: Exception) { stop() }
      }, main)
      display = requireNotNull(screen.createVirtualDisplay("Timifi snapshot", width, height, metrics.densityDpi,
        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, input.surface, null, main))
    } catch (_: Exception) { stop() }
    return START_NOT_STICKY
  }

  private fun encode(bitmap: Bitmap, quality: Int): String {
    val out = ByteArrayOutputStream()
    check(bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out))
    return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
  }
}
