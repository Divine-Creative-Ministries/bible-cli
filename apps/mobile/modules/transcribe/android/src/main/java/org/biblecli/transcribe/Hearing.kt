package org.biblecli.transcribe

import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.annotation.RequiresApi
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.concurrent.thread
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
class Hearing(private val context: Context, private val hints: List<String>) {
  suspend fun write(uri: Uri): String = withContext(Dispatchers.Main) {
    // the recognizer belongs to the thread that made it, and wants the main one
    val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
    try {
      val language = language(recognizer)
      // an hour takes about seven minutes; a recognizer that never says it's done is given up on
      withTimeoutOrNull(20 * 60_000) { listen(recognizer, uri, language) } ?: throw NotNow("The recognizer never finished.")
    } finally {
      recognizer.destroy()
    }
  }

  private fun intent(language: String) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
    putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
  }

  /** The first of your languages that's on the phone. One that isn't yet is asked for, and the recording waits. */
  private suspend fun language(recognizer: SpeechRecognizer): String {
    val yours = context.resources.configuration.locales.let { l -> (0 until l.size()).map { l[it] } } + Locale.US
    val support = withTimeoutOrNull(8_000) { support(recognizer, intent(yours.first().toLanguageTag())) }
      // some phones never answer; its own default is the phone's language
      ?: return yours.first().toLanguageTag()
    find(yours, support.installedOnDeviceLanguages)?.let { return it }
    if (find(yours, support.pendingOnDeviceLanguages) != null) throw NotNow("The language is still being fetched.")
    find(yours, support.supportedOnDeviceLanguages)?.let {
      recognizer.triggerModelDownload(intent(it))
      throw NotNow("The language is being fetched.")
    }
    // nothing listed at all is a recognizer that doesn't keep a list
    if (support.supportedOnDeviceLanguages.isEmpty() && support.installedOnDeviceLanguages.isEmpty()) return yours.first().toLanguageTag()
    throw Never()
  }

  private fun find(yours: List<Locale>, theirs: List<String>): String? {
    val known = theirs.map { it to Locale.forLanguageTag(it.replace('_', '-')) }
    for (l in yours) {
      known.firstOrNull { it.second.toLanguageTag() == l.toLanguageTag() }?.let { return it.first }
      known.firstOrNull { it.second.language == l.language }?.let { return it.first }
    }
    return null
  }

  private suspend fun support(recognizer: SpeechRecognizer, intent: Intent): RecognitionSupport? = suspendCancellableCoroutine { go ->
    val one = Executors.newSingleThreadExecutor()
    go.invokeOnCancellation { one.shutdown() }
    recognizer.checkRecognitionSupport(intent, one, object : RecognitionSupportCallback {
      override fun onSupportResult(support: RecognitionSupport) = answer(support)
      override fun onError(error: Int) = answer(null)
      private fun answer(s: RecognitionSupport?) {
        one.shutdown()
        if (go.isActive) go.resume(s)
      }
    })
  }

  private suspend fun listen(recognizer: SpeechRecognizer, uri: Uri, language: String): String = suspendCancellableCoroutine { go ->
    val (mouth, ear) = ParcelFileDescriptor.createPipe().let { it[1] to it[0] }
    val pieces = mutableListOf<String>()

    fun finish(why: NotNow? = null) {
      ear.close()
      if (!go.isActive) return
      if (why != null && pieces.isEmpty()) go.resumeWithException(why) else go.resume(pieces.joinToString(" "))
    }
    fun take(results: Bundle?) {
      results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim()?.takeIf { it.isNotEmpty() }?.let(pieces::add)
    }

    recognizer.setRecognitionListener(object : RecognitionListener {
      override fun onSegmentResults(results: Bundle) = take(results)
      override fun onEndOfSegmentedSession() = finish()
      // a recognizer that doesn't do segments gives it all at once
      override fun onResults(results: Bundle?) {
        take(results)
        finish()
      }
      override fun onError(error: Int) = when (error) {
        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> finish()
        else -> finish(NotNow("The recognizer stopped with $error."))
      }
      override fun onReadyForSpeech(params: Bundle?) = Unit
      override fun onBeginningOfSpeech() = Unit
      override fun onRmsChanged(rmsdB: Float) = Unit
      override fun onBufferReceived(buffer: ByteArray?) = Unit
      override fun onEndOfSpeech() = Unit
      override fun onPartialResults(partialResults: Bundle?) = Unit
      override fun onEvent(eventType: Int, params: Bundle?) = Unit
    })
    go.invokeOnCancellation { ear.close() }

    recognizer.startListening(intent(language).apply {
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, ear)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, RATE)
      // one result for each stretch of speech, until the recording ends
      putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
      putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY)
      if (hints.isNotEmpty()) putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, ArrayList(hints))
    })

    thread(name = "Transcribe") {
      // closing its end is how the recognizer knows that was all; a pipe nobody reads any more is no trouble
      runCatching { ParcelFileDescriptor.AutoCloseOutputStream(mouth).use { Sound(context, uri).pour(it) } }
    }
  }
}
