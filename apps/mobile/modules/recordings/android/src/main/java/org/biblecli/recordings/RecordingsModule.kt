package org.biblecli.recordings

import android.content.Context
import android.net.ConnectivityManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/** On Android the app fetches the recordings itself (src/data/line.ts). This says whether it costs anyone data, and what's here. */
class RecordingsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Recordings")

    Function("free") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val network = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      network.activeNetwork != null && !network.isActiveNetworkMetered
    }

    Function("kept") { folder: String, since: Double ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      File(context.filesDir, folder).listFiles().orEmpty()
        .filter { it.extension == "mp3" && it.lastModified() >= since && it.length() > 0 }
        .associate { it.nameWithoutExtension to it.length().toDouble() }
    }
  }
}
