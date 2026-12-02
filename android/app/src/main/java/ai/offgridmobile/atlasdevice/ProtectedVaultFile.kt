package ai.offgridmobile.atlasdevice

import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

/** Stage only ciphertext beside the existing vault; publish with one same-filesystem rename. */
internal object ProtectedVaultFile {
    fun write(directory:File, key:String, blob:String, replace:(File,File)->Unit) {
        require(key.matches(Regex("[A-Za-z0-9_-]{1,256}"))) { "Invalid protected vault ID." }
        require(blob.startsWith("atlasitem:v1:") && blob.length>13) { "Expected encrypted vault data." }
        require(directory.isDirectory || directory.mkdirs()) { "Could not create protected vault directory." }
        val target=File(directory,"$key.vault")
        val temp=File.createTempFile(".vault-",".pending",directory)
        try {
            val bytes=blob.toByteArray(Charsets.UTF_8)
            FileOutputStream(temp).use { out -> out.write(bytes);out.flush();out.fd.sync() }
            val expected=MessageDigest.getInstance("SHA-256").digest(bytes)
            val digest=MessageDigest.getInstance("SHA-256")
            temp.inputStream().use { input ->
                val buffer=ByteArray(65536)
                while(true){
                    val n=input.read(buffer)
                    if(n<0)break
                    digest.update(buffer,0,n)
                }
            }
            require(MessageDigest.isEqual(expected,digest.digest())) { "Encrypted vault staging verification failed." }
            replace(temp,target)
        } finally {
            // A successful atomic rename consumes the staging file. A failed rename leaves the old vault.
            if(temp.exists())temp.delete()
        }
    }
}
