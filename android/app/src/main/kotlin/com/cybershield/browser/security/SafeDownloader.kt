package com.cybershield.browser.security

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.data.UrlScanJson
import com.cybershield.browser.data.UrlScanResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.io.SequenceInputStream
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException

/**
 * Metadata for a download that completed strictly from a validated HTTPS response.
 */
data class SavedDownload(
    val fileName: String,
    val bytesWritten: Long,
    val locationLabel: String,
)

/**
 * Typed outcome of an app-managed, redirect-validating HTTPS download.
 */
sealed interface SafeDownloadOutcome {
    data class Completed(val saved: SavedDownload) : SafeDownloadOutcome
    data class Blocked(val reason: String, val scanResult: UrlScanResult? = null) : SafeDownloadOutcome
    data class NeedsConfirmation(val download: PendingDownload) : SafeDownloadOutcome
    data class Failed(val fileName: String, val reason: String) : SafeDownloadOutcome
}

internal interface DownloadResponse : AutoCloseable {
    val statusCode: Int
    val locationHeader: String?
    val contentDispositionHeader: String?
    val contentTypeHeader: String?
    val contentLength: Long
    fun openInputStream(): InputStream
}

internal fun interface DownloadHttpTransport {
    fun openGet(url: String): DownloadResponse
}

internal interface DownloadSink {
    fun writeStream(
        fileName: String,
        mimeType: String,
        input: InputStream,
        maxBytes: Long,
        onProgressCheck: () -> Unit,
    ): Result<SavedDownload>
}

/**
 * Executes an HTTPS download while validating and scanning EVERY hop inline on
 * the same request chain whose `200 OK` body is written to storage.
 *
 * Security invariants:
 * - Never delegates to system `DownloadManager` (eliminates unscanned redirect
 *   chains and cleartext downgrade outside the app's network security config).
 * - Requires HTTPS with a valid non-empty host on initial URL and every redirect.
 * - Detects redirect loops and enforces at most [maxRedirectHops] hops (default 5).
 * - Runs [scanUrl] on every redirect destination (and initial hop when unconfirmed).
 * - `BLOCK` verdicts abort immediately and can never be overridden.
 * - `WARN` verdicts or unexpected APK/executable payloads abort before writing bytes
 *   and return [SafeDownloadOutcome.NeedsConfirmation].
 */
