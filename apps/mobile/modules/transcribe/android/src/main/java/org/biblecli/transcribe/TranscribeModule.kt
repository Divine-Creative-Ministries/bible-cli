package org.biblecli.transcribe

import android.content.Context
import android.net.Uri
import android.os.Build
import android.speech.SpeechRecognizer
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** This phone can't, now or later. */
class Never : CodedException("ERR_NEVER", "This phone can't turn speech into words.", null)

/** It might work another time. */
class NotNow(why: String) : CodedException("ERR_NOT_NOW", why, null)

/**
 * Speech to words, on the phone only: Android's own recognizer for the device,
 * which has taken a recording instead of a live microphone since Android 13.
 */
class TranscribeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("Transcribe")

    AsyncFunction("ready") { ->
      if (possible(context)) "ready" else "never"
    }

    AsyncFunction("write") Coroutine { uri: String, hints: List<String> ->
      if (!possible(context) || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) throw Never()
      Hearing(context, hints).write(Uri.parse(uri))
    }
  }

  private fun possible(context: Context): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
}
