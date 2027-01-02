package com.purushothaman.spendlog.ui.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Column
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.purushothaman.spendlog.MainActivity
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.core.preferences.UserPreferencesStore
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.flow.first

class SpendLogGlanceWidget : GlanceAppWidget() {

    @EntryPoint
    @InstallIn(SingletonComponent::class)
    interface WidgetEntryPoint {
        fun prefsStore(): UserPreferencesStore
    }

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val entryPoint = EntryPointAccessors.fromApplication(context, WidgetEntryPoint::class.java)
        val prefs = entryPoint.prefsStore().preferences.first()
        val masked = prefs.maskAmounts

        provideContent {
            SpendLogWidgetContent(masked = masked)
        }
    }
}

@Composable
private fun SpendLogWidgetContent(masked: Boolean) {
    val label = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(0L)
    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(Color(0xFFF6FAF8))
            .padding(14.dp)
            .clickable(actionStartActivity<MainActivity>()),
    ) {
        Text(
            text = "SpendLog",
            style = TextStyle(
                color = ColorProvider(Color(0xFF047857)),
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
            ),
        )
        Spacer(modifier = GlanceModifier.height(6.dp))
        Text(
            text = if (masked) "Amounts hidden" else "Tap to log or view allowance",
            style = TextStyle(color = ColorProvider(Color(0xFF475569)), fontSize = 11.sp),
        )
        Spacer(modifier = GlanceModifier.height(4.dp))
        Text(
            text = label,
            style = TextStyle(
                color = ColorProvider(Color(0xFF0F172A)),
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
            ),
        )
    }
}

class SpendLogGlanceWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = SpendLogGlanceWidget()
}
