import React, { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { TransactionDTO } from '@spendlog/contracts';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { WorkspaceProvider } from '../context/WorkspaceContext';
import { AuthPage } from '../features/auth/AuthPage';
import { OnboardingPage } from '../features/onboarding/OnboardingPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { SecuritySettingsPage } from '../features/settings/SecuritySettingsPage';
import { NotificationsSettingsPage } from '../features/settings/NotificationsSettingsPage';
import { DataSettingsPage } from '../features/settings/DataSettingsPage';
import { AndroidCompanionPage } from '../features/settings/AndroidCompanionPage';
import { DemoSettingsPage } from '../features/settings/DemoSettingsPage';
import { NotFoundPage } from '../features/common/NotFoundPage';
import { OverviewPage } from '../features/overview/OverviewPage';
import { ForecastPage } from '../features/forecast/ForecastPage';
import { ScenariosPage } from '../features/forecast/ScenariosPage';
import { AccuracyPage } from '../features/forecast/AccuracyPage';
import { AnalyticsPage } from '../features/analytics/AnalyticsPage';
import { HealthPage } from '../features/analytics/HealthPage';
import { ReplayPage } from '../features/analytics/ReplayPage';
import { ExportPage } from '../features/analytics/ExportPage';
import { AssistantPage } from '../features/assistant/AssistantPage';
import { InboxPage } from '../features/inbox/InboxPage';
import { TransactionsPage } from '../features/transactions/TransactionsPage';
import { ImportPage } from '../features/transactions/ImportPage';
import { MerchantsPage } from '../features/transactions/MerchantsPage';
import { RulesPage } from '../features/transactions/RulesPage';
import { HistoryPage } from '../features/transactions/HistoryPage';
import { AccountsPage } from '../features/accounts/AccountsPage';
import { CreditLoansPage } from '../features/accounts/CreditLoansPage';
import { PeoplePage } from '../features/accounts/PeoplePage';
import { NetWorthPage } from '../features/accounts/NetWorthPage';
import { BudgetsPage } from '../features/planning/BudgetsPage';
import { GoalsPage } from '../features/planning/GoalsPage';
import { RecurringPage } from '../features/planning/RecurringPage';
import { CalendarPage } from '../features/planning/CalendarPage';
import { ChallengesPage } from '../features/planning/ChallengesPage';
import { CycleClosePage } from '../features/planning/CycleClosePage';
import { TransactionComposerModal } from '../features/transactions/TransactionComposerModal';

function Protected({ children }: { children: React.ReactNode }) {
  const { user, initializing } = useAuth();
  if (initializing) {
    return (
      <div className="min-h-screen bg-[#F4F9F6] flex items-center justify-center text-[#586D67] text-[14px]">
        Loading SpendLog...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function AuthenticatedRoutes() {
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionDTO | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const openAdd = () => {
    setEditingTx(null);
    setComposerOpen(true);
  };
  const openEdit = (tx: TransactionDTO) => {
    setEditingTx(tx);
    setComposerOpen(true);
  };

  return (
    <>
      <Routes>
        <Route path="/onboarding" element={<Protected><OnboardingPage /></Protected>} />
        <Route path="/" element={<Protected><OverviewPage key={refreshToken} onOpenAdd={openAdd} /></Protected>} />
        <Route path="/transactions" element={<Protected><TransactionsPage onOpenAdd={openAdd} onEdit={openEdit} refreshToken={refreshToken} /></Protected>} />
        <Route path="/transactions/import" element={<Protected><ImportPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/transactions/merchants" element={<Protected><MerchantsPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/transactions/rules" element={<Protected><RulesPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/transactions/history" element={<Protected><HistoryPage onOpenAdd={openAdd} /></Protected>} />

        <Route path="/accounts" element={<Protected><AccountsPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/accounts/credit" element={<Protected><CreditLoansPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/accounts/people" element={<Protected><PeoplePage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/accounts/net-worth" element={<Protected><NetWorthPage onOpenAdd={openAdd} /></Protected>} />

        <Route path="/planning/budgets" element={<Protected><BudgetsPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/planning/goals" element={<Protected><GoalsPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/planning/recurring" element={<Protected><RecurringPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/planning/calendar" element={<Protected><CalendarPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/planning/challenges" element={<Protected><ChallengesPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/planning/close" element={<Protected><CycleClosePage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/forecast" element={<Protected><ForecastPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/forecast/scenarios" element={<Protected><ScenariosPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/forecast/accuracy" element={<Protected><AccuracyPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/analytics" element={<Protected><AnalyticsPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/analytics/health" element={<Protected><HealthPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/analytics/replay" element={<Protected><ReplayPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/analytics/export" element={<Protected><ExportPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/assistant" element={<Protected><AssistantPage onOpenAdd={openAdd} /></Protected>} />
        <Route path="/inbox" element={<Protected><InboxPage onOpenAdd={openAdd} /></Protected>} />

        <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
        <Route path="/settings/security" element={<Protected><SecuritySettingsPage /></Protected>} />
        <Route path="/settings/notifications" element={<Protected><NotificationsSettingsPage /></Protected>} />
        <Route path="/settings/data" element={<Protected><DataSettingsPage /></Protected>} />
        <Route path="/settings/android" element={<Protected><AndroidCompanionPage /></Protected>} />
        <Route path="/settings/demo" element={<Protected><DemoSettingsPage /></Protected>} />
        <Route path="/profile" element={<Protected><ProfilePage /></Protected>} />
        <Route path="*" element={<Protected><NotFoundPage /></Protected>} />
      </Routes>

      <TransactionComposerModal
        open={composerOpen}
        editing={editingTx}
        onClose={() => setComposerOpen(false)}
        onSaved={() => setRefreshToken((n) => n + 1)}
      />
    </>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <WorkspaceProvider>
          <Routes>
            <Route path="/login" element={<AuthPage modeOverride="login" />} />
            <Route path="/register" element={<AuthPage modeOverride="register" />} />
            <Route path="/forgot-password" element={<AuthPage modeOverride="forgot" />} />
            <Route path="/reset-password/:token" element={<AuthPage modeOverride="reset" />} />
            <Route path="/verify-email/:token" element={<AuthPage modeOverride="verify" />} />
            <Route path="*" element={<AuthenticatedRoutes />} />
          </Routes>
        </WorkspaceProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
