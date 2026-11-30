package app.swade.android.settings

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** A speech language. Only [supported] ones can be selected; the others are shown as "coming later". */
data class VoiceLanguage(val tag: String, val label: String, val supported: Boolean)

val VOICE_LANGUAGES = listOf(
    VoiceLanguage("en-IN", "English (India)", supported = true),
    VoiceLanguage("hi-IN", "हिन्दी (Hindi)", supported = false),
    VoiceLanguage("mr-IN", "मराठी (Marathi)", supported = false),
)

fun resolveLanguage(tag: String?): String = VOICE_LANGUAGES.firstOrNull { it.tag == tag && it.supported }?.tag ?: "en-IN"

data class AppSettings(
    /** The user read the voice privacy notice and agreed. Nothing voice-related runs before this. */
    val voiceConsent: Boolean = false,
    /** Opt-in: listen for "Hey SwaDe" while the app is open or the notification is showing. */
    val wakeWordEnabled: Boolean = false,
    val voiceReplies: Boolean = true,
    val speechRate: Float = 1.0f,
    val language: String = "en-IN",
    /** Show the conversation on screen during this session (never saved to the device). */
    val showHistory: Boolean = true,
)

class SettingsStore(context: Context) {
    private val prefs = context.getSharedPreferences("swade_settings", Context.MODE_PRIVATE)
    private val _settings = MutableStateFlow(read())
    val settings: StateFlow<AppSettings> = _settings.asStateFlow()

    private fun read() = AppSettings(
        voiceConsent = prefs.getBoolean("voice_consent", false),
        wakeWordEnabled = prefs.getBoolean("wake_word", false),
        voiceReplies = prefs.getBoolean("voice_replies", true),
        speechRate = prefs.getFloat("speech_rate", 1.0f).coerceIn(0.5f, 2.0f),
        language = resolveLanguage(prefs.getString("language", "en-IN")),
        showHistory = prefs.getBoolean("show_history", true),
    )

    fun update(change: (AppSettings) -> AppSettings) {
        val next = change(_settings.value).let { it.copy(speechRate = it.speechRate.coerceIn(0.5f, 2.0f), language = resolveLanguage(it.language)) }
        prefs.edit()
            .putBoolean("voice_consent", next.voiceConsent)
            .putBoolean("wake_word", next.wakeWordEnabled && next.voiceConsent)
            .putBoolean("voice_replies", next.voiceReplies)
            .putFloat("speech_rate", next.speechRate)
            .putString("language", next.language)
            .putBoolean("show_history", next.showHistory)
            .apply()
        _settings.value = next.copy(wakeWordEnabled = next.wakeWordEnabled && next.voiceConsent)
    }

    /** Sign-out and "withdraw consent" reset voice settings to off. */
    fun resetVoice() = update { it.copy(voiceConsent = false, wakeWordEnabled = false) }
}
