import { NavLink } from 'react-router-dom';
import {
  FileBarChart2,
  LayoutDashboard,
  LifeBuoy,
  PanelLeftClose,
  PanelLeftOpen,
  ScanSearch,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import { NAV_ITEMS } from '../data/dashboardData.js';
import { useBackendHealth } from '../hooks/useBackendHealth.js';
import CyberShieldLogo from './CyberShieldLogo.jsx';

const ICON_MAP = {
  LayoutDashboard,
  ShieldAlert,
  ScanSearch,
  LifeBuoy,
  FileBarChart2,
  Settings,
};

const PRIMARY_IDS = new Set(['dashboard', 'security-analysis', 'emergency']);
const PREVIEW_IDS = new Set(['threat-detection', 'reports']);
const SYSTEM_IDS = new Set(['settings']);

const STATUS_DOT = {
  online: 'bg-[#2A855C]',
  checking: 'bg-[#C28B20] animate-pulse',
  offline: 'bg-[#C53030]',
};

const STATUS_LABEL = {
  online: 'Backend connected',
  checking: 'Checking API…',
  offline: 'Backend offline',
};

function NavGroup({ label, items, isCollapsed, onClose }) {
  if (!items.length) return null;

  return (
    <div className="space-y-1">
      {!isCollapsed ? (
        <p className="px-2.5 pb-1 text-[11px] font-medium tracking-wide text-[#8892A2] uppercase">
          {label}
        </p>
      ) : (
        <div className="mx-auto my-2 h-px w-6 bg-[#E6E5DF]" aria-hidden="true" />
      )}

      <div className="space-y-0.5">
        {items.map((item) => {
          const Icon = ICON_MAP[item.iconName] || LayoutDashboard;
          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              onClick={onClose}
              title={isCollapsed ? item.label : undefined}
              aria-label={isCollapsed ? item.label : undefined}
              className={({ isActive }) =>
                `group relative flex items-center rounded-md text-[13.5px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 ${
                  isCollapsed ? 'h-9 w-9 mx-auto justify-center' : 'gap-2.5 px-2.5 py-2'
                } ${
                  isActive
                    ? 'bg-[#EEF3F9] text-[#315E91]'
                    : 'text-[#4B5565] hover:bg-[#F3F1EB] hover:text-[#202938]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && !isCollapsed && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-[#315E91]"
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                      isActive
                        ? 'text-[#315E91]'
                        : 'text-[#697586] group-hover:text-[#202938]'
                    }`}
                    strokeWidth={isActive ? 2.1 : 1.75}
                    aria-hidden="true"
                  />
                  {!isCollapsed && (
                    <span className="truncate">{item.label}</span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </div>
  );
}

export default function Sidebar({
  isOpen,
  onClose,
  isCollapsed = false,
  onToggleCollapse,
}) {
  const { status } = useBackendHealth();

  const primaryItems = [
    ...NAV_ITEMS.filter((i) => i.id === 'dashboard'),
    ...NAV_ITEMS.filter((i) => i.id === 'security-analysis'),
    ...NAV_ITEMS.filter((i) => i.id === 'emergency'),
  ].filter((i) => PRIMARY_IDS.has(i.id));

  const previewItems = NAV_ITEMS.filter((i) => PREVIEW_IDS.has(i.id));
  const systemItems = NAV_ITEMS.filter((i) => SYSTEM_IDS.has(i.id));

  return (
    <>
      {/* Mobile / tablet backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#202938]/25 transition-opacity lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Sidebar navigation"
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[#E6E5DF] bg-white transition-[transform,width] duration-200 ease-out lg:translate-x-0 ${
          isCollapsed ? 'w-[248px] lg:w-[68px]' : 'w-[248px]'
        } ${
          isOpen
            ? 'translate-x-0 shadow-[0_12px_32px_rgba(32,41,56,0.14)] lg:shadow-none'
            : '-translate-x-full'
        }`}
      >
        {/* Brand header */}
        <div
          className={`flex h-14 shrink-0 items-center border-b border-[#E6E5DF] ${
            isCollapsed ? 'justify-between px-4 lg:justify-center lg:px-0' : 'justify-between px-4'
          }`}
        >
          <NavLink
            to="/"
            onClick={onClose}
            className="flex items-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40"
            title="CyberShield AI"
          >
            {isCollapsed ? (
              <>
                <span className="hidden lg:inline-flex">
                  <CyberShieldLogo variant="compact" size={28} decorative />
                </span>
                <span className="inline-flex lg:hidden">
                  <CyberShieldLogo
                    variant="horizontal"
                    size={32}
                    subtitle="Cyber Safety Platform"
                  />
                </span>
              </>
            ) : (
              <CyberShieldLogo
                variant="horizontal"
                size={32}
                subtitle="Cyber Safety Platform"
              />
            )}
          </NavLink>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[#697586] hover:bg-[#F3F1EB] hover:text-[#202938] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation links */}
        <nav
          aria-label="Main navigation"
          className={`flex-1 space-y-5 overflow-y-auto py-4 ${
            isCollapsed ? 'px-3 lg:px-2' : 'px-3'
          }`}
        >
          <NavGroup
            label="Platform"
            items={primaryItems}
            isCollapsed={isCollapsed}
            onClose={onClose}
          />
          <NavGroup
            label="Demo Console"
            items={previewItems}
            isCollapsed={isCollapsed}
            onClose={onClose}
          />
          <NavGroup
            label="System"
            items={systemItems}
            isCollapsed={isCollapsed}
            onClose={onClose}
          />
        </nav>

        {/* Bottom status & desktop collapse toggle */}
        <div className="shrink-0 border-t border-[#E6E5DF] p-3">
          {!isCollapsed ? (
            <div className="mb-2.5 rounded-md border border-[#E6E5DF] bg-[#F8F7F3] px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[status] || STATUS_DOT.offline}`}
                  aria-hidden="true"
                />
                <span className="text-xs font-medium text-[#202938]">
                  {STATUS_LABEL[status] || STATUS_LABEL.offline}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[#697586]">
                Analyzers &amp; emergency tools are live. Dashboard metrics are sample data.
              </p>
            </div>
          ) : (
            <div
              className="mb-2 hidden justify-center py-1 lg:flex"
              title={STATUS_LABEL[status] || STATUS_LABEL.offline}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT[status] || STATUS_DOT.offline}`}
                aria-label={STATUS_LABEL[status] || STATUS_LABEL.offline}
              />
            </div>
          )}

          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className={`hidden w-full items-center rounded-md border border-[#E6E5DF] bg-white text-xs font-medium text-[#4B5565] transition-colors hover:bg-[#F3F1EB] hover:text-[#202938] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 lg:flex ${
                isCollapsed ? 'h-8 justify-center px-0' : 'h-8 justify-between px-2.5'
              }`}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {!isCollapsed && <span>Collapse</span>}
              {isCollapsed ? (
                <PanelLeftOpen className="h-4 w-4 text-[#697586]" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4 text-[#697586]" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
