package app.swade.partner

import android.app.Application
import android.content.Context
import app.swade.android.CoreGraph
import app.swade.android.auth.KeystoreSecretBox
import app.swade.android.auth.PrefsKeyValue
import app.swade.android.auth.SessionManager
import app.swade.android.auth.SessionStore
import app.swade.android.auth.SupabaseAuth
import app.swade.android.net.ApiClient
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

class PartnerApp : Application() {
    lateinit var graph: PartnerGraph
        private set

    override fun onCreate() {
        super.onCreate()
        graph = PartnerGraph(this)
    }
}

/** Same accounts, sessions and API as SwaDe (shared core); its own secure session store. */
class PartnerGraph(context: Context) : CoreGraph {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false)
        .build()

    private val auth = SupabaseAuth(http, BuildConfig.SUPABASE_URL.trimEnd('/'), BuildConfig.SUPABASE_ANON_KEY)
    override val sessions = SessionManager(SessionStore(PrefsKeyValue(context, "swade_partner_session"), KeystoreSecretBox()), auth)
    override val api = ApiClient(http, BuildConfig.API_BASE_URL, sessions)
}
