package com.cybershield.browser.data

import android.content.Context
import android.content.SharedPreferences
import java.util.UUID

/**
 * Provides one stable, persisted UUID per app installation for `X-Client-Id`
 * scoping across URL scanning, Reports, and any future message/screenshot APIs.
 */
interface ClientIdStore {
    fun getClientId(): String
}

/**
 * Lightweight key-value storage abstraction so [PersistentClientIdStore] is
 * directly unit-testable on the JVM without Robolectric or extra dependencies.
 */
internal interface StringPreferenceStorage {
    fun getString(key: String): String?
    fun putStringSync(key: String, value: String)
}

/**
 * Thread-safe persistent UUIDv4 store.
 *
 * - Generates a UUID exactly once when none exists (or if the stored value is corrupted).
 * - Persists synchronously so concurrent or subsequent requests never mint a second UUID.
 * - Memoizes the validated UUID in memory after the first read/write.
 */
internal class PersistentClientIdStore(
    private val storage: StringPreferenceStorage,
    private val key: String = KEY_CLIENT_ID,
    private val uuidGenerator: () -> String = { UUID.randomUUID().toString() },
) : ClientIdStore {

    private val lock = Any()

    @Volatile
    private var cachedClientId: String? = null

    override fun getClientId(): String {
        cachedClientId?.let { return it }
        synchronized(lock) {
            cachedClientId?.let { return it }
            val existing = storage.getString(key)?.trim()
            val validExisting = existing?.takeIf(::isValidUuid)?.let { UUID.fromString(it).toString() }
            val resolved = if (validExisting != null) {
                validExisting
            } else {
                val created = UUID.fromString(uuidGenerator()).toString()
                storage.putStringSync(key, created)
                created
            }
            cachedClientId = resolved
            return resolved
        }
    }

    private fun isValidUuid(value: String): Boolean {
        if (value.isEmpty()) return false
        return try {
            UUID.fromString(value)
            true
        } catch (_: IllegalArgumentException) {
            false
        }
    }

    companion object {
        const val KEY_CLIENT_ID = "client_id"
    }
}

/**
 * App-private [SharedPreferences]-backed [ClientIdStore].
 *
 * Because `android:allowBackup="false"` is configured in `AndroidManifest.xml`,
 * this anonymous client UUID stays strictly on-device and requires zero extra
 * dependencies.
 */
class SharedPreferencesClientIdStore(
    context: Context,
) : ClientIdStore {

    private val prefs: SharedPreferences = context.applicationContext.getSharedPreferences(
        PREFS_NAME,
        Context.MODE_PRIVATE,
    )

    private val delegate = PersistentClientIdStore(
        storage = object : StringPreferenceStorage {
            override fun getString(key: String): String? = prefs.getString(key, null)

            override fun putStringSync(key: String, value: String) {
                prefs.edit().putString(key, value).commit()
            }
        },
    )

    override fun getClientId(): String = delegate.getClientId()

    companion object {
        const val PREFS_NAME = "cybershield_prefs"
    }
}