internal suspend fun executeVerifiedDownload(
    initialDownload: PendingDownload,
    userConfirmed: Boolean,
    scanUrl: suspend (String) -> UrlScanResult,
    transport: DownloadHttpTransport,
    sink: DownloadSink,
    maxRedirectHops: Int = SafeDownloader.MAX_REDIRECT_HOPS,
    maxBytes: Long = SafeDownloader.MAX_DOWNLOAD_BYTES,
    onProgressCheck: () -> Unit = {},
): SafeDownloadOutcome {
    if (initialDownload.scanResult.action == ScanAction.BLOCK) {
        return SafeDownloadOutcome.Blocked(
            reason = initialDownload.scanResult.explanation.ifBlank {
                "Blocked downloads cannot be started."
            },
            scanResult = initialDownload.scanResult.copy(action = ScanAction.BLOCK),
        )
    }

    val confirmedInitialCanonical = if (userConfirmed) {
        DownloadPolicy.canonicalDownloadUrl(initialDownload.rawUrl)
    } else {
        null
    }
    val visited = HashSet<String>()
    var currentUrl = initialDownload.rawUrl.trim()
    var currentScan = initialDownload.scanResult
    var hop = 0

    while (true) {
        val urlCheck = DownloadPolicy.validateDownloadUrl(currentUrl)
        if (urlCheck is UrlPolicy.InputResolution.Blocked) {
            return SafeDownloadOutcome.Blocked(reason = urlCheck.reason)
        }
        val validatedUrl = (urlCheck as UrlPolicy.InputResolution.LoadUrl).url
        val canonical = DownloadPolicy.canonicalDownloadUrl(validatedUrl)
        if (!visited.add(canonical)) {
            return SafeDownloadOutcome.Blocked(
                reason = "Download blocked: redirect loop detected.",
            )
        }

        val scanResult = if (hop == 0) {
            currentScan
        } else {
            scanUrl(validatedUrl)
        }
        currentScan = scanResult

        val isConfirmedHop = confirmedInitialCanonical != null && canonical == confirmedInitialCanonical
        val hopFileName = if (hop == 0) {
            initialDownload.fileName
        } else {
            DownloadPolicy.sanitizeFileName(validatedUrl, null, null)
        }
        val hopSourceHost = if (hop == 0) {
            initialDownload.sourceHost
        } else {
            DownloadPolicy.extractSourceHost(initialDownload.sourceHost, validatedUrl)
        }
        val hopIsApk = DownloadPolicy.isApkOrXapk(
            url = validatedUrl,
            fileName = hopFileName,
            mimeType = if (hop == 0) initialDownload.mimeType else "",
        )
        val hopIsExec = DownloadPolicy.isRiskyExecutable(validatedUrl, hopFileName)

        if (scanResult.action == ScanAction.BLOCK) {
            return SafeDownloadOutcome.Blocked(
                reason = scanResult.explanation.ifBlank {
                    "Download blocked because CyberShield AI classified a redirect destination as unsafe."
                },
                scanResult = scanResult.copy(action = ScanAction.BLOCK),
            )
        }

        if (!isConfirmedHop && (scanResult.action == ScanAction.WARN || hopIsApk || hopIsExec)) {
            return SafeDownloadOutcome.NeedsConfirmation(
                PendingDownload(
                    rawUrl = validatedUrl,
                    sanitizedUrl = scanResult.sanitizedUrl.ifBlank {
                        UrlScanJson.redactForDisplay(validatedUrl)
                    },
                    fileName = hopFileName,
                    sourceHost = hopSourceHost,
                    mimeType = if (hop == 0) initialDownload.mimeType else "",
                    isApkOrXapk = hopIsApk,
                    isRiskyExecutable = hopIsExec,
                    scanResult = scanResult,
                ),
            )
        }

        onProgressCheck()

        val response = try {
            transport.openGet(validatedUrl)
        } catch (_: SocketTimeoutException) {
            return SafeDownloadOutcome.Failed(hopFileName, "Download connection timed out.")
        } catch (_: UnknownHostException) {
            return SafeDownloadOutcome.Failed(hopFileName, "Could not resolve download host.")
        } catch (_: IOException) {
            return SafeDownloadOutcome.Failed(hopFileName, "Network error while verifying download.")
        } catch (e: Exception) {
            return SafeDownloadOutcome.Failed(
                hopFileName,
                e.message?.takeIf(String::isNotBlank) ?: "Unable to connect to download server.",
            )
        }

        val nextHopUrl: String? = response.use { resp ->
            if (DownloadPolicy.isRedirectStatus(resp.statusCode)) {
                if (hop >= maxRedirectHops) {
                    return SafeDownloadOutcome.Blocked(
                        reason = "Download blocked: exceeded maximum of $maxRedirectHops redirects.",
                    )
                }
                return@use when (
                    val redirectCheck = DownloadPolicy.resolveRedirectUrl(validatedUrl, resp.locationHeader)
                ) {
                    is UrlPolicy.InputResolution.LoadUrl -> redirectCheck.url
                    is UrlPolicy.InputResolution.Blocked -> {
                        return SafeDownloadOutcome.Blocked(reason = redirectCheck.reason)
                    }
                }
            }

            if (resp.statusCode != HttpURLConnection.HTTP_OK) {
                return SafeDownloadOutcome.Failed(
                    hopFileName,
                    "Download server returned HTTP ${resp.statusCode}.",
                )
            }

            val finalMime = resp.contentTypeHeader?.substringBefore(';')?.trim().orEmpty()
                .ifBlank { if (hop == 0) initialDownload.mimeType else "" }
            val finalFileName = DownloadPolicy.sanitizeFileName(
                url = validatedUrl,
                contentDisposition = resp.contentDispositionHeader,
                mimeType = finalMime,
            )
            val finalIsApk = DownloadPolicy.isApkOrXapk(validatedUrl, finalFileName, finalMime)
            val finalIsExec = DownloadPolicy.isRiskyExecutable(validatedUrl, finalFileName)

            val confirmedRiskyAlready = isConfirmedHop &&
                (initialDownload.isApkOrXapk || initialDownload.isRiskyExecutable)
            if ((finalIsApk || finalIsExec) && !confirmedRiskyAlready) {
                return SafeDownloadOutcome.NeedsConfirmation(
                    PendingDownload(
                        rawUrl = validatedUrl,
                        sanitizedUrl = scanResult.sanitizedUrl.ifBlank {
                            UrlScanJson.redactForDisplay(validatedUrl)
                        },
                        fileName = finalFileName,
                        sourceHost = hopSourceHost,
                        mimeType = finalMime,
                        isApkOrXapk = finalIsApk,
                        isRiskyExecutable = finalIsExec,
                        scanResult = scanResult,
                    ),
                )
            }

            if (resp.contentLength > maxBytes) {
                return SafeDownloadOutcome.Failed(
                    finalFileName,
                    "File exceeds the maximum allowed size (${maxBytes / (1024 * 1024)} MB).",
                )
            }

            val writeResult = try {
                resp.openInputStream().use { rawInput ->
                    val prefix = readSignaturePrefix(rawInput, 4)
                    val disguisedZipPackage = DownloadPolicy.isDisguisedZipPackage(
                        prefix = prefix,
                        fileName = finalFileName,
                        mimeType = finalMime,
                    )
                    if (disguisedZipPackage && !confirmedRiskyAlready) {
                        val indicator = "File content matches ZIP/APK package signature (PK\\x03\\x04) " +
                            "with non-package name or MIME type."
                        val updatedScan = scanResult.copy(
                            suspiciousIndicators = (scanResult.suspiciousIndicators + indicator).distinct(),
                        )
                        return SafeDownloadOutcome.NeedsConfirmation(
                            PendingDownload(
                                rawUrl = validatedUrl,
                                sanitizedUrl = scanResult.sanitizedUrl.ifBlank {
                                    UrlScanJson.redactForDisplay(validatedUrl)
                                },
                                fileName = finalFileName,
                                sourceHost = hopSourceHost,
                                mimeType = finalMime,
                                isApkOrXapk = true,
                                isRiskyExecutable = finalIsExec,
                                scanResult = updatedScan,
                            ),
                        )
                    }

                    val replayInput = if (prefix.isEmpty()) {
                        rawInput
                    } else {
                        SequenceInputStream(ByteArrayInputStream(prefix), rawInput)
                    }
                    sink.writeStream(
                        fileName = finalFileName,
                        mimeType = finalMime,
                        input = replayInput,
                        maxBytes = maxBytes,
                        onProgressCheck = onProgressCheck,
                    )
                }
            } catch (e: IOException) {
                return SafeDownloadOutcome.Failed(
                    finalFileName,
                    e.message?.takeIf(String::isNotBlank) ?: "Failed while downloading file.",
                )
            }

            return writeResult.fold(
                onSuccess = { saved -> SafeDownloadOutcome.Completed(saved) },
                onFailure = { err ->
                    SafeDownloadOutcome.Failed(
                        finalFileName,
                        err.message?.takeIf(String::isNotBlank) ?: "Unable to save downloaded file.",
                    )
                },
            )
        }

        if (nextHopUrl != null) {
            currentUrl = nextHopUrl
            hop++
        }
    }
}

