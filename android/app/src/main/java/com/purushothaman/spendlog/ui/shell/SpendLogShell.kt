package com.purushothaman.spendlog.ui.shell

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.PieChart
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.fragment.app.FragmentActivity
import com.purushothaman.spendlog.core.security.BiometricHelper
import com.purushothaman.spendlog.data.auth.AuthState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.purushothaman.spendlog.ExternalAction
import com.purushothaman.spendlog.core.database.SpendLogDao
import com.purushothaman.spendlog.core.database.WorkspaceEntity
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.designsystem.SpendLogRibbonLogo
import com.purushothaman.spendlog.core.finance.AllowanceResult
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.core.preferences.UserPreferences
import com.purushothaman.spendlog.core.preferences.UserPreferencesStore
import com.purushothaman.spendlog.core.security.AppLockManager
import com.purushothaman.spendlog.data.auth.AuthRepository
import com.purushothaman.spendlog.data.capture.CaptureRepository
import com.purushothaman.spendlog.data.intelligence.HealthScoreState
import com.purushothaman.spendlog.data.intelligence.InsightsState
import com.purushothaman.spendlog.data.intelligence.IntelligenceRepository
import com.purushothaman.spendlog.data.intelligence.MonthlyReplayState
import com.purushothaman.spendlog.data.ledger.HomeDashboardState
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import com.purushothaman.spendlog.data.planning.ForecastState
import com.purushothaman.spendlog.data.planning.NetWorthState
import com.purushothaman.spendlog.data.planning.PlanOverviewState
import com.purushothaman.spendlog.data.planning.PlanningRepository
import com.purushothaman.spendlog.data.portability.PortabilityRepository
import com.purushothaman.spendlog.data.sync.SyncRepository
import com.purushothaman.spendlog.data.updates.UpdateRepository
import com.purushothaman.spendlog.navigation.BottomNavSlot
import com.purushothaman.spendlog.navigation.SpendLogRoute
import com.purushothaman.spendlog.ui.screens.AccountsScreen
import com.purushothaman.spendlog.ui.screens.ActivityScreen
import com.purushothaman.spendlog.ui.screens.AssistantScreen
import com.purushothaman.spendlog.ui.screens.BackupScreen
import com.purushothaman.spendlog.ui.screens.BillsScreen
import com.purushothaman.spendlog.ui.screens.BudgetsScreen
import com.purushothaman.spendlog.ui.screens.CardsAndLoansScreen
import com.purushothaman.spendlog.ui.screens.ChallengesScreen
import com.purushothaman.spendlog.ui.screens.CycleCloseScreen
import com.purushothaman.spendlog.ui.screens.DestinationShellScreen
import com.purushothaman.spendlog.ui.screens.DetectionScreen
import com.purushothaman.spendlog.ui.screens.EveningReviewScreen
import com.purushothaman.spendlog.ui.screens.FinancialCalendarScreen
import com.purushothaman.spendlog.ui.screens.ForecastScreen
import com.purushothaman.spendlog.ui.screens.GoalsScreen
import com.purushothaman.spendlog.ui.screens.HealthScreen
import com.purushothaman.spendlog.ui.screens.HistoryScreen
import com.purushothaman.spendlog.ui.screens.HomeScreen
import com.purushothaman.spendlog.ui.screens.ImportsScreen
import com.purushothaman.spendlog.ui.screens.InsightsScreen
import com.purushothaman.spendlog.ui.screens.MoreScreen
import com.purushothaman.spendlog.ui.screens.NetWorthScreen
import com.purushothaman.spendlog.ui.screens.PeopleSplitsScreen
import com.purushothaman.spendlog.ui.screens.PlanScreen
import com.purushothaman.spendlog.ui.screens.ProfileScreen
import com.purushothaman.spendlog.ui.screens.QuickAddBottomSheet
import com.purushothaman.spendlog.ui.screens.RemindersScreen
import com.purushothaman.spendlog.ui.screens.ReplayScreen
import com.purushothaman.spendlog.ui.screens.RulesScreen
import com.purushothaman.spendlog.ui.screens.SalaryPlannerScreen
import com.purushothaman.spendlog.ui.screens.SecurityScreen
import com.purushothaman.spendlog.ui.screens.SetupScreen
import com.purushothaman.spendlog.ui.screens.SyncCenterScreen
import com.purushothaman.spendlog.ui.screens.UpdatesScreen
import com.purushothaman.spendlog.ui.screens.WelcomeScreen
import com.purushothaman.spendlog.ui.screens.WidgetsScreen
import com.purushothaman.spendlog.ui.splash.SpendLogSplashOverlay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

