package com.cybershield.browser.security

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import com.cybershield.browser.data.ScanAction

/**
 * Safely enqueues a previously scanned and approved download with Android's DownloadManager.
 *
 * Security invariants:
 * - Never auto-opens or auto-installs downloaded APK/XAPK files.
 * - Never requests `REQUEST_INSTALL_PACKAGES` or broad storage permissions.
 * - Re-verifies scheme and non-BLOCK scan verdict before enqueueing.
 */
object SafeDownloader {

    fun enqueue(context: Context, download: PendingDownload): Result<Long> {
        if (download.scanResult.action == ScanAction.BLOCK) {
            return Result.failure(IllegalStateException("Blocked downloads cannot be started."))
        }
        if (!DownloadPolicy.isSupportedDownloadScheme(download.rawUrl)) {
            return Result.failure(IllegalArgumentException("Unsupported or unsafe download URL scheme."))
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return Result.failure(
                UnsupportedOperationException(
                    "Saving downloads without extra storage permissions requires Android 10 or newer.",
                ),
            )
        }

        return try {
            val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager
                ?: return Result.failure(IllegalStateException("Download service is unavailable."))

            val request = DownloadManager.Request(Uri.parse(download.rawUrl)).apply {
                setTitle(download.fileName)
                setDescription(
                    if (download.isApkOrXapk) {
                        "CyberShield Browser — manual review required; will not auto-install"
                    } else {
                        "Downloaded via CyberShield Browser"
                    },
                )
                if (download.mimeType.isNotBlank()) {
                    setMimeType(download.mimeType.substringBefore(';').trim())
                }
                setAllowedOverMetered(true)
                setAllowedOverRoaming(false)
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, download.fileName)
            }

            val downloadId = manager.enqueue(request)
            Result.success(downloadId)
        } catch (se: SecurityException) {
            Result.failure(se)
        } catch (iae: IllegalArgumentException) {
            Result.failure(iae)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}
