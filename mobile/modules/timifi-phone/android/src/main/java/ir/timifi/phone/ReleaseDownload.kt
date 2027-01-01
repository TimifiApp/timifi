package ir.timifi.phone

import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

// Range requests are disabled on the site. Each attempt must be a single complete response.
internal class ReleaseDownload(
  val code: Int, val sha: String, val bytes: Int,
  private val connect: (URL) -> HttpsURLConnection = { it.openConnection() as HttpsURLConnection }
) {
  @Volatile var cancelled = false
    private set
  @Volatile private var current: HttpsURLConnection? = null
  fun cancel() {
    cancelled = true
    // Closing a blocked read can itself block. Never do that on the UI thread.
    current?.let { connection ->
      kotlin.concurrent.thread(name = "cancel-update") { runCatching { connection.disconnect() } }
    }
  }
  val valid get() = code > 0 && bytes in 1..200_000_000 && sha.matches(Regex("[0-9a-f]{64}"))
  private val expected by lazy { sha.chunked(2).map { it.toInt(16).toByte() }.toByteArray() }

  private fun copy(input: InputStream, file: File?, progress: (Int) -> Unit): String {
    val digest = MessageDigest.getInstance("SHA-256")
    var total = 0
    var reported = -1
    val buf = ByteArray(65536)
    file?.outputStream().use { out ->
      while (!cancelled) {
        val n = input.read(buf)
        if (n < 0) break
        total += n
        if (total > bytes) return "invalid"
        digest.update(buf, 0, n)
        out?.write(buf, 0, n)
        val percent = (total * 100L / bytes).toInt()
        if (out != null && percent != reported) {
          progress(percent)
          reported = percent
        }
      }
    }
    if (cancelled) return "cancelled"
    if (total < bytes) return "network"
    return if (MessageDigest.isEqual(digest.digest(), expected)) "ready" else "invalid"
  }

  private fun fetch(url: URL, temp: File, progress: (Int) -> Unit): String {
    val connection = connect(url)
    current = connection
    try {
      if (cancelled) return "cancelled"
      connection.instanceFollowRedirects = false
      connection.connectTimeout = 15000
      connection.readTimeout = 70000
      connection.useCaches = false
      connection.setRequestProperty("Accept-Encoding", "identity")
      connection.setRequestProperty("Cache-Control", "no-cache")
      return when (connection.responseCode) {
        200 -> connection.inputStream.use { copy(it, temp, progress) }
        404, 410 -> "expired"
        else -> "network"
      }
    } finally {
      current = null
      connection.disconnect()
    }
  }

  fun prepare(dir: File, progress: (Int, Int) -> Unit): String {
    if (!valid) return "invalid"
    if (!dir.isDirectory && !dir.mkdirs()) return "storage"
    val apk = file(dir)
    if (apk.isFile && apk.length() == bytes.toLong()) {
      val cached = try { apk.inputStream().use { copy(it, null) {} } } catch (_: IOException) { "invalid" }
      if (cached == "ready" || cached == "cancelled") return cached
    }
    // Only this private directory is used by the site updater.
    dir.listFiles()?.filter { it.isFile && (it.name.endsWith(".apk") || it.name.endsWith(".tmp")) }
      ?.forEach { it.delete() }
    if (dir.usableSpace < bytes) return "storage"
    val base = "https://timifi.ir/downloads/android/"
    val urls = listOf("${base}$code/Timifi.apk", "${base}latest/Timifi.apk?v=$sha")
    val temp = File(dir, "download.tmp")
    try {
      var status = "network"
      var expired = false
      for ((attempt, url) in urls.withIndex()) {
        if (cancelled) return "cancelled"
        progress(attempt, 0)
        status = try {
          fetch(URL(url), temp) { progress(attempt, it) }
        } catch (_: IOException) {
          if (dir.usableSpace + temp.length() < bytes) return "storage"
          "network"
        }
        if (cancelled) return "cancelled"
        if (status == "ready") return if (temp.renameTo(apk)) "ready" else "storage"
        if (status == "expired") expired = true
        temp.delete()
      }
      return if (expired) "expired" else status
    } finally {
      temp.delete()
    }
  }

  fun file(dir: File) = File(dir, "update-$code-$sha.apk")
}
