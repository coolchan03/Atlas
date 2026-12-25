package ai.offgridmobile.atlasdevice

import android.content.Context
import org.json.JSONObject

/**
 * Durable job records for Android AI work (audit AG-010). Job identity, status and progress live in
 * SharedPreferences outside the inference foreground service, so they survive the service stopping or the app
 * process dying. The JavaScript long-run store remains the owner of checkpoints and decides what may resume.
 * This store never schedules, retries or resumes external actions by itself.
 */
object AtlasWorkJobs {
    private const val PREFS = "atlas_work_jobs"
    private const val KEY_JOBS = "jobs"
    private const val MAX_JOBS = 20
    private val STATUSES = setOf("running", "paused", "interrupted", "completed", "stopped", "failed")

    data class WorkJob(
        val jobId: String,
        val title: String,
        val status: String,
        val progress: String,
        val step: Int,
        val totalSteps: Int,
        val updatedAt: Long,
        val note: String,
    )

    private fun parseAll(raw: String?): MutableList<WorkJob> {
        val out = ArrayList<WorkJob>()
        if (raw.isNullOrBlank()) return out
        try {
            val root = JSONObject(raw)
            val ids = root.keys()
            while (ids.hasNext()) {
                val key = ids.next()
                val o = root.optJSONObject(key) ?: continue
                val jobId = o.optString("jobId", key).takeIf { it.isNotBlank() } ?: continue
                val status = o.optString("status", "interrupted").takeIf { it in STATUSES } ?: "interrupted"
                out.add(WorkJob(
                    jobId = jobId,
                    title = o.optString("title", "Atlas work"),
                    status = status,
                    progress = o.optString("progress", ""),
                    step = o.optInt("step", 0),
                    totalSteps = o.optInt("totalSteps", 0),
                    updatedAt = o.optLong("updatedAt", 0L),
                    note = o.optString("note", ""),
                ))
            }
        } catch (_: Exception) {
            // A damaged store reads as no saved jobs; the app's durable store stays authoritative.
        }
        return out
    }

    private fun writeAll(ctx: Context, jobs: List<WorkJob>): Boolean {
        return try {
            val root = JSONObject()
            for (job in jobs.sortedByDescending { it.updatedAt }.take(MAX_JOBS)) {
                root.put(job.jobId, JSONObject()
                    .put("jobId", job.jobId)
                    .put("title", job.title)
                    .put("status", job.status)
                    .put("progress", job.progress)
                    .put("step", job.step)
                    .put("totalSteps", job.totalSteps)
                    .put("updatedAt", job.updatedAt)
                    .put("note", job.note))
            }
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_JOBS, root.toString()).commit()
        } catch (_: Exception) {
            false
        }
    }

    private fun all(ctx: Context): MutableList<WorkJob> =
        parseAll(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_JOBS, "{}"))

    @Synchronized
    fun find(ctx: Context, jobId: String?): WorkJob? {
        val all = all(ctx)
        if (!jobId.isNullOrBlank()) return all.firstOrNull { it.jobId == jobId }
        return all.filter { it.status == "running" }.maxByOrNull { it.updatedAt }
    }

    /**
     * Save or replace one job. A new running job marks older running jobs interrupted, so a job that lost its
     * inference cannot keep looking active. Returns false when the write could not be committed.
     */
    @Synchronized
    fun save(ctx: Context, job: WorkJob): Boolean {
        val clean = job.copy(
            jobId = job.jobId.trim(),
            title = job.title.trim().ifBlank { "Atlas work" }.take(160),
            status = job.status.takeIf { it in STATUSES } ?: "interrupted",
            progress = job.progress.trim().take(200),
            step = job.step.coerceAtLeast(0),
            totalSteps = job.totalSteps.coerceAtLeast(0),
            note = job.note.trim().take(240),
        )
        if (clean.jobId.isBlank()) return false
        val all = all(ctx).filter { it.jobId != clean.jobId }.toMutableList()
        if (clean.status == "running") {
            for (i in all.indices) {
                if (all[i].status == "running") {
                    all[i] = all[i].copy(
                        status = "interrupted",
                        note = "Another inference started. Check the saved job before resuming.",
                        updatedAt = maxOf(all[i].updatedAt, clean.updatedAt),
                    )
                }
            }
        }
        all.add(clean)
        return writeAll(ctx, all)
    }

    /** Saves one job from the JSON sent by the JavaScript durable job store. */
    @Synchronized
    fun saveJson(ctx: Context, json: String): Boolean {
        return try {
            val o = JSONObject(json)
            val jobId = o.optString("jobId", "").trim()
            if (jobId.isBlank()) return false
            val now = System.currentTimeMillis()
            val givenTime = o.optLong("updatedAt", now)
            save(ctx, WorkJob(
                jobId = jobId,
                title = o.optString("title", "Atlas work"),
                status = o.optString("status", "interrupted"),
                progress = o.optString("progress", ""),
                step = o.optInt("step", 0),
                totalSteps = o.optInt("totalSteps", 0),
                updatedAt = if (givenTime > 0L) givenTime else now,
                note = o.optString("note", ""),
            ))
        } catch (_: Exception) {
            false
        }
    }

    /** Returns one saved job as JSON, or null when it is not stored. */
    @Synchronized
    fun toJson(ctx: Context, jobId: String?): String? {
        val job = find(ctx, jobId) ?: return null
        return try {
            JSONObject()
                .put("jobId", job.jobId)
                .put("title", job.title)
                .put("status", job.status)
                .put("progress", job.progress)
                .put("step", job.step)
                .put("totalSteps", job.totalSteps)
                .put("updatedAt", job.updatedAt)
                .put("note", job.note)
                .toString()
        } catch (_: Exception) {
            null
        }
    }

    @Synchronized
    fun markStatus(ctx: Context, jobId: String?, status: String, note: String = ""): Boolean {
        val clean = status.takeIf { it in STATUSES } ?: return false
        val job = find(ctx, jobId) ?: return false
        return save(ctx, job.copy(status = clean, note = note.ifBlank { job.note }, updatedAt = System.currentTimeMillis()))
    }

    @Synchronized
    fun updateProgress(ctx: Context, jobId: String?, progress: String, step: Int, totalSteps: Int): Boolean {
        val job = find(ctx, jobId) ?: return false
        return save(ctx, job.copy(
            progress = progress,
            step = step,
            totalSteps = totalSteps,
            updatedAt = System.currentTimeMillis(),
        ))
    }
}
