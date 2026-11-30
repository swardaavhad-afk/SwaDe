package app.swade.android.voice

import app.swade.android.net.PendingAction

/** A spoken reply to "Shall I go ahead?". */
enum class SpokenAnswer { YES, NO, UNCLEAR }

/**
 * Strict, whole-utterance yes/no (mirrors src/domain/voice/voice.ts). Anything
 * hedged or mixed ("yes but wait", "maybe", "I think so") is UNCLEAR: SwaDe
 * never infers consent from unclear speech.
 */
object SpokenConfirmation {
    private val WAKE = Regex("^\\s*(hey|hi|ok|okay)[\\s,]+(swade|swa de|swaday|sway day|swayed|suede|swede|swadey)\\b[\\s,.!?]*", RegexOption.IGNORE_CASE)
    private val YES = setOf(
        "yes", "yes please", "yes confirm", "confirm", "yes go ahead", "go ahead", "yes do it", "do it",
        "yeah confirm", "yes send it", "send it", "yes book it", "book it",
    )
    private val NO = setOf("no", "no thanks", "no thank you", "don't", "do not", "cancel", "stop", "not now", "no don't", "nope", "wait")

    fun stripWakePhrase(text: String): String = text.replace(WAKE, "").trim()

    fun normalise(s: String): String = s.lowercase()
        .replace('’', '\'')
        .replace(Regex("[^a-z0-9' ]+"), " ")
        .replace(Regex("\\s+"), " ")
        .trim()

    fun parse(raw: String): SpokenAnswer {
        val n = normalise(stripWakePhrase(raw)).removePrefix("swade ").trim()
        return when (n) {
            in YES -> SpokenAnswer.YES
            in NO -> SpokenAnswer.NO
            else -> SpokenAnswer.UNCLEAR
        }
    }
}

/** How the user confirmed. */
enum class ConfirmVia { TAP, VOICE }

/**
 * Client-side mirror of the server's rules (the server enforces them too):
 *  - high-risk approvals and booking changes need an on-screen tap plus the
 *    "I understand" acknowledgement; a spoken yes is never enough;
 *  - medium/low-risk approvals may be confirmed with an explicit spoken yes.
 */
object ConfirmationPolicy {
    fun isHighRisk(p: PendingAction): Boolean = p.kind != "approval" || p.risk == "high"

    fun needsAcknowledgement(p: PendingAction): Boolean = isHighRisk(p)

    fun voiceAllowed(p: PendingAction): Boolean = p.spokenConfirmAllowed && !isHighRisk(p)

    fun canConfirm(p: PendingAction, via: ConfirmVia, acknowledged: Boolean): Boolean = when (via) {
        ConfirmVia.VOICE -> voiceAllowed(p)
        ConfirmVia.TAP -> !needsAcknowledgement(p) || acknowledged
    }

    /** Declining an approval is always safe (nothing happens). Booking actions are just dismissed. */
    fun declineCallsServer(p: PendingAction): Boolean = p.kind == "approval"
}
