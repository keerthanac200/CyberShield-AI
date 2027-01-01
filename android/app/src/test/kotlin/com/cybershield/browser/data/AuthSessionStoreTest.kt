package com.cybershield.browser.data

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Base64
import java.util.concurrent.atomic.AtomicInteger

private class FakePrefStorage : EncryptedPrefStorage {
    val data = linkedMapOf<String, String>()
    override fun getString(key: String): String? = data[key]
    override fun putStringsSync(values: Map<String, String>) {
        data.putAll(values)
    }
    override fun clearSync() {
        data.clear()
    }
}

private class ReversibleTestCipher : SessionCipher {
    override fun encrypt(plaintext: String): String =
        "enc:" + Base64.getEncoder().encodeToString(plaintext.toByteArray())

    override fun decrypt(encoded: String): String? {
        if (!encoded.startsWith("enc:")) return null
        return String(Base64.getDecoder().decode(encoded.removePrefix("enc:")))
    }
}

private class FailingTestCipher : SessionCipher {
    override fun encrypt(plaintext: String): String = throw SecurityException("Keystore unavailable")
    override fun decrypt(encoded: String): String? = null
}

private class FakeAuthTransport : AuthTransport {
    val createCount = AtomicInteger(0)
    val refreshCount = AtomicInteger(0)
    val logoutCount = AtomicInteger(0)
    var nextRefreshOutcome: AuthHttpOutcome? = null
    var logoutResult: Boolean = true

    override suspend fun createSession(): AuthHttpOutcome {
        val n = createCount.incrementAndGet()
        return AuthHttpOutcome.Success(
            AuthTokenBundle(
                installationId = "inst-1",
                accessToken = "access-create-$n",
                refreshToken = "refresh-create-$n",
                expiresInSeconds = 900L,
            ),
        )
    }

    override suspend fun refreshSession(refreshToken: String): AuthHttpOutcome {
        val n = refreshCount.incrementAndGet()
        return nextRefreshOutcome ?: AuthHttpOutcome.Success(
            AuthTokenBundle(
                installationId = "inst-1",
                accessToken = "access-refresh-$n",
                refreshToken = "refresh-refresh-$n",
                expiresInSeconds = 900L,
            ),
        )
    }

    override suspend fun logout(accessToken: String?, refreshToken: String?): Boolean {
        logoutCount.incrementAndGet()
        return logoutResult
    }
}

class AuthSessionStoreTest {

    @Test
    fun encryptedStoreDoesNotPersistPlaintextRefreshToken() {
        val storage = FakePrefStorage()
        val store = KeystoreEncryptedSessionStore(storage, ReversibleTestCipher())
        store.save(PersistedRefreshSession("inst-abc", "secret-refresh-token-xyz"))

        assertFalse(storage.data.values.any { it.contains("secret-refresh-token-xyz") })
        assertFalse(storage.data.values.any { it.contains("inst-abc") })
        val loaded = store.load()
        assertNotNull(loaded)
        assertEquals("inst-abc", loaded?.installationId)
        assertEquals("secret-refresh-token-xyz", loaded?.refreshToken)
    }

    @Test(expected = SecurityException::class)
    fun cipherFailureFailsClosedWithoutWritingPlaintext() {
        val storage = FakePrefStorage()
        val store = KeystoreEncryptedSessionStore(storage, FailingTestCipher())
        store.save(PersistedRefreshSession("inst-abc", "secret-refresh-token-xyz"))
    }

    @Test
    fun concurrentGetAccessTokenCreatesOrRefreshesOnlyOnce() = runTest {
        val storage = FakePrefStorage()
        val store = KeystoreEncryptedSessionStore(storage, ReversibleTestCipher())
        val transport = FakeAuthTransport()
        var now = 1_000L
        val manager = InstallationAuthManager(store, transport, nowSeconds = { now })

        val tokens = (1..8).map { async { manager.getAccessToken() } }.awaitAll()
        assertTrue(tokens.all { it == "access-create-1" })
        assertEquals(1, transport.createCount.get())
        assertEquals(0, transport.refreshCount.get())

        // Advance past expiry (900s) -> rotates refresh token exactly once
        now += 950L
        val refreshed = (1..5).map { async { manager.getAccessToken() } }.awaitAll()
        assertTrue(refreshed.all { it == "access-refresh-1" })
        assertEquals(1, transport.refreshCount.get())
        assertEquals("refresh-refresh-1", store.load()?.refreshToken)
    }

    @Test
    fun refreshReuseClearsLocalEncryptedCredentials() = runTest {
        val storage = FakePrefStorage()
        val store = KeystoreEncryptedSessionStore(storage, ReversibleTestCipher())
        val transport = FakeAuthTransport()
        val manager = InstallationAuthManager(store, transport, nowSeconds = { 1_000L })

        assertEquals("access-create-1", manager.getAccessToken())
        transport.nextRefreshOutcome = AuthHttpOutcome.Unauthorized(isReuseDetected = true)

        assertNull(manager.getAccessToken(forceRefresh = true))
        assertNull(store.load())
        assertTrue(storage.data.isEmpty())
    }

