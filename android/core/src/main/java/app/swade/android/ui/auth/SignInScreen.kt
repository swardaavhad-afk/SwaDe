package app.swade.android.ui.auth

import android.content.Intent
import androidx.activity.compose.BackHandler
import android.net.Uri
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Email
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.swade.android.CoreGraph
import app.swade.android.auth.PhoneNumber
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.foundation.layout.size
import app.swade.android.net.ApiFailure
import app.swade.android.ui.design.AuroraBackground
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.GlassTextField
import app.swade.android.ui.design.GradientButton
import app.swade.android.ui.design.HeroIllustration
import app.swade.android.ui.design.LocalGlass
import app.swade.android.ui.design.Wordmark
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** How the shared account screens present themselves in each app. */
data class AuthBranding(val partner: Boolean, val headline: String, val body: String, val newHint: String) {
    companion object {
        val Customer = AuthBranding(
            partner = false,
            headline = "Everyday things,\ndone for you.",
            body = "Tell SwaDe what you need, by voice or text. It finds local providers, gets quotes and books, and nothing happens without your OK.",
            newHint = "New here? Enter your number and we'll create your account after you verify it.",
        )
        val Partner = AuthBranding(
            partner = true,
            headline = "Your Skills.\nYour Business.\nYour Growth.",
            body = "Get job requests from customers near you, send quotes, manage bookings and grow your business with SwaDe Partner.",
            newHint = "New to SwaDe Partner? Verify your number and set up your business in a few minutes.",
        )
    }
}

val LocalAuthBranding = staticCompositionLocalOf { AuthBranding.Customer }

/** Where the user is in the account flow. Saved across rotation. */
private enum class Step { WELCOME, PHONE, PHONE_CODE, SIGN_IN, SIGN_UP, VERIFY, FORGOT, RESET }

private val EMAIL = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]{2,}$")

/**
 * Account flow, entirely in the app: welcome → sign in, or create an account and
 * confirm the email with the 6-digit code Supabase sends; password reset by code.
 * Uses the public anon key only; nothing privileged is on the phone.
 */
@Composable
fun SignInScreen(graph: CoreGraph, branding: AuthBranding = AuthBranding.Customer) {
    CompositionLocalProvider(LocalAuthBranding provides branding) { SignInFlow(graph) }
}

@Composable
private fun SignInFlow(graph: CoreGraph) {
    var step by rememberSaveable { mutableStateOf(Step.WELCOME) }
    var email by rememberSaveable { mutableStateOf("") }
    var phone by rememberSaveable { mutableStateOf("") }
    // Offer mobile sign-in only when it's switched on in Supabase (never a button that can't work).
    var phoneEnabled by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) { phoneEnabled = runCatching { graph.sessions.methods().phone }.getOrDefault(false) }
    // System back goes to the previous step (not out of the app).
    BackHandler(enabled = step != Step.WELCOME) {
        step = when (step) {
            Step.PHONE_CODE -> Step.PHONE
            Step.VERIFY -> Step.SIGN_UP
            Step.RESET -> Step.FORGOT
            Step.FORGOT -> Step.SIGN_IN
            else -> Step.WELCOME
        }
    }
    AuroraBackground {
        Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
            AnimatedContent(step, transitionSpec = { fadeIn() togetherWith fadeOut() }, label = "auth") { s ->
                when (s) {
                    Step.WELCOME -> Welcome(phoneEnabled, onPhone = { step = Step.PHONE }, onSignIn = { step = Step.SIGN_IN }, onSignUp = { step = Step.SIGN_UP })
                    Step.PHONE -> PhoneEntry(graph, phone, { phone = it }, onBack = { step = Step.WELCOME }, onSent = { step = Step.PHONE_CODE }, onEmail = { step = Step.SIGN_IN })
                    Step.PHONE_CODE -> PhoneCode(graph, phone, onBack = { step = Step.PHONE })
                    Step.SIGN_IN -> SignIn(graph, email, { email = it }, onBack = { step = Step.WELCOME }, onForgot = { step = Step.FORGOT }, onSignUp = { step = Step.SIGN_UP }, onNeedsCode = { step = Step.VERIFY })
                    Step.SIGN_UP -> SignUp(graph, email, { email = it }, onBack = { step = Step.WELCOME }, onCodeSent = { step = Step.VERIFY }, onSignIn = { step = Step.SIGN_IN })
                    Step.VERIFY -> Verify(graph, email, onBack = { step = Step.SIGN_UP })
                    Step.FORGOT -> Forgot(graph, email, { email = it }, onBack = { step = Step.SIGN_IN }, onSent = { step = Step.RESET })
                    Step.RESET -> Reset(graph, email, onBack = { step = Step.FORGOT })
                }
            }
        }
    }
}

