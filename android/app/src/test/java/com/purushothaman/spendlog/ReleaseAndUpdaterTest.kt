package com.purushothaman.spendlog

import com.purushothaman.spendlog.data.updates.UpdateRepository
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class ReleaseAndUpdaterTest {
    private lateinit var server: MockWebServer
    private lateinit var repo: UpdateRepository

    @Before
    fun setup() {
        server = MockWebServer()
        server.start()
        repo = UpdateRepository(OkHttpClient())
    }

    @After
    fun teardown() {
        server.shutdown()
    }

    @Test
    fun t16SemverComparisonAndGitHubReleaseCheck() = runBlocking {
        assertTrue(UpdateRepository.isNewerVersion("v1.0.1", "1.0.0-debug"))
        assertTrue(UpdateRepository.isNewerVersion("v2.0.0", "1.9.9"))
        assertFalse(UpdateRepository.isNewerVersion("v1.0.0", "1.0.0-debug"))
        assertFalse(UpdateRepository.isNewerVersion("v0.9.5", "1.0.0"))

        val sha = "a".repeat(64)
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """
                    {
                      "tag_name": "v1.1.0",
                      "name": "SpendLog Android v1.1.0",
                      "body": "Signed release.\nSHA-256: $sha",
                      "html_url": "https://github.com/purushothaman-web/spend-log/releases/tag/v1.1.0",
                      "assets": [
                        {
                          "name": "spendlog-v1.1.0-release.apk",
                          "browser_download_url": "https://github.com/purushothaman-web/spend-log/releases/download/v1.1.0/spendlog-v1.1.0-release.apk",
                          "size": 12345678
                        }
                      ]
                    }
                    """.trimIndent()
                )
        )

        val result = repo.checkLatestRelease(server.url("/releases/latest").toString(), "1.0.0").getOrThrow()
        assertTrue(result.hasUpdate)
        assertEquals("v1.1.0", result.latestVersion)
        assertEquals(sha, result.sha256Hint)
        assertTrue(result.apkDownloadUrl!!.endsWith(".apk"))
    }
}
