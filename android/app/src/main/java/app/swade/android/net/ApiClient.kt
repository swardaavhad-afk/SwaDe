package app.swade.android.net

import app.swade.android.auth.SessionManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.UUID

/**
 * The SwaDe native API. Every call carries the user's own access token;
 * the server validates it and runs the existing services under RLS.
 * Transcripts are sent only as request bodies and never logged here.
 */
class ApiClient(
    private val http: OkHttpClient,
    private val baseUrl: String,
    private val sessions: SessionManager,
) {
    private val jsonType = "application/json".toMediaType()

    val configured: Boolean get() = baseUrl.startsWith("http")

    suspend fun me(): Me = get("/api/v1/me", Me.serializer())

    suspend fun tasks(): TaskList = get("/api/v1/tasks", TaskList.serializer())

    suspend fun task(id: String): TaskDetail = get("/api/v1/tasks/${segment(id)}", TaskDetail.serializer())

    suspend fun turn(body: TurnBody): VoiceReply =
        post("/api/v1/voice/turn", ApiJson.encodeToString(TurnBody.serializer(), body), VoiceReply.serializer())

    suspend fun decide(approvalId: String, body: DecideBody): ActionResult =
        post("/api/v1/approvals/${segment(approvalId)}/decide", ApiJson.encodeToString(DecideBody.serializer(), body), ActionResult.serializer())

    suspend fun cancelBooking(bookingId: String, body: CancelBookingBody): ActionResult =
        post("/api/v1/bookings/${segment(bookingId)}/cancel", ApiJson.encodeToString(CancelBookingBody.serializer(), body), ActionResult.serializer())

    suspend fun respondToProposal(bookingId: String, body: ProposalBody): ActionResult =
        post("/api/v1/bookings/${segment(bookingId)}/proposal", ApiJson.encodeToString(ProposalBody.serializer(), body), ActionResult.serializer())

    /** A web page for steps that need the full website (forms, photos). */
    fun webUrl(path: String): String = baseUrl.trimEnd('/') + "/" + path.trimStart('/')

    private suspend fun <T> get(path: String, s: KSerializer<T>): T = send(path, null, s)

    private suspend fun <T> post(path: String, json: String, s: KSerializer<T>): T = send(path, json, s)

    private suspend fun <T> send(path: String, json: String?, s: KSerializer<T>): T {
        if (!configured) throw ApiFailure.NotConfigured("This build has no SwaDe server address.")
        var token = sessions.accessToken()
        repeat(2) { attempt ->
            val res = withContext(Dispatchers.IO) {
                val b = Request.Builder()
                    .url(baseUrl.trimEnd('/') + path)
                    .header("Authorization", "Bearer $token")
                    .header("x-request-id", UUID.randomUUID().toString())
                    .header("Accept", "application/json")
                if (json != null) b.post(json.toRequestBody(jsonType))
                try {
                    http.newCall(b.build()).execute()
                } catch (e: IOException) {
                    throw ApiFailure.Network()
                }
            }
            res.use {
                val text = withContext(Dispatchers.IO) { it.body?.string() }
                if (it.isSuccessful) {
                    return runCatching { ApiJson.decodeFromString(s, text.orEmpty()) }
                                .getOrElse { _ -> throw ApiFailure.Server(res.code, "INTERNAL", "SwaDe sent an unexpected reply.") }
                }
                if (it.code == 401 && attempt == 0) {
                    token = sessions.refreshAfterRejection(token)
                    return@repeat
                }
                if (it.code == 401) sessions.drop()
                throw ApiFailure.fromResponse(it.code, text, it.header("retry-after"))
            }
        }
        throw ApiFailure.Unauthenticated()
    }

    private fun segment(id: String): String {
        require(Regex("^[0-9a-fA-F-]{36}$").matches(id)) { "bad id" }
        return id
    }
}
