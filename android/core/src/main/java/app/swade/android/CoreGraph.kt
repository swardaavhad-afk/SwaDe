package app.swade.android

import app.swade.android.auth.SessionManager
import app.swade.android.net.ApiClient

/** What the shared screens (sign-in, setup, phone) need from either app (SwaDe or SwaDe Partner). */
interface CoreGraph {
    val sessions: SessionManager
    val api: ApiClient
}