@Composable
fun SpendLogShell(
    useRail: Boolean,
    reducedMotion: Boolean,
    appLockManager: AppLockManager,
    authRepository: AuthRepository,
    syncRepository: SyncRepository,
    prefsStore: UserPreferencesStore,
    dao: SpendLogDao,
    ledgerRepository: LedgerRepository,
    planningRepository: PlanningRepository,
    captureRepository: CaptureRepository,
    portabilityRepository: PortabilityRepository,
    intelligenceRepository: IntelligenceRepository,
    updateRepository: UpdateRepository,
    activity: FragmentActivity,
    pendingExternalAction: StateFlow<ExternalAction?>,
    onConsumeExternalAction: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val lockState by appLockManager.state.collectAsStateWithLifecycle()
    val prefs by prefsStore.preferences.collectAsStateWithLifecycle(initialValue = UserPreferences())
    val currentUser by authRepository.currentUser.collectAsStateWithLifecycle()
    val authState by authRepository.authState.collectAsStateWithLifecycle()
    val externalAction by pendingExternalAction.collectAsStateWithLifecycle()
    var showSplash by rememberSaveable { mutableStateOf(true) }
    var lockError by remember { mutableStateOf<String?>(null) }

    val isAuthorized = authState == AuthState.Authenticated || authState == AuthState.OfflineAuthorized

    // A cold login may have been requested by the tile or share sheet.
    // Only discard pending work when leaving a previously authorized identity.
    var previousOwner by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(authState, prefs.activePrincipalId) {
        if (previousOwner != null && (!isAuthorized || previousOwner != prefs.activePrincipalId)) {
            onConsumeExternalAction()
        }
        previousOwner = if (isAuthorized) prefs.activePrincipalId else null
    }

    Box(modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas)) {
        if (!isAuthorized) {
            if (authState != AuthState.Initializing) {
                WelcomeScreen(
                    authRepository = authRepository,
                    showBack = false,
                    sessionExpiredNotice = authState == AuthState.SessionExpired,
                    onAuthenticated = {
                        scope.launch { prefsStore.setOnboardingCompleted(true) }
                    },
                    onBack = {},
                    modifier = Modifier.statusBarsPadding(),
                )
            }
            if (showSplash) {
                SpendLogSplashOverlay(
                    reducedMotion = reducedMotion,
                    onFinished = { showSplash = false },
                )
            }
            return@Box
        }

        val pendingCount by dao.observePendingCount(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = 0)
    val conflicts by dao.observeConflicts(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val homeDashboard by ledgerRepository.observeHomeDashboard(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(
            initialValue = HomeDashboardState(
                workspaceName = "Personal",
                currency = "INR",
                totalBalanceMinor = 0L,
                dailyAllowanceMinor = 0L,
                spentThisMonthMinor = 0L,
                daysRemaining = 1,
                recentTransactions = emptyList(),
            ),
        )
    val accountsWithBalances by ledgerRepository.observeAccountsWithBalances(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val transactions by ledgerRepository.observeTransactions(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val deletedTransactions by ledgerRepository.observeDeletedTransactions(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val planOverview by planningRepository.observePlanOverview(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(
            initialValue = PlanOverviewState(
                cycleKey = planningRepository.currentCycleKey(),
                allowance = AllowanceResult(0L, 0L, 0L),
                liquidMinor = 0L,
                upcomingBillsMinor = 0L,
                protectedReserveMinor = 0L,
                daysRemaining = 1,
                totalBudgetMinor = 0L,
                totalBudgetSpentMinor = 0L,
            ),
        )
    val budgets by planningRepository.observeBudgetsWithSpend(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val goals by planningRepository.observeGoals(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val bills by planningRepository.observeRecurringBills(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val challenges by planningRepository.observeChallenges(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val splits by planningRepository.observeSplitCounterparties(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val loans by planningRepository.observeLoans(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val forecast by planningRepository.observeForecast(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = ForecastState(0L, 0L, 0L, 0L, 0L))
    val netWorth by planningRepository.observeNetWorth(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = NetWorthState(0L, 0L, 0L, 0L))
    val merchantRules by captureRepository.observeMerchantRules(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val pendingCaptures by captureRepository.observePendingCaptures(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val importBatches by portabilityRepository.observeImportBatches(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val insightsState by intelligenceRepository.observeInsights(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = InsightsState(0L, 0L, 0L, 0L, "—", "—", emptyList(), emptyList()))
    val healthState by intelligenceRepository.observeFinancialHealth(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = HealthScoreState(50, "Steady", 0, 0L, 0L, 0L, ""))
    val replayState by intelligenceRepository.observeMonthlyReplay(prefs.activePrincipalId, prefs.activeWorkspaceId)
        .collectAsStateWithLifecycle(initialValue = MonthlyReplayState(planningRepository.currentCycleKey(), 0L, 0L, 0L, 0, "—", "—"))

    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRouteId = backStackEntry?.destination?.route ?: SpendLogRoute.Home.id
    val currentRoute = SpendLogRoute.fromId(currentRouteId)

    var quickAddOpen by rememberSaveable { mutableStateOf(false) }
    var quickAddPreset by rememberSaveable { mutableStateOf<String?>(null) }
    var sharedReceiptUri by remember { mutableStateOf<Uri?>(null) }
    val showBottomNav = currentRoute != SpendLogRoute.Welcome

    val navigateToTopTab: (SpendLogRoute) -> Unit = { tab ->
        navController.navigate(tab.id) {
            popUpTo(navController.graph.findStartDestination().id) {
                saveState = true
            }
            launchSingleTop = true
            restoreState = true
        }
    }

    val navigateToRoute: (SpendLogRoute) -> Unit = { target ->
        if (target in SpendLogRoute.topLevelTabs) {
            navigateToTopTab(target)
        } else {
            navController.navigate(target.id) {
                launchSingleTop = true
            }
        }
    }

    val openQuickAdd: (String?) -> Unit = { preset ->
        quickAddPreset = preset
        quickAddOpen = true
    }

    LaunchedEffect(externalAction, isAuthorized, lockState.isLocked, prefs.activePrincipalId) {
        val action = externalAction
        if (action != null && isAuthorized && !lockState.isLocked &&
            (previousOwner == null || previousOwner == prefs.activePrincipalId)) {
            when (action) {
                is ExternalAction.OpenRoute -> navigateToRoute(action.route)
                is ExternalAction.OpenQuickAdd -> {
                    quickAddPreset = action.presetText
                    sharedReceiptUri = action.receiptUri
                    quickAddOpen = true
                }
            }
            onConsumeExternalAction()
        }
    }

    Row(modifier = Modifier.fillMaxSize()) {
            if (useRail && showBottomNav) {
                NavigationRail(
                    containerColor = SpendLogColors.Surface,
                    modifier = Modifier.statusBarsPadding(),
                    header = {
                        FloatingActionButton(
                            onClick = { openQuickAdd(null) },
                            containerColor = SpendLogColors.EmeraldAction,
                            contentColor = Color.White,
                            shape = CircleShape,
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = "Add transaction")
                        }
                    },
                ) {
                    BottomNavSlot.entries.filter { !it.isAction }.forEach { slot ->
                        val target = slot.route!!
                        NavigationRailItem(
                            selected = currentRoute == target,
                            onClick = { navigateToTopTab(target) },
                            icon = { Icon(slotIcon(slot), contentDescription = slot.label) },
                            label = { Text(slot.label) },
                        )
                    }
                }
            }

            Scaffold(
                modifier = Modifier.weight(1f),
                containerColor = SpendLogColors.Canvas,
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
                bottomBar = {
                    if (!useRail && showBottomNav) {
                        SpendLogBottomBar(
                            currentRoute = currentRoute,
                            onSelectTab = navigateToTopTab,
                            onOpenAdd = { openQuickAdd(null) },
                        )
                    }
                },
            ) { innerPadding ->
                NavHost(
                    navController = navController,
                    startDestination = SpendLogRoute.Home.id,
                    modifier = Modifier
                        .fillMaxSize()
                        .statusBarsPadding()
                        .padding(innerPadding),
                ) {
                    SpendLogRoute.entries.forEach { route ->
                        composable(route.id) {
                            when (route) {
                                SpendLogRoute.Home -> HomeScreen(
                                    dashboard = homeDashboard,
                                    masked = prefs.maskAmounts,
                                    onToggleMask = {
                                        scope.launch { prefsStore.setMaskAmounts(!prefs.maskAmounts) }
                                    },
                                    onNavigate = navigateToRoute,
                                    onOpenQuickAdd = openQuickAdd,
                                )
                                SpendLogRoute.Activity -> ActivityScreen(
                                    principalId = prefs.activePrincipalId,
                                    transactions = transactions,
                                    masked = prefs.maskAmounts,
                                    ledgerRepository = ledgerRepository,
                                    onRepeat = { tx ->
                                        openQuickAdd(
                                            "${tx.merchant}|${FinanceEngine.formatMinorToDecimal(tx.amountMinor)}",
                                        )
                                    },
                                    onNavigate = navigateToRoute,
                                    onOpenAdd = { openQuickAdd(null) },
                                )
                                SpendLogRoute.Accounts -> AccountsScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    currency = homeDashboard.currency,
                                    accounts = accountsWithBalances,
                                    masked = prefs.maskAmounts,
                                    ledgerRepository = ledgerRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.History -> HistoryScreen(
                                    principalId = prefs.activePrincipalId,
                                    deletedTransactions = deletedTransactions,
                                    ledgerRepository = ledgerRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Plan -> PlanScreen(
                                    overview = planOverview,
                                    budgets = budgets,
                                    goals = goals,
                                    masked = prefs.maskAmounts,
                                    onNavigate = navigateToRoute,
                                )
                                SpendLogRoute.Budgets -> BudgetsScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    budgets = budgets,
                                    masked = prefs.maskAmounts,
                                    planningRepository = planningRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Goals -> GoalsScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    goals = goals,
                                    masked = prefs.maskAmounts,
                                    planningRepository = planningRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Bills -> BillsScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    currency = homeDashboard.currency,
                                    accounts = accountsWithBalances.map { it.account },
                                    bills = bills,
                                    masked = prefs.maskAmounts,
                                    planningRepository = planningRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Challenges -> ChallengesScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    challenges = challenges,
                                    planningRepository = planningRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Salary -> SalaryPlannerScreen(
                                    overview = planOverview,
                                    masked = prefs.maskAmounts,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Cycle -> CycleCloseScreen(
                                    overview = planOverview,
                                    budgets = budgets,
                                    masked = prefs.maskAmounts,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Calendar -> FinancialCalendarScreen(
                                    bills = bills,
                                    masked = prefs.maskAmounts,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Forecast -> ForecastScreen(
                                    forecast = forecast,
                                    bills = bills,
                                    masked = prefs.maskAmounts,
                                    planningRepository = planningRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.People -> PeopleSplitsScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    currency = homeDashboard.currency,
                                    accounts = accountsWithBalances.map { it.account },
                                    splits = splits,
                                    masked = prefs.maskAmounts,
                                    planningRepository = planningRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Loans -> CardsAndLoansScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    currency = homeDashboard.currency,
                                    accounts = accountsWithBalances.map { it.account },
                                    loans = loans,
                                    masked = prefs.maskAmounts,
                                    planningRepository = planningRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Worth -> NetWorthScreen(
                                    netWorth = netWorth,
                                    masked = prefs.maskAmounts,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Rules -> RulesScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    rules = merchantRules,
                                    captureRepository = captureRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Detection -> DetectionScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    pendingCount = pendingCaptures.size,
                                    captureRepository = captureRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Evening -> EveningReviewScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    captures = pendingCaptures,
                                    masked = prefs.maskAmounts,
                                    captureRepository = captureRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Reminders -> RemindersScreen(
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Widgets -> WidgetsScreen(
                                    masked = prefs.maskAmounts,
                                    onToggleMask = {
                                        scope.launch { prefsStore.setMaskAmounts(!prefs.maskAmounts) }
                                    },
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Imports -> ImportsScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    currency = homeDashboard.currency,
                                    accounts = accountsWithBalances.map { it.account },
                                    batches = importBatches,
                                    portabilityRepository = portabilityRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Backup -> BackupScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    portabilityRepository = portabilityRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Insights -> InsightsScreen(
                                    insights = insightsState,
                                    masked = prefs.maskAmounts,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Health -> HealthScreen(
                                    health = healthState,
                                    masked = prefs.maskAmounts,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Replay -> ReplayScreen(
                                    replay = replayState,
                                    masked = prefs.maskAmounts,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Assistant -> AssistantScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    intelligenceRepository = intelligenceRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.More -> MoreScreen(
                                    onNavigate = navigateToRoute,
                                    onReplaySplash = { showSplash = true },
                                )
                                SpendLogRoute.Security -> SecurityScreen(
                                    lockState = lockState,
                                    onBack = { navController.popBackStack() },
                                    onUpdateSettings = { bio, timeout, hide, block ->
                                        appLockManager.configure(bio, timeout, hide, block)
                                        scope.launch {
                                            prefsStore.setSecuritySettings(bio, timeout, hide, block)
                                        }
                                    },
                                    onLockNow = { appLockManager.lockNow() },
                                )
                                SpendLogRoute.Welcome -> WelcomeScreen(
                                    authRepository = authRepository,
                                    showBack = prefs.hasCompletedOnboarding,
                                    onAuthenticated = {
                                        scope.launch { prefsStore.setOnboardingCompleted(true) }
                                        navigateToTopTab(SpendLogRoute.Home)
                                    },
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Updates -> UpdatesScreen(
                                    updateRepository = updateRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Profile -> ProfileScreen(
                                    user = currentUser,
                                    principalId = prefs.activePrincipalId,
                                    authRepository = authRepository,
                                    onOpenWelcome = { navigateToRoute(SpendLogRoute.Welcome) },
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Setup -> SetupScreen(
                                    authRepository = authRepository,
                                    onSaved = { navController.popBackStack() },
                                    onBack = { navController.popBackStack() },
                                )
                                SpendLogRoute.Sync -> SyncCenterScreen(
                                    principalId = prefs.activePrincipalId,
                                    workspaceId = prefs.activeWorkspaceId,
                                    pendingCount = pendingCount,
                                    conflicts = conflicts,
                                    syncRepository = syncRepository,
                                    onBack = { navController.popBackStack() },
                                )
                                else -> DestinationShellScreen(
                                    route = route,
                                    showBack = route !in SpendLogRoute.topLevelTabs,
                                    onBack = { navController.popBackStack() },
                                    onNavigate = navigateToRoute,
                                )
                            }
                        }
                    }
                }
            }
        }

        if (quickAddOpen) {
            QuickAddBottomSheet(
                principalId = prefs.activePrincipalId,
                workspaceId = prefs.activeWorkspaceId,
                currency = homeDashboard.currency,
                accounts = accountsWithBalances.map { it.account },
                presetHint = quickAddPreset,
                sharedReceiptUri = sharedReceiptUri,
                ledgerRepository = ledgerRepository,
                onDismiss = {
                    quickAddOpen = false
                    sharedReceiptUri = null
                },
            )
        }

        if (showSplash) {
            SpendLogSplashOverlay(
                reducedMotion = reducedMotion,
                onFinished = { showSplash = false },
            )
        }

        if (lockState.isLocked) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(SpendLogColors.Canvas),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    SpendLogRibbonLogo(size = 56.dp)
                    Text("SpendLog Locked", style = MaterialTheme.typography.headlineMedium, color = SpendLogColors.Ink)
                    Text("Verify biometrics or device PIN to view balances", style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.InkSecondary)
                    lockError?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = SpendLogColors.Rose)
                    }
                    Button(
                        onClick = {
                            lockError = null
                            BiometricHelper.authenticate(
                                activity = activity,
                                onSuccess = { appLockManager.unlock() },
                                onFailure = { lockError = it },
                            )
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                    ) {
                        Text("Unlock with Biometrics / PIN")
                    }
                }
            }
        }
    }
}

@Composable
private fun SpendLogBottomBar(
    currentRoute: SpendLogRoute,
    onSelectTab: (SpendLogRoute) -> Unit,
    onOpenAdd: () -> Unit,
) {
    Surface(
        color = SpendLogColors.Surface,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.navigationBarsPadding()) {
            HorizontalDivider(color = SpendLogColors.Border)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(68.dp)
                    .padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                BottomNavSlot.entries.forEach { slot ->
                    if (slot.isAction) {
                        Box(
                            modifier = Modifier.weight(1f),
                            contentAlignment = Alignment.Center,
                        ) {
                            FloatingActionButton(
                                onClick = onOpenAdd,
                                shape = CircleShape,
                                containerColor = SpendLogColors.EmeraldAction,
                                contentColor = Color.White,
                                elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 2.dp),
                                modifier = Modifier
                                    .size(48.dp)
                                    .semantics { contentDescription = "Add transaction" },
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = null)
                            }
                        }
                    } else {
                        val target = slot.route!!
                        val selected = currentRoute == target
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    onClick = { onSelectTab(target) },
                                ),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (selected) SpendLogColors.SoftMint else Color.Transparent)
                                    .padding(horizontal = 14.dp, vertical = 4.dp),
                            ) {
                                Icon(
                                    imageVector = slotIcon(slot),
                                    contentDescription = slot.label,
                                    tint = if (selected) SpendLogColors.EmeraldAction else SpendLogColors.InkSecondary,
                                    modifier = Modifier.size(22.dp),
                                )
                            }
                            Text(
                                text = slot.label,
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                ),
                                color = if (selected) SpendLogColors.EmeraldAction else SpendLogColors.InkSecondary,
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun slotIcon(slot: BottomNavSlot): ImageVector = when (slot) {
    BottomNavSlot.Home -> Icons.Rounded.Home
    BottomNavSlot.Activity -> Icons.Rounded.SwapHoriz
    BottomNavSlot.Add -> Icons.Rounded.Add
    BottomNavSlot.Plan -> Icons.Rounded.PieChart
    BottomNavSlot.More -> Icons.Rounded.GridView
}
