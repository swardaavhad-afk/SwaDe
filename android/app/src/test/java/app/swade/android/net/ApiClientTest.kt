package app.swade.android.net

import app.swade.android.auth.KeyValue
import app.swade.android.auth.SecretBox
import app.swade.android.auth.Session
import app.swade.android.auth.SessionManager
import app.swade.android.auth.SessionStore
import app.swade.android.auth.SupabaseAuth
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.util.concurrent.TimeUnit

class MapKv : KeyValue {
    val map = mutableMapOf<String, String>()
    override fun get(key: String) = map[key]
    override fun put(key: String, value: String?) {
        if (value == null) map.remove(key) else map[key] = value
    }
}

/** Reversible stand-in for the Keystore (the real one needs a device). */
class FakeBox : SecretBox {
    override fun seal(plain: String) = "sealed:" + plain.reversed()
    override fun open(sealed: String) = if (sealed.startsWith("sealed:")) sealed.removePrefix("sealed:").reversed() else null
}

class ApiClientTest {
    private lateinit var server: MockWebServer
    private lateinit var kv: MapKv
    private var now = 1_000_000L
    private val http = OkHttpClient.Builder().readTimeout(5, TimeUnit.SECONDS).build()

    @Before fun setUp() {
        server = MockWebServer().apply { start() }
        kv = MapKv()
    }

    @After fun tearDown() = server.shutdown()

    private fun client(session: Session?): Pair<ApiClient, SessionManager> {
        val store = SessionStore(kv, FakeBox())
        if (session != null) store.save(session)
        val auth = SupabaseAuth(http, server.url("/").toString().trimEnd('/'), "anon-key", now = { now }, allowInsecure = true)
        val sessions = SessionManager(store, auth, now = { now })
        return ApiClient(http, server.url("/").toString(), sessions) to sessions
    }

    private val fresh = Session("access-1", "refresh-1", 1_000_000L + 3600, "user-1")
    private val tokenJson = """{"access_token":"access-2","refresh_token":"refresh-2","expires_in":3600,"user":{"id":"user-1"}}"""

    @Test fun `sends the bearer token and a request id, parses the reply`() = runTest {
        server.enqueue(MockResponse().setBody("""{"reply":"Hi","command":"help","task":null,"expectingField":null,"pendingAction":null,"handoff":null,"replayed":false,"extra":1}"""))
        val (api, _) = client(fresh)
        val r = api.turn(TurnBody("help", locale = "en-IN", requestId = "11111111-2222"))
        assertEquals("Hi", r.reply)
        val req = server.takeRequest()
        assertEquals("Bearer access-1", req.getHeader("Authorization"))
        assertTrue(req.getHeader("x-request-id")!!.isNotBlank())
        assertTrue(req.body.readUtf8().contains("\"requestId\":\"11111111-2222\""))
    }

    @Test fun `on 401 refreshes once and retries`() = runTest {
        server.enqueue(MockResponse().setResponseCode(401).setBody("""{"error":{"code":"UNAUTHENTICATED","message":"x"}}"""))
        server.enqueue(MockResponse().setBody(tokenJson))
        server.enqueue(MockResponse().setBody("""{"id":"user-1","role":"customer"}"""))
        val (api, sessions) = client(fresh)
        assertEquals("user-1", api.me().id)
        server.takeRequest()
        val refresh = server.takeRequest()
        assertTrue(refresh.path!!.contains("grant_type=refresh_token"))
        assertEquals("anon-key", refresh.getHeader("apikey"))
        assertEquals("Bearer access-2", server.takeRequest().getHeader("Authorization"))
        assertEquals("access-2", sessions.session.value?.accessToken)
        assertTrue(kv.map["session"]!!.startsWith("sealed:")) // stored encrypted, not in the clear
        assertFalse(kv.map["session"]!!.contains("access-2"))
    }

    @Test fun `refresh rejected signs out`() = runTest {
        server.enqueue(MockResponse().setResponseCode(401))
        server.enqueue(MockResponse().setResponseCode(400).setBody("""{"error":"invalid_grant"}"""))
        val (api, sessions) = client(fresh)
        try {
            api.me()
            fail("expected Unauthenticated")
        } catch (e: ApiFailure.Unauthenticated) {
            assertNull(sessions.session.value)
            assertNull(kv.map["session"])
        }
    }

    @Test fun `refreshes ahead of expiry`() = runTest {
        server.enqueue(MockResponse().setBody(tokenJson))
        server.enqueue(MockResponse().setBody("""{"tasks":[]}"""))
        val (api, _) = client(fresh.copy(expiresAtEpochSeconds = now + 30))
        api.tasks()
        assertTrue(server.takeRequest().path!!.contains("refresh_token"))
        assertEquals("Bearer access-2", server.takeRequest().getHeader("Authorization"))
    }

