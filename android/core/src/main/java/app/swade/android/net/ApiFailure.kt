package app.swade.android.net

/** Every way a SwaDe API call can fail, described honestly for the UI. */
sealed class ApiFailure(message: String) : Exception(message) {
    /** No connection, DNS failure or timeout. Safe to retry with the same request id. */
    class Network(message: String = "You're offline or SwaDe can't be reached.") : ApiFailure(message)

    /** The session is gone (expired and couldn't be refreshed, or signed out elsewhere). */
    class Unauthenticated(message: String = "Please sign in again.") : ApiFailure(message)

    /** A structured error from the server. */
    class Server(val status: Int, val code: String, message: String, val retryAfterSeconds: Int? = null) : ApiFailure(message)

    /** The app isn't configured (missing API or Supabase settings in the build). */
    class NotConfigured(message: String) : ApiFailure(message)

    val retryable: Boolean
        get() = when (this) {
            is Network -> true
            is Server -> code == "RATE_LIMITED" || code == "UNAVAILABLE" || code == "INTERNAL" || (code == "CONFLICT" && retryAfterSeconds != null)
            else -> false
        }

    companion object {
        /** Builds a failure from an HTTP error response. Bodies that aren't SwaDe errors get a generic message. */
        fun fromResponse(status: Int, body: String?, retryAfter: String?): ApiFailure {
            if (status == 401) return Unauthenticated()
            val detail = runCatching { body?.let { ApiJson.decodeFromString(ApiErrorBody.serializer(), it).error } }.getOrNull()
            val code = detail?.code ?: when (status) {
                403 -> "FORBIDDEN"
                404 -> "NOT_FOUND"
                409 -> "CONFLICT"
                428 -> "CONFIRMATION_REQUIRED"
                429 -> "RATE_LIMITED"
                in 500..599 -> if (status == 503) "UNAVAILABLE" else "INTERNAL"
                else -> "VALIDATION"
            }
            val message = detail?.message ?: when (code) {
                "RATE_LIMITED" -> "That's a lot of requests. Please wait a moment."
                "UNAVAILABLE" -> "SwaDe is temporarily unavailable. Please try again."
                "NOT_FOUND" -> "We couldn't find that."
                else -> "Something went wrong. Please try again."
            }
            return Server(status, code, message, retryAfter?.toIntOrNull())
        }
    }
}
