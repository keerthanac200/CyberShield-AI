import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Menu, Search, X } from 'lucide-react';
import DemoBadge from './DemoBadge.jsx';
import BackendStatusBadge from './BackendStatusBadge.jsx';
import { useLocalSettings } from '../hooks/useLocalSettings.js';

function getInitials(name) {
  if (!name || typeof name !== 'string') return 'CS';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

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
    function handleKeyDown(event) {
      if (event.key === 'Escape') setShowNotifications(false);
    }
    if (showNotifications) {
      document.addEventListener('mousedown', handleOutsideClick);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showNotifications]);

  return (
    <header className="sticky top-0 z-30 border-b border-[#E6E5DF] bg-white/95 backdrop-blur-[2px]">
      <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Left: mobile menu + breadcrumb title */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#E6E5DF] bg-white text-[#4B5565] hover:bg-[#F3F1EB] hover:text-[#202938] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="flex min-w-0 items-baseline gap-2.5">
            <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[#202938] sm:text-base">
              {title}
            </h1>
            {subtitle && (
              <span className="hidden truncate text-xs text-[#697586] xl:inline">
                &middot; {subtitle}
              </span>
            )}
          </div>
        </div>

        {/* Right: search, backend status, notifications, profile */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="relative hidden md:block">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8892A2]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search records..."
              aria-label="Search sample records"
              className="cs-input h-8 w-52 pl-8 pr-7 text-[13px] xl:w-64"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8892A2] hover:text-[#202938]"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <BackendStatusBadge className="hidden lg:inline-flex" showRetry />

          {/* Notification bell popover */}
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setShowNotifications((prev) => !prev)}
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E6E5DF] bg-white text-[#4B5565] transition-colors hover:bg-[#F3F1EB] hover:text-[#202938] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40"
              aria-label="View demo notification summary"
              aria-expanded={showNotifications}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              <span
                className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#315E91]"
                aria-hidden="true"
              />
            </button>

            {showNotifications && (
              <div
                className="absolute right-0 mt-2 w-72 rounded-lg border border-[#E6E5DF] bg-white p-4"
                style={{ boxShadow: '0 12px 32px rgba(32, 41, 56, 0.12), 0 2px 6px rgba(32, 41, 56, 0.06)' }}
              >
                <div className="mb-2 flex items-center justify-between border-b border-[#EEEDE8] pb-2">
                  <span className="text-xs font-semibold text-[#202938]">
                    Notifications
                  </span>
                  <DemoBadge label="Sample" tone="slate" />
                </div>
                <p className="text-xs leading-relaxed text-[#697586]">
                  Real-time alerting is not connected. Review the sample alerts table
                  on the Dashboard to explore placeholder entries.
                </p>
              </div>
            )}
          </div>

          <div className="hidden h-5 w-px bg-[#E6E5DF] sm:block" aria-hidden="true" />

          {/* Profile link synced with LocalSettingsContext */}
          <Link
            to="/settings"
            className="flex items-center gap-2 rounded-md border border-transparent py-1 pl-1 pr-2 transition-colors hover:border-[#E6E5DF] hover:bg-[#F3F1EB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40"
            title={`${settings.displayName} — ${settings.roleLabel}`}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#C9D8E8] bg-[#EEF3F9] text-[11px] font-semibold text-[#315E91]">
              {getInitials(settings.displayName)}
            </div>
            <div className="hidden leading-tight sm:block">
              <p className="max-w-[120px] truncate text-xs font-semibold text-[#202938]">
                {settings.displayName}
              </p>
              <p className="max-w-[120px] truncate text-[11px] text-[#697586]">
                {settings.roleLabel}
              </p>
            </div>
          </Link>
        </div>
      </div>

      {/* Mobile search bar */}
      <div className="border-t border-[#EEEDE8] bg-[#F8F7F3] px-4 py-2 md:hidden">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8892A2]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search alerts, threats, reports..."
            aria-label="Search sample records"
            className="cs-input h-8 w-full pl-8 pr-7 text-[13px]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8892A2] hover:text-[#202938]"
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
