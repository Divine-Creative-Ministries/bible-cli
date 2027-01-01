package org.biblecli.readpage

import android.content.Context
import android.graphics.Rect
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine

class CantRead(cause: Throwable) : CodedException("ERR_READ", "The page couldn't be read.", cause)

/** Words off a picture, on the phone only: ML Kit's text recognizer, which ships inside the app. */
class ReadPageModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ReadPage")

    // it has no way to be told which names to expect
    AsyncFunction("read") Coroutine { uri: String, _: List<String> ->
      val image = try {
        InputImage.fromFilePath(context, Uri.parse(uri))
      } catch (e: Exception) {
        throw CantRead(e)
      }
      // boxes come back the right way up, but the picture's own size is from before it was turned
      val onItsSide = image.rotationDegrees % 180 != 0
      val width = (if (onItsSide) image.height else image.width).toDouble()
      val height = (if (onItsSide) image.width else image.height).toDouble()
      fun piece(text: String, box: Rect) = mapOf("text" to text, "x" to box.left / width, "y" to box.top / height, "w" to box.width() / width, "h" to box.height() / height)
      val lines = recognize(image).textBlocks.flatMap { it.lines }.mapNotNull { line -> line.boundingBox?.let { piece(line.text, it) } }
      mapOf("lines" to lines, "paragraphs" to null)
    }
  }

  private suspend fun recognize(image: InputImage): Text = suspendCancellableCoroutine { go ->
    val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    recognizer.process(image)
      .addOnSuccessListener { if (go.isActive) go.resume(it) }
      .addOnFailureListener { if (go.isActive) go.resumeWithException(CantRead(it)) }
      .addOnCompleteListener { recognizer.close() }
  }
}
