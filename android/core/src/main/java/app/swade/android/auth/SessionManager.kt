package app.swade.android.auth

import app.swade.android.net.ApiFailure
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Holds the session, refreshes it before expiry and on 401, and signs out cleanly. */
class SessionManager(
    private val store: SessionStore,
    private val auth: SupabaseAuth,
    private val now: () -> Long = { System.currentTimeMillis() / 1000 },
) {
    private val mutex = Mutex()
    private val _session = MutableStateFlow(store.load())
    val session: StateFlow<Session?> = _session.asStateFlow()

    suspend fun signIn(email: String, password: String) {
        val s = auth.signIn(email.trim(), password)
        store.save(s)
        _session.value = s
    }

    /** Starts a new account. Returns true when a verification code was emailed. */
    suspend fun signUp(email: String, password: String, fullName: String): Boolean =
        when (val r = auth.signUp(email.trim(), password, fullName.trim())) {
            SignUpResult.CodeSent -> true
            is SignUpResult.SignedIn -> { adopt(r.session); false }
        }

    suspend fun verifySignup(email: String, code: String) = adopt(auth.verifySignup(email.trim(), code.trim()))

    suspend fun resendSignupCode(email: String) = auth.resendSignupCode(email.trim())

    suspend fun sendResetCode(email: String) = auth.sendResetCode(email.trim())

    suspend fun resetPassword(email: String, code: String, newPassword: String) =
        adopt(auth.resetPassword(email.trim(), code.trim(), newPassword))

    suspend fun methods(): AuthMethods = auth.methods()

    suspend fun sendPhoneCode(phone: String) = auth.sendPhoneCode(phone)

    suspend fun resendPhoneCode(phone: String) = auth.resendPhoneCode(phone)

    suspend fun verifyPhone(phone: String, code: String) = adopt(auth.verifyPhone(phone, code.trim()))

    /** Signed in: text a code to a new number to change it. */
    suspend fun changePhone(phone: String) = auth.changePhone(accessToken(), phone)

    suspend fun verifyPhoneChange(phone: String, code: String) = adopt(auth.verifyPhoneChange(accessToken(), phone, code.trim()))

    private fun adopt(s: Session) {
        store.save(s)
        _session.value = s
    }

    /** A token valid for at least a minute, refreshing if needed. */
    suspend fun accessToken(): String = mutex.withLock {
        val s = _session.value ?: throw ApiFailure.Unauthenticated()
        if (s.expiresAtEpochSeconds - now() > 60) return s.accessToken
        refreshLocked(s).accessToken
    }

    /** After a 401: refresh once unless another call already did. */
    suspend fun refreshAfterRejection(rejected: String): String = mutex.withLock {
        val s = _session.value ?: throw ApiFailure.Unauthenticated()
        if (s.accessToken != rejected) return s.accessToken
        refreshLocked(s).accessToken
    }

    private suspend fun refreshLocked(s: Session): Session = try {
        auth.refresh(s.refreshToken).also {
            store.save(it)
            _session.value = it
        }
    } catch (e: ApiFailure.Unauthenticated) {
        store.clear()
        _session.value = null
        throw e
    }

    suspend fun signOut() {
        val s = _session.value
        store.clear()
        _session.value = null
        if (s != null) auth.signOut(s.accessToken)
    }

    /** The server said the session is no longer valid. */
    fun drop() {
        store.clear()
        _session.value = null
    }
}
