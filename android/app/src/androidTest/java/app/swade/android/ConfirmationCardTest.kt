package app.swade.android

import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.swade.android.net.PendingAction
import app.swade.android.ui.SwadeTheme
import app.swade.android.ui.assistant.ConfirmationCard
import app.swade.android.ui.consent.ConsentScreen
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ConfirmationCardTest {
    @get:Rule val rule = createComposeRule()

    private val high = PendingAction(kind = "approval", id = "a", action = "confirm_paid_booking", risk = "high", summary = "Book Test Plumbing for ₹1,500", confirmToken = "t".repeat(20), spokenConfirmAllowed = false)
    private val medium = high.copy(risk = "medium", summary = "Send your request to 2 providers", spokenConfirmAllowed = true)

    @Test fun highRiskNeedsTheAcknowledgementBeforeConfirm() {
        val confirmed = mutableListOf<Boolean>()
        rule.setContent { SwadeTheme { ConfirmationCard(high, hint = null, busy = false, onConfirm = { confirmed += it }, onDecline = {}) } }
        rule.onNodeWithText("Book Test Plumbing for ₹1,500").assertExists()
        rule.onNodeWithText("This needs your confirmation on screen. A spoken yes isn't enough.").assertExists()
        rule.onNodeWithTag("confirm").assertIsNotEnabled()
        rule.onNodeWithTag("acknowledge").performClick()
        rule.onNodeWithTag("confirm").assertIsEnabled().performClick()
        assertEquals(listOf(true), confirmed)
    }

    @Test fun mediumRiskCanBeConfirmedDirectlyAndSaysVoiceIsAllowed() {
        var declined = false
        rule.setContent { SwadeTheme { ConfirmationCard(medium, hint = null, busy = false, onConfirm = {}, onDecline = { declined = true }) } }
        rule.onNodeWithTag("acknowledge").assertDoesNotExist()
        rule.onNodeWithText("Say \"yes\" or \"no\", or use the buttons.").assertExists()
        rule.onNodeWithTag("confirm").assertIsEnabled()
        rule.onNodeWithTag("decline").performClick()
        assertTrue(declined)
    }

    @Test fun busyDisablesBothButtons() {
        rule.setContent { SwadeTheme { ConfirmationCard(medium, hint = null, busy = true, onConfirm = {}, onDecline = {}) } }
        rule.onNodeWithTag("confirm").assertIsNotEnabled()
        rule.onNodeWithTag("decline").assertIsNotEnabled()
    }

    @Test fun consentScreenExplainsPrivacyAndAccepts() {
        var accepted = false
        rule.setContent { SwadeTheme { ConsentScreen(onAccept = { accepted = true }) } }
        rule.onNodeWithText("SwaDe never records or stores audio", substring = true).assertExists()
        rule.onNodeWithTag("consent-accept").performScrollTo().performClick()
        assertTrue(accepted)
    }
}
