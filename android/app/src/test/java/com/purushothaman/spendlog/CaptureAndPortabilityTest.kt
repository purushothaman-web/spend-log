package com.purushothaman.spendlog

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.purushothaman.spendlog.core.database.SpendLogDatabase
import com.purushothaman.spendlog.core.database.WorkspaceEntity
import com.purushothaman.spendlog.core.preferences.UserPreferences
import com.purushothaman.spendlog.data.capture.CaptureRepository
import com.purushothaman.spendlog.data.capture.PaymentNotificationParser
import com.purushothaman.spendlog.data.capture.ReceiptStorage
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import com.purushothaman.spendlog.data.portability.PortabilityRepository
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CaptureAndPortabilityTest {
    private lateinit var db: SpendLogDatabase
    private lateinit var ledger: LedgerRepository
    private lateinit var capture: CaptureRepository
    private lateinit var portability: PortabilityRepository

    @Before
    fun setup() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        db = Room.inMemoryDatabaseBuilder(context, SpendLogDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        ledger = LedgerRepository(db.spendLogDao())
        capture = CaptureRepository(db.spendLogDao(), ledger)
        portability = PortabilityRepository(db.spendLogDao(), ledger)

    }

    @After
    fun teardown() {
        db.close()
    }

    @Test
    fun t10NotificationParserDedupMerchantRulesAndEveningReview() = runBlocking {
        val principalId = UserPreferences.PRINCIPAL_LOCAL
        val workspaceId = "ws-local-personal"
        db.spendLogDao().upsertWorkspace(
            WorkspaceEntity(workspaceId, principalId, "Personal", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        )
        val bank = ledger.createAccount(principalId, workspaceId, "bank", "HDFC", "INR", 500_000L)

        // Rule matching Saravana -> food
        capture.createMerchantRule(principalId, workspaceId, "Saravana", "food", autoApprove = false)

        val now = 1_770_000_000_000L
        val parsed1 = PaymentNotificationParser.parseNotification(
            PaymentNotificationParser.PKG_GPAY,
            "Google Pay",
            "Paid ₹180 to Saravana Bhavan via UPI",
            now,
        )
        assertNotNull(parsed1)
        assertEquals(18_000L, parsed1!!.amountMinor)
        assertEquals("Saravana Bhavan", parsed1.merchant)

        assertTrue(capture.ingestParsedCapture(principalId, workspaceId, parsed1, "raw1", now))
        // Duplicate notification within 5-minute window is ignored
        assertFalse(capture.ingestParsedCapture(principalId, workspaceId, parsed1, "raw2", now + 30_000L))

        val pending = capture.observePendingCaptures(principalId, workspaceId).first()
        assertEquals(1, pending.size)
        assertEquals("food", pending[0].categoryId)

        capture.approveCapture(principalId, workspaceId, pending[0].id)
        assertEquals(0, capture.observePendingCaptures(principalId, workspaceId).first().size)
        assertEquals(482_000L, ledger.observeHomeDashboard(principalId, workspaceId).first().totalBalanceMinor)
    }

    @Test
    fun t11VoiceAndUpiQrParsers() {
        val voice = PaymentNotificationParser.parseVoiceText("Spent 250 on coffee at Starbucks")
        assertNotNull(voice)
        assertEquals(25_000L, voice!!.amountMinor)
        assertEquals("expense", voice.kind)
        assertEquals("food", voice.suggestedCategory)

        val qr = PaymentNotificationParser.parseUpiQrUri("upi://pay?pa=merchant@okaxis&pn=Saravana%20Bhavan&am=180.50&cu=INR")
        assertNotNull(qr)
        assertEquals(18_050L, qr!!.amountMinor)
        assertEquals("Saravana Bhavan", qr.merchant)

        // Multi-item + Tanglish + Tamil + exact BigDecimal 1.5k + Indian comma protection
        val multi = PaymentNotificationParser.parseSmartEntries("Tea 20 + Lunch 150 + Petrol 500")
        assertEquals(3, multi.size)
        assertEquals(2_000L, multi[0].amountMinor)
        assertEquals(15_000L, multi[1].amountMinor)
        assertEquals(50_000L, multi[2].amountMinor)

        val spacePairs = PaymentNotificationParser.parseSmartEntries("Tea 20 lunch 150")
        assertEquals(2, spacePairs.size)

        val indianComma = PaymentNotificationParser.parseSmartEntries("₹1,250 groceries")
        assertEquals(1, indianComma.size)
        assertEquals(125_000L, indianComma[0].amountMinor)

        val tanglish = PaymentNotificationParser.parseSmartEntries("Nethu tea ku 20 kuduthen + 2.75k rent")
        assertEquals(2, tanglish.size)
        assertEquals(2_000L, tanglish[0].amountMinor)
        assertEquals(275_000L, tanglish[1].amountMinor)

        val tamilIncome = PaymentNotificationParser.parseSmartEntries("சம்பளம் 52000 வந்தது")
        assertEquals(1, tamilIncome.size)
        assertEquals("income", tamilIncome[0].kind)
        assertEquals(5_200_000L, tamilIncome[0].amountMinor)

        // OCR text extraction
        val ocr = ReceiptStorage.parseOcrText("Saravana Bhavan\nDate: 2027-01-18\nTotal: ₹180.50")
        assertEquals("Saravana Bhavan", ocr.merchant)
        assertEquals(18_050L, ocr.amountMinor)
        assertEquals("2027-01-18", ocr.dateIso)

        // Formula-injection CSV export sanitization
        assertEquals("'=SUM(A1)", portability.sanitizeCsvCell("=SUM(A1)"))
        assertEquals("'+180", portability.sanitizeCsvCell("+180"))
    }

    @Test
    fun t12CsvImportWithRollbackAndT13BackupExportRestore() = runBlocking {
        val principalId = UserPreferences.PRINCIPAL_LOCAL
        val workspaceId = "ws-local-personal"
        db.spendLogDao().upsertWorkspace(
            WorkspaceEntity(workspaceId, principalId, "Personal", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        )
        val bank = ledger.createAccount(principalId, workspaceId, "bank", "ICICI", "INR", 100_000L)

        val csv = """
            date,merchant,amount,kind,category
            2027-01-15,Metro,60,expense,travel
            2027-01-16,Cafe,240,expense,food
        """.trimIndent()
        val rows = portability.parseCsvPreview(csv)
        assertEquals(2, rows.size)

        val batch = portability.commitCsvImport(principalId, workspaceId, bank.id, "INR", "jan.csv", rows)
        assertEquals(70_000L, ledger.observeHomeDashboard(principalId, workspaceId).first().totalBalanceMinor)

        // T13: Export AES-256-GCM encrypted backup, reject wrong passphrase/tampering, then restore & verify Room totals
        val encrypted = portability.exportEncryptedBackup(principalId, workspaceId, "StrongPass#2027")
        assertTrue(encrypted.contains("AES/GCM/NoPadding"))
        assertFalse(encrypted.contains("Metro"))

        // Wrong passphrase must fail cleanly
        val wrongPassFailed = runCatching {
            portability.previewEncryptedBackup(encrypted, "WrongPass#1")
        }.isFailure
        assertTrue(wrongPassFailed)

        // Tampered ciphertext must fail cleanly
        val tampered = encrypted.replace("ciphertextB64\":\"", "ciphertextB64\":\"AA")
        val tamperedFailed = runCatching {
            portability.previewEncryptedBackup(tampered, "StrongPass#2027")
        }.isFailure
        assertTrue(tamperedFailed)

        portability.rollbackImportBatch(principalId, batch.id)
        assertEquals(100_000L, ledger.observeHomeDashboard(principalId, workspaceId).first().totalBalanceMinor)

        portability.selectiveDeleteLocalPartition(principalId)
        assertEquals(0, ledger.observeTransactions(principalId, workspaceId).first().size)

        val dao = db.spendLogDao()
        val ws = WorkspaceEntity(workspaceId, principalId, "Personal", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        dao.upsertWorkspace(ws)
        val verified = portability.restoreEncryptedBackup(principalId, workspaceId, encrypted, "StrongPass#2027")
        assertEquals(1, verified.verifiedAccounts)
        assertEquals(2, verified.verifiedTransactions)
        assertEquals(70_000L, verified.verifiedLiquidMinor)
        dao.upsertWorkspace(ws.copy(id = "second"))
        repeat(2) {
            val copy = portability.restoreEncryptedBackup(principalId, "second", encrypted, "StrongPass#2027")
            assertEquals(70_000L, copy.verifiedLiquidMinor)
            assertEquals(2, copy.verifiedTransactions)
        }
        val second = dao.getAccounts(principalId, "second").single()
        assertTrue(second.id != bank.id)
        assertTrue(dao.getActiveTransactions(principalId, "second").all { it.accountId == second.id })
        assertEquals(bank.id, dao.getAccounts(principalId, workspaceId).single().id)
        dao.upsertAccounts(listOf(second.copy(openingBalanceMinor = 1)))
        assertTrue(runCatching {
            portability.restoreEncryptedBackup(principalId, "second", encrypted, "StrongPass#2027")
        }.isFailure)
        assertEquals(1L, dao.getAccounts(principalId, "second").single().openingBalanceMinor)
    }

    @Test
    fun restoreConflictRollsBackEvenRowsInsertedBeforeTheCollision() = runBlocking {
        val dao = db.spendLogDao()
        val existing = com.purushothaman.spendlog.core.database.AccountEntity(
            "same-id", "other-owner", "other-workspace", "bank", "Old", "INR", 123, "2027-01-01"
        )
        dao.upsertAccounts(listOf(existing))
        val foreign = existing.copy(principalId = "new-owner", workspaceId = "new-workspace")
        val failure = runCatching {
            dao.restoreWorkspaceEntities(
                listOf(foreign.copy(id = "first-insert"), foreign), emptyList(), emptyList(),
                emptyList(), emptyList(), emptyList(), emptyList(), 246L
            )
        }
        assertTrue(failure.isFailure)
        assertEquals(null, dao.checkAccount("first-insert"))
        assertEquals(existing, dao.checkAccount("same-id"))
    }

    @Test
    fun draftCleanupIsLimitedToPendingRowsInOneWorkspace() = runBlocking {
        val dao = db.spendLogDao()
        val draft = com.purushothaman.spendlog.core.database.CapturedEventEntity(
            "a", "person", "ws", "app", "", "Cafe", 100, "expense", "food", "key1", capturedAtEpochMs = 1
        )
        dao.upsertCapturedEvent(draft)
        dao.upsertCapturedEvent(draft.copy(id = "b", dedupKey = "key2", workspaceId = "other"))
        dao.upsertCapturedEvent(draft.copy(id = "c", dedupKey = "key3", status = "APPROVED"))
        portability.clearCapturedDraftsOnly("person", "ws")
        assertEquals(null, dao.getCapturedEventById("person", "a"))
        assertNotNull(dao.getCapturedEventById("person", "b"))
        assertNotNull(dao.getCapturedEventById("person", "c"))
    }
}
