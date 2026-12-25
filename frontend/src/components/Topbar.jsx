import { useEffect, useRef, useState } from 'react';
import { Bell, Menu, Search, User, X } from 'lucide-react';
import DemoBadge from './DemoBadge.jsx';
import BackendStatusBadge from './BackendStatusBadge.jsx';
import { useLocalSettings } from '../hooks/useLocalSettings.js';

export default function Topbar({
  title,
  subtitle,
  searchQuery,
  onSearchChange,
  onOpenSidebar,
}) {
  const [showNotifications, setShowNotifications] = useState(false);
  const popoverRef = useRef(null);
  const { settings } = useLocalSettings();

  useEffect(() => {
    function handleOutsideClick(event) {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        setShowNotifications(false);
      }
    }
    if (showNotifications) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showNotifications]);

  return (
    <header className="sticky top-0 z-30 border-b border-navy-700/70 bg-[#060d1f]/85 backdrop-blur-xl">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Left: menu button + page title */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-navy-700 bg-navy-900 text-slate-300 hover:border-cyan-500/40 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight text-white sm:text-xl">
              {title}
            </h1>
            {subtitle && (
              <p className="hidden truncate text-xs text-slate-400 sm:block">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {/* Right: search field, demo indicator, notifications, profile */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="relative hidden md:block">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search alerts, threats, reports..."
              aria-label="Search sample records"
              className="h-9 w-56 rounded-lg border border-navy-700 bg-navy-900/90 pl-9 pr-8 text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 xl:w-72"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <BackendStatusBadge className="hidden lg:inline-flex" showRetry />
          <DemoBadge label="Demo Metrics" tone="amber" className="hidden xl:inline-flex" />

          {/* Notification bell popover */}
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setShowNotifications((prev) => !prev)}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-navy-700 bg-navy-900/90 text-slate-300 transition-colors hover:border-cyan-500/40 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              aria-label="View demo notification summary"
              aria-expanded={showNotifications}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              <span
                className="absolute right-2 top-2 h-2 w-2 rounded-full bg-cyan-400 ring-2 ring-navy-900"
                aria-hidden="true"
              />
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl border border-navy-700 bg-navy-900 p-4 shadow-2xl shadow-black/50">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    Notifications
                  </span>
                  <DemoBadge label="Sample" tone="slate" />
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  Real-time alerting is not connected yet. Review the sample alerts
                  table on the dashboard to explore placeholder entries.
                </p>
              </div>
            )}
          </div>

          {/* Profile area */}
          <div className="flex items-center gap-2.5 rounded-xl border border-navy-700/80 bg-navy-900/90 py-1.5 pl-1.5 pr-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600/40 to-cyan-500/30 text-cyan-300 ring-1 ring-cyan-500/30">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="hidden leading-tight sm:block">
              <p className="text-xs font-semibold text-slate-100">
                {settings.displayName}
              </p>
              <p className="text-[11px] text-slate-400">
                {settings.roleLabel}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Compact mobile search bar */}
      <div className="border-t border-navy-700/50 px-4 py-2.5 md:hidden">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search alerts, threats, reports..."
            aria-label="Search sample records"
            className="h-9 w-full rounded-lg border border-navy-700 bg-navy-900/90 pl-9 pr-8 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