@Composable
private fun Welcome(phoneEnabled: Boolean, onPhone: () -> Unit, onSignIn: () -> Unit, onSignUp: () -> Unit) {
    val brand = LocalAuthBranding.current
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
        Wordmark(partner = brand.partner)
        HeroIllustration(Modifier.padding(vertical = 8.dp), partner = brand.partner)
        Text(
            brand.headline,
            style = MaterialTheme.typography.headlineLarge,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Text(
            brand.body,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(4.dp))
        if (phoneEnabled) {
            GradientButton("Continue with mobile number", onPhone, Modifier.fillMaxWidth().testTag("go-phone"), icon = Icons.Rounded.PhoneAndroid)
            GlassPill("Use email instead", onSignIn, Modifier.fillMaxWidth().testTag("go-signin"))
            Text(
                brand.newHint,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            GradientButton("Create an account", onSignUp, Modifier.fillMaxWidth().testTag("go-signup"))
            GlassPill("I already have an account", onSignIn, Modifier.fillMaxWidth().testTag("go-signin"))
        }
    }
}

@Composable
private fun GlassPill(text: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val glass = LocalGlass.current
    Box(
        modifier.height(56.dp).clip(CircleShape).background(glass.fillStrong).border(1.dp, glass.stroke, CircleShape).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Text(text, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurface) }
}

@Composable
private fun AuthPage(title: String, subtitle: String, onBack: () -> Unit, content: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack, modifier = Modifier.semantics { contentDescription = "Back" }) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = null, tint = MaterialTheme.colorScheme.onBackground)
            }
            Spacer(Modifier.weight(1f))
            Wordmark(partner = LocalAuthBranding.current.partner)
        }
        Text(title, style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
        Text(subtitle, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        GlassCard(Modifier.fillMaxWidth(), strong = true) {
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) { content() }
        }
    }
}

@Composable
private fun ErrorText(error: String?) {
    if (error != null) {
        Text(
            error,
            color = MaterialTheme.colorScheme.error,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.testTag("auth-error").semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
}

@Composable
private fun PasswordField(value: String, onChange: (String) -> Unit, label: String, imeAction: ImeAction, onDone: () -> Unit = {}, tag: String = "password", supporting: String? = null) {
    var show by rememberSaveable { mutableStateOf(false) }
    GlassTextField(
        value = value,
        onValueChange = onChange,
        label = label,
        leading = Icons.Rounded.Lock,
        trailing = {
            IconButton(onClick = { show = !show }, modifier = Modifier.semantics { contentDescription = if (show) "Hide password" else "Show password" }) {
                Icon(if (show) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility, contentDescription = null)
            }
        },
        supporting = supporting,
        visualTransformation = if (show) VisualTransformation.None else PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = imeAction),
        keyboardActions = KeyboardActions(onDone = { onDone() }, onGo = { onDone() }),
        modifier = Modifier.testTag(tag),
    )
}

@Composable
private fun EmailField(value: String, onChange: (String) -> Unit) {
    GlassTextField(
        value = value,
        onValueChange = { v -> onChange(v.filterNot(Char::isWhitespace).take(254)) },
        label = "Email",
        leading = Icons.Rounded.Email,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
        modifier = Modifier.testTag("email"),
    )
}

private fun messageOf(e: Throwable): String = when (e) {
    is ApiFailure.Network -> "No internet connection. Check it and try again."
    is ApiFailure -> e.message ?: "That didn't work. Please try again."
    else -> "That didn't work. Please try again."
}

@Composable
private fun SignIn(graph: CoreGraph, email: String, setEmail: (String) -> Unit, onBack: () -> Unit, onForgot: () -> Unit, onSignUp: () -> Unit, onNeedsCode: () -> Unit) {
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun submit() {
        if (busy) return
        if (!EMAIL.matches(email) || password.isEmpty()) { error = "Enter your email and password."; return }
        busy = true; error = null
        scope.launch {
            try {
                graph.sessions.signIn(email, password)
            } catch (e: Throwable) {
                error = messageOf(e)
                // Account exists but the email isn't confirmed yet: offer the code screen.
                if (e is ApiFailure.Server && e.message?.contains("Confirm your email") == true) {
                    runCatching { graph.sessions.resendSignupCode(email) }
                    onNeedsCode()
                }
            } finally { busy = false }
        }
    }
    AuthPage("Welcome back", "Sign in to continue with SwaDe.", onBack) {
        EmailField(email, setEmail)
        PasswordField(password, { password = it }, "Password", ImeAction.Go, ::submit)
        ErrorText(error)
        GradientButton("Sign in", ::submit, Modifier.fillMaxWidth().testTag("sign-in"), loading = busy)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            TextButton(onClick = onForgot) { Text("Forgot password?") }
            TextButton(onClick = onSignUp) { Text("Create account") }
        }
    }
}

