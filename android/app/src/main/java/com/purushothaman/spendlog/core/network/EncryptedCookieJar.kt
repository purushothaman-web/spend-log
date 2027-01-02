package com.purushothaman.spendlog.core.network

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import java.util.concurrent.ConcurrentHashMap
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class EncryptedCookieJar @Inject constructor(
    @ApplicationContext context: Context,
) : CookieJar {
    private val prefs = context.getSharedPreferences("spendlog_cookie_jar", Context.MODE_PRIVATE)
    private val memoryStore = ConcurrentHashMap<String, MutableList<Cookie>>()

    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        val host = url.host
        val existing = (memoryStore[host] ?: mutableListOf()).toMutableList()
        for (cookie in cookies) {
            existing.removeAll { it.name == cookie.name && it.path == cookie.path }
            if (cookie.expiresAt > System.currentTimeMillis()) {
                existing.add(cookie)
            }
        }
        memoryStore[host] = existing
        val encoded = existing.joinToString("\n") { "${it.name}=${it.value};${it.expiresAt};${it.path};${it.secure};${it.httpOnly}" }
        prefs.edit().putString(host, encoded).apply()
    }

    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        val host = url.host
        val list = memoryStore.getOrPut(host) { loadPersisted(host, url) }
        val now = System.currentTimeMillis()
        val valid = list.filter { it.expiresAt > now && it.matches(url) }
        if (valid.size != list.size) {
            memoryStore[host] = valid.toMutableList()
        }
        return valid
    }

    fun clearAll() {
        memoryStore.clear()
        prefs.edit().clear().apply()
    }

    private fun loadPersisted(host: String, url: HttpUrl): MutableList<Cookie> {
        val raw = prefs.getString(host, null) ?: return mutableListOf()
        val now = System.currentTimeMillis()
        return raw.lines()
            .filter { it.isNotBlank() }
            .mapNotNull { line ->
                val parts = line.split(";")
                if (parts.size < 5) return@mapNotNull null
                val nv = parts[0].split("=", limit = 2)
                if (nv.size != 2) return@mapNotNull null
                val expiresAt = parts[1].toLongOrNull() ?: return@mapNotNull null
                if (expiresAt <= now) return@mapNotNull null
                Cookie.Builder()
                    .name(nv[0])
                    .value(nv[1])
                    .expiresAt(expiresAt)
                    .domain(host)
                    .path(parts[2])
                    .apply {
                        if (parts[3].toBoolean()) secure()
                        if (parts[4].toBoolean()) httpOnly()
                    }
                    .build()
                    .takeIf { it.matches(url) }
            }
            .toMutableList()
    }
}
