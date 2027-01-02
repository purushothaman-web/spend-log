package com.purushothaman.spendlog.core.network

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import okhttp3.Authenticator
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.Route
import org.json.JSONObject
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class SessionTokenStore @Inject constructor() {
    private val _accessToken = MutableStateFlow<String?>(null)
    val accessToken: StateFlow<String?> = _accessToken.asStateFlow()

    var onSessionRevoked: (() -> Unit)? = null

    fun setToken(token: String?) {
        _accessToken.value = token
    }

    fun getToken(): String? = _accessToken.value

    fun clear() {
        _accessToken.value = null
    }
}

class AuthHeaderInterceptor(
    private val tokenStore: SessionTokenStore,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        val token = tokenStore.getToken()
        val req = if (!token.isNullOrBlank() && !original.url.encodedPath.endsWith("/auth/refresh")) {
            original.newBuilder()
                .header("Authorization", "Bearer $token")
                .build()
        } else {
            original
        }
        return chain.proceed(req)
    }
}

class TokenRefreshAuthenticator(
    private val baseUrl: String,
    private val tokenStore: SessionTokenStore,
    private val cookieJar: EncryptedCookieJar,
) : Authenticator {
    private val lock = Any()

    override fun authenticate(route: Route?, response: Response): Request? {
        val path = response.request.url.encodedPath
        if (path.endsWith("/auth/refresh") || path.endsWith("/auth/login")) {
            return null
        }
        if (responseCount(response) >= 2) {
            return null
        }

        val failedToken = response.request.header("Authorization")?.removePrefix("Bearer ")?.trim()

        synchronized(lock) {
            val currentToken = tokenStore.getToken()
            if (!currentToken.isNullOrBlank() && currentToken != failedToken) {
                return response.request.newBuilder()
                    .header("Authorization", "Bearer $currentToken")
                    .build()
            }

            val refreshClient = OkHttpClient.Builder()
                .cookieJar(cookieJar)
                .build()
            val refreshUrl = baseUrl.trimEnd('/') + "/auth/refresh"
            val refreshReq = Request.Builder()
                .url(refreshUrl)
                .post("{}".toRequestBody("application/json".toMediaType()))
                .build()

            val refreshResp = runCatching { refreshClient.newCall(refreshReq).execute() }.getOrNull()
                ?: return null

            refreshResp.use { r ->
                if (!r.isSuccessful) {
                    tokenStore.clear()
                    cookieJar.clearAll()
                    tokenStore.onSessionRevoked?.invoke()
                    return null
                }
                val bodyStr = r.body?.string().orEmpty()
                val newToken = runCatching {
                    JSONObject(bodyStr).getJSONObject("data").getString("token")
                }.getOrNull()

                if (newToken.isNullOrBlank()) {
                    tokenStore.clear()
                    tokenStore.onSessionRevoked?.invoke()
                    return null
                }
                tokenStore.setToken(newToken)
                return response.request.newBuilder()
                    .header("Authorization", "Bearer $newToken")
                    .build()
            }
        }
    }

    private fun responseCount(response: Response): Int {
        var count = 1
        var prior = response.priorResponse
        while (prior != null) {
            count++
            prior = prior.priorResponse
        }
        return count
    }
}
