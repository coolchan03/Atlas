package ai.offgridmobile.atlastts

import kotlin.math.abs
import kotlin.math.sqrt

/** Measures PCM artifacts, not pronunciation, naturalness, or speaker similarity. */
object GeneratedSpeechDiagnostics {
    data class Report(val peakPercent: Double, val clippedPercent: Double, val quietPercent: Double, val longestQuietSeconds: Double, val abruptJumpPercent: Double)
    fun analyze(samples: ShortArray, rate: Int): Report {
        require(samples.isNotEmpty() && rate > 0)
        val frame = maxOf(1, rate / 50)
        var peak = 0
        var clipped = 0
        var jumps = 0
        var quietSamples = 0
        var run = 0
        var longest = 0
        for (i in samples.indices) {
            val x = samples[i].toInt()
            peak = maxOf(peak, abs(x))
            if (abs(x) >= 32700) clipped++
            if (i > 0 && abs(x - samples[i - 1].toInt()) >= 20000) jumps++
        }
        for (start in samples.indices step frame) {
            val end = minOf(samples.size, start + frame)
            var sum = 0.0
            for (i in start until end) {
                val x = samples[i] / 32768.0
                sum += x * x
            }
            if (sqrt(sum / (end - start)) < 0.003) {
                quietSamples += end - start
                run += end - start
                longest = maxOf(longest, run)
            } else run = 0
        }
        return Report(100.0 * peak / 32768.0, 100.0 * clipped / samples.size, 100.0 * quietSamples / samples.size, longest.toDouble() / rate, 100.0 * jumps / maxOf(1, samples.size - 1))
    }
}
