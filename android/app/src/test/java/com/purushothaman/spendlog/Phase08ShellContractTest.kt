package com.purushothaman.spendlog

import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.navigation.BottomNavSlot
import com.purushothaman.spendlog.navigation.SpendLogRoute
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class Phase08ShellContractTest {
    @Test
    fun all34DocumentedScreenIdsExistAndAreUnique() {
        val ids = SpendLogRoute.entries.map { it.id }
        assertEquals(34, ids.size)
        assertEquals(34, ids.toSet().size)
    }

    @Test
    fun bottomBarHasFiveSlotsWithCenteredAddAction() {
        val slots = BottomNavSlot.entries
        assertEquals(5, slots.size)
        assertEquals("Home", slots[0].label)
        assertEquals("Activity", slots[1].label)
        assertTrue(slots[2].isAction)
        assertNull(slots[2].route)
        assertEquals("Plan", slots[3].label)
        assertEquals("More", slots[4].label)
        assertFalse(slots[0].isAction)
        assertFalse(slots[4].isAction)
    }

    @Test
    fun lightEmeraldBrandTokensMatchApprovedSpec() {
        assertEquals(0xFFF6F8F5.toInt(), SpendLogColors.Canvas.value.toLong().ushr(32).toInt())
        assertEquals(0xFF00745B.toInt(), SpendLogColors.EmeraldAction.value.toLong().ushr(32).toInt())
        assertEquals(0xFF12392F.toInt(), SpendLogColors.Ink.value.toLong().ushr(32).toInt())
    }
}
