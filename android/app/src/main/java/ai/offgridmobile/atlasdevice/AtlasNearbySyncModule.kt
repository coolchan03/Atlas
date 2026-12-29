package ai.offgridmobile.atlasdevice

import android.net.Uri
import android.os.Build
import android.util.Base64
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.security.KeyStore
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import org.json.JSONObject

/**
 * Encrypted, mutually-authenticated local socket transport. Not a cloud service.
 * QR invitations are short-lived; bonded peers are stored under an Android Keystore key.
 * Device ID and network address are not authorization: possession of the random pairing
 * secret is required to read or send any data.
 */
class AtlasNearbySyncModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx) {
    override fun getName() = "AtlasNearbySync"
    private val workers = Executors.newCachedThreadPool()
    private val random = SecureRandom()
    private val prefs = ctx.getSharedPreferences("atlas-nearby-sync", 0)
    private val awaiting = ConcurrentHashMap<String, ArrayBlockingQueue<String>>()
    private val observed = ConcurrentHashMap<String, Long>()
    private val keyAlias = "atlas_sync_peer_key_v1"
    private val maxPacketBytes = 48 * 1024 * 1024
    private val ioTimeoutMs = 120000
    private val probeBody = "atlas-nearby-probe-v1"
    private val probeReply = "atlas-nearby-probe-reply-v1"
    private fun cleanName(value: String?): String =
        (value ?: "").map { if (it.code < 32 || it.code == 127) ' ' else it }.joinToString("").replace(Regex("\\s+"), " ").trim().take(60)
    private fun ownName(): String = cleanName(prefs.getString("device_name", null)).ifBlank { "Android device" }
    @Volatile private var server: ServerSocket? = null
    @Volatile private var pairingSecret: ByteArray? = null
    @Volatile private var pairingUntil: Long = 0

