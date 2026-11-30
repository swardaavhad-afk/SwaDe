package app.swade.android.net

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Wire models for the SwaDe native API (/api/v1). Unknown fields are ignored. */
val ApiJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = true
}

@Serializable
data class Me(val id: String, val fullName: String? = null, val role: String)

@Serializable
data class TaskCard(val id: String, val title: String, val state: String, val stateLabel: String)

@Serializable
data class Handoff(val label: String, val path: String)

/**
 * Something consequential waiting for the user's decision. [confirmToken]
 * binds the decision to exactly what was shown; the server refuses it if the
 * approval or booking changed in the meantime.
 */
@Serializable
data class PendingAction(
    /** "approval", "cancel_booking" or "accept_time". */
    val kind: String,
    /** Approval id (kind = approval). */
    val id: String? = null,
    /** Booking id (booking actions). */
    val bookingId: String? = null,
    val action: String? = null,
    /** "low", "medium" or "high" (approvals; booking actions are treated as high). */
    val risk: String? = null,
    val summary: String,
    val expiresAt: String? = null,
    val confirmToken: String,
    val spokenConfirmAllowed: Boolean = false,
)

@Serializable
data class VoiceReply(
    val reply: String,
    val command: String,
    val task: TaskCard? = null,
    val expectingField: String? = null,
    val pendingAction: PendingAction? = null,
    val handoff: Handoff? = null,
    val replayed: Boolean = false,
)

@Serializable
data class TurnBody(
    val text: String,
    val taskId: String? = null,
    val expectingField: String? = null,
    val locale: String,
    val requestId: String,
)

@Serializable
data class TaskListItem(val id: String, val title: String, val state: String, val stateLabel: String, val open: Boolean, val updatedAt: String)

@Serializable
data class TaskList(val tasks: List<TaskListItem>)

@Serializable
data class TaskHeader(val id: String, val title: String, val state: String, val stateLabel: String, val createdAt: String)

@Serializable
data class PlanStep(val title: String, val status: String, val availability: String? = null)

@Serializable
data class RequestLine(val provider: String? = null, val status: String)

@Serializable
data class QuoteLine(val provider: String? = null, val price: String, val scope: String? = null)

@Serializable
data class BookingLine(val id: String, val provider: String? = null, val status: String, val visit: String? = null, val proposed: String? = null)

@Serializable
data class IssueLine(val id: String, val summary: String, val category: String? = null, val status: String? = null)

@Serializable
data class TaskDetail(
    val task: TaskHeader,
    val summary: String,
    val expectingField: String? = null,
    val pendingAction: PendingAction? = null,
    val handoff: Handoff? = null,
    val plan: List<PlanStep> = emptyList(),
    val requests: List<RequestLine> = emptyList(),
    val quotes: List<QuoteLine> = emptyList(),
    val bookings: List<BookingLine> = emptyList(),
    val issues: List<IssueLine> = emptyList(),
)

@Serializable
data class DecideBody(
    val decision: String,
    val confirmToken: String,
    val via: String,
    val acknowledgeHighRisk: Boolean? = null,
    val requestId: String,
)

@Serializable
data class CancelBookingBody(val confirmToken: String, val acknowledge: Boolean, val requestId: String)

@Serializable
data class ProposalBody(val accept: Boolean, val confirmToken: String, val acknowledge: Boolean? = null, val requestId: String)

@Serializable
data class ActionResult(val ok: Boolean = true, val decision: String? = null, val accepted: Boolean? = null, val replayed: Boolean = false)

@Serializable
data class ApiErrorBody(val error: ApiErrorDetail)

@Serializable
data class ApiErrorDetail(val code: String, val message: String)
