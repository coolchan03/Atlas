package ai.offgridmobile

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

/**
 * Lets the person pick Atlas as the phone's assistant (Settings > Apps > Default apps > Digital assistant app). Holding the
 * home button or swiping up from a corner then sends ACTION_ASSIST here, and this opens Atlas on a new chat through the
 * atlas://app/assist link, which the app handles like its launcher shortcuts. Nothing is read from the screen.
 */
class AssistActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val open = Intent(Intent.ACTION_VIEW, Uri.parse("atlas://app/assist"), this, MainActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    startActivity(open)
    finish()
  }
}
