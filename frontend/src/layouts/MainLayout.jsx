import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Info, X } from 'lucide-react';
import Sidebar from '../components/Sidebar.jsx';
import Topbar from '../components/Topbar.jsx';
import { PAGE_METADATA } from '../data/dashboardData.js';
import { useLocalSettings } from '../hooks/useLocalSettings.js';
import { onSessionReplaced } from '../services/authService.js';

const SIDEBAR_STORAGE_KEY = 'cybershield_sidebar_collapsed';

function readInitialCollapsed() {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function MainLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(readInitialCollapsed);
  const [searchQuery, setSearchQuery] = useState('');
  const [sessionNotice, setSessionNotice] = useState(null);
  const { pathname } = useLocation();
  const { settings } = useLocalSettings();

  useEffect(() => {
    const unsubscribe = onSessionReplaced(({ reason }) => {
      setSessionNotice({
        reason: reason || 'expired_or_revoked',
        message:
          'Your previous session ended, so a new anonymous session was started. Reports from the previous session are no longer accessible.',
        detail:
          reason === 'stale_refresh_token'
            ? 'Your refresh token could not be reused safely. Reports remain tied to the previous installation session.'
            : 'Reports remain tied to the previous installation session and were not deleted.',
      });
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(isCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [isCollapsed]);

  const meta = PAGE_METADATA[pathname] || {
    title: 'CyberShield AI',
    subtitle: 'Cyber safety platform',
  };

  return (
    <div
      data-reduced-motion={settings.reducedMotion ? 'true' : 'false'}
      className="min-h-screen bg-[#F8F9FB] text-[#1E2430]"
    >
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        isCollapsed={isCollapsed}
        onToggleCollapse={() => setIsCollapsed((prev) => !prev)}
      />

      <div
        className={`flex min-h-screen flex-col transition-[padding] duration-200 ease-out ${
          isCollapsed ? 'lg:pl-[70px]' : 'lg:pl-[250px]'
        }`}
      >
        <Topbar
          title={meta.title}
          subtitle={meta.subtitle}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenSidebar={() => setIsSidebarOpen(true)}
        />

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
          {sessionNotice && (
            <div
              role="status"
              aria-live="polite"
              className="mb-5 flex items-start justify-between gap-3 rounded-lg border border-[#EBD9AE] bg-[#FDF8EC] px-4 py-3 text-xs text-[#6B4F10]"
            >
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#826016]" aria-hidden="true" />
                <div className="space-y-0.5">
                  <p className="font-medium text-[#543E0C]">{sessionNotice.message}</p>
                  <p className="text-[11.5px] text-[#7A5B15]">{sessionNotice.detail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSessionNotice(null)}
                aria-label="Dismiss session notification"
                className="rounded-md p-1 text-[#826016] hover:bg-[#F5E8C7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#826016]/40"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          <Outlet context={{ searchQuery, setSearchQuery }} />
        </main>

        <footer className="border-t border-[#E5E9F0] bg-white px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1380px] flex-col items-start justify-between gap-1 text-xs text-[#64748B] sm:flex-row sm:items-center">
            <p className="font-medium text-[#334155]">CyberShield AI</p>
            <p>
              Message analysis, screenshot OCR, saved reports &amp; verified emergency guidance
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
