package ai.offgridmobile.atlasdevice

import android.net.Uri
import android.provider.DocumentsContract
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.util.concurrent.Executors

/** Copies only Atlas-generated encrypted backups to a directory explicitly granted by Android SAF. */
class AtlasBackupDestinationModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val worker = Executors.newSingleThreadExecutor()
    override fun getName() = "AtlasBackupDestination"

    private fun tree(value: String): Uri {
        val uri = Uri.parse(value)
        check(uri.scheme == "content" && DocumentsContract.isTreeUri(uri)) { "Choose a document-provider folder." }
        check(context.contentResolver.persistedUriPermissions.any { it.uri == uri && it.isWritePermission }) {
            "Long-term write permission has been revoked. Select the backup folder again."
        }
        return uri
    }

    @ReactMethod fun validate(uri: String, promise: Promise) {
        try { tree(uri); promise.resolve(true) }
        catch (e: Exception) { promise.reject("BACKUP_DESTINATION", e.message, e) }
    }

    @ReactMethod fun writeEncrypted(uri: String, path: String, name: String, promise: Promise) {
        worker.execute {
            var created: Uri? = null
            try {
                val folder = tree(uri)
                val source = File(path).canonicalFile
                check(source.parentFile == context.cacheDir.canonicalFile && source.name == name && source.isFile &&
                    name.matches(Regex("OffGridAtlas-backup-[A-Za-z0-9-]+\\.atlasbackup")) && source.length() > 0 &&
                    source.length() <= 180L * 1024 * 1024) { "Invalid encrypted backup file." }
                val resolver = context.contentResolver
                val parent = DocumentsContract.buildDocumentUriUsingTree(folder, DocumentsContract.getTreeDocumentId(folder))
                val target = DocumentsContract.createDocument(resolver, parent, "application/octet-stream", name)
                    ?: error("The destination cannot create a file.")
                created = target
                val output = resolver.openOutputStream(target, "w") ?: error("Cannot write to this folder.")
                val written = output.use { out -> source.inputStream().use { input -> input.copyTo(out) } }
                check(written == source.length()) { "Backup write was incomplete." }
                promise.resolve(name)
            } catch (e: Exception) {
                created?.let { runCatching { DocumentsContract.deleteDocument(context.contentResolver, it) } }
                promise.reject("BACKUP_WRITE", e.message, e)
            }
        }
    }

    override fun invalidate() {
        worker.shutdown()
        super.invalidate()
    }
}
