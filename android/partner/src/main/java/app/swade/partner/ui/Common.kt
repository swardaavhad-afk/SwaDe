package app.swade.partner.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import app.swade.android.net.ApiFailure
import app.swade.android.ui.design.GlassButton
import app.swade.android.ui.design.GlassCard

fun Modifier.clickableRole(onClick: () -> Unit): Modifier = clickable(role = Role.Button, onClick = onClick)

fun messageOf(e: Throwable): String = when (e) {
    is ApiFailure.Network -> "No internet connection. Check it and try again."
    is ApiFailure -> e.message ?: "That didn't work. Please try again."
    else -> "That didn't work. Please try again."
}

@Composable
fun Loading() {
    Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
}

@Composable
fun LoadFailed(message: String, retry: () -> Unit) {
    GlassCard(Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(message, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyLarge)
            GlassButton("Try again", retry)
        }
    }
}