    @Test
    fun logoutRevokesRemoteAndWipesLocalCredentials() = runTest {
        val storage = FakePrefStorage()
        val store = KeystoreEncryptedSessionStore(storage, ReversibleTestCipher())
        val transport = FakeAuthTransport()
        val manager = InstallationAuthManager(store, transport, nowSeconds = { 1_000L })

        assertEquals("access-create-1", manager.getAccessToken())
        val revoked = manager.logout()

        assertTrue(revoked)
        assertEquals(1, transport.logoutCount.get())
        assertNull(store.load())
        assertTrue(storage.data.isEmpty())
    }

    @Test
    fun logoutRemoteFailureStillWipesLocalCredentials() = runTest {
        val storage = FakePrefStorage()
        val store = KeystoreEncryptedSessionStore(storage, ReversibleTestCipher())
        val transport = FakeAuthTransport().apply { logoutResult = false }
        val manager = InstallationAuthManager(store, transport, nowSeconds = { 1_000L })

        assertEquals("access-create-1", manager.getAccessToken())
        val revoked = manager.logout()

        assertFalse(revoked)
        assertEquals(1, transport.logoutCount.get())
        assertNull(store.load())
        assertTrue(storage.data.isEmpty())
    }

    @Test
    fun mapAuthHttpError_classifiesStatusesWithoutCollapsingTo401OrUnavailable() {
        assertTrue(mapAuthHttpError(401, "refresh_token reuse detected", null) is AuthHttpOutcome.Unauthorized)
        assertTrue((mapAuthHttpError(401, "reuse detected", null) as AuthHttpOutcome.Unauthorized).isReuseDetected)
        assertEquals(AuthHttpOutcome.Forbidden, mapAuthHttpError(403, "forbidden", null))
        assertEquals(AuthHttpOutcome.RateLimited("45"), mapAuthHttpError(429, "", "45"))
        assertEquals(AuthHttpOutcome.ServiceUnavailable(503), mapAuthHttpError(503, "", null))
        assertEquals(AuthHttpOutcome.ServerError(500), mapAuthHttpError(500, "", null))
        assertEquals(AuthHttpOutcome.ServerError(502), mapAuthHttpError(502, "", null))
        assertEquals(AuthHttpOutcome.ServerError(504), mapAuthHttpError(504, "", null))
    }

    @Test
    fun getAccessTokenResult_preservesTransientErrorsWithoutWipingStoredRefreshToken() = runTest {
        val storage = FakePrefStorage()
        val store = KeystoreEncryptedSessionStore(storage, ReversibleTestCipher())
        val transport = FakeAuthTransport()
        val manager = InstallationAuthManager(store, transport, nowSeconds = { 1_000L })

        val initial = manager.getAccessTokenResult()
        assertTrue(initial is AccessTokenResult.Available)

        val cases = listOf(
            AuthHttpOutcome.Offline to AccessTokenResult.Offline,
            AuthHttpOutcome.Timeout to AccessTokenResult.Timeout,
            AuthHttpOutcome.Forbidden to AccessTokenResult.Forbidden,
            AuthHttpOutcome.RateLimited("30") to AccessTokenResult.RateLimited("30"),
            AuthHttpOutcome.ServiceUnavailable(503) to AccessTokenResult.ServiceUnavailable(503),
            AuthHttpOutcome.ServerError(502) to AccessTokenResult.ServerError(502),
        )
        for ((httpOut, expected) in cases) {
            transport.nextRefreshOutcome = httpOut
            val actual = manager.getAccessTokenResult(forceRefresh = true)
            assertEquals(expected, actual)
            assertNotNull("Stored refresh token must survive $httpOut", store.load())
        }
    }

    @Test
    fun getAccessTokenResult_convertsStoreLoadAndSaveExceptionsToUnavailable() = runTest {
        val transport = FakeAuthTransport()
        val failingLoadStore = object : SessionCredentialStore {
            override fun load(): PersistedRefreshSession? {
                throw SecurityException("internal-keystore-secret")
            }
            override fun save(session: PersistedRefreshSession) = Unit
            override fun clear() = Unit
        }
        val loadManager = InstallationAuthManager(failingLoadStore, transport, nowSeconds = { 1_000L })
        assertEquals(AccessTokenResult.Unavailable, loadManager.getAccessTokenResult())
        assertEquals(0, transport.createCount.get())

        val failingSaveStore = object : SessionCredentialStore {
            override fun load(): PersistedRefreshSession? = null
            override fun save(session: PersistedRefreshSession) {
                throw java.io.IOException("disk-commit-failed")
            }
            override fun clear() = Unit
        }
        val saveManager = InstallationAuthManager(failingSaveStore, transport, nowSeconds = { 1_000L })
        assertEquals(AccessTokenResult.Unavailable, saveManager.getAccessTokenResult())
        assertEquals(1, transport.createCount.get())
        // Must not cache an access token whose refresh bundle failed to persist.
        assertEquals(AccessTokenResult.Unavailable, saveManager.getAccessTokenResult())
        assertEquals(2, transport.createCount.get())
    }
}