    @Test fun `structured server errors are surfaced`() = runTest {
        server.enqueue(MockResponse().setResponseCode(428).setBody("""{"error":{"code":"CONFIRMATION_REQUIRED","message":"This needs your confirmation on screen."}}"""))
        val (api, _) = client(fresh)
        try {
            api.decide("123e4567-e89b-12d3-a456-426614174000", DecideBody("approve", "t".repeat(20), "voice", requestId = "abcdefgh"))
            fail("expected failure")
        } catch (e: ApiFailure.Server) {
            assertEquals("CONFIRMATION_REQUIRED", e.code)
            assertEquals("This needs your confirmation on screen.", e.message)
        }
    }

    @Test fun `network failure is reported as offline`() = runTest {
        val (api, _) = client(fresh)
        server.shutdown()
        try {
            api.me()
            fail("expected Network")
        } catch (e: ApiFailure.Network) {
            assertTrue(e.retryable)
        }
    }

    @Test fun `no session means unauthenticated without calling the server`() = runTest {
        val (api, _) = client(null)
        try {
            api.me()
            fail("expected Unauthenticated")
        } catch (_: ApiFailure.Unauthenticated) {
            assertEquals(0, server.requestCount)
        }
    }

    @Test fun `ids are validated before building a URL`() = runTest {
        val (api, _) = client(fresh)
        try {
            api.task("../admin")
            fail("expected rejection")
        } catch (_: IllegalArgumentException) {
            assertEquals(0, server.requestCount)
        }
    }

    @Test fun `sign in stores the session and never sends the password elsewhere`() = runTest {
        server.enqueue(MockResponse().setBody(tokenJson))
        val (_, sessions) = client(null)
        sessions.signIn(" me@example.com ", "pw\"quoted")
        val req = server.takeRequest()
        assertTrue(req.path!!.endsWith("/auth/v1/token?grant_type=password"))
        assertTrue(req.body.readUtf8().contains("\"email\":\"me@example.com\""))
        assertEquals("access-2", sessions.session.value?.accessToken)
    }

    @Test fun `wrong password gets a clear message`() = runTest {
        server.enqueue(MockResponse().setResponseCode(400).setBody("""{"error":"invalid_grant","error_description":"Invalid login credentials"}"""))
        val (_, sessions) = client(null)
        try {
            sessions.signIn("me@example.com", "nope")
            fail("expected failure")
        } catch (e: ApiFailure.Server) {
            assertEquals("That email and password don't match.", e.message)
        }
    }

    @Test fun `a tampered stored session is discarded`() {
        kv.map["session"] = "garbage"
        assertNull(SessionStore(kv, FakeBox()).load())
        assertNull(kv.map["session"])
    }

    @Test fun `error parsing falls back sensibly`() {
        val e = ApiFailure.fromResponse(503, "<html>", "7") as ApiFailure.Server
        assertEquals("UNAVAILABLE", e.code)
        assertEquals(7, e.retryAfterSeconds)
        assertTrue(e.retryable)
        assertTrue(ApiFailure.fromResponse(401, null, null) is ApiFailure.Unauthenticated)
        assertFalse((ApiFailure.fromResponse(409, """{"error":{"code":"CONFLICT","message":"changed"}}""", null)).retryable)
    }

    @Test fun `a read retries once when the connection drops`() = runTest {
        server.enqueue(MockResponse().setSocketPolicy(okhttp3.mockwebserver.SocketPolicy.DISCONNECT_AT_START))
        server.enqueue(MockResponse().setBody("""{"services":[{"id":"plumbing","label":"Plumbing"}]}"""))
        val (api, _) = client(fresh)
        assertEquals("plumbing", api.catalog().services.single().id)
        assertEquals(2, server.requestCount)
    }

    @Test fun `a write is never retried automatically`() = runTest {
        server.enqueue(MockResponse().setSocketPolicy(okhttp3.mockwebserver.SocketPolicy.DISCONNECT_AT_START))
        server.enqueue(MockResponse().setBody("""{"ok":true}"""))
        val (api, _) = client(fresh)
        try {
            api.onboarding(OnboardingBody(fullName = "Asha", city = "Pune", acceptTerms = true))
            fail("expected a network failure")
        } catch (e: ApiFailure.Network) {
            // The user retries; the server's idempotency keys make that safe.
        }
        assertEquals(1, server.requestCount)
    }
}
