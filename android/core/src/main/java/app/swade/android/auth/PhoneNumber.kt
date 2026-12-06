package app.swade.android.auth

/**
 * Indian mobile numbers, mirroring the website's rules (`normalizeIndianMobile`):
 * 10 digits starting 6–9, with an optional +91 / 91 / 0 prefix and spaces or dashes.
 * SwaDe currently supports Indian numbers only.
 */
object PhoneNumber {
    private val DIGITS = Regex("""[\s()-]""")

    /** "+919876543210", or null if it isn't a valid Indian mobile number. */
    fun normalize(input: String): String? {
        var d = input.trim().replace(DIGITS, "")
        if (d.startsWith("+")) {
            if (!d.startsWith("+91")) return null
            d = d.removePrefix("+91")
        } else if (d.length == 13 && d.startsWith("091")) {
            d = d.removePrefix("091")
        } else if (d.length == 12 && d.startsWith("91")) {
            d = d.removePrefix("91")
        } else if (d.length == 11 && d.startsWith("0")) {
            d = d.removePrefix("0")
        }
        return if (Regex("""^[6-9]\d{9}$""").matches(d)) "+91$d" else null
    }

    /** "+91 98765 43210" for display. */
    fun pretty(e164: String): String {
        val d = e164.removePrefix("+").removePrefix("91")
        return if (d.length == 10) "+91 ${d.substring(0, 5)} ${d.substring(5)}" else e164
    }

    /** Supabase stores phones without "+": add it back. */
    fun fromSupabase(raw: String?): String? = raw?.takeIf { it.isNotBlank() }?.let { if (it.startsWith("+")) it else "+$it" }
}
