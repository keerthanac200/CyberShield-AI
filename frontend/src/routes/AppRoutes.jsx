import { Route, Routes } from 'react-router-dom';
import { BackendStatusProvider } from '../context/BackendStatusContext.jsx';
import { LocalSettingsProvider } from '../context/LocalSettingsContext.jsx';
import InitialLoaderOverlay from '../components/InitialLoaderOverlay.jsx';
import MainLayout from '../layouts/MainLayout.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import ThreatDetectionPage from '../pages/ThreatDetectionPage.jsx';
import SecurityAnalysisPage from '../pages/SecurityAnalysisPage.jsx';
import EmergencyAssistancePage from '../pages/EmergencyAssistancePage.jsx';
import ReportsPage from '../pages/ReportsPage.jsx';
import SettingsPage from '../pages/SettingsPage.jsx';
import NotFoundPage from '../pages/NotFoundPage.jsx';

export default function AppRoutes() {
  return (
    <BackendStatusProvider>
      <LocalSettingsProvider>
        <InitialLoaderOverlay />
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/threat-detection" element={<ThreatDetectionPage />} />
            <Route path="/security-analysis" element={<SecurityAnalysisPage />} />
            <Route path="/emergency" element={<EmergencyAssistancePage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </LocalSettingsProvider>
    </BackendStatusProvider>
  );
}
