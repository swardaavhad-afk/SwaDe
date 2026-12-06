package app.swade.android

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import app.swade.android.auth.KeystoreSecretBox
import app.swade.android.auth.PrefsKeyValue
import app.swade.android.auth.SessionManager
import app.swade.android.auth.SessionStore
import app.swade.android.auth.SupabaseAuth
import app.swade.android.net.ApiClient
import app.swade.android.settings.SettingsStore
import app.swade.android.wake.PorcupineWakeWordEngine
import app.swade.android.wake.WakeController
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

class SwadeApp : Application() {
    lateinit var graph: AppGraph
        private set

    override fun onCreate() {
        super.onCreate()
        graph = AppGraph(this)
    }
}

/** Simple manual dependency graph (no DI framework needed at this size). */
class AppGraph(context: Context) : CoreGraph {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS) // a voice turn may run the AI read + planner
        .writeTimeout(15, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false) // retries are explicit and idempotent (request ids)
        .build()

    val auth = SupabaseAuth(http, BuildConfig.SUPABASE_URL.trimEnd('/'), BuildConfig.SUPABASE_ANON_KEY)
    override val sessions = SessionManager(SessionStore(PrefsKeyValue(context, "swade_session"), KeystoreSecretBox()), auth)
    override val api = ApiClient(http, BuildConfig.API_BASE_URL, sessions)
    val settings = SettingsStore(context)
    val wake = WakeController(context, PorcupineWakeWordEngine(context, BuildConfig.PICOVOICE_ACCESS_KEY))
    val connectivity = Connectivity(context)
}

/** Whether the device has a validated internet connection. */
class Connectivity(context: Context) {
    private val cm = context.getSystemService(ConnectivityManager::class.java)
    private val _online = MutableStateFlow(current())
    val online: StateFlow<Boolean> = _online.asStateFlow()

    init {
        runCatching {
            cm.registerNetworkCallback(
                NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(),
                object : ConnectivityManager.NetworkCallback() {
                    override fun onAvailable(network: Network) { _online.value = current() }
                    override fun onLost(network: Network) { _online.value = current() }
                    override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) { _online.value = current() }
                },
            )
        }
    }

    private fun current(): Boolean {
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }
}