    private val ownId: String by lazy {
        val old = prefs.getString("device_id", null)
        if (old != null) old else UUID.randomUUID().toString().replace("-", "").also {
            prefs.edit().putString("device_id", it).apply()
        }
    }
    private fun encode(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.NO_WRAP or Base64.URL_SAFE or Base64.NO_PADDING)
    private fun decode(text: String): ByteArray =
        Base64.decode(text, Base64.NO_WRAP or Base64.URL_SAFE)
    private fun freshBytes(n: Int) = ByteArray(n).also(random::nextBytes)
    private fun masterKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(keyAlias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(keyAlias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true).build())
        return generator.generateKey()
    }
    private fun encrypt(key: SecretKey, plain: String): String = encode(SyncCrypto.seal(key, plain))
    private fun decrypt(key: SecretKey, value: String): String = SyncCrypto.open(key, decode(value))
    private fun peerKey(secret: ByteArray): SecretKey {
        require(secret.size == 32) { "Invalid pairing key" }
        return SecretKeySpec(secret, "AES")
    }
    private fun peerStore(peerId: String, host: String, port: Int, secret: ByteArray, sentName: String? = null) {
        val old = try { peerRecord(peerId) } catch (_: Exception) { null }
        val name = cleanName(sentName).ifBlank { if (old != null && old.has("name")) cleanName(old.optString("name")) else "" }
        val alias = if (old != null && old.has("alias")) cleanName(old.optString("alias")) else ""
        val item = JSONObject().put("id", peerId).put("host", host)
            .put("port", port).put("secret", encode(secret))
        if (name.isNotBlank()) item.put("name", name)
        if (alias.isNotBlank()) item.put("alias", alias)
        prefs.edit().putString("peer_" + peerId, encrypt(masterKey(), item.toString())).apply()
    }
    private fun peerRecord(peerId: String): JSONObject {
        require(peerId.matches(Regex("[a-zA-Z0-9_-]{8,128}"))) { "Invalid peer ID" }
        val ciphertext = prefs.getString("peer_" + peerId, null)
            ?: throw IllegalArgumentException("Device has not been paired")
        return JSONObject(decrypt(masterKey(), ciphertext))
    }
    private fun allIpv4(): List<String> {
        val names = NetworkInterface.getNetworkInterfaces() ?: return emptyList()
        val addresses = mutableListOf<String>()
        while (names.hasMoreElements()) {
            val iface = names.nextElement()
            if (!iface.isUp || iface.isLoopback) continue
            val ips = iface.inetAddresses
            while (ips.hasMoreElements()) {
                val ip = ips.nextElement()
                if (ip is Inet4Address && ip.isSiteLocalAddress) addresses.add(ip.hostAddress ?: "")
            }
        }
        return addresses.distinct().filter { it.isNotBlank() }
    }
    private fun privateAddress(value: String): Boolean {
        val parts = value.split(".").mapNotNull { it.toIntOrNull() }
        if (parts.size != 4 || parts.any { it !in 0..255 }) return false
        return parts[0] == 10 || (parts[0] == 172 && parts[1] in 16..31) ||
            (parts[0] == 192 && parts[1] == 168) || (parts[0] == 169 && parts[1] == 254)
    }
    private fun makeEnvelope(data: String, secret: ByteArray): ByteArray {
        val request = JSONObject().put("version", 1).put("source", ownId).put("name", ownName())
            .put("port", server?.localPort ?: 0)
            .put("issued", System.currentTimeMillis())
            .put("nonce", UUID.randomUUID().toString())
            .put("payload", encrypt(peerKey(secret), data))
        return request.toString().toByteArray(Charsets.UTF_8)
    }
    private fun readFrame(socket: Socket): JSONObject {
        val input = java.io.DataInputStream(socket.getInputStream())
        val count = input.readInt()
        require(count in 1..maxPacketBytes) { "Invalid sync transfer size" }
        val bytes = ByteArray(count)
        input.readFully(bytes)
        return JSONObject(String(bytes, Charsets.UTF_8))
    }
    private fun writeFrame(socket: Socket, data: ByteArray) {
        require(data.size in 1..maxPacketBytes) { "Sync transfer exceeds the 48 MB safety limit" }
        val output = java.io.DataOutputStream(socket.getOutputStream())
        output.writeInt(data.size)
        output.write(data)
        output.flush()
    }
    private fun checkFrame(frame: JSONObject) {
        require(frame.optInt("version") == 1) { "Unsupported sync protocol" }
        val issued = frame.getLong("issued")
        require(kotlin.math.abs(System.currentTimeMillis() - issued) < 5 * 60 * 1000L) {
            "Sync message has expired; check device clocks"
        }
        val nonce = frame.getString("nonce")
        require(nonce.length in 10..100) { "Invalid sync message ID" }
        val id = frame.getString("source")
        require(id.matches(Regex("[a-zA-Z0-9_-]{8,128}"))) { "Invalid sender" }
        val old = observed.putIfAbsent(id + ":" + nonce, issued)
        require(old == null) { "Repeated sync request refused" }
        if (observed.size > 2048) observed.entries.removeAll { it.value < System.currentTimeMillis() - 300000L }
    }
    private fun handle(socket: Socket) {
        socket.use {
            it.soTimeout = ioTimeoutMs
            val frame = readFrame(it)
            checkFrame(frame)
            val source = frame.getString("source")
            val old = prefs.getString("peer_" + source, null)
            var inviting = old == null
            var secret = if (inviting) {
                require(System.currentTimeMillis() < pairingUntil) { "Pairing invitation expired" }
                pairingSecret ?: throw IllegalStateException("Pairing is not enabled")
            } else decode(peerRecord(source).getString("secret"))
            val body = try {
                decrypt(peerKey(secret), frame.getString("payload"))
            } catch (error: Exception) {
                // The other device unpaired this one on its side only and now pairs again with this phone's invitation:
                // the stale record must not refuse it. Only the current invitation's key is tried; the person confirms the code.
                val invite = pairingSecret
                if (inviting || invite == null || System.currentTimeMillis() >= pairingUntil) throw error
                inviting = true
                secret = invite
                decrypt(peerKey(secret), frame.getString("payload"))
            }
            val peerPort = frame.optInt("port")
            val remoteHost = it.inetAddress.hostAddress ?: ""
            val frameName = cleanName(frame.optString("name"))
            // A short authenticated probe lets a paired device find this one after its address changes. It never reaches the app.
            if (body == probeBody) {
                require(!inviting) { "Pairing requires confirmation" }
                writeFrame(it, makeEnvelope(probeReply, secret))
                if (peerPort in 1..65535) peerStore(source, remoteHost, peerPort, secret, frameName)
                return@use
            }
            val id = UUID.randomUUID().toString()
            val queue = ArrayBlockingQueue<String>(1)
            awaiting[id] = queue
            val event = Arguments.createMap().apply {
                putString("requestId", id)
                putString("peerId", source)
                putString("payload", body)
                putBoolean("newPair", inviting)
                if (frameName.isNotBlank()) putString("peerName", frameName)
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("AtlasNearbyMessage", event)
            val response = try {
                queue.poll(105, TimeUnit.SECONDS) ?: throw IllegalStateException("Atlas did not respond to sync")
            } finally { awaiting.remove(id) }
            writeFrame(it, makeEnvelope(response, secret))
            if (inviting) {
                require(peerPort in 1..65535) { "Invalid peer listening port" }
                peerStore(source, remoteHost, peerPort, secret, frameName)
                pairingSecret = null
            } else if (peerPort in 1..65535) {
                peerStore(source, remoteHost, peerPort, secret, frameName)
            }
        }
    }
    @Synchronized private fun ensureServer(): Int {
        server?.let { if (!it.isClosed) return it.localPort }
        // Stable port: paired devices reconnect after app restarts without a new QR.
        // SO_REUSEADDR only counts when set before bind (ServerSocket(port) binds at once). Without it, reopening after the
        // app comes back to the foreground fails with "Address already in use" while the last answered requests sit in TIME_WAIT.
        val open = ServerSocket()
        open.reuseAddress = true
        try { open.bind(java.net.InetSocketAddress(47839)) } catch (error: Exception) { open.close(); throw error }
        server = open
        workers.execute {
            while (!open.isClosed) {
                try {
                    val socket = open.accept()
                    workers.execute { try { handle(socket) } catch (_: Exception) {
                        try { socket.close() } catch (_: Exception) {}
                    } }
                } catch (_: Exception) { if (open.isClosed) return@execute }
            }
        }
        return open.localPort
    }
    @ReactMethod fun start(promise: Promise) {
        try {
            val port = ensureServer()
            val info = Arguments.createMap().apply {
                putString("deviceId", ownId)
                putString("name", ownName())
                putInt("port", port)
                putString("address", allIpv4().firstOrNull() ?: "")
            }
            promise.resolve(info)
        } catch (error: Exception) { promise.reject("NEARBY_START", error) }
    }
    @ReactMethod fun stop(promise: Promise) {
        server?.close()
        server = null
        // The invitation outlives a stop: the app stops sync whenever it leaves the foreground, which is exactly when the
        // person shares the invitation link to the other device (share sheet, messaging app). It still expires after ten minutes.
        promise.resolve(true)
    }
    @ReactMethod fun invitation(promise: Promise) {
        try {
            val port = ensureServer()
            // Several addresses when the phone has more than one network (Wi-Fi and a hotspot, say): the other phone tries each in turn.
            val addresses = allIpv4().take(3)
            if (addresses.isEmpty()) throw IllegalStateException("Connect the devices to the same local Wi-Fi or hotspot")
            val key = freshBytes(32)
            pairingSecret = key
            pairingUntil = System.currentTimeMillis() + 10 * 60 * 1000L
            val uri = Uri.Builder().scheme("atlas").authority("sync")
                .appendQueryParameter("id", ownId)
                .appendQueryParameter("port", port.toString())
                .apply { addresses.forEach { appendQueryParameter("ip", it) } }
                .appendQueryParameter("key", encode(key))
                .appendQueryParameter("name", ownName()).build().toString()
            promise.resolve(uri)
        } catch (error: Exception) { promise.reject("NEARBY_INVITE", error) }
    }
    private fun exchange(host: String, port: Int, secret: ByteArray, body: String, expected: String, onName: ((String) -> Unit)? = null): String {
        require(privateAddress(host) && port in 1..65535) { "Peer must be on a local network" }
        Socket().use { socket ->
            socket.connect(java.net.InetSocketAddress(host, port), 8000)
            socket.soTimeout = ioTimeoutMs
            writeFrame(socket, makeEnvelope(body, secret))
            val response = readFrame(socket)
            checkFrame(response)
            require(response.getString("source") == expected) { "Wrong sync device replied" }
            onName?.invoke(cleanName(response.optString("name")))
            return decrypt(peerKey(secret), response.getString("payload"))
        }
    }
    /** A tiny authenticated round trip: true only when the paired device at host answers with the shared secret. */
    private fun probe(host: String, port: Int, secret: ByteArray, expected: String): Boolean {
        if (!privateAddress(host) || port !in 1..65535) return false
        return try {
            Socket().use { socket ->
                socket.connect(java.net.InetSocketAddress(host, port), 350)
                socket.soTimeout = 600
                writeFrame(socket, makeEnvelope(probeBody, secret))
                val response = readFrame(socket)
                checkFrame(response)
                response.getString("source") == expected && decrypt(peerKey(secret), response.getString("payload")) == probeReply
            }
        } catch (_: Exception) { false }
    }
    /** Local /24 addresses to try when a saved peer address stops answering. */
    private fun candidateHosts(staleHost: String): List<String> {
        val out = LinkedHashSet<String>()
        fun addSubnet(ip: String) {
            val parts = ip.split(".")
            if (parts.size == 4) for (n in 1..254) out.add(parts[0] + "." + parts[1] + "." + parts[2] + "." + n)
        }
        allIpv4().forEach(::addSubnet)
        addSubnet(staleHost)
        if (staleHost.startsWith("127.")) { out.add("127.0.0.1"); out.add("127.0.0.2"); out.add("127.0.0.3") }
        out.remove(staleHost)
        return out.toList()
    }
    private fun findPeer(peer: JSONObject, secret: ByteArray): String {
        val expected = peer.getString("id")
        val port = peer.getInt("port")
        for (batch in candidateHosts(peer.getString("host")).chunked(24)) {
            val hit = AtomicReference<String?>(null)
            val latch = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(batch.size)
            try {
                batch.forEach { host -> pool.execute {
                    if (probe(host, port, secret, expected) && hit.compareAndSet(null, host)) latch.countDown()
                } }
                latch.await(900, TimeUnit.MILLISECONDS)
                hit.get()?.let { return it }
            } finally { pool.shutdownNow() }
        }
        return ""
    }
    private fun rediscover(peerId: String): Boolean {
        val peer = peerRecord(peerId)
        val secret = decode(peer.getString("secret"))
        val found = findPeer(peer, secret)
        if (found.isEmpty()) return false
        peerStore(peerId, found, peer.getInt("port"), secret, peer.optString("name"))
        return true
    }
    @ReactMethod fun pair(uriText: String, payload: String, promise: Promise) {
        workers.execute {
            try {
                val uri = Uri.parse(uriText)
                require(uri.scheme == "atlas" && uri.host == "sync") { "Not an Atlas pairing invitation" }
                val id = uri.getQueryParameter("id") ?: throw IllegalArgumentException("Missing paired device")
                val addresses = uri.getQueryParameters("ip").filter { it.isNotBlank() }
                require(addresses.isNotEmpty()) { "The invitation has no address for the other device" }
                val port = uri.getQueryParameter("port")?.toIntOrNull() ?: 0
                val secret = decode(uri.getQueryParameter("key") ?: "")
                val invitedName = cleanName(uri.getQueryParameter("name"))
                require(id != ownId && id.matches(Regex("[a-zA-Z0-9_-]{8,128}")))
                // The inviting device stores this one's listening port from the request and refuses a pairing without one.
                ensureServer()
                var reached = ""
                var result: String? = null
                var responseName = ""
                var lastError: Exception? = null
                for (ip in addresses) {
                    try {
                        result = exchange(ip, port, secret, payload, id) { responseName = it }
                        reached = ip
                        break
                    } catch (error: Exception) { lastError = error }
                }
                val answer = result ?: throw (lastError ?: IllegalStateException("Could not reach the other device"))
                peerStore(id, reached, port, secret, invitedName.ifBlank { responseName })
                val value = Arguments.createMap().apply {
                    putString("peerId", id); putString("payload", answer); putString("transport", "wifi")
                }
                promise.resolve(value)
            } catch (error: Exception) { promise.reject("NEARBY_PAIR", error) }
        }
    }
    @ReactMethod fun sync(peerId: String, payload: String, promise: Promise) {
        workers.execute {
            try {
                val peer = peerRecord(peerId)
                val secret = decode(peer.getString("secret"))
                val port = peer.getInt("port")
                var host = peer.getString("host")
                var sentName = peer.optString("name")
                val onName: (String) -> Unit = { if (it.isNotBlank()) sentName = it }
                val text = try {
                    exchange(host, port, secret, payload, peerId, onName)
                } catch (firstError: Exception) {
                    // The paired device may have a new local address after reconnecting to Wi-Fi. Find it, save it, and retry once.
                    val found = findPeer(peer, secret)
                    if (found.isEmpty()) throw firstError
                    host = found
                    exchange(host, port, secret, payload, peerId, onName)
                }
                peerStore(peerId, host, port, secret, sentName)
                val value = Arguments.createMap().apply {
                    putString("peerId", peerId); putString("payload", text); putString("transport", "wifi")
                }
                promise.resolve(value)
            } catch (error: Exception) { promise.reject("NEARBY_SYNC", error) }
        }
    }
    @ReactMethod fun rediscover(peerId: String, promise: Promise) {
        workers.execute {
            try { promise.resolve(rediscover(peerId)) }
            catch (error: Exception) { promise.reject("NEARBY_REDISCOVER", error) }
        }
    }
    @ReactMethod fun setDeviceName(name: String, promise: Promise) {
        try {
            val next = cleanName(name)
            require(next.isNotBlank()) { "Enter a name for this device." }
            prefs.edit().putString("device_name", next).apply()
            promise.resolve(true)
        } catch (error: Exception) { promise.reject("NEARBY_DEVICE_NAME", error) }
    }
    @ReactMethod fun renamePeer(peerId: String, alias: String, promise: Promise) {
        try {
            val peer = peerRecord(peerId)
            val next = cleanName(alias)
            if (next.isBlank()) peer.remove("alias") else peer.put("alias", next)
            prefs.edit().putString("peer_" + peerId, encrypt(masterKey(), peer.toString())).apply()
            promise.resolve(true)
        } catch (error: Exception) { promise.reject("NEARBY_RENAME", error) }
    }
    @ReactMethod fun respond(requestId: String, payload: String, promise: Promise) {
        val queue = awaiting[requestId]
        if (queue == null) { promise.reject("NEARBY_EXPIRED", "Sync request expired"); return }
        if (queue.offer(payload)) promise.resolve(true) else promise.reject("NEARBY_BUSY", "Already answered")
    }
    @ReactMethod fun peers(promise: Promise) {
        try {
            val list = Arguments.createArray()
            prefs.all.keys.filter { it.startsWith("peer_") }.forEach { name ->
                try {
                    val peer = peerRecord(name.removePrefix("peer_"))
                    list.pushMap(Arguments.createMap().apply {
                        putString("id", peer.getString("id"))
                        putString("address", peer.getString("host"))
                        val peerName = cleanName(peer.optString("name"))
                        val peerAlias = cleanName(peer.optString("alias"))
                        if (peerName.isNotBlank()) putString("name", peerName)
                        if (peerAlias.isNotBlank()) putString("alias", peerAlias)
                    })
                } catch (_: Exception) { /* Ignore corrupted or previously revoked peers. */ }
            }
            promise.resolve(list)
        } catch (error: Exception) { promise.reject("NEARBY_PEERS", error) }
    }
    @ReactMethod fun unpair(id: String, promise: Promise) {
        prefs.edit().remove("peer_" + id).apply()
        promise.resolve(true)
    }
    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}
    override fun invalidate() {
        server?.close()
        server = null
        workers.shutdownNow()
        super.invalidate()
    }
}