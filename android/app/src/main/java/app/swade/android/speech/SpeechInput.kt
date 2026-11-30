package app.swade.android.speech

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import app.swade.android.voice.SpeechFailure

/** Maps SpeechRecognizer error codes to what the assistant tells the user. */
object SpeechErrors {
    fun failureOf(code: Int): SpeechFailure = when (code) {
        SpeechRecognizer.ERROR_NO_MATCH -> SpeechFailure.NO_MATCH
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> SpeechFailure.NO_SPEECH
        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER,
        SpeechRecognizer.ERROR_SERVER_DISCONNECTED -> SpeechFailure.NETWORK
        SpeechRecognizer.ERROR_AUDIO -> SpeechFailure.AUDIO
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY, SpeechRecognizer.ERROR_TOO_MANY_REQUESTS -> SpeechFailure.BUSY
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> SpeechFailure.PERMISSION
        SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> SpeechFailure.LANGUAGE
        else -> SpeechFailure.OTHER
    }
}

interface SpeechCallbacks {
    fun onReady()
    fun onPartial(text: String)
    fun onFinal(text: String)
    fun onError(failure: SpeechFailure)
    fun onLevel(rmsDb: Float) {}
}

/**
 * Android's SpeechRecognizer with partial results. Audio goes to the
 * device's recognition service only; SwaDe receives text, never audio, and
 * nothing is recorded. Must be used on the main thread.
 */
class SpeechInput(private val context: Context) {
    private var recognizer: SpeechRecognizer? = null
    private var active = false

    val available: Boolean get() = SpeechRecognizer.isRecognitionAvailable(context)

    fun start(locale: String, callbacks: SpeechCallbacks) {
        if (!available) {
            callbacks.onError(SpeechFailure.UNAVAILABLE)
            return
        }
        stop()
        val r = SpeechRecognizer.createSpeechRecognizer(context)
        recognizer = r
        active = true
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) = callbacks.onReady()
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) = callbacks.onLevel(rmsdB)
            override fun onBufferReceived(buffer: ByteArray?) {} // not kept
            override fun onEndOfSpeech() {}
            override fun onError(error: Int) {
                if (!active) return
                active = false
                callbacks.onError(SpeechErrors.failureOf(error))
            }
            override fun onResults(results: Bundle?) {
                if (!active) return
                active = false
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                if (text.isBlank()) callbacks.onError(SpeechFailure.NO_MATCH) else callbacks.onFinal(text)
            }
            override fun onPartialResults(partialResults: Bundle?) {
                val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                if (text.isNotBlank() && active) callbacks.onPartial(text)
            }
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
        }
        r.startListening(intent)
    }

    /** Stop and discard (no result is delivered). */
    fun stop() {
        active = false
        recognizer?.run {
            runCatching { cancel() }
            runCatching { destroy() }
        }
        recognizer = null
    }
}
