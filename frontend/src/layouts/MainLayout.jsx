import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from '../components/Sidebar.jsx';
import Topbar from '../components/Topbar.jsx';
import { PAGE_METADATA } from '../data/dashboardData.js';

export default function MainLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { pathname } = useLocation();

  const meta = PAGE_METADATA[pathname] || {
    title: 'CyberShield AI',
    subtitle: 'Security dashboard UI preview',
  };

  return (
    <div className="min-h-screen bg-transparent text-slate-100">
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

      <div className="flex min-h-screen flex-col lg:pl-64">
        <Topbar
          title={meta.title}
          subtitle={meta.subtitle}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenSidebar={() => setIsSidebarOpen(true)}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <Outlet context={{ searchQuery, setSearchQuery }} />
        </main>

        <footer className="border-t border-navy-700/60 px-4 py-4 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-2 text-xs text-slate-500 sm:flex-row">
            <p>CyberShield AI &mdash; Stage 4 API Integration</p>
            <p>Live analysis &amp; emergency APIs &bull; Dashboard metrics &amp; reports are demo data</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
