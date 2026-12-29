package com.cybershield.browser.data

import org.junit.Assert.assertEquals
import org.junit.Test

class ThemeStoreTest {

    private class FakeStorage(initial: String? = null) : StringPreferenceStorage {
        private val map = HashMap<String, String>()
        var writes = 0

        init {
            if (initial != null) {
                map[PersistentThemePreferenceStore.KEY_THEME_MODE] = initial
            }
        }

        override fun getString(key: String): String? = map[key]

        override fun putStringSync(key: String, value: String) {
            writes++
            map[key] = value
        }
    }

    @Test
    fun defaultsToSystemAndPersistsLightAndDarkAcrossInstances() {
        val storage = FakeStorage()
        val store1 = PersistentThemePreferenceStore(storage)
        assertEquals(AppThemeMode.SYSTEM, store1.getThemeMode())

        store1.setThemeMode(AppThemeMode.DARK)
        assertEquals(AppThemeMode.DARK, store1.getThemeMode())
        assertEquals(1, storage.writes)

        val store2 = PersistentThemePreferenceStore(storage)
        assertEquals(AppThemeMode.DARK, store2.getThemeMode())

        store2.setThemeMode(AppThemeMode.LIGHT)
        val store3 = PersistentThemePreferenceStore(storage)
        assertEquals(AppThemeMode.LIGHT, store3.getThemeMode())
        assertEquals(2, storage.writes)
    }

    @Test
    fun corruptedStoredValueFallsBackToSystemDefault() {
        val storage = FakeStorage("unknown_theme_value")
        val store = PersistentThemePreferenceStore(storage)
        assertEquals(AppThemeMode.SYSTEM, store.getThemeMode())
    }
}
