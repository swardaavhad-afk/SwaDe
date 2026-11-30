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
