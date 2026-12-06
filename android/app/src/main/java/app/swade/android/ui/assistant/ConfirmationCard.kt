package app.swade.android.ui.assistant

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Button
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.TaskAlt
import androidx.compose.material3.ButtonDefaults
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.IconBadge
import app.swade.android.ui.design.StatusChip
import app.swade.android.ui.design.Tone
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.swade.android.net.PendingAction
import app.swade.android.voice.ConfirmVia
import app.swade.android.voice.ConfirmationPolicy

private fun title(p: PendingAction) = when (p.kind) {
    "cancel_booking" -> "Cancel this booking?"
    "accept_time" -> "Accept the new time?"
    else -> "Approve this?"
}

private fun confirmLabel(p: PendingAction) = when (p.kind) {
    "cancel_booking" -> "Cancel booking"
    "accept_time" -> "Accept new time"
    else -> "Approve"
}

private fun declineLabel(p: PendingAction) = when (p.kind) {
    "approval" -> "Decline"
    else -> "Not now"
}

/**
 * Shows exactly what will happen (the server's summary, verbatim) and
 * enforces the confirmation rules: a high-risk action needs the
 * "I understand" box ticked before Confirm is enabled.
 */
@Composable
fun ConfirmationCard(
    pending: PendingAction,
    hint: String?,
    busy: Boolean,
    onConfirm: (acknowledged: Boolean) -> Unit,
    onDecline: () -> Unit,
) {
    // Reset the tick whenever a different action is shown.
    var acknowledged by rememberSaveable(pending.confirmToken) { mutableStateOf(false) }
    val needsAck = ConfirmationPolicy.needsAcknowledgement(pending)
    val high = ConfirmationPolicy.isHighRisk(pending)
    GlassCard(Modifier.fillMaxWidth().testTag("confirmation"), strong = true) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconBadge(if (high) Icons.Rounded.Shield else Icons.Rounded.TaskAlt, brush = if (high) Brand.Sunrise else Brand.Signature, size = 40.dp)
                Column(Modifier.padding(start = 12.dp)) {
                    Text(title(pending), style = MaterialTheme.typography.titleLarge)
                    StatusChip(if (high) "Needs a tap on screen" else "You can say yes or no", if (high) Tone.Warning else Tone.Brand)
                }
            }
            Text(pending.summary, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.testTag("confirmation-summary"))
            Text(
                if (ConfirmationPolicy.voiceAllowed(pending)) "Say \"yes\" or \"no\", or use the buttons."
                else "This needs your confirmation on screen. A spoken yes isn't enough.",
                style = MaterialTheme.typography.bodySmall,
            )
            if (needsAck) {
                Row(
                    Modifier.fillMaxWidth()
                        .toggleable(value = acknowledged, role = Role.Checkbox, enabled = !busy, onValueChange = { acknowledged = it })
                        .testTag("acknowledge"),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = acknowledged, onCheckedChange = null)
                    Text("I understand what this does", style = MaterialTheme.typography.bodyMedium)
                }
            }
            hint?.let {
                Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Button(
                    onClick = { onConfirm(acknowledged) },
                    enabled = !busy && ConfirmationPolicy.canConfirm(pending, ConfirmVia.TAP, acknowledged),
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                    modifier = Modifier.weight(1f).heightIn(min = 52.dp).testTag("confirm"),
                ) { Text(confirmLabel(pending), style = MaterialTheme.typography.labelLarge) }
                OutlinedButton(onClick = onDecline, enabled = !busy, shape = CircleShape, modifier = Modifier.weight(1f).heightIn(min = 52.dp).testTag("decline")) {
                    Text(declineLabel(pending), style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}
