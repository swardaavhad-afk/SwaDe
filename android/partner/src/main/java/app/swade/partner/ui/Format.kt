package app.swade.partner.ui

import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Formatting shared by the Partner screens. Times are shown in India Standard Time, like the website. */
object Fmt {
    private val IST: ZoneId = ZoneId.of("Asia/Kolkata")
    private val inr = NumberFormat.getCurrencyInstance(Locale("en", "IN")).apply { maximumFractionDigits = 0 }
    private val nice = DateTimeFormatter.ofPattern("EEE d MMM, h:mm a", Locale.ENGLISH)
    private val wire = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm")

    fun rupees(minor: Long?): String? = minor?.let { inr.format(it / 100.0) }

    fun time(iso: String?): String? = iso?.let { runCatching { nice.format(Instant.parse(it).atZone(IST)) }.getOrNull() }

    fun clock(iso: String?): String? = iso?.let { runCatching { DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH).format(Instant.parse(it).atZone(IST)) }.getOrNull() }

    /** What the server expects for visit times: "YYYY-MM-DDTHH:mm" in IST. */
    fun visitWire(dt: LocalDateTime): String = wire.format(dt)

    fun visitNice(dt: LocalDateTime): String = nice.format(dt)

    fun priceType(t: String): String = when (t) {
        "fixed" -> "Fixed price"
        "estimate" -> "Estimate"
        "inspection_first" -> "Price after inspection"
        else -> t
    }

    fun bookingStatus(s: String, providerDone: Boolean): String = when (s) {
        "requested" -> "New booking request"
        "confirmed" -> "Confirmed"
        "in_progress" -> if (providerDone) "Done, waiting for customer" else "In progress"
        "completed" -> "Completed"
        "declined" -> "Declined"
        "cancelled" -> "Cancelled"
        else -> s
    }
}
