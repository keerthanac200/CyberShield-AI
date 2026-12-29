import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from '../components/Sidebar.jsx';
import Topbar from '../components/Topbar.jsx';
import { PAGE_METADATA } from '../data/dashboardData.js';
import { useLocalSettings } from '../hooks/useLocalSettings.js';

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
  const { pathname } = useLocation();
  const { settings } = useLocalSettings();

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
