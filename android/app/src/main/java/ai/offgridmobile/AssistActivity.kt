package ai.offgridmobile

import android.app.Activity
import android.app.assist.AssistStructure
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle

/**
 * Lets the person pick Atlas as the phone's assistant (Settings > Apps > Default apps > Digital assistant app). Holding the
 * home button or swiping up from a corner then sends ACTION_ASSIST here.
 *
 * When Android shares the screen's structure, its visible words open Look up ready to search or copy. Otherwise this opens
 * Atlas on a new chat through the atlas://app/assist link. Nothing is read unless this activity is started as the assistant.
 */
class AssistActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val text = screenText(intent)
    val uri = Uri.Builder()
      .scheme("atlas")
      .authority("app")
      .appendPath(if (text.isEmpty()) "assist" else "lookup")
      .apply { if (text.isNotEmpty()) appendQueryParameter("text", text) }
      .build()
    val open = Intent(Intent.ACTION_VIEW, uri, this, MainActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    startActivity(open)
    finish()
  }

  /** Visible words from the screen structure Android attached, joined and kept to a few lines. */
  @Suppress("DEPRECATION")
  private fun screenText(intent: Intent?): String {
    if (intent == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return ""
    val structure = intent.getParcelableExtra<AssistStructure>(Intent.EXTRA_ASSIST_STRUCTURE) ?: return ""
    val parts = mutableListOf<String>()
    fun walk(node: AssistStructure.ViewNode) {
      listOfNotNull(node.text?.toString(), node.contentDescription?.toString())
        .map { it.trim() }
        .filter { it.isNotEmpty() }
        .forEach { if (!parts.contains(it) && parts.size < 80) parts.add(it) }
      for (i in 0 until node.childCount) walk(node.getChildAt(i))
    }
    for (i in 0 until structure.windowNodeCount) walk(structure.getWindowNodeAt(i).rootViewNode)
    return parts.joinToString("\n").take(1200)
  }
}
