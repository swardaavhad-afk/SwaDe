package app.swade.android.speech

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale
import java.util.UUID

/**
 * Text-to-speech with stop/interrupt and a speaking-rate setting. If the
 * device has no TTS engine (or the language is missing), [available] is false
 * and replies are shown on screen only.
 */
class SpeechOutput(context: Context) {
    private val main = Handler(Looper.getMainLooper())
    private var ready = false
    private var onDone: (() -> Unit)? = null
    private var current: String? = null
    private var rate = 1.0f

    private val tts: TextToSpeech = TextToSpeech(context.applicationContext) { status ->
        ready = status == TextToSpeech.SUCCESS
        if (ready) setLocale("en-IN")
    }

    val available: Boolean get() = ready

    init {
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onDone(utteranceId: String?) = finished(utteranceId)
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) = finished(utteranceId)
            override fun onError(utteranceId: String?, errorCode: Int) = finished(utteranceId)
            override fun onStop(utteranceId: String?, interrupted: Boolean) = finished(utteranceId)
        })
    }

    private fun finished(id: String?) {
        main.post {
            if (id != null && id == current) {
                current = null
                val done = onDone
                onDone = null
                done?.invoke()
            }
        }
    }

    fun setLocale(tag: String) {
        if (!ready) return
        val r = tts.setLanguage(Locale.forLanguageTag(tag))
        if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(Locale.forLanguageTag("en-IN"))
    }

    fun setRate(value: Float) {
        rate = value.coerceIn(0.5f, 2.0f)
        tts.setSpeechRate(rate)
    }

    /** Speaks [text], interrupting anything already playing; [done] runs when finished or stopped. */
    fun speak(text: String, done: () -> Unit) {
        if (!ready) {
            main.post(done)
            return
        }
        val id = UUID.randomUUID().toString()
        current = id
        onDone = done
        tts.setSpeechRate(rate)
        val r = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id)
        if (r != TextToSpeech.SUCCESS) finished(id)
    }

    fun stop() {
        val id = current
        tts.stop()
        if (id != null) finished(id)
    }

    fun shutdown() {
        onDone = null
        current = null
        runCatching { tts.stop() }
        runCatching { tts.shutdown() }
    }
}
