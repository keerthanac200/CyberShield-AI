package com.cybershield.browser.data

import android.content.Context
import android.content.SharedPreferences

/**
 * User-selectable appearance mode for CyberShield AI Browser.
 */
enum class AppThemeMode(val storageValue: String, val label: String, val description: String) {
    SYSTEM(
        storageValue = "system",
        label = "System Default",
        description = "Automatically match your Android device theme.",
    ),
    LIGHT(
        storageValue = "light",
        label = "Light",
        description = "Clean light surfaces with high-contrast dark text.",
    ),
    DARK(
        storageValue = "dark",
        label = "Dark",
        description = "Deep navy cybersecurity theme with crisp light text.",
    );

    companion object {
        fun fromStorageValue(raw: String?): AppThemeMode {
            val normalized = raw?.trim()?.lowercase()
            return entries.firstOrNull { it.storageValue == normalized } ?: SYSTEM
        }
    }
}

/**
 * Persists the user's chosen [AppThemeMode] across app restarts.
 */
interface ThemePreferenceStore {
    fun getThemeMode(): AppThemeMode
    fun setThemeMode(mode: AppThemeMode)
}

internal class PersistentThemePreferenceStore(
    private val storage: StringPreferenceStorage,
    private val key: String = KEY_THEME_MODE,
) : ThemePreferenceStore {

    override fun getThemeMode(): AppThemeMode {
        return AppThemeMode.fromStorageValue(storage.getString(key))
    }

    override fun setThemeMode(mode: AppThemeMode) {
        storage.putStringSync(key, mode.storageValue)
    }

    companion object {
        const val KEY_THEME_MODE = "app_theme_mode"
    }
}

/**
 * App-private [SharedPreferences] theme store sharing `cybershield_prefs`
 * (`allowBackup="false"`, zero extra dependencies).
 */
class SharedPreferencesThemeStore(
    context: Context,
) : ThemePreferenceStore {

    private val prefs: SharedPreferences = context.applicationContext.getSharedPreferences(
        SharedPreferencesClientIdStore.PREFS_NAME,
        Context.MODE_PRIVATE,
    )

    private val delegate = PersistentThemePreferenceStore(
        storage = object : StringPreferenceStorage {
            override fun getString(key: String): String? = prefs.getString(key, null)

            override fun putStringSync(key: String, value: String) {
                prefs.edit().putString(key, value).commit()
            }
        },
    )

    override fun getThemeMode(): AppThemeMode = delegate.getThemeMode()

    override fun setThemeMode(mode: AppThemeMode) = delegate.setThemeMode(mode)
}
