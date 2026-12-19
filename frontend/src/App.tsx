import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShell } from './components/layout/AppShell';
import { HomePage } from './pages/HomePage';
import { OverviewPage } from './pages/OverviewPage';
import { AIWorkspacePage } from './pages/AIWorkspacePage';
import { WebResearchPage } from './pages/WebResearchPage';
import { SentinelPage } from './pages/SentinelPage';
import { ScenarioLabPage } from './pages/ScenarioLabPage';
import {
  BusinessIntelligencePage,
  OrdersPage,
  InventoryPage,
  FinancialIntelligencePage,
} from './pages/OperationalPages';
import {
  ExceptionsPage,
  ActionsPage,
  AgentActivityPage,
  SettingsPage,
} from './pages/GovernancePages';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppShell>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/overview" element={<OverviewPage />} />
            <Route path="/workspace" element={<AIWorkspacePage />} />
            <Route path="/bi" element={<BusinessIntelligencePage />} />
            <Route path="/research" element={<WebResearchPage />} />
            <Route path="/sentinel" element={<SentinelPage />} />
            <Route path="/scenarios" element={<ScenarioLabPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/finance" element={<FinancialIntelligencePage />} />
            <Route path="/exceptions" element={<ExceptionsPage />} />
            <Route path="/actions" element={<ActionsPage />} />
            <Route path="/agents" element={<AgentActivityPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
