import { NavLink } from 'react-router-dom';
import {
  FileBarChart2,
  GraduationCap,
  Languages,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  ScanSearch,
  Settings,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { NAV_ITEMS } from '../data/dashboardData.js';
import { useBackendHealth } from '../hooks/useBackendHealth.js';
import CyberShieldLogo from './CyberShieldLogo.jsx';

const ICON_MAP = {
  LayoutDashboard,
  ShieldAlert,
  ScanSearch,
  Link2,
  Languages,
  GraduationCap,
  MessageCircle,
  LifeBuoy,
  FileBarChart2,
  Settings,
  ShieldCheck,
};

const PRIMARY_IDS = new Set([
  'dashboard',
  'security-analysis',
  'url-analyzer',
  'regional-scam-detection',
  'college-scam-detection',
  'chatbot',
  'reports',
  'emergency',
]);
const PREVIEW_IDS = new Set(['threat-detection']);
const SYSTEM_IDS = new Set(['settings', 'privacy']);

const STATUS_DOT = {
  online: 'bg-[#3F8F6B]',
  checking: 'bg-[#C29638] animate-pulse',
  offline: 'bg-[#B84A4A]',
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
        <p className="px-3 pb-1 text-[10.5px] font-semibold tracking-[0.06em] text-[#94A3B8] uppercase">
          {label}
        </p>
      ) : (
        <div className="mx-auto my-2 h-px w-6 bg-[#E5E9F0]" aria-hidden="true" />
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
                `group relative flex items-center rounded-lg text-[13.5px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30 ${
                  isCollapsed ? 'mx-auto h-9 w-9 justify-center' : 'gap-2.5 px-3 py-2'
                } ${
                  isActive
                    ? 'bg-[#EDF4FB] text-[#2E5E96]'
                    : 'text-[#475569] hover:bg-[#F3F5F8] hover:text-[#1E2430]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && !isCollapsed && (
                    <span
                      className="absolute bottom-1.5 left-0 top-1.5 w-[2.5px] rounded-r bg-[#2E5E96]"
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                      isActive
                        ? 'text-[#2E5E96]'
                        : 'text-[#64748B] group-hover:text-[#334155]'
                    }`}
                    strokeWidth={isActive ? 2 : 1.75}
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
    'dashboard',
    'security-analysis',
    'url-analyzer',
    'regional-scam-detection',
    'college-scam-detection',
    'chatbot',
    'reports',
    'emergency',
  ]
    .map((id) => NAV_ITEMS.find((i) => i.id === id))
    .filter((i) => i && PRIMARY_IDS.has(i.id));

  const previewItems = NAV_ITEMS.filter((i) => PREVIEW_IDS.has(i.id));
  const systemItems = NAV_ITEMS.filter((i) => SYSTEM_IDS.has(i.id));

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#1E2430]/20 backdrop-blur-[1px] transition-opacity lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Sidebar navigation"
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[#E5E9F0] bg-white transition-[transform,width] duration-200 ease-out lg:translate-x-0 ${
          isCollapsed ? 'w-[250px] lg:w-[70px]' : 'w-[250px]'
        } ${
          isOpen
            ? 'translate-x-0 shadow-[0_12px_32px_rgba(15,23,42,0.12)] lg:shadow-none'
            : '-translate-x-full'
        }`}
      >
        {/* Brand header */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-[#E5E9F0] ${
            isCollapsed ? 'justify-between px-4 lg:justify-center lg:px-0' : 'justify-between px-4'
          }`}
        >
          <NavLink
            to="/"
            onClick={onClose}
            className="flex items-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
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
                    size={30}
                    subtitle="Cyber Safety Platform"
                  />
                </span>
              </>
            ) : (
              <CyberShieldLogo
                variant="horizontal"
                size={30}
                subtitle="Cyber Safety Platform"
              />
            )}
          </NavLink>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F3F5F8] hover:text-[#1E2430] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation links */}
        <nav
          aria-label="Main navigation"
          className={`flex-1 space-y-5 overflow-y-auto py-5 ${
            isCollapsed ? 'px-3 lg:px-2' : 'px-3'
          }`}
        >
          <NavGroup
            label="Workspace"
            items={primaryItems}
            isCollapsed={isCollapsed}
            onClose={onClose}
          />
          <NavGroup
            label="Preview"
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
        <div className="shrink-0 border-t border-[#E5E9F0] p-3">
          {!isCollapsed ? (
            <div className="mb-2.5 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[status] || STATUS_DOT.offline}`}
                  aria-hidden="true"
                />
                <span className="text-xs font-medium text-[#1E2430]">
                  {STATUS_LABEL[status] || STATUS_LABEL.offline}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[#64748B]">
                Connected to live analysis, reports, and emergency APIs.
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
              className={`hidden w-full items-center rounded-lg border border-[#E5E9F0] bg-white text-xs font-medium text-[#475569] transition-colors hover:bg-[#F3F5F8] hover:text-[#1E2430] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30 lg:flex ${
                isCollapsed ? 'h-8 justify-center px-0' : 'h-8 justify-between px-2.5'
              }`}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {!isCollapsed && <span>Collapse</span>}
              {isCollapsed ? (
                <PanelLeftOpen className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
