package ai.offgridmobile.atlastts

import org.junit.Assert.assertTrue
import org.junit.Assert.assertEquals
import org.junit.Test
import kotlin.math.sin

class VoiceReferenceMixerTest {
    private fun tone(rate: Int, hz: Double, seconds: Int) = VoiceCloneWav.Reference(
        FloatArray(rate * seconds) { i ->
            (0.25 * sin(2 * Math.PI * hz * i / rate)).toFloat()
        }, rate
    )

    private fun crossingRate(samples: FloatArray, start: Int, count: Int): Double {
        val crossings = (start + 1 until start + count).count { i -> samples[i - 1] <= 0 && samples[i] > 0 }
        return crossings.toDouble() * 16000 / count
    }

    @Test fun combinesBothRecordingsAndResamplesWithoutChangingSources() {
        val first = tone(16000, 140.0, 10)
        val second = tone(24000, 260.0, 10)
        val before = first.samples.copyOf()
        val mixed = VoiceReferenceMixer.combine(listOf(first, second))
        assertEquals(16000, mixed.sampleRate)
        assertTrue(mixed.seconds in 11.9..12.0)
        assertTrue(crossingRate(mixed.samples, 16000, 16000) in 138.0..142.0)
        assertTrue(crossingRate(mixed.samples, 8 * 16000, 16000) in 258.0..262.0)
        assertTrue(before.contentEquals(first.samples))
    }

    @Test fun keepsAllFourClipsInsideTheEngineBudget() {
        val mixed = VoiceReferenceMixer.combine(listOf(110.0, 140.0, 180.0, 230.0).map { tone(16000, it, 8) })
        assertTrue(mixed.seconds in 11.9..12.0)
        val starts = listOf(1, 4, 7, 10)
        starts.zip(listOf(110.0, 140.0, 180.0, 230.0)).forEach { (start, hz) ->
            assertTrue(crossingRate(mixed.samples, start * 16000, 16000) in (hz - 2)..(hz + 2))
        }
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsOneRecording() {
        VoiceReferenceMixer.combine(listOf(tone(16000, 120.0, 5)))
    }
}
