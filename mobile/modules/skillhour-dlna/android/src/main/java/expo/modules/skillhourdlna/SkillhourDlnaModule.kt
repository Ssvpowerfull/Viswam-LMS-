package expo.modules.skillhourdlna

import android.content.Context
import android.net.wifi.WifiManager
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URL
import java.security.SecureRandom
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import javax.net.ssl.HttpsURLConnection

private const val SSDP_HOST = "239.255.255.250"
private const val SSDP_PORT = 1900
private const val RENDERER = "urn:schemas-upnp-org:device:MediaRenderer:1"
private const val MAX_REPLY = 512 * 1024
private const val MAX_REQUEST_HEAD = 16 * 1024
// "Byte seek allowed, streaming": without these on the video's HTTP reply Samsung TVs refuse Pause/Seek.
private const val DLNA_FEATURES = "DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000"

private class DlnaException(code: String, message: String) : CodedException(code, message, null)

internal fun isPrivateIPv4(host: String): Boolean {
  val p = host.split(".").map { it.toIntOrNull() ?: return false }
  if (p.size != 4 || p.any { it !in 0..255 }) return false
  return p[0] == 10 || (p[0] == 172 && p[1] in 16..31) || (p[0] == 192 && p[1] == 168) || (p[0] == 169 && p[1] == 254)
}

private fun indexOf(data: ByteArray, size: Int, pattern: ByteArray, from: Int = 0): Int {
  outer@ for (i in from..(size - pattern.size)) {
    for (j in pattern.indices) if (data[i + j] != pattern[j]) continue@outer
    return i
  }
  return -1
}

private val CRLFCRLF = "\r\n\r\n".toByteArray()

/** Decodes a chunked HTTP body; stops at the 0-size chunk or the end of the data. */
private fun dechunk(body: ByteArray): ByteArray {
  val out = ByteArrayOutputStream()
  var i = 0
  while (i < body.size) {
    val lineEnd = indexOf(body, body.size, "\r\n".toByteArray(), i)
    if (lineEnd < 0) break
    val size = String(body, i, lineEnd - i, Charsets.US_ASCII).substringBefore(';').trim().toIntOrNull(16) ?: break
    if (size == 0) break
    val start = lineEnd + 2
    val end = minOf(start + size, body.size)
    out.write(body, start, end - start)
    i = end + 2
  }
  return out.toByteArray()
}

private fun hasHeaderInjection(value: String) = value.contains('\r') || value.contains('\n')

/**
 * Serves one HTTPS video to one TV at http://<phone>:<port>/<secret>.mp4, adding the DLNA headers.
 * Only the TV's address, only GET/HEAD, only that path; the target is fixed, so nothing on the LAN
 * can make the phone fetch another URL.
 */
private class Relay(private val source: String, private val tvHost: String) {
  private val server: ServerSocket
  private val path: String
  private val pool: ExecutorService = Executors.newCachedThreadPool()
  @Volatile private var closed = false
  val url: String

  init {
    // Our address on the route to the TV (a UDP connect sends nothing).
    val local = DatagramSocket().use { s ->
      s.connect(InetAddress.getByName(tvHost), 9)
      s.localAddress
    }
    if (local !is Inet4Address || local.isAnyLocalAddress) throw DlnaException("NO_WIFI", "Phone has no Wi-Fi address toward the TV")
    server = ServerSocket(0, 8, local)
    val secret = ByteArray(16).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
    val ext = if (source.substringBefore('?').lowercase().endsWith(".webm")) ".webm" else ".mp4"
    path = "/$secret$ext"
    url = "http://${local.hostAddress}:${server.localPort}$path"
    pool.execute { acceptLoop() }
  }

  private val contentType get() = if (path.endsWith(".webm")) "video/webm" else "video/mp4"

  private fun acceptLoop() {
    while (!closed) {
      val client = try { server.accept() } catch (_: IOException) { break }
      try {
        pool.execute { handle(client) }
      } catch (_: Exception) {
        client.close()
      }
    }
  }

