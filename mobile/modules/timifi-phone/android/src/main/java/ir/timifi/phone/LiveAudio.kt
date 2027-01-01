package ir.timifi.phone

import android.annotation.SuppressLint
import android.media.*
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.util.Base64
import java.util.concurrent.LinkedBlockingQueue

// PCM never touches disk. Recording and blocking writes run off the React thread.
internal class LiveAudio(private val signal: (String) -> Unit) {
  private val queue = LinkedBlockingQueue<ByteArray>(200)
  @Volatile private var active = false
  @Volatile private var muted = false
  @Volatile private var generation = 0
  private var input: AudioRecord? = null
  private var output: AudioTrack? = null
  private var echo: AcousticEchoCanceler? = null
  private var noise: NoiseSuppressor? = null
  private var writer: Thread? = null

  @SuppressLint("MissingPermission")
  fun start() {
    try {
      val rate = 24000
      val format = AudioFormat.ENCODING_PCM_16BIT
      val mono = AudioFormat.CHANNEL_IN_MONO
      val speaker = AudioFormat.CHANNEL_OUT_MONO
      val mic = AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, rate, mono, format,
        maxOf(9600, AudioRecord.getMinBufferSize(rate, mono, format) * 2))
      input = mic
      val track = AudioTrack.Builder()
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
        .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setEncoding(format).setChannelMask(speaker).build())
        .setBufferSizeInBytes(maxOf(4800, AudioTrack.getMinBufferSize(rate, speaker, format))).build()
      output = track
      runCatching { echo = AcousticEchoCanceler.create(mic.audioSessionId); echo?.enabled = true }
      runCatching { noise = NoiseSuppressor.create(mic.audioSessionId); noise?.enabled = true }
      mic.startRecording()
      check(mic.recordingState == AudioRecord.RECORDSTATE_RECORDING)
      track.play()
      active = true
      writer = Thread {
        runCatching {
          while (active) {
            val data = queue.take()
            val serial = generation
            var offset = 0
            while (active && offset < data.size && serial == generation) {
              val n = track.write(data, offset, minOf(1920, data.size - offset))
              check(n > 0)
              offset += n
            }
          }
        }.onFailure { if (active) signal("") }
      }.also { it.start() }
      Thread {
        val data = ByteArray(1920)
        runCatching {
          while (active) {
            val n = mic.read(data, 0, data.size)
            check(n > 0)
            if (active && !muted) signal(Base64.encodeToString(data, 0, n, Base64.NO_WRAP))
          }
        }.onFailure { if (active) signal("") }
      }.start()
    } catch (error: Exception) {
      stop()
      throw error
    }
  }

  fun play(chunk: String) {
    if (active && !queue.offer(Base64.decode(chunk, Base64.DEFAULT))) signal("")
  }
  fun mute(value: Boolean) { muted = value }
  fun interrupt() {
    generation++
    queue.clear()
    runCatching { output?.pause(); output?.flush(); output?.play() }
  }
  fun stop() {
    active = false
    writer?.interrupt()
    queue.clear()
    runCatching { input?.stop() }
    runCatching { echo?.release() }
    runCatching { noise?.release() }
    runCatching { input?.release() }
    runCatching { output?.pause(); output?.flush() }
    runCatching { output?.release() }
  }
}
