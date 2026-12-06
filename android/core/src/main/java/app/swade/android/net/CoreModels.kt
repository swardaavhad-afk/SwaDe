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
data class Me(val id: String, val fullName: String? = null, val role: String, val onboarded: Boolean = true, val phone: String? = null, val contactPhone: String? = null)

@Serializable
data class PhoneBody(val phone: String? = null)

@Serializable
data class OnboardingBody(val fullName: String, val city: String, val phone: String? = null, val preferredLanguage: String = "en", val acceptTerms: Boolean)

@Serializable
data class OkBody(val ok: Boolean = true)

@Serializable
data class ServiceItem(val id: String, val label: String, val description: String? = null)

@Serializable
data class Catalog(val services: List<ServiceItem>)

@Serializable
data class ApiErrorBody(val error: ApiErrorDetail)

@Serializable
data class ApiErrorDetail(val code: String, val message: String)