  private fun reply(out: OutputStream, status: String) {
    out.write("HTTP/1.1 $status\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray())
    out.flush()
  }

  private fun handle(client: Socket) {
    client.use { socket ->
      socket.soTimeout = 20000
      val out = socket.getOutputStream()
      if (socket.inetAddress?.hostAddress != tvHost) return reply(out, "403 Forbidden")
      val head = readRequestHead(socket.getInputStream()) ?: return reply(out, "400 Bad Request")
      val lines = head.split("\r\n")
      val parts = lines.first().split(" ")
      if (parts.size < 2) return reply(out, "400 Bad Request")
      val method = parts[0]
      if (parts[1] != path) return reply(out, "404 Not Found")
      if (method != "GET" && method != "HEAD") return reply(out, "405 Method Not Allowed")
      val range = lines.drop(1).firstOrNull { it.startsWith("range:", ignoreCase = true) }
        ?.substringAfter(':')?.trim()?.takeIf { Regex("^bytes=[0-9,\\- ]+$").matches(it) }

      var conn: HttpsURLConnection? = null
      try {
        conn = (URL(source).openConnection() as HttpsURLConnection).apply {
          requestMethod = method
          connectTimeout = 10000
          readTimeout = 30000
          setRequestProperty("Accept-Encoding", "identity")
          if (range != null) setRequestProperty("Range", range)
        }
        val code = conn.responseCode
        val ok = code in 200..299
        val sb = StringBuilder("HTTP/1.1 $code ${conn.responseMessage ?: ""}\r\n")
        sb.append("Content-Type: $contentType\r\nAccept-Ranges: bytes\r\n")
        sb.append("contentFeatures.dlna.org: $DLNA_FEATURES\r\ntransferMode.dlna.org: Streaming\r\n")
        if (ok) {
          conn.getHeaderField("Content-Length")?.let { sb.append("Content-Length: $it\r\n") }
          conn.getHeaderField("Content-Range")?.let { sb.append("Content-Range: $it\r\n") }
        } else {
          sb.append("Content-Length: 0\r\n")
        }
        sb.append("Connection: close\r\n\r\n")
        out.write(sb.toString().toByteArray())
        if (ok && method == "GET") {
          conn.inputStream.use { input ->
            val buf = ByteArray(64 * 1024)
            while (!closed) {
              val n = input.read(buf)
              if (n < 0) break
              out.write(buf, 0, n)
            }
          }
        }
        out.flush()
      } catch (_: Exception) {
        // TV closed the connection (seek, stop) or the CDN failed; the TV retries on its own.
      } finally {
        conn?.disconnect()
      }
    }
  }

  private fun readRequestHead(input: InputStream): String? {
    val buf = ByteArrayOutputStream()
    var last4 = 0
    while (buf.size() < MAX_REQUEST_HEAD) {
      val b = input.read()
      if (b < 0) return null
      buf.write(b)
      last4 = (last4 shl 8) or b
      if (last4 == 0x0d0a0d0a) return String(buf.toByteArray(), Charsets.ISO_8859_1).trimEnd()
    }
    return null
  }

  fun close() {
    closed = true
    try { server.close() } catch (_: IOException) { }
    pool.shutdownNow()
  }
}

class SkillhourDlnaModule : Module() {
  private var relay: Relay? = null

  override fun definition() = ModuleDefinition {
    Name("SkillhourDlna")
    Events("onRendererReply")

    AsyncFunction("discover") Coroutine { timeoutMs: Int ->
      withContext(Dispatchers.IO) { discover(timeoutMs.coerceIn(500, 10000)) }
    }

    AsyncFunction("request") Coroutine { url: String, method: String, headers: Map<String, String>, body: String?, timeoutMs: Int ->
      withContext(Dispatchers.IO) { lanRequest(url, method, headers, body, timeoutMs.coerceIn(500, 20000)) }
    }

    AsyncFunction("startRelay") Coroutine { source: String, tvHost: String ->
      if (!source.startsWith("https://")) throw DlnaException("BAD_SOURCE", "Only HTTPS videos can be relayed")
      if (!isPrivateIPv4(tvHost)) throw DlnaException("BAD_HOST", "TV must be on the local network")
      withContext(Dispatchers.IO) {
        synchronized(this@SkillhourDlnaModule) {
          relay?.close()
          relay = null
          Relay(source, tvHost).also { relay = it }.url
        }
      }
    }

    Function("stopRelay") {
      synchronized(this@SkillhourDlnaModule) {
        relay?.close()
        relay = null
      }
    }

    OnDestroy {
      relay?.close()
      relay = null
    }
  }

