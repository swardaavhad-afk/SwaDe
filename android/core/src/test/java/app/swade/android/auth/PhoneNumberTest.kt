package app.swade.android.auth

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PhoneNumberTest {
    @Test fun acceptsCommonIndianFormats() {
        listOf("9876543210", "98765 43210", "+91-98765-43210", "919876543210", "09876543210", "+91 98765 43210", "0919876543210")
            .forEach { assertEquals(it, "+919876543210", PhoneNumber.normalize(it)) }
    }

    @Test fun rejectsInvalidNumbers() {
        listOf("12345", "5876543210", "98765432101", "abc9876543210", "+1 415 555 0100", "", "+9198765")
            .forEach { assertNull(it, PhoneNumber.normalize(it)) }
    }

    @Test fun formatsForDisplay() {
        assertEquals("+91 98765 43210", PhoneNumber.pretty("+919876543210"))
    }

    @Test fun readsSupabaseStoredPhones() {
        assertEquals("+919876543210", PhoneNumber.fromSupabase("919876543210"))
        assertEquals("+919876543210", PhoneNumber.fromSupabase("+919876543210"))
        assertNull(PhoneNumber.fromSupabase(""))
        assertNull(PhoneNumber.fromSupabase(null))
    }
}
