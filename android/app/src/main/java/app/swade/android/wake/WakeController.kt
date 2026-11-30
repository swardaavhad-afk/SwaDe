package app.swade.android.wake

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow

/** What the wake word is actually doing (reported by the service, never assumed). */
sealed interface WakeStatus {
    data object Off : WakeStatus
    data object Starting : WakeStatus
    data object Listening : WakeStatus
    /** Temporarily released the microphone while SwaDe listens to you. */
    data object Paused : WakeStatus
    data class Unavailable(val reason: String) : WakeStatus
    data class Failed(val reason: String) : WakeStatus
}

/**
 * Starts/stops [WakeWordService] and relays its status and detections.
 * Only one component may use the microphone at a time, so the assistant
 * pauses the wake word while speech recognition runs and resumes it after.
 */
class WakeController(private val context: Context, val engine: WakeWordEngine) {
    private val _status = MutableStateFlow<WakeStatus>(WakeStatus.Off)
    val status: StateFlow<WakeStatus> = _status.asStateFlow()

    private val _detections = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    val detections: SharedFlow<Unit> = _detections.asSharedFlow()

    /**
     * Secret for the "Tap to talk" notification intent. MainActivity is exported (launcher),
     * so other apps could send it a TALK intent; only intents carrying this value start listening.
     */
    val talkNonce: String = java.util.UUID.randomUUID().toString()

    /** Set by MainActivity: detections while visible go straight to the assistant. */
    @Volatile var appVisible: Boolean = false

    fun availability(): WakeAvailability = engine.availability()

    /** Must be called while the app is in the foreground (Android requires it for microphone services). */
    fun start() {
        when (val a = engine.availability()) {
            is WakeAvailability.Unavailable -> _status.value = WakeStatus.Unavailable(a.reason)
            WakeAvailability.Ready -> {
                _status.value = WakeStatus.Starting
                runCatching { ContextCompat.startForegroundService(context, Intent(context, WakeWordService::class.java).setAction(WakeWordService.ACTION_START)) }
                    .onFailure { _status.value = WakeStatus.Failed("Android didn't allow the wake word to start. Open SwaDe and try again.") }
            }
        }
    }

    fun stop() {
        if (_status.value is WakeStatus.Off || _status.value is WakeStatus.Unavailable) {
            _status.value = WakeStatus.Off
            return
        }
        runCatching { context.startService(Intent(context, WakeWordService::class.java).setAction(WakeWordService.ACTION_STOP)) }
        _status.value = WakeStatus.Off
    }

    fun pauseForSpeech() {
        if (_status.value == WakeStatus.Listening) send(WakeWordService.ACTION_PAUSE)
    }

    fun resumeAfterSpeech() {
        if (_status.value == WakeStatus.Paused) send(WakeWordService.ACTION_RESUME)
    }

    private fun send(action: String) {
        runCatching { context.startService(Intent(context, WakeWordService::class.java).setAction(action)) }
    }

    internal fun report(s: WakeStatus) {
        _status.value = s
    }

    internal fun detected() {
        _detections.tryEmit(Unit)
    }
}