  private fun discover(timeoutMs: Int): List<Map<String, String>> {
    val wifi = appContext.reactContext?.applicationContext?.getSystemService(Context.WIFI_SERVICE) as? WifiManager
    val lock = wifi?.createMulticastLock("skillhour-dlna")?.apply {
      setReferenceCounted(false)
      acquire()
    }
    val found = LinkedHashMap<String, String>()
    try {
      DatagramSocket().use { socket ->
        socket.soTimeout = 250
        val msg = ("M-SEARCH * HTTP/1.1\r\nHOST: $SSDP_HOST:$SSDP_PORT\r\nMAN: \"ssdp:discover\"\r\n" +
          "MX: 2\r\nST: $RENDERER\r\n\r\n").toByteArray()
        val group = InetAddress.getByName(SSDP_HOST)
        val start = System.currentTimeMillis()
        socket.send(DatagramPacket(msg, msg.size, group, SSDP_PORT))
        var sentAgain = false
        val buf = ByteArray(4096)
        while (System.currentTimeMillis() - start < timeoutMs) {
          // Some TVs miss the first packet; ask twice.
          if (!sentAgain && System.currentTimeMillis() - start > 600) {
            socket.send(DatagramPacket(msg, msg.size, group, SSDP_PORT))
            sentAgain = true
          }
          val packet = DatagramPacket(buf, buf.size)
          try {
            socket.receive(packet)
          } catch (_: SocketTimeoutException) {
            continue
          }
          val from = packet.address?.hostAddress ?: continue
          val location = String(packet.data, 0, packet.length, Charsets.UTF_8)
            .lineSequence()
            .firstOrNull { it.startsWith("location:", ignoreCase = true) }
            ?.substringAfter(':')?.trim() ?: continue
          if (found[location] != from) {
            found[location] = from
            sendEvent("onRendererReply", mapOf("location" to location, "from" to from))
          }
        }
      }
    } catch (e: IOException) {
      throw DlnaException("DISCOVERY_FAILED", e.message ?: "Could not search the Wi-Fi for TVs")
    } finally {
      lock?.release()
    }
    return found.map { (location, from) -> mapOf("location" to location, "from" to from) }
  }

  private fun lanRequest(url: String, method: String, headers: Map<String, String>, body: String?, timeoutMs: Int): Map<String, Any> {
    val m = Regex("^http://([0-9.]+)(?::(\\d{1,5}))?(/[^\\s#]*)?$").matchEntire(url)
      ?: throw DlnaException("BAD_URL", "Only http://<LAN address> URLs")
    val host = m.groupValues[1]
    if (!isPrivateIPv4(host)) throw DlnaException("BAD_HOST", "TV must be on the local network")
    if (method != "GET" && method != "POST") throw DlnaException("BAD_METHOD", "Only GET or POST")
    val port = m.groupValues[2].ifEmpty { "80" }.toInt()
    val path = m.groupValues[3].ifEmpty { "/" }
    val bodyBytes = body?.toByteArray(Charsets.UTF_8)

    val sb = StringBuilder("$method $path HTTP/1.1\r\nHost: $host:$port\r\nConnection: close\r\n")
    for ((k, v) in headers) {
      if (hasHeaderInjection(k) || hasHeaderInjection(v) || k.contains(':')) throw DlnaException("BAD_HEADER", "Bad header")
      if (k.lowercase() in setOf("host", "connection", "content-length")) continue
      sb.append(k).append(": ").append(v).append("\r\n")
    }
    if (bodyBytes != null) sb.append("Content-Length: ${bodyBytes.size}\r\n")
    sb.append("\r\n")

    try {
      Socket().use { socket ->
        socket.connect(InetSocketAddress(host, port), timeoutMs)
        socket.soTimeout = timeoutMs
        val out = socket.getOutputStream()
        out.write(sb.toString().toByteArray(Charsets.UTF_8))
        if (bodyBytes != null) out.write(bodyBytes)
        out.flush()
        return readReply(socket.getInputStream())
      }
    } catch (e: CodedException) {
      throw e
    } catch (e: IOException) {
      throw DlnaException("CONNECT_FAILED", "TV unreachable (${e.message})")
    }
  }

  private fun readReply(input: InputStream): Map<String, Any> {
    val data = ByteArray(MAX_REPLY)
    var size = 0
    var headEnd = -1
    var contentLength = -1
    while (true) {
      if (size == data.size) throw DlnaException("BAD_REPLY", "TV reply too large")
      val n = input.read(data, size, data.size - size)
      if (n < 0) break
      size += n
      if (headEnd < 0) {
        headEnd = indexOf(data, size, CRLFCRLF)
        if (headEnd >= 0) {
          val head = String(data, 0, headEnd, Charsets.ISO_8859_1)
          contentLength = Regex("(?im)^content-length:\\s*(\\d+)").find(head)?.groupValues?.get(1)?.toIntOrNull() ?: -1
        }
      }
      // Some TVs keep the socket open after the reply despite "Connection: close".
      if (headEnd >= 0 && contentLength >= 0 && size >= headEnd + 4 + contentLength) break
    }
    if (headEnd < 0) throw DlnaException("BAD_REPLY", "TV sent no HTTP reply")
    val head = String(data, 0, headEnd, Charsets.ISO_8859_1)
    val status = Regex("^HTTP/\\d\\.\\d\\s+(\\d{3})").find(head)?.groupValues?.get(1)?.toInt()
      ?: throw DlnaException("BAD_REPLY", "TV sent no HTTP status")
    var body = data.copyOfRange(headEnd + 4, size)
    if (contentLength >= 0 && body.size > contentLength) body = body.copyOf(contentLength)
    if (Regex("(?im)^transfer-encoding:\\s*chunked").containsMatchIn(head)) body = dechunk(body)
    return mapOf("status" to status, "body" to String(body, Charsets.UTF_8))
  }
}