@Composable
private fun SignUp(graph: CoreGraph, email: String, setEmail: (String) -> Unit, onBack: () -> Unit, onCodeSent: () -> Unit, onSignIn: () -> Unit) {
    val context = LocalContext.current
    var name by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val strongEnough = password.length >= 8 && password.any { it.isDigit() } && password.any { it.isLetter() }
    fun submit() {
        if (busy) return
        error = when {
            name.isBlank() -> "Tell us your name."
            !EMAIL.matches(email) -> "Enter a valid email address."
            !strongEnough -> "Use at least 8 characters, with letters and numbers."
            else -> null
        }
        if (error != null) return
        busy = true
        scope.launch {
            try {
                if (graph.sessions.signUp(email, password, name)) onCodeSent()
            } catch (e: Throwable) { error = messageOf(e) } finally { busy = false }
        }
    }
    AuthPage("Create your account", "It takes a minute. We'll email you a code to confirm it's you.", onBack) {
        GlassTextField(name, { if (it.length <= 80) name = it }, "Your name", leading = Icons.Rounded.Person, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next), modifier = Modifier.testTag("name"))
        EmailField(email, setEmail)
        PasswordField(password, { password = it }, "Create a password", ImeAction.Go, ::submit, supporting = if (password.isEmpty() || strongEnough) "At least 8 characters, with letters and numbers" else "Add letters and numbers (8+ characters)")
        ErrorText(error)
        GradientButton("Create account", ::submit, Modifier.fillMaxWidth().testTag("sign-up"), loading = busy)
        Text(
            "By creating an account you agree to SwaDe's Terms and Privacy Policy.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Row {
            TextButton(onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(graph.api.webUrl("/terms")))) } }) { Text("Terms") }
            TextButton(onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(graph.api.webUrl("/privacy")))) } }) { Text("Privacy") }
            Spacer(Modifier.weight(1f))
            TextButton(onClick = onSignIn) { Text("Sign in") }
        }
    }
}

