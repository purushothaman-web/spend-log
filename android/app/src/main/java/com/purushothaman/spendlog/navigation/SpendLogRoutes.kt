package com.purushothaman.spendlog.navigation

enum class SpendLogRoute(
    val id: String,
    val title: String,
    val phaseTag: String,
) {
    Home("home", "Home", "10A"),
    Activity("activity", "Activity", "10A"),
    Plan("plan", "Plan", "10B"),
    More("more", "More", "08"),
    Accounts("accounts", "Accounts", "10A"),
    Budgets("budgets", "Budgets", "10B"),
    Goals("goals", "Savings Goals", "10B"),
    Salary("salary", "Salary Planner", "10B"),
    Cycle("cycle", "Cycle Close", "10B"),
    Bills("bills", "Bills & Subscriptions", "10B"),
    Calendar("calendar", "Financial Calendar", "10B"),
    Forecast("forecast", "Forecast", "10C"),
    People("people", "People & Splits", "10C"),
    Loans("loans", "Cards & Loans", "10C"),
    Worth("worth", "Net Worth", "10C"),
    Challenges("challenges", "Challenges", "10B"),
    Insights("insights", "Insights", "12"),
    Health("health", "Financial Health", "12"),
    Replay("replay", "Monthly Replay", "12"),
    Assistant("assistant", "Assistant", "12"),
    Rules("rules", "Merchant Rules", "11A"),
    Imports("imports", "Statements & Imports", "11C"),
    Evening("evening", "Evening Review", "11A"),
    History("history", "Transaction History", "10A"),
    Sync("sync", "Sync Center", "09C"),
    Detection("detection", "Payment Applications", "11A"),
    Security("security", "Security", "09A"),
    Widgets("widgets", "Widgets", "11B"),
    Reminders("reminders", "Reminders", "11B"),
    Welcome("welcome", "Welcome & Sign In", "09B"),
    Profile("profile", "Profile", "09B"),
    Setup("setup", "Preferences & Setup", "09A"),
    Backup("backup", "Backup & Restore", "11C"),
    Updates("updates", "Application Updates", "14"),
    ;

    companion object {
        val topLevelTabs = listOf(Home, Activity, Plan, More)

        fun fromId(id: String?): SpendLogRoute =
            entries.firstOrNull { it.id == id } ?: Home
    }
}

enum class BottomNavSlot(val label: String, val isAction: Boolean, val route: SpendLogRoute?) {
    Home("Home", false, SpendLogRoute.Home),
    Activity("Activity", false, SpendLogRoute.Activity),
    Add("Add transaction", true, null),
    Plan("Plan", false, SpendLogRoute.Plan),
    More("More", false, SpendLogRoute.More),
}
