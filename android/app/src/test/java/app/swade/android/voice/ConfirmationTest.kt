package app.swade.android.voice

import app.swade.android.net.PendingAction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ConfirmationTest {
    @Test fun `only clear whole-utterance answers count`() {
        listOf("yes", "Yes.", "yes please", "Hey SwaDe, yes", "confirm", "go ahead", "Yes, go ahead!").forEach {
            assertEquals(it, SpokenAnswer.YES, SpokenConfirmation.parse(it))
        }
        listOf("no", "No thanks", "don't", "stop", "not now", "nope", "wait").forEach {
            assertEquals(it, SpokenAnswer.NO, SpokenConfirmation.parse(it))
        }
        listOf("", "maybe", "yes no", "yes but wait", "I guess", "sure", "okay", "yeah", "what", "yes book the other one").forEach {
            assertEquals(it, SpokenAnswer.UNCLEAR, SpokenConfirmation.parse(it))
        }
    }

    @Test fun `wake phrase variants are stripped`() {
        assertEquals("book a plumber", SpokenConfirmation.stripWakePhrase("Hey Swade, book a plumber"))
        assertEquals("help", SpokenConfirmation.stripWakePhrase("ok sway day help"))
        assertEquals("hey there", SpokenConfirmation.stripWakePhrase("hey there"))
    }

    private val high = PendingAction(kind = "approval", id = "a", risk = "high", summary = "s", confirmToken = "t".repeat(20), spokenConfirmAllowed = false)
    private val medium = high.copy(risk = "medium", spokenConfirmAllowed = true)
    private val lying = high.copy(spokenConfirmAllowed = true) // server flag can't upgrade a high-risk action
    private val booking = PendingAction(kind = "cancel_booking", bookingId = "b", summary = "s", confirmToken = "t".repeat(20), spokenConfirmAllowed = true)

    @Test fun `policy mirrors the server rules`() {
        assertFalse(ConfirmationPolicy.canConfirm(high, ConfirmVia.VOICE, acknowledged = true))
        assertFalse(ConfirmationPolicy.canConfirm(high, ConfirmVia.TAP, acknowledged = false))
        assertTrue(ConfirmationPolicy.canConfirm(high, ConfirmVia.TAP, acknowledged = true))
        assertTrue(ConfirmationPolicy.canConfirm(medium, ConfirmVia.VOICE, acknowledged = false))
        assertTrue(ConfirmationPolicy.canConfirm(medium, ConfirmVia.TAP, acknowledged = false))
        assertFalse(ConfirmationPolicy.voiceAllowed(lying))
        assertFalse(ConfirmationPolicy.voiceAllowed(booking))
        assertTrue(ConfirmationPolicy.needsAcknowledgement(booking))
        assertTrue(ConfirmationPolicy.declineCallsServer(high))
        assertFalse(ConfirmationPolicy.declineCallsServer(booking))
    }
}
