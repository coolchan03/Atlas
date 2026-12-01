package ai.offgridmobile.atlastts

import org.junit.Assert.*
import org.junit.Test

class GeneratedSpeechDiagnosticsTest {
    @Test fun silenceIsMeasuredWithoutNaN() {
        val r = GeneratedSpeechDiagnostics.analyze(ShortArray(16000), 16000)
        assertEquals(100.0, r.quietPercent, 0.001)
        assertEquals(1.0, r.longestQuietSeconds, 0.001)
        assertEquals(0.0, r.peakPercent, 0.001)
    }
    @Test fun clippingAndAbruptChangesAreMeasured() {
        val r = GeneratedSpeechDiagnostics.analyze(ShortArray(1600) { if (it % 2 == 0) 32767.toShort() else (-32768).toShort() }, 16000)
        assertEquals(100.0, r.clippedPercent, 0.001)
        assertEquals(100.0, r.abruptJumpPercent, 0.001)
        assertEquals(0.0, r.quietPercent, 0.001)
    }
}
