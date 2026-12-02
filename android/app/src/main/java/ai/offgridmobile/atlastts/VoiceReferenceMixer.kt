package ai.offgridmobile.atlastts

import kotlin.math.floor
import kotlin.math.roundToInt

/**
 * Pocket TTS accepts one bounded reference, not a trained speaker model.
 * Prepare a single private reference containing useful speech from every
 * authorized recording. The original recordings are never modified.
 */
object VoiceReferenceMixer {
    private const val RATE = 16000
    private const val GAP = RATE * 12 / 100
    private const val FADE = RATE / 100

    private fun resample(ref: VoiceCloneWav.Reference): FloatArray {
        if (ref.sampleRate == RATE) return ref.samples.copyOf()
        val count = (ref.samples.size.toDouble() * RATE / ref.sampleRate).roundToInt()
        return FloatArray(count) { i ->
            val at = i.toDouble() * ref.sampleRate / RATE
            val a = floor(at).toInt().coerceIn(0, ref.samples.lastIndex)
            val b = minOf(a + 1, ref.samples.lastIndex)
            (ref.samples[a] + (ref.samples[b] - ref.samples[a]) * (at - a)).toFloat()
        }
    }

    fun combine(references: List<VoiceCloneWav.Reference>): VoiceCloneWav.Reference {
        require(references.size in 2..4) { "Choose two to four recordings from the same speaker" }
        val sources = references.map {
            require(it.sampleRate in 8000..48000 && it.seconds in 3.0..30.0) { "Invalid reference recording" }
            resample(VoiceReferenceCoach.improve(it))
        }
        val budget = VoiceReferenceCoach.REFERENCE_SECONDS * RATE - GAP * (sources.size - 1)
        val quotas = IntArray(sources.size) { i -> minOf(sources[i].size, budget / sources.size) }
        // Redistribute unused time from a short recording across longer ones.
        var remaining = budget - quotas.sum()
        while (remaining > 0) {
            val open = sources.indices.filter { quotas[it] < sources[it].size }
            if (open.isEmpty()) break
            val share = maxOf(1, remaining / open.size)
            for (i in open) {
                val add = minOf(remaining, share, sources[i].size - quotas[i])
                quotas[i] += add
                remaining -= add
            }
        }
        val output = FloatArray(quotas.sum() + GAP * (sources.size - 1))
        var cursor = 0
        for (i in sources.indices) {
            val source = sources[i]
            val count = quotas[i]
            // Choose a clean window at least as large as the allocated excerpt.
            val seconds = (count + RATE - 1) / RATE
            val start = VoiceReferenceCoach.bestWindowStart(source, RATE, seconds).coerceIn(0, source.size - count)
            for (j in 0 until count) {
                val edge = minOf(1f, j.toFloat() / FADE, (count - 1 - j).toFloat() / FADE)
                output[cursor + j] = (source[start + j] * edge).coerceIn(-0.89f, 0.89f)
            }
            cursor += count
            if (i != sources.lastIndex) cursor += GAP
        }
        val result = VoiceCloneWav.Reference(output, RATE)
        // The same validation used by activation must accept the exact stored WAV.
        return VoiceCloneWav.decode(VoiceReferenceCoach.encodeWav(result))
    }
}
