package ai.offgridmobile.atlasdevice

import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import org.junit.Assert.*
import org.junit.Test

class ProtectedVaultFileTest {
    @Test fun publishesOnlyCompleteCiphertextAndPreservesOldFileOnFailure() {
        val dir=Files.createTempDirectory("atlas-vault-test").toFile()
        try{
            val target=File(dir,"p1.vault")
            val move:(File,File)->Unit={a,b->Files.move(a.toPath(),b.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);Unit}
            ProtectedVaultFile.write(dir,"p1","atlasitem:v1:oldCiphertext",move)
            assertEquals("atlasitem:v1:oldCiphertext",target.readText())
            try{
                ProtectedVaultFile.write(dir,"p1","atlasitem:v1:newCiphertext"){stage,_->
                    assertEquals("atlasitem:v1:newCiphertext",stage.readText())
                    throw java.io.IOException("simulated failed rename")
                }
                fail("expected failure")
            }catch(_:java.io.IOException){}
            assertEquals("atlasitem:v1:oldCiphertext",target.readText())
            assertEquals(listOf("p1.vault"),dir.list()!!.toList())
            ProtectedVaultFile.write(dir,"p1","atlasitem:v1:newCiphertext",move)
            assertEquals("atlasitem:v1:newCiphertext",target.readText())
            assertEquals(listOf("p1.vault"),dir.list()!!.toList())
        }finally{dir.deleteRecursively()}
    }
    @Test fun rejectsPlaintextAndPathTraversal() {
        val dir=Files.createTempDirectory("atlas-vault-test").toFile()
        try{
            for(pair in listOf("../p1" to "atlasitem:v1:encrypted","p1" to "plaintext")){
                try{ProtectedVaultFile.write(dir,pair.first,pair.second){_,_->fail("must not commit")};fail("expected rejection")}
                catch(_:IllegalArgumentException){}
            }
            assertEquals(0,dir.list()!!.size)
        }finally{dir.deleteRecursively()}
    }
}