internal fun readSignaturePrefix(input: InputStream, maxPrefixBytes: Int): ByteArray {
    val buffer = ByteArray(maxPrefixBytes)
    var offset = 0
    while (offset < maxPrefixBytes) {
        val read = input.read(buffer, offset, maxPrefixBytes - offset)
        if (read == -1) break
        offset += read
    }
    return if (offset == buffer.size) buffer else buffer.copyOf(offset)
}

internal fun openConnectionWithSafeCleanup(
    connection: HttpURLConnection,
): DownloadResponse {
    try {
        val status = connection.responseCode
        return object : DownloadResponse {
            override val statusCode: Int = status
            override val locationHeader: String? = connection.getHeaderField("Location")
            override val contentDispositionHeader: String? =
                connection.getHeaderField("Content-Disposition")
            override val contentTypeHeader: String? = connection.contentType
            override val contentLength: Long = connection.contentLengthLong
            override fun openInputStream(): InputStream = connection.inputStream
            override fun close() {
                connection.disconnect()
            }
        }
    } catch (t: Throwable) {
        connection.disconnect()
        throw t
    }
}

/**
 * App-managed, redirect-validating HTTPS downloader replacing system `DownloadManager`.
 *
 * Security invariants:
 * - Never auto-opens or auto-installs downloaded APK/XAPK files.
 * - Never requests `REQUEST_INSTALL_PACKAGES` or broad storage permissions.
 * - Supports `minSdk = 26`: uses `MediaStore.Downloads` on API 29+ and app-specific
 *   external Downloads directory on API 26–28.
 */
object SafeDownloader {
    const val MAX_REDIRECT_HOPS = 5
    const val MAX_DOWNLOAD_BYTES = 100L * 1024 * 1024
    private const val CONNECT_TIMEOUT_MS = 15_000
    private const val READ_TIMEOUT_MS = 30_000
    private const val COPY_BUFFER_BYTES = 8 * 1024

    suspend fun download(
        context: Context,
        pending: PendingDownload,
        userConfirmed: Boolean,
        scanUrl: suspend (String) -> UrlScanResult,
    ): SafeDownloadOutcome = withContext(Dispatchers.IO) {
        val appContext = context.applicationContext
        val coroutineCtx = currentCoroutineContext()
        executeVerifiedDownload(
            initialDownload = pending,
            userConfirmed = userConfirmed,
            scanUrl = scanUrl,
            transport = HttpUrlConnectionDownloadTransport,
            sink = AndroidDownloadSink(appContext),
            onProgressCheck = { coroutineCtx.ensureActive() },
        )
    }

