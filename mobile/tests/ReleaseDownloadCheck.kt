package ir.timifi.phone

import java.net.URL
import java.security.MessageDigest
import java.security.cert.Certificate
import javax.net.ssl.HttpsURLConnection
import kotlin.io.path.createTempDirectory

// JVM regression checks, no Android device, network or signing key needed.
private class Response(url: URL, val status: Int, val body: ByteArray) : HttpsURLConnection(url) {
  override fun connect() {}
  override fun disconnect() {}
  override fun usingProxy() = false
  override fun getResponseCode() = status
  override fun getInputStream() = body.inputStream()
  override fun getCipherSuite() = "test"
  override fun getLocalCertificates(): Array<Certificate>? = null
  override fun getServerCertificates(): Array<Certificate> = emptyArray()
}

fun main() {
  val folder = createTempDirectory("timifi-release-").toFile()
  val body = ByteArray(150000) { it.toByte() }
  val corrupt = body.clone().also { it[7]++ }
  val hash = MessageDigest.getInstance("SHA-256").digest(body).joinToString("") { "%02x".format(it) }
  val requests = mutableListOf<URL>()
  fun release(vararg responses: Pair<Int, ByteArray>): ReleaseDownload {
    requests.clear()
    return ReleaseDownload(42, hash, body.size) { url ->
      val (status, data) = responses[requests.size]
      requests.add(url)
      Response(url, status, data)
    }
  }
  fun run(item: ReleaseDownload, expected: String) {
    check(item.prepare(folder) { _, _ -> } == expected)
    check(folder.listFiles()!!.none { it.extension == "tmp" })
    if (expected == "ready") check(item.file(folder).readBytes().contentEquals(body))
    else check(!item.file(folder).exists())
  }

  try {
    val partial = 200 to body.copyOf(70000)
    val ok = 200 to body
    val first = release(partial, ok)
    run(first, "ready")
    check(requests.map { it.path } == listOf("/downloads/android/42/Timifi.apk", "/downloads/android/latest/Timifi.apk"))
    check(requests.all { it.protocol == "https" && it.host == "timifi.ir" })
    run(release(), "ready") // no request when reopening the installer
    first.file(folder).writeBytes(corrupt)
    run(release(504 to body, ok), "ready")
    check(requests.size == 2)
    first.file(folder).delete()
    run(release(404 to body, ok), "ready")
    first.file(folder).delete()
    run(release(404 to body, 200 to corrupt), "expired")
    run(release(200 to corrupt, 200 to (body + 1.toByte())), "invalid")
    run(release(200 to corrupt, 200 to corrupt), "invalid")
    run(release(partial, partial), "network")
    run(release(302 to body, 206 to body), "network")
    val cancelled = release(ok)
    check(cancelled.prepare(folder) { _, pct -> if (pct > 0) cancelled.cancel() } == "cancelled")
    check(requests.size == 1 && folder.listFiles()!!.isEmpty())
    check(!ReleaseDownload(0, hash, body.size).valid)
    check(!ReleaseDownload(42, "abc", body.size).valid)
    check(!ReleaseDownload(42, hash, 200000001).valid)
    println("Release download checks passed")
  } finally {
    folder.listFiles()?.forEach { it.delete() }
    folder.delete()
  }
}
