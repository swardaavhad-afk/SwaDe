package app.swade.android.auth

import app.swade.android.net.ApiFailure
import app.swade.android.net.ApiJson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException

@Serializable
private data class TokenResponse(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("expires_in") val expiresIn: Long,
    @SerialName("expires_at") val expiresAt: Long? = null,
    val user: TokenUser,
)

@Serializable
private data class TokenUser(val id: String)

/** /signup reply: a session when email confirmation is off, otherwise just the user. */
@Serializable
private data class SignUpResponse(
    @SerialName("access_token") val accessToken: String? = null,
    @SerialName("refresh_token") val refreshToken: String? = null,
    @SerialName("expires_in") val expiresIn: Long? = null,
    @SerialName("expires_at") val expiresAt: Long? = null,
    val user: SignUpUser? = null,
    // Without confirmation, the reply is the user object itself.
    val id: String? = null,
    val identities: List<kotlinx.serialization.json.JsonElement>? = null,
)

@Serializable
private data class SignUpUser(val id: String, val identities: List<kotlinx.serialization.json.JsonElement>? = null)

/** Public sign-in settings (GET /auth/v1/settings): which methods the project has switched on. */
@Serializable
private data class AuthSettingsResponse(val external: Map<String, Boolean> = emptyMap())

data class AuthMethods(val phone: Boolean, val email: Boolean)

sealed interface SignUpResult {
    /** A 6-digit code was emailed; verify it to finish. */
    data object CodeSent : SignUpResult
    data class SignedIn(val session: Session) : SignUpResult
}

@Serializable
private data class GoTrueError(
    val error: String? = null,
    @SerialName("error_description") val description: String? = null,
    val msg: String? = null,
    @SerialName("error_code") val code: String? = null,
)

/**
 * Supabase Auth (GoTrue) over REST with the PUBLIC anon key, the same
 * credentials the website ships to browsers. The app never has the
 * service-role key; every database access is by the user's own token under RLS.
 */
