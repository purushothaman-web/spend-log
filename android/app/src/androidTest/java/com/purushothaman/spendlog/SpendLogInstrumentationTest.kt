package com.purushothaman.spendlog

import androidx.compose.ui.test.assertDoesNotExist
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SpendLogInstrumentationTest {
    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    private fun awaitSplashDismissal() {
        if (composeRule.onAllNodesWithContentDescription("SpendLog splash screen, tap to skip").fetchSemanticsNodes().isNotEmpty()) {
            composeRule.onNodeWithContentDescription("SpendLog splash screen, tap to skip").performClick()
        }
        composeRule.waitUntil(timeoutMillis = 8_000) {
            composeRule.onAllNodesWithContentDescription("SpendLog splash screen, tap to skip")
                .fetchSemanticsNodes().isEmpty()
        }
    }

    @Test
    fun freshInstallEnforcesAuthScreenAndBlocksUnauthenticatedHome() {
        awaitSplashDismissal()
        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodesWithText("SpendLog Account").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("SpendLog Account").assertIsDisplayed()
        composeRule.onNodeWithText("Home").assertDoesNotExist()
        composeRule.onNodeWithContentDescription("Add transaction").assertDoesNotExist()
    }

    @Test
    fun debugLocalEntryCreateAccountQuickAddAndTabs() {
        awaitSplashDismissal()
        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodesWithText("SpendLog Account").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Use Private Local-Only Mode").performScrollTo().performClick()

        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodesWithText("Home").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("More").performClick()
        composeRule.onNodeWithText("Accounts").performScrollTo().performClick()
        composeRule.onNodeWithText("Account name").performScrollTo().performTextInput("HDFC Bank")
        composeRule.onNodeWithText("Save Account").performScrollTo().performClick()
        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodesWithText("HDFC Bank").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithContentDescription("Back").performClick()

        composeRule.onNodeWithText("Home").performClick()
        composeRule.onNodeWithContentDescription("Add transaction").performClick()
        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodesWithText("Save Expense").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Amount (INR)").performTextInput("180")
        composeRule.onNodeWithText("Merchant").performTextInput("Saravana Bhavan")
        composeRule.onNodeWithText("Save Expense").performClick()

        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodesWithText("Saravana Bhavan").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Saravana Bhavan").assertIsDisplayed()
        composeRule.onNodeWithText("Activity").performClick()
        composeRule.onNodeWithText("Plan").performClick()
    }
}
