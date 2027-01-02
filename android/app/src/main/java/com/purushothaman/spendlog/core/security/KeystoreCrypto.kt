package com.purushothaman.spendlog.core.security

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import dagger.hilt.android.qualifiers.ApplicationContext
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class KeystoreCrypto @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    private val prefs by lazy {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    fun getOrCreateDatabasePassphrase(): ByteArray {
        val existingIv = prefs.getString(KEY_DB_IV, null)
        val existingCt = prefs.getString(KEY_DB_CT, null)
        if (existingIv != null && existingCt != null) {
            return decryptBytes(
                Base64.decode(existingIv, Base64.NO_WRAP),
                Base64.decode(existingCt, Base64.NO_WRAP),
            )
        }

        val rawPassphrase = ByteArray(32)
        SecureRandom().nextBytes(rawPassphrase)
        val (iv, ct) = encryptBytes(rawPassphrase)
        prefs.edit()
            .putString(KEY_DB_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
            .putString(KEY_DB_CT, Base64.encodeToString(ct, Base64.NO_WRAP))
            .apply()
        return rawPassphrase
    }

    private fun getOrCreateMasterKey(alias: String = KEY_ALIAS): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getKey(alias, null) as? SecretKey
        if (existing != null) return existing

        val spec = KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()

        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE).run {
            init(spec)
            generateKey()
        }
    }

    private fun encryptBytes(plain: ByteArray): Pair<ByteArray, ByteArray> {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateMasterKey())
        return cipher.iv to cipher.doFinal(plain)
    }

    private fun decryptBytes(iv: ByteArray, cipherText: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateMasterKey(), GCMParameterSpec(128, iv))
        return cipher.doFinal(cipherText)
    }

    fun sealReceipt(jpeg: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateMasterKey(RECEIPT_ALIAS))
        check(cipher.iv.size == 12)
        return RECEIPT_MAGIC + cipher.iv + cipher.doFinal(jpeg)
    }

    fun readReceipt(bytes: ByteArray): ByteArray {
        require(bytes.size >= 32 && bytes.copyOfRange(0, 4).contentEquals(RECEIPT_MAGIC))
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateMasterKey(RECEIPT_ALIAS),
            GCMParameterSpec(128, bytes.copyOfRange(4, 16)))
        return cipher.doFinal(bytes, 16, bytes.size - 16)
    }

    companion object {
        private const val RECEIPT_ALIAS = "spendlog_receipts_v1"
        private val RECEIPT_MAGIC = "SLR1".toByteArray()
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "spendlog_db_master_key_v1"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val PREFS_NAME = "spendlog_keystore_prefs"
        private const val KEY_DB_IV = "db_iv"
        private const val KEY_DB_CT = "db_ct"
    }
}
