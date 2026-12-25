import { NavLink } from 'react-router-dom';
import {
  FileBarChart2,
  Info,
  LayoutDashboard,
  LifeBuoy,
  ScanSearch,
  Settings,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { NAV_ITEMS } from '../data/dashboardData.js';
import { useBackendHealth } from '../hooks/useBackendHealth.js';

const ICON_MAP = {
  LayoutDashboard,
  ShieldAlert,
  ScanSearch,
  LifeBuoy,
  FileBarChart2,
  Settings,
};

export default function Sidebar({ isOpen, onClose }) {
  const { status } = useBackendHealth();
  return (
    <>
      {/* Mobile / tablet overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#030712]/70 backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Sidebar navigation"
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-navy-700/80 bg-[#081226]/95 backdrop-blur-xl transition-transform duration-200 ease-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0 shadow-2xl shadow-black/60' : '-translate-x-full'
        }`}
      >
        {/* Brand header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-navy-700/70 px-5">
          <NavLink
            to="/"
            onClick={onClose}
            className="flex items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-lg"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-cyan-400 shadow-lg shadow-cyan-500/20">
              <ShieldCheck className="h-5 w-5 text-slate-950 stroke-[2.2]" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <span className="block text-[15px] font-bold tracking-tight text-white">
                CyberShield <span className="text-cyan-400">AI</span>
              </span>
              <span className="block text-[11px] font-medium text-slate-400">
                Security Operations
              </span>
            </div>
          </NavLink>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-navy-800 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation links */}
        <div className="flex-1 overflow-y-auto px-3 py-5">
          <p className="mb-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
          <nav aria-label="Main navigation" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = ICON_MAP[item.iconName] || LayoutDashboard;
              return (
                <NavLink
                  key={item.id}
                  to={item.path}
                  end={item.path === '/'}
                  onClick={onClose}
                  className={({ isActive }) =>
                    `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      isActive
                        ? 'bg-gradient-to-r from-blue-600/25 via-cyan-500/15 to-transparent text-white shadow-inner shadow-cyan-500/10 ring-1 ring-cyan-500/25'
                        : 'text-slate-400 hover:bg-navy-800/70 hover:text-slate-100'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span
                          className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.6)]"
                          aria-hidden="true"
                        />
                      )}
                      <Icon
                        className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                          isActive
                            ? 'text-cyan-400'
                            : 'text-slate-400 group-hover:text-cyan-300'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Footer backend & demo disclaimer card */}
        <div className="shrink-0 border-t border-navy-700/70 p-4">
          <div className="rounded-xl border border-cyan-500/20 bg-navy-850/90 p-3.5">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-100">
                  {status === 'online'
                    ? 'Backend Connected'
                    : status === 'checking'
                      ? 'Checking Backend...'
                      : 'Backend Unavailable'}
                </p>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  Analyzers &amp; emergency tools use live APIs. Dashboard KPIs, charts,
                  and reports remain static demo data.
                </p>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