class SupabaseAuth(
    private val http: OkHttpClient,
    private val supabaseUrl: String,
    private val anonKey: String,
    private val now: () -> Long = { System.currentTimeMillis() / 1000 },
    /** Tests only: allow a plain-HTTP mock server. */
    private val allowInsecure: Boolean = false,
) {
    private val jsonType = "application/json".toMediaType()

    val configured: Boolean get() = (supabaseUrl.startsWith("https://") || (allowInsecure && supabaseUrl.startsWith("http://"))) && anonKey.isNotBlank()

    suspend fun signIn(email: String, password: String): Session =
        token("password", """{"email":${quote(email)},"password":${quote(password)}}""")

    suspend fun refresh(refreshToken: String): Session =
        token("refresh_token", """{"refresh_token":${quote(refreshToken)}}""")

    /** Revokes the session server-side. Best effort: local sign-out happens regardless. */
    suspend fun signOut(accessToken: String) {
        if (!configured) return
        withContext(Dispatchers.IO) {
            runCatching {
                http.newCall(
                    Request.Builder().url("$supabaseUrl/auth/v1/logout")
                        .header("apikey", anonKey)
                        .header("Authorization", "Bearer $accessToken")
                        .post("{}".toRequestBody(jsonType))
                        .build(),
                ).execute().close()
            }
        }
    }

    /** Creates an account; Supabase emails a 6-digit code when email confirmation is on. */
    suspend fun signUp(email: String, password: String, fullName: String): SignUpResult {
        val body = """{"email":${quote(email)},"password":${quote(password)},"data":{"full_name":${quote(fullName)}}}"""
        val (code, text) = call("POST", "/auth/v1/signup", body)
        if (code !in 200..299) throw failure(code, text, Flow.SIGNUP)
        val r = ApiJson.decodeFromString(SignUpResponse.serializer(), text)
        if (r.accessToken != null && r.refreshToken != null && r.user != null) {
            return SignUpResult.SignedIn(Session(r.accessToken, r.refreshToken, r.expiresAt ?: (now() + (r.expiresIn ?: 3600)), r.user.id))
        }
        // Supabase answers an existing, confirmed email with a user that has no identities (and sends nothing).
        val identities = r.user?.identities ?: r.identities
        if (identities != null && identities.isEmpty()) {
            throw ApiFailure.Server(409, "EXISTS", "This email already has a SwaDe account. Sign in instead, or reset your password.")
        }
        return SignUpResult.CodeSent
    }

    /** Confirms the email with the code from the signup email and signs in. */
    suspend fun verifySignup(email: String, code: String): Session = verify("signup", email, code)

    suspend fun resendSignupCode(email: String) {
        val (code, text) = call("POST", "/auth/v1/resend", """{"type":"signup","email":${quote(email)}}""")
        if (code !in 200..299) throw failure(code, text, Flow.EMAIL)
    }

    /** Emails a password-reset code. Supabase doesn't reveal whether the email has an account. */
    suspend fun sendResetCode(email: String) {
        val (code, text) = call("POST", "/auth/v1/recover", """{"email":${quote(email)}}""")
        if (code !in 200..299) throw failure(code, text, Flow.EMAIL)
    }

    /** Verifies the reset code (signs in), then sets the new password. */
    suspend fun resetPassword(email: String, code: String, newPassword: String): Session {
        val s = verify("recovery", email, code)
        val (status, text) = call("PUT", "/auth/v1/user", """{"password":${quote(newPassword)}}""", s.accessToken)
        if (status !in 200..299) throw failure(status, text, Flow.PASSWORD)
        return s
    }

    /** Which sign-in methods are switched on in the Supabase project (public endpoint). */
    suspend fun methods(): AuthMethods {
        val (code, text) = call("GET", "/auth/v1/settings", null)
        if (code !in 200..299) return AuthMethods(phone = false, email = true)
        val r = runCatching { ApiJson.decodeFromString(AuthSettingsResponse.serializer(), text) }.getOrNull()
        return AuthMethods(phone = r?.external?.get("phone") == true, email = r?.external?.get("email") != false)
    }

    /** Texts a 6-digit code. Creates the account on first verification (one account per number). */
    suspend fun sendPhoneCode(phone: String) {
        val (code, text) = call("POST", "/auth/v1/otp", """{"phone":${quote(phone)},"create_user":true}""")
        if (code !in 200..299) throw failure(code, text, Flow.SMS)
    }

    suspend fun resendPhoneCode(phone: String) {
        val (code, text) = call("POST", "/auth/v1/resend", """{"type":"sms","phone":${quote(phone)}}""")
        if (code !in 200..299) throw failure(code, text, Flow.SMS)
    }

    suspend fun verifyPhone(phone: String, otp: String): Session = verifyWith("sms", "phone", phone, otp, null)

    /** Starts changing the signed-in user's number: a code is texted to the NEW number. */
    suspend fun changePhone(accessToken: String, phone: String) {
        val (code, text) = call("PUT", "/auth/v1/user", """{"phone":${quote(phone)}}""", accessToken)
        if (code !in 200..299) throw failure(code, text, Flow.SMS)
    }

    suspend fun verifyPhoneChange(accessToken: String, phone: String, otp: String): Session =
        verifyWith("phone_change", "phone", phone, otp, accessToken)

    private suspend fun verifyWith(type: String, field: String, value: String, otp: String, bearer: String?): Session {
        val (code, text) = call("POST", "/auth/v1/verify", """{"type":"$type","$field":${quote(value)},"token":${quote(otp)}}""", bearer)
        if (code !in 200..299) throw failure(code, text, Flow.VERIFY)
        val t = ApiJson.decodeFromString(TokenResponse.serializer(), text)
        return Session(t.accessToken, t.refreshToken, t.expiresAt ?: (now() + t.expiresIn), t.user.id)
    }

    private suspend fun verify(type: String, email: String, otp: String): Session {
        val (code, text) = call("POST", "/auth/v1/verify", """{"type":"$type","email":${quote(email)},"token":${quote(otp)}}""")
        if (code !in 200..299) throw failure(code, text, Flow.VERIFY)
        val t = ApiJson.decodeFromString(TokenResponse.serializer(), text)
        return Session(t.accessToken, t.refreshToken, t.expiresAt ?: (now() + t.expiresIn), t.user.id)
    }

    private enum class Flow { SIGNUP, VERIFY, EMAIL, PASSWORD, SMS }

    private fun failure(code: Int, text: String, flow: Flow): ApiFailure {
        val err = runCatching { ApiJson.decodeFromString(GoTrueError.serializer(), text) }.getOrNull()
        val raw = (err?.msg ?: err?.description ?: err?.error).orEmpty().lowercase()
        val message = when {
            err?.code == "phone_provider_disabled" || raw.contains("unsupported phone provider") || raw.contains("phone signups are disabled") ->
                "Sign-in by mobile number isn't switched on yet. Please use email for now."
            err?.code == "phone_exists" || raw.contains("phone number already") || raw.contains("already been registered") && flow == Flow.SMS ->
                "This number is already linked to another SwaDe account."
            err?.code == "sms_send_failed" || raw.contains("error sending") && flow == Flow.SMS ->
                "Couldn't send the SMS. Check the number, or try again in a few minutes."
            err?.code == "over_sms_send_rate_limit" -> "Too many codes requested. Please wait a few minutes and try again."
            err?.code == "validation_failed" && flow == Flow.SMS || raw.contains("invalid phone") -> "Enter a valid 10-digit mobile number."
            code == 429 || err?.code == "over_email_send_rate_limit" -> "Too many attempts. Please wait a minute and try again."
            err?.code == "weak_password" || raw.contains("password should") -> "Choose a stronger password: at least 8 characters with letters and numbers."
            err?.code == "user_already_exists" || raw.contains("already registered") -> "This email already has a SwaDe account. Sign in instead."
            err?.code == "otp_expired" || raw.contains("expired") || raw.contains("invalid") && flow == Flow.VERIFY -> "That code is wrong or has expired. Check the latest message or send a new code."
            err?.code == "email_address_invalid" || raw.contains("invalid email") -> "Enter a valid email address."
            raw.contains("sending") && raw.contains("email") -> "SwaDe couldn't send the email right now. Please try again later."
            flow == Flow.PASSWORD && err?.code == "same_password" -> "Choose a password different from your old one."
            else -> "That didn't work. Please try again."
        }
        return ApiFailure.Server(code, if (code == 429) "RATE_LIMITED" else "AUTH", message)
    }

    /** One GoTrue request. Returns status and body; network errors become [ApiFailure.Network]. */
    private suspend fun call(method: String, path: String, body: String?, bearer: String? = null): Pair<Int, String> {
        if (!configured) throw ApiFailure.NotConfigured("This build isn't connected to SwaDe yet (Supabase settings missing).")
        return withContext(Dispatchers.IO) {
            val b = Request.Builder().url("$supabaseUrl$path").header("apikey", anonKey).method(method, body?.toRequestBody(jsonType))
            if (bearer != null) b.header("Authorization", "Bearer $bearer")
            val res = try {
                http.newCall(b.build()).execute()
            } catch (e: IOException) {
                throw ApiFailure.Network()
            }
            res.use { it.code to (it.body?.string().orEmpty()) }
        }
    }

    private suspend fun token(grant: String, body: String): Session {
        if (!configured) throw ApiFailure.NotConfigured("This build isn't connected to SwaDe yet (Supabase settings missing).")
        return withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url("$supabaseUrl/auth/v1/token?grant_type=$grant")
                .header("apikey", anonKey)
                .post(body.toRequestBody(jsonType))
                .build()
            val res = try {
                http.newCall(req).execute()
            } catch (e: IOException) {
                throw ApiFailure.Network()
            }
            res.use {
                val text = it.body?.string().orEmpty()
                if (!it.isSuccessful) {
                    val err = runCatching { ApiJson.decodeFromString(GoTrueError.serializer(), text) }.getOrNull()
                    val message = when {
                        grant == "refresh_token" -> "Your session ended. Please sign in again."
                        err?.code == "email_not_confirmed" -> "Confirm your email first (check your inbox), then sign in."
                        it.code == 400 || it.code == 401 -> "That email and password don't match."
                        it.code == 429 -> "Too many attempts. Please wait a minute and try again."
                        else -> "Sign-in isn't working right now. Please try again."
                    }
                    if (grant == "refresh_token" && it.code in 400..499) throw ApiFailure.Unauthenticated(message)
                    throw ApiFailure.Server(it.code, if (it.code == 429) "RATE_LIMITED" else "AUTH", message)
                }
                val t = ApiJson.decodeFromString(TokenResponse.serializer(), text)
                Session(t.accessToken, t.refreshToken, t.expiresAt ?: (now() + t.expiresIn), t.user.id)
            }
        }
    }

    private fun quote(s: String) = kotlinx.serialization.json.JsonPrimitive(s).toString()
}
