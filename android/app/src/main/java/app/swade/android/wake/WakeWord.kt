package app.swade.android.wake

import android.content.Context
import ai.picovoice.porcupine.PorcupineActivationException
import ai.picovoice.porcupine.PorcupineActivationLimitException
import ai.picovoice.porcupine.PorcupineActivationRefusedException
import ai.picovoice.porcupine.PorcupineActivationThrottledException
import ai.picovoice.porcupine.PorcupineException
import ai.picovoice.porcupine.PorcupineInvalidArgumentException
import ai.picovoice.porcupine.PorcupineManager

/** Why the wake word can or can't run. Shown to the user as-is; never pretends to be listening. */
sealed interface WakeAvailability {
    data object Ready : WakeAvailability
    data class Unavailable(val reason: String) : WakeAvailability
}

/** An on-device wake-word detector. Audio is processed in memory on the device and discarded. */
interface WakeWordEngine {
    fun availability(): WakeAvailability
    /** Starts listening; throws [WakeWordError] with a user-facing message on failure. */
    fun start(onDetected: () -> Unit, onError: (String) -> Unit)
    fun stop()
}

class WakeWordError(message: String) : Exception(message)

/**
 * Picovoice Porcupine (on-device). Requires a Picovoice AccessKey and the
 * custom "Hey SwaDe" keyword file trained in the Picovoice Console
 * (app/src/main/assets/hey_swade_android.ppn). Without them it reports
 * itself unavailable and push-to-talk keeps working.
 */
class PorcupineWakeWordEngine(
    private val context: Context,
    private val accessKey: String,
    private val keywordAsset: String = KEYWORD_ASSET,
    private val sensitivity: Float = 0.6f,
) : WakeWordEngine {
    private var manager: PorcupineManager? = null

    override fun availability(): WakeAvailability = when {
        accessKey.isBlank() -> WakeAvailability.Unavailable("The wake word isn't set up in this build (no Picovoice AccessKey). Use the mic button instead.")
        !hasKeywordFile() -> WakeAvailability.Unavailable("The \"Hey SwaDe\" wake-word model isn't included in this build. Use the mic button instead.")
        else -> WakeAvailability.Ready
    }

    private fun hasKeywordFile(): Boolean = runCatching { context.assets.list("")?.contains(keywordAsset) == true }.getOrDefault(false)

    override fun start(onDetected: () -> Unit, onError: (String) -> Unit) {
        (availability() as? WakeAvailability.Unavailable)?.let { throw WakeWordError(it.reason) }
        if (manager != null) return
        try {
            val m = PorcupineManager.Builder()
                .setAccessKey(accessKey)
                .setKeywordPath(keywordAsset)
                .setSensitivity(sensitivity)
                .setErrorCallback { e -> onError(messageFor(e)) }
                .build(context.applicationContext) { _ -> onDetected() }
            m.start()
            manager = m
        } catch (e: PorcupineException) {
            stop()
            throw WakeWordError(messageFor(e))
        }
    }

    override fun stop() {
        manager?.let { m ->
            runCatching { m.stop() }
            runCatching { m.delete() }
        }
        manager = null
    }

    private fun messageFor(e: PorcupineException): String = when (e) {
        is PorcupineActivationLimitException -> "The wake word's Picovoice account has reached its device limit."
        is PorcupineActivationThrottledException -> "The wake word couldn't start (activation throttled). Try again later."
        is PorcupineActivationRefusedException, is PorcupineActivationException -> "The wake word couldn't be activated (check the Picovoice AccessKey)."
        is PorcupineInvalidArgumentException -> "The wake-word model doesn't match this app version."
        else -> "The wake word stopped working: the microphone may be in use by another app."
    }

    companion object {
        const val KEYWORD_ASSET = "hey_swade_android.ppn"
    }
}
