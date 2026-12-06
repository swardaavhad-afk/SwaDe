package app.swade.partner.net

import app.swade.android.net.ApiClient
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject

@Serializable
data class Business(
    val id: String,
    val name: String,
    val listingStatus: String,
    val verificationStatus: String,
    val canResume: Boolean = false,
    val availableUntil: String? = null,
    val services: List<String> = emptyList(),
    val serviceRadiusKm: Double? = null,
    val hasBaseLocation: Boolean = false,
)

@Serializable
data class NextVisit(val id: String? = null, val scheduled_for: String? = null, val provider_name: String? = null)

@Serializable
data class Counts(
    val quoteRequestsToAnswer: Int = 0,
    val bookingRequestsToAnswer: Int = 0,
    val activeJobs: Int = 0,
    val openIssues: Int = 0,
    val nextVisit: JsonElement? = null,
)

@Serializable
data class PartnerMe(val registered: Boolean, val business: Business? = null, val counts: Counts? = null)

@Serializable
data class JobRequest(val id: String, val brief: String, val status: String, val answered: Boolean, val expiresAt: String, val createdAt: String)

@Serializable
data class Contact(val name: String? = null, val phone: String? = null, val address: String? = null)

@Serializable
data class JobBooking(
    val id: String,
    val status: String,
    val active: Boolean,
    val brief: String? = null,
    val priceType: String,
    val approvedAmountMinor: Long? = null,
    val visitChargeMinor: Long? = null,
    val preferredTime: String? = null,
    val scheduledFor: String? = null,
    val proposedFor: String? = null,
    val finalAmountMinor: Long? = null,
    val providerDone: Boolean = false,
    val expiresAt: String? = null,
    val createdAt: String,
    val contact: Contact? = null,
)

@Serializable
data class Jobs(val requests: List<JobRequest>, val bookings: List<JobBooking>)

@Serializable
data class Done(val ok: Boolean = true, val message: String? = null)

@Serializable
data class Registered(val id: String, val listingStatus: String, val message: String)

private fun body(vararg pairs: Pair<String, Any?>): String = buildJsonObject {
    for ((k, v) in pairs) put(k, toJson(v))
}.toString()

@Suppress("UNCHECKED_CAST")
private fun toJson(v: Any?): JsonElement = when (v) {
    null -> JsonNull
    is String -> JsonPrimitive(v)
    is Number -> JsonPrimitive(v)
    is Boolean -> JsonPrimitive(v)
    is List<*> -> kotlinx.serialization.json.JsonArray(v.map { toJson(it) })
    else -> JsonPrimitive(v.toString())
}

suspend fun ApiClient.partnerMe(): PartnerMe = get("/api/v1/partner/me", PartnerMe.serializer())

suspend fun ApiClient.jobs(): Jobs = get("/api/v1/partner/jobs", Jobs.serializer())

/** Answer a quote request. [fields] use the website's names (priceType, amount, visitCharge, scope, validDays…). */
suspend fun ApiClient.sendQuote(requestId: String, fields: Map<String, String>): Done =
    post("/api/v1/partner/requests/${segment(requestId)}", body("op" to "quote", *fields.map { it.key to it.value }.toTypedArray()), Done.serializer())

suspend fun ApiClient.declineRequest(requestId: String, reason: String?): Done =
    post("/api/v1/partner/requests/${segment(requestId)}", body("op" to "decline", "reason" to reason), Done.serializer())

/** confirm (scheduledFor "YYYY-MM-DDTHH:mm" IST), decline, start, done (finalAmount), propose (proposedFor), cancel (confirm=true). */
suspend fun ApiClient.bookingAction(bookingId: String, op: String, vararg extra: Pair<String, Any?>): Done =
    post("/api/v1/partner/bookings/${segment(bookingId)}", body("op" to op, *extra), Done.serializer())

suspend fun ApiClient.setAvailability(hours: Int?): Done = post("/api/v1/partner/availability", body("hours" to hours), Done.serializer())

suspend fun ApiClient.setListing(op: String): Done = post("/api/v1/partner/listing", body("op" to op), Done.serializer())

suspend fun ApiClient.registerBusiness(fields: Map<String, Any?>): Registered =
    post("/api/v1/partner/register", body(*fields.map { it.key to it.value }.toTypedArray()), Registered.serializer())