    internal fun copyBounded(
        input: InputStream,
        output: OutputStream,
        maxBytes: Long,
        onProgressCheck: () -> Unit,
    ): Long {
        val buffer = ByteArray(COPY_BUFFER_BYTES)
        var total = 0L
        while (true) {
            onProgressCheck()
            val read = input.read(buffer)
            if (read == -1) break
            total += read
            if (total > maxBytes) {
                throw IOException("File exceeds the maximum allowed size (${maxBytes / (1024 * 1024)} MB).")
            }
            output.write(buffer, 0, read)
        }
        output.flush()
        return total
    }

    private object HttpUrlConnectionDownloadTransport : DownloadHttpTransport {
        override fun openGet(url: String): DownloadResponse {
            val connection = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                doInput = true
                doOutput = false
                useCaches = false
                instanceFollowRedirects = false
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                setRequestProperty("Accept-Encoding", "identity")
            }
            return openConnectionWithSafeCleanup(connection)
        }
    }

    private class AndroidDownloadSink(
        private val context: Context,
    ) : DownloadSink {
        override fun writeStream(
            fileName: String,
            mimeType: String,
            input: InputStream,
            maxBytes: Long,
            onProgressCheck: () -> Unit,
        ): Result<SavedDownload> {
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                writeViaMediaStore(fileName, mimeType, input, maxBytes, onProgressCheck)
            } else {
                writeToAppDownloadsDir(fileName, input, maxBytes, onProgressCheck)
            }
        }

        private fun writeViaMediaStore(
            fileName: String,
            mimeType: String,
            input: InputStream,
            maxBytes: Long,
            onProgressCheck: () -> Unit,
        ): Result<SavedDownload> {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                if (mimeType.isNotBlank()) {
                    put(MediaStore.Downloads.MIME_TYPE, mimeType)
                }
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: return Result.failure(IOException("Unable to create download entry in Downloads."))

            return try {
                val written = resolver.openOutputStream(uri)?.use { out ->
                    copyBounded(input, out, maxBytes, onProgressCheck)
                } ?: throw IOException("Unable to open output stream for download.")

                val doneValues = ContentValues().apply {
                    put(MediaStore.Downloads.IS_PENDING, 0)
                }
                resolver.update(uri, doneValues, null, null)
                Result.success(
                    SavedDownload(
                        fileName = fileName,
                        bytesWritten = written,
                        locationLabel = "Downloads",
                    ),
                )
            } catch (ce: CancellationException) {
                try {
                    resolver.delete(uri, null, null)
                } catch (_: Exception) {
                }
                throw ce
            } catch (t: Throwable) {
                try {
                    resolver.delete(uri, null, null)
                } catch (_: Exception) {
                }
                Result.failure(t)
            }
        }

        private fun writeToAppDownloadsDir(
            fileName: String,
            input: InputStream,
            maxBytes: Long,
            onProgressCheck: () -> Unit,
        ): Result<SavedDownload> {
            val baseDir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
                ?: File(context.filesDir, "downloads")
            if (!baseDir.exists() && !baseDir.mkdirs()) {
                return Result.failure(IOException("Unable to prepare app downloads directory."))
            }
            val target = uniqueFile(baseDir, fileName)
            return try {
                val written = FileOutputStream(target).use { out ->
                    copyBounded(input, out, maxBytes, onProgressCheck)
                }
                Result.success(
                    SavedDownload(
                        fileName = target.name,
                        bytesWritten = written,
                        locationLabel = "app Downloads folder",
                    ),
                )
            } catch (ce: CancellationException) {
                try {
                    target.delete()
                } catch (_: Exception) {
                }
                throw ce
            } catch (t: Throwable) {
                try {
                    target.delete()
                } catch (_: Exception) {
                }
                Result.failure(t)
            }
        }

        private fun uniqueFile(dir: File, fileName: String): File {
            var candidate = File(dir, fileName)
            if (!candidate.exists()) return candidate
            val dotIdx = fileName.lastIndexOf('.')
            val stem = if (dotIdx > 0) fileName.substring(0, dotIdx) else fileName
            val ext = if (dotIdx > 0) fileName.substring(dotIdx) else ""
            for (idx in 1..999) {
                candidate = File(dir, "${stem}_$idx$ext")
                if (!candidate.exists()) return candidate
            }
            return File(dir, "${stem}_${System.currentTimeMillis()}$ext")
        }
    }
}
