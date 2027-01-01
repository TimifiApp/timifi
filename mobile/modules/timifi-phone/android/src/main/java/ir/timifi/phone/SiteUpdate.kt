package ir.timifi.phone

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import java.io.File
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal object SiteUpdate {
  private const val APP = "ir.timifi.app"
  private val active = AtomicReference<ReleaseDownload?>()

  fun cancel() { active.get()?.cancel() }

  fun allowed(context: Context) = context.packageName == APP &&
    (Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls())

  // A React Native dialog owns window focus while its activity is still resumed.
  // A different app, a locked screen or the assistant overlay must not launch the installer.
  private fun foreground(host: Activity?) = host != null && !host.isFinishing && !host.isDestroyed &&
    host.javaClass.simpleName != "AssistActivity" &&
    (host as? LifecycleOwner)?.lifecycle?.currentState == Lifecycle.State.RESUMED

  fun permission(host: Activity?): Boolean {
    if (!foreground(host) || host == null || host.packageName != APP || Build.VERSION.SDK_INT < 26) return false
    return try {
      host.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$APP")))
      true
    } catch (_: RuntimeException) { false }
  }

  @Suppress("DEPRECATION")
  suspend fun install(context: Context, activity: () -> Activity?, release: ReleaseDownload,
                      progress: (Int, Int) -> Unit): String {
    if (context.packageName != APP || !release.valid) return "invalid"
    if (!active.compareAndSet(null, release)) return "busy"
    try {
      if (!allowed(context)) return "permission"
      val dir = File(context.cacheDir, "site-updates")
      val apk = release.file(dir)
      val result = withContext(Dispatchers.IO) {
        val pm = context.packageManager
        val current = pm.getPackageInfo(APP, PackageManager.GET_SIGNATURES)
        if (current.versionCode >= release.code) return@withContext "current"
        val status = release.prepare(dir, progress)
        if (status != "ready") return@withContext status
        progress(0, 100)
        val pack = pm.getPackageArchiveInfo(apk.absolutePath, PackageManager.GET_SIGNATURES)
        if (pack == null || pack.packageName != APP || pack.versionCode != release.code ||
            current.signatures?.size != 1 || !current.signatures.contentEquals(pack.signatures)) {
          apk.delete()
          "invalid"
        } else "ready"
      }
      if (result != "ready") return result
      return withContext(Dispatchers.Main.immediate) {
        val host = activity()
        if (release.cancelled) return@withContext "cancelled"
        if (!foreground(host) || host == null) return@withContext "retry"
        if (!allowed(context)) return@withContext "permission"
        val uri = FileProvider.getUriForFile(context, "$APP.updates", apk)
        try {
          host.startActivity(Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
          "installer"
        } catch (_: RuntimeException) { "unavailable" }
      }
    } finally {
      active.compareAndSet(release, null)
    }
  }
}
