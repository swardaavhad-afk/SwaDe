package app.swade.android.auth

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.serialization.Serializable
import app.swade.android.net.ApiJson
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** The signed-in session. Only what the app needs; no email or profile data is stored. */
@Serializable
data class Session(val accessToken: String, val refreshToken: String, val expiresAtEpochSeconds: Long, val userId: String)

/** Encrypts small secrets. */
interface SecretBox {
    fun seal(plain: String): String
    fun open(sealed: String): String?
}

/** Small key-value storage (SharedPreferences in the app, a map in tests). */
interface KeyValue {
    fun get(key: String): String?
    fun put(key: String, value: String?)
}

/**
 * AES-256-GCM with a non-exportable key in the Android Keystore. The token
 * ciphertext lives in app-private storage, excluded from backups.
 */
class KeystoreSecretBox(private val alias: String = "swade_session_key") : SecretBox {
    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getEntry(alias, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return gen.generateKey()
    }

    override fun seal(plain: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val iv = cipher.iv
        val ct = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(ct, Base64.NO_WRAP)
    }

    override fun open(sealed: String): String? = runCatching {
        val (iv, ct) = sealed.split(":", limit = 2).map { Base64.decode(it, Base64.NO_WRAP) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
        String(cipher.doFinal(ct), Charsets.UTF_8)
    }.getOrNull()
}

class PrefsKeyValue(context: Context, name: String) : KeyValue {
    private val prefs = context.getSharedPreferences(name, Context.MODE_PRIVATE)
    override fun get(key: String): String? = prefs.getString(key, null)
    override fun put(key: String, value: String?) {
        prefs.edit().apply { if (value == null) remove(key) else putString(key, value) }.apply()
    }
}

/** Persists the session encrypted. A value that can't be decrypted (key lost, tampered) is discarded. */
class SessionStore(private val kv: KeyValue, private val box: SecretBox) {
    private val slot = "session"

    fun load(): Session? {
        val sealed = kv.get(slot) ?: return null
        val plain = box.open(sealed)
        val session = plain?.let { runCatching { ApiJson.decodeFromString(Session.serializer(), it) }.getOrNull() }
        if (session == null) kv.put(slot, null)
        return session
    }

    fun save(session: Session) = kv.put(slot, box.seal(ApiJson.encodeToString(Session.serializer(), session)))

    fun clear() = kv.put(slot, null)
}
