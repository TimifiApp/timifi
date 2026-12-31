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
    var granted = false
  }

  companion object {
    const val REQUEST = 28412
    private val main = Handler(Looper.getMainLooper())
    private var pending: Pending? = null
    private fun finish(p: Pending, photo: Map<String, String>? = null, error: Boolean = false) {
      if (pending !== p) return
      pending = null
      main.removeCallbacksAndMessages(p)
      val host = p.owner.get()
      if (host != null && !host.isDestroyed && !host.isFinishing) {
        host.window.attributes = host.window.attributes.apply {
          alpha = p.alpha
          dimAmount = p.dim
        }
      }
      if (error) p.promise.reject("SCREEN", "Screen unavailable", null)
      else p.promise.resolve(photo)
    }

    fun ask(host: Activity?, promise: Promise) {
      main.post {
        if (host == null || host.javaClass.simpleName != "AssistActivity" ||
          host.isFinishing || host.isDestroyed || !host.hasWindowFocus() || pending != null) {
          promise.reject("SCREEN", "Panel unavailable", null)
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
          main.postAtTime({ finish(p, error = true) }, p, android.os.SystemClock.uptimeMillis() + 90000)
          host.startActivityForResult(request, REQUEST)
        } catch (_: Exception) { finish(p, error = true) }
      }
    }

    fun result(host: Activity, code: Int, data: Intent?) {
      main.post {
        val p = pending ?: return@post
        if (p.owner.get() !== host || p.granted) return@post
        if (code != Activity.RESULT_OK || data == null || host.isFinishing || host.isDestroyed) {
          finish(p)
          return@post
        }
        p.granted = true
        // Let the permission dialog leave the display before acquiring the image.
        main.postDelayed({
          if (pending !== p) return@postDelayed
          try {
            if (host.isFinishing || host.isDestroyed || !host.hasWindowFocus()) {
              finish(p)
              return@postDelayed
            }
            val start = Intent(host, ScreenPhoto::class.java).putExtra("key", p.id).putExtra("permission", data)
            if (Build.VERSION.SDK_INT >= 26) host.startForegroundService(start) else host.startService(start)
          } catch (_: Exception) { finish(p, error = true) }
        }, 420)
      }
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
      main.postDelayed(timeout, 6000)
      input.setOnImageAvailableListener({ source ->
        if (reader !== source) return@setOnImageAvailableListener
        try {
          val picture = source.acquireLatestImage()?.use { frame ->
            val plane = frame.planes[0]
            check(plane.pixelStride == 4)
            val stride = plane.rowStride / 4
            val pixels = Bitmap.createBitmap(stride, height, Bitmap.Config.ARGB_8888)
            pixels.copyPixelsFromBuffer(plane.buffer)
            Bitmap.createBitmap(pixels, 0, 0, width, height).also { if (it !== pixels) pixels.recycle() }
          } ?: return@setOnImageAvailableListener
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
