package com.purushothaman.spendlog.data.updates

import com.purushothaman.spendlog.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import javax.inject.Inject
import javax.inject.Singleton

@Serializable
data class GitHubAssetDto(
    val name: String,
    @SerialName("browser_download_url") val browserDownloadUrl: String,
    val size: Long = 0L,
)

@Serializable
data class GitHubReleaseDto(
    @SerialName("tag_name") val tagName: String,
    val name: String = "",
    val body: String = "",
    @SerialName("html_url") val htmlUrl: String = "",
    val assets: List<GitHubAssetDto> = emptyList(),
)

data class UpdateCheckResult(
    val currentVersion: String,
    val latestVersion: String,
    val hasUpdate: Boolean,
    val releaseTitle: String,
    val releaseNotes: String,
    val releaseUrl: String,
    val apkDownloadUrl: String?,
    val sha256Hint: String?,
)

@Singleton
class UpdateRepository @Inject constructor(
    private val okHttpClient: OkHttpClient,
) {
    private val json = Json { ignoreUnknownKeys = true }

    suspend fun checkLatestRelease(
        endpointUrl: String = DEFAULT_LATEST_RELEASE_URL,
        currentVersion: String = BuildConfig.VERSION_NAME,
    ): Result<UpdateCheckResult> = withContext(Dispatchers.IO) {
        runCatching {
            val request = Request.Builder()
                .url(endpointUrl)
                .header("Accept", "application/vnd.github+json")
                .build()
            okHttpClient.newCall(request).execute().use { response ->
                require(response.isSuccessful) { "GitHub Releases returned HTTP ${response.code}" }
                val raw = response.body?.string().orEmpty()
                parseReleasePayload(raw, currentVersion)
            }
        }
    }

    fun parseReleasePayload(rawJson: String, currentVersion: String): UpdateCheckResult {
        val dto = json.decodeFromString<GitHubReleaseDto>(rawJson)
        val apkAsset = dto.assets.firstOrNull { it.name.endsWith(".apk", ignoreCase = true) }
        val shaMatch = Regex("""([a-fA-F0-9]{64})""").find(dto.body)
        return UpdateCheckResult(
            currentVersion = currentVersion,
            latestVersion = dto.tagName,
            hasUpdate = isNewerVersion(dto.tagName, currentVersion),
            releaseTitle = dto.name.ifBlank { dto.tagName },
            releaseNotes = dto.body,
            releaseUrl = dto.htmlUrl,
            apkDownloadUrl = apkAsset?.browserDownloadUrl,
            sha256Hint = shaMatch?.groupValues?.getOrNull(1),
        )
    }

    companion object {
        const val DEFAULT_LATEST_RELEASE_URL =
            "https://api.github.com/repos/purushothaman-web/spend-log/releases/latest"

        fun isNewerVersion(latestTag: String, currentVersion: String): Boolean {
            val latestParts = parseSemverParts(latestTag)
            val currentParts = parseSemverParts(currentVersion)
            for (i in 0 until 3) {
                val l = latestParts.getOrElse(i) { 0 }
                val c = currentParts.getOrElse(i) { 0 }
                if (l > c) return true
                if (l < c) return false
            }
            return false
        }

        private fun parseSemverParts(version: String): List<Int> {
            val clean = version.trim().removePrefix("v").removePrefix("V")
                .substringBefore('-')
            return clean.split(".").map { it.toIntOrNull() ?: 0 }
        }
    }
}
