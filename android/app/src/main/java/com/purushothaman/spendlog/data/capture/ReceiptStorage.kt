package com.purushothaman.spendlog.data.capture

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.core.content.FileProvider
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.purushothaman.spendlog.core.finance.FinanceEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import com.purushothaman.spendlog.core.security.KeystoreCrypto
import java.util.UUID
import kotlin.coroutines.resume

data class OcrReceiptResult(
    val merchant: String?,
    val amountMinor: Long?,
    val dateIso: String?,
    val rawText: String,
)

object ReceiptStorage {
    private const val MAX_DIM = 1600
    private const val MAX_INPUT_BYTES = 12 * 1024 * 1024

    fun createCameraUri(context: Context): Pair<Uri, File> {
        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
        val file = File(dir, "cap_${UUID.randomUUID()}.jpg")
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        return uri to file
    }

    suspend fun persistCompressedReceipt(context: Context, sourceUri: Uri): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            require(sourceUri.scheme == "content") { "Unsupported receipt source" }
            val bytes = context.contentResolver.openInputStream(sourceUri)?.use { input ->
                val buffer = ByteArray(8192)
                val out = java.io.ByteArrayOutputStream()
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    require(out.size() + n <= MAX_INPUT_BYTES) { "Receipt exceeds 12 MB" }
                    out.write(buffer, 0, n)
                }
                out.toByteArray()
            } ?: error("Unable to read selected image")
            require(bytes.isNotEmpty() && bytes.size <= MAX_INPUT_BYTES) {
                "Receipt image must be under 12 MB"
            }

            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            require(bounds.outWidth > 0 && bounds.outHeight > 0) { "Unsupported image format" }

            var sample = 1
            while (bounds.outWidth / sample > MAX_DIM || bounds.outHeight / sample > MAX_DIM) {
                sample *= 2
            }
            val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sample }
            val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, decodeOpts)
                ?: error("Failed to decode receipt image")

            val receiptsDir = File(context.filesDir, "receipts").apply { mkdirs() }
            val outFile = File(receiptsDir, "rcpt_${UUID.randomUUID()}.slr")
            val jpeg = java.io.ByteArrayOutputStream()
            try {
                check(bitmap.compress(Bitmap.CompressFormat.JPEG, 82, jpeg))
            } finally {
                bitmap.recycle()
            }
            writeEncrypted(context, outFile, jpeg.toByteArray())
            outFile.absolutePath
        }
    }

    private fun writeEncrypted(context: Context, file: File, jpeg: ByteArray) {
        val sealed = KeystoreCrypto(context).sealReceipt(jpeg)
        val atomic = android.util.AtomicFile(file)
        val stream = atomic.startWrite()
        try {
            stream.write(sealed)
            atomic.finishWrite(stream)
        } catch (failure: Throwable) {
            atomic.failWrite(stream)
            throw failure
        }
    }

    suspend fun load(context: Context, path: String): Bitmap? = withContext(Dispatchers.IO) {
        runCatching {
            val file = File(path).canonicalFile
            require(file.parentFile == File(context.filesDir, "receipts").canonicalFile)
            require(file.length() in 1..MAX_INPUT_BYTES.toLong())
            val stored = android.util.AtomicFile(file).readFully()
            val jpeg = if (file.extension == "jpg" && stored.size > 2 &&
                stored[0] == 0xff.toByte() && stored[1] == 0xd8.toByte()) {
                // Keep existing Room paths valid while migrating legacy attachments.
                writeEncrypted(context, file, stored)
                stored
            } else KeystoreCrypto(context).readReceipt(stored)
            BitmapFactory.decodeByteArray(jpeg, 0, jpeg.size)
        }.getOrNull()
    }

    fun deleteReceiptFile(path: String?) {
        if (path.isNullOrBlank()) return
        runCatching { File(path).takeIf { it.exists() }?.delete() }
    }

    suspend fun extractReceiptOcr(context: Context, imagePath: String): OcrReceiptResult = withContext(Dispatchers.IO) {
        val bitmap = load(context, imagePath) ?: return@withContext OcrReceiptResult(null, null, null, "")
        val inputImage = InputImage.fromBitmap(bitmap, 0)

        val rawText = suspendCancellableCoroutine { cont ->
            val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            recognizer.process(inputImage)
                .addOnCompleteListener { recognizer.close() }
                .addOnSuccessListener { visionText ->
                    cont.resume(visionText.text.orEmpty())
                }
                .addOnFailureListener {
                    cont.resume("")
                }
        }
        parseOcrText(rawText)
    }

    fun parseOcrText(rawText: String): OcrReceiptResult {
        val lines = rawText.lines().map { it.trim() }.filter { it.isNotEmpty() }
        val merchant = lines.firstOrNull { line ->
            line.length in 3..42 && line.any { it.isLetter() } &&
                !line.contains("tax", ignoreCase = true) &&
                !line.contains("invoice", ignoreCase = true)
        }
        val totalRegex = Regex("""(?:total|amount|net|grand\s*total)\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""", RegexOption.IGNORE_CASE)
        val amountMatch = totalRegex.find(rawText)
            ?: Regex("""(?:₹|INR|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""", RegexOption.IGNORE_CASE).find(rawText)
        val amountMinor = amountMatch?.groupValues?.getOrNull(1)?.let {
            runCatching { FinanceEngine.parseDecimalToMinor(it) }.getOrNull()
        }
        val dateMatch = Regex("""\b(\d{4}-\d{2}-\d{2})\b""").find(rawText)?.groupValues?.getOrNull(1)
        return OcrReceiptResult(
            merchant = merchant,
            amountMinor = amountMinor,
            dateIso = dateMatch,
            rawText = rawText,
        )
    }
}
