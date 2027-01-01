package org.biblecli.transcribe

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.io.OutputStream
import java.nio.ByteOrder

/** What a recognizer is given: one channel of 16-bit samples, 16,000 a second. */
const val RATE = 16_000

/** About an eighth of a second at a time, and a rest after each, or a recognizer falls behind and drops words. */
private const val CHUNK = 4_096
private const val REST_MS = 15L

/** Opens a recording and pours it out as plain samples. Runs until the end, or until whoever is listening hangs up. */
class Sound(private val context: Context, private val uri: Uri) {
  fun pour(out: OutputStream) {
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    try {
      extractor.setDataSource(context, uri, null)
      val track = (0 until extractor.trackCount).first { extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)!!.startsWith("audio/") }
      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
      codec.configure(format, null, null, 0)
      codec.start()
      decode(extractor, codec, Slower(format.getInteger(MediaFormat.KEY_SAMPLE_RATE), format.getInteger(MediaFormat.KEY_CHANNEL_COUNT), out))
    } finally {
      codec?.release()
      extractor.release()
    }
  }

  private fun decode(extractor: MediaExtractor, codec: MediaCodec, to: Slower) {
    val info = MediaCodec.BufferInfo()
    var allIn = false
    while (true) {
      if (!allIn) {
        val i = codec.dequeueInputBuffer(10_000)
        if (i >= 0) {
          val size = extractor.readSampleData(codec.getInputBuffer(i)!!, 0)
          allIn = size < 0
          codec.queueInputBuffer(i, 0, maxOf(size, 0), maxOf(extractor.sampleTime, 0), if (allIn) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
          if (!allIn) extractor.advance()
        }
      }
      val o = codec.dequeueOutputBuffer(info, 10_000)
      if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
        val real = codec.outputFormat
        // the decoder knows better than the file what comes out of it
        to.rate = real.getInteger(MediaFormat.KEY_SAMPLE_RATE)
        to.channels = real.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        check(!real.containsKey(MediaFormat.KEY_PCM_ENCODING) || real.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_16BIT)
      } else if (o >= 0) {
        val samples = codec.getOutputBuffer(o)!!.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        samples.limit(info.size / 2)
        val some = ShortArray(samples.remaining())
        samples.get(some)
        codec.releaseOutputBuffer(o, false)
        to.write(some)
        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return to.finish()
      }
    }
  }
}

/** Mixes to one channel and slows down to [RATE], a straight line between the samples it has. */
class Slower(var rate: Int, var channels: Int, private val out: OutputStream) {
  private var last = 0f
  /** where the next sample falls, counted in samples of what's coming in, from the last one that did */
  private var at = 1.0
  private val chunk = ByteArray(CHUNK)
  private var filled = 0

  fun write(samples: ShortArray) {
    val step = rate.toDouble() / RATE
    for (i in 0 until samples.size / channels) {
      var sum = 0f
      for (ch in 0 until channels) sum += samples[i * channels + ch]
      val here = sum / channels
      while (at <= 1.0) {
        put((last + (here - last) * at.toFloat()).toInt())
        at += step
      }
      at -= 1.0
      last = here
    }
  }

  private fun put(sample: Int) {
    chunk[filled++] = sample.toByte()
    chunk[filled++] = (sample shr 8).toByte()
    if (filled == CHUNK) flush()
  }

  private fun flush() {
    out.write(chunk, 0, filled)
    filled = 0
    Thread.sleep(REST_MS)
  }

  fun finish() {
    if (filled > 0) flush()
  }
}
