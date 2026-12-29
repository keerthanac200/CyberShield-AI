package com.cybershield.browser.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

class ClientIdStoreTest {

    private class FakeStorage(initial: String? = null) : StringPreferenceStorage {
        private val map = HashMap<String, String>()
        var writeCount = 0

        init {
            if (initial != null) {
                map[PersistentClientIdStore.KEY_CLIENT_ID] = initial
            }
        }

        override fun getString(key: String): String? = map[key]

        override fun putStringSync(key: String, value: String) {
            writeCount++
            map[key] = value
        }
    }

    @Test
    fun generatesOnceAndPersistsAcrossCallsAndInstances() {
        val storage = FakeStorage()
        val store1 = PersistentClientIdStore(storage)
        val first = store1.getClientId()
        val second = store1.getClientId()

        assertEquals(first, second)
        assertEquals(1, storage.writeCount)
        UUID.fromString(first) // Must be a valid UUID.

        // A new store instance backed by the same storage must reuse the saved UUID.
        val store2 = PersistentClientIdStore(storage)
        val third = store2.getClientId()
        assertEquals(first, third)
        assertEquals(1, storage.writeCount)
    }

    @Test
    fun regeneratesWhenStoredValueIsCorruptedOrBlank() {
        val badStorage = FakeStorage("not-a-valid-uuid")
        val store = PersistentClientIdStore(badStorage)
        val regenerated = store.getClientId()
        assertNotEquals("not-a-valid-uuid", regenerated)
        UUID.fromString(regenerated)
        assertEquals(1, badStorage.writeCount)

        val blankStorage = FakeStorage("   ")
        val blankStore = PersistentClientIdStore(blankStorage)
        val created = blankStore.getClientId()
        UUID.fromString(created)
        assertEquals(1, blankStorage.writeCount)
    }

    @Test
    fun concurrentCallsReturnIdenticalSingleUuid() {
        val storage = FakeStorage()
        val store = PersistentClientIdStore(storage)
        val pool = Executors.newFixedThreadPool(8)
        try {
            val tasks = (1..16).map { Callable { store.getClientId() } }
            val results = pool.invokeAll(tasks).map { it.get() }.toSet()
            assertEquals(1, results.size)
            assertEquals(1, storage.writeCount)
            assertTrue(results.first().isNotBlank())
        } finally {
            pool.shutdown()
        }
    }
}