/** Six-box code entry backed by one text field (paste and autofill friendly). */
@Composable
private fun CodeField(code: String, onChange: (String) -> Unit, onComplete: () -> Unit) {
    val focus = remember { FocusRequester() }
    val glass = LocalGlass.current
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    BasicTextField(
        value = code,
        onValueChange = { v ->
            val digits = v.filter(Char::isDigit).take(6)
            onChange(digits)
            if (digits.length == 6) onComplete()
        },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
        textStyle = TextStyle(color = Color.Transparent),
        modifier = Modifier.fillMaxWidth().focusRequester(focus).testTag("code").semantics { contentDescription = "6-digit code" },
        decorationBox = {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                repeat(6) { i ->
                    val ch = code.getOrNull(i)
                    val active = i == code.length
                    Box(
                        Modifier
                            .weight(1f)
                            .height(58.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(glass.fillStrong)
                            .border(if (active) 2.dp else 1.dp, if (active) MaterialTheme.colorScheme.primary else glass.stroke, RoundedCornerShape(14.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(ch?.toString() ?: "", fontSize = 24.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface, textAlign = TextAlign.Center)
                    }
                }
            }
        },
    )
}

@Composable
private fun ResendRow(onResend: suspend () -> Unit, onError: (String?) -> Unit) {
    var wait by remember { mutableIntStateOf(30) }
    var info by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(wait) { if (wait > 0) { delay(1000); wait-- } }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(info ?: "Didn't get it?", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
        TextButton(enabled = wait == 0, onClick = {
            scope.launch {
                try { onResend(); info = "New code sent."; onError(null); wait = 30 } catch (e: Throwable) { onError(messageOf(e)) }
            }
        }) { Text(if (wait > 0) "Resend in ${wait}s" else "Resend code") }
    }
}

@Composable
private fun Verify(graph: CoreGraph, email: String, onBack: () -> Unit) {
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun submit() {
        if (busy || code.length != 6) return
        busy = true; error = null
        scope.launch {
            try { graph.sessions.verifySignup(email, code) } catch (e: Throwable) { error = messageOf(e); code = "" } finally { busy = false }
        }
    }
    AuthPage("Check your email", "Enter the 6-digit code we sent to $email.", onBack) {
        CodeField(code, { code = it }, ::submit)
        ErrorText(error)
        GradientButton("Verify and continue", ::submit, Modifier.fillMaxWidth().testTag("verify"), enabled = code.length == 6, loading = busy)
        ResendRow({ graph.sessions.resendSignupCode(email) }) { error = it }
        TextButton(onClick = onBack) { Text("Wrong email? Change it") }
    }
}

@Composable
private fun Forgot(graph: CoreGraph, email: String, setEmail: (String) -> Unit, onBack: () -> Unit, onSent: () -> Unit) {
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun submit() {
        if (busy) return
        if (!EMAIL.matches(email)) { error = "Enter a valid email address."; return }
        busy = true; error = null
        scope.launch { try { graph.sessions.sendResetCode(email); onSent() } catch (e: Throwable) { error = messageOf(e) } finally { busy = false } }
    }
    AuthPage("Reset your password", "We'll email you a 6-digit code to set a new password.", onBack) {
        EmailField(email, setEmail)
        ErrorText(error)
        GradientButton("Send code", ::submit, Modifier.fillMaxWidth().testTag("send-reset"), loading = busy)
    }
}

@Composable
private fun Reset(graph: CoreGraph, email: String, onBack: () -> Unit) {
    var code by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val strongEnough = password.length >= 8 && password.any { it.isDigit() } && password.any { it.isLetter() }
    fun submit() {
        if (busy) return
        error = when {
            code.length != 6 -> "Enter the 6-digit code from the email."
            !strongEnough -> "Use at least 8 characters, with letters and numbers."
            else -> null
        }
        if (error != null) return
        busy = true
        scope.launch { try { graph.sessions.resetPassword(email, code, password) } catch (e: Throwable) { error = messageOf(e) } finally { busy = false } }
    }
    AuthPage("Set a new password", "If $email has a SwaDe account, a code is on its way.", onBack) {
        CodeField(code, { code = it }, {})
        PasswordField(password, { password = it }, "New password", ImeAction.Go, ::submit, tag = "new-password")
        ErrorText(error)
        GradientButton("Save and sign in", ::submit, Modifier.fillMaxWidth().testTag("reset"), loading = busy)
        ResendRow({ graph.sessions.sendResetCode(email) }) { error = it }
    }
}

@Composable
private fun PhoneEntry(graph: CoreGraph, phone: String, setPhone: (String) -> Unit, onBack: () -> Unit, onSent: () -> Unit, onEmail: () -> Unit) {
    val glass = LocalGlass.current
    var raw by rememberSaveable { mutableStateOf(phone.removePrefix("+91")) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun submit() {
        if (busy) return
        val e164 = PhoneNumber.normalize(raw)
        if (e164 == null) { error = "Enter a valid 10-digit Indian mobile number."; return }
        busy = true; error = null
        scope.launch {
            try { graph.sessions.sendPhoneCode(e164); setPhone(e164); onSent() } catch (e: Throwable) { error = messageOf(e) } finally { busy = false }
        }
    }
    AuthPage("Your mobile number", "We'll text you a 6-digit code to sign in, or to create your account if you're new.", onBack) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.height(64.dp).clip(RoundedCornerShape(18.dp)).background(glass.fillStrong).border(1.dp, glass.stroke, RoundedCornerShape(18.dp)).padding(horizontal = 16.dp),
                contentAlignment = Alignment.Center,
            ) { Text("🇮🇳 +91", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface) }
            Spacer(Modifier.size(10.dp))
            GlassTextField(
                value = raw,
                onValueChange = { v -> raw = v.filter { it.isDigit() || it == ' ' }.take(12) },
                label = "Mobile number",
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Go),
                keyboardActions = KeyboardActions(onGo = { submit() }),
                modifier = Modifier.testTag("phone"),
            )
        }
        Text("SwaDe supports Indian mobile numbers for now.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        ErrorText(error)
        GradientButton("Send code", ::submit, Modifier.fillMaxWidth().testTag("send-otp"), loading = busy)
        Text("Standard SMS rates may apply.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        TextButton(onClick = onEmail) { Text("Use email instead") }
    }
}

@Composable
private fun PhoneCode(graph: CoreGraph, phone: String, onBack: () -> Unit) {
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun submit() {
        if (busy || code.length != 6) return
        busy = true; error = null
        scope.launch {
            try { graph.sessions.verifyPhone(phone, code) } catch (e: Throwable) { error = messageOf(e); code = "" } finally { busy = false }
        }
    }
    AuthPage("Enter the code", "We texted a 6-digit code to ${PhoneNumber.pretty(phone)}.", onBack) {
        CodeField(code, { code = it }, ::submit)
        ErrorText(error)
        GradientButton("Verify and continue", ::submit, Modifier.fillMaxWidth().testTag("verify-otp"), enabled = code.length == 6, loading = busy)
        ResendRow({ graph.sessions.resendPhoneCode(phone) }) { error = it }
        TextButton(onClick = onBack) { Text("Wrong number? Change it") }
    }
}
