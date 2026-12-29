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
    <header className="sticky top-0 z-30 border-b border-[#E5E9F0] bg-white/95 backdrop-blur-xs">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Left: mobile menu + breadcrumb title */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E9F0] bg-white text-[#475569] transition-colors hover:bg-[#F3F5F8] hover:text-[#1E2430] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30 lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="flex min-w-0 items-baseline gap-2.5">
            <h1 className="truncate text-[16px] font-semibold tracking-[-0.015em] text-[#1E2430]">
              {title}
            </h1>
            {subtitle && (
              <span className="hidden truncate text-xs text-[#64748B] xl:inline">
                &middot; {subtitle}
              </span>
            )}
          </div>
        </div>

        {/* Right: search, backend status, notifications, profile */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="relative hidden md:block">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search..."
              aria-label="Search records"
              className="cs-input h-9 w-52 pl-8 pr-7 text-[13px] xl:w-60"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#1E2430]"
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
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E9F0] bg-white text-[#475569] transition-colors hover:bg-[#F3F5F8] hover:text-[#1E2430] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
              aria-label="View notifications"
              aria-expanded={showNotifications}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              <span
                className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#2E5E96]"
                aria-hidden="true"
              />
            </button>

            {showNotifications && (
              <div
                className="cs-pastel-pop-in absolute right-0 mt-2 w-72 rounded-xl border border-[#E5E9F0] bg-white p-4"
                style={{ boxShadow: '0 12px 28px rgba(15, 23, 42, 0.10), 0 2px 6px rgba(15, 23, 42, 0.04)' }}
              >
                <div className="mb-2 flex items-center justify-between border-b border-[#EDF0F5] pb-2">
                  <span className="text-xs font-semibold text-[#1E2430]">
                    Notifications
                  </span>
                  <DemoBadge label="Info" tone="blue" />
                </div>
                <p className="text-xs leading-relaxed text-[#64748B]">
                  Real-time push alerts are not configured. Visit the{' '}
                  <Link
                    to="/reports"
                    onClick={() => setShowNotifications(false)}
                    className="font-medium text-[#2E5E96] underline underline-offset-2"
                  >
                    Reports page
                  </Link>{' '}
                  to view saved analysis results.
                </p>
              </div>
            )}
          </div>

          <div className="hidden h-5 w-px bg-[#E5E9F0] sm:block" aria-hidden="true" />

          <Link
            to="/settings"
            className="flex items-center gap-2 rounded-lg border border-transparent py-1 pl-1 pr-2 transition-colors hover:border-[#E5E9F0] hover:bg-[#F8F9FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
            title={`${settings.displayName} — ${settings.roleLabel}`}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#D2E2F2] bg-[#EDF4FB] text-[11px] font-semibold text-[#2E5E96]">
              {getInitials(settings.displayName)}
            </div>
            <div className="hidden leading-tight sm:block">
              <p className="max-w-[120px] truncate text-xs font-semibold text-[#1E2430]">
                {settings.displayName}
              </p>
              <p className="max-w-[120px] truncate text-[10.5px] text-[#64748B]">
                {settings.roleLabel}
              </p>
            </div>
          </Link>
        </div>
      </div>

      {/* Mobile search bar */}
      <div className="border-t border-[#EDF0F5] bg-[#F8F9FB] px-4 py-2 md:hidden">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search..."
            aria-label="Search records"
            className="cs-input h-9 w-full pl-8 pr-7 text-[13px]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#1E2430]"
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
