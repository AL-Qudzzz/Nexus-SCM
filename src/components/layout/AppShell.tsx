import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  CheckSquare,
  Database,
  Factory,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { formatStatusLabel } from '../../lib/format.ts';
import { Link, useRouter } from '../../lib/router.tsx';

interface NavGroup {
  label: string;
  items: { label: string; to: string; icon: React.ComponentType<{ className?: string }> }[];
}

const INTERNAL_NAV: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { label: 'Overview', to: '/app/overview', icon: LayoutDashboard },
      { label: 'Approvals', to: '/app/approvals', icon: CheckSquare },
      { label: 'Reports & Benchmarks', to: '/app/reports', icon: FileSpreadsheet },
    ],
  },
  {
    label: 'Supply Chain',
    items: [
      { label: 'Sales & Demand', to: '/app/demand/sales', icon: BarChart3 },
      { label: 'Forecasts', to: '/app/demand/forecasts', icon: BarChart3 },
      { label: 'Demand Plans & Orders', to: '/app/demand/plans', icon: BarChart3 },
      { label: 'Suppliers & Audits', to: '/app/procurement/suppliers', icon: Users },
      { label: 'Purchase Orders', to: '/app/procurement/purchase-orders', icon: Users },
      { label: 'Production & Material Plan', to: '/app/production/plans', icon: Factory },
      { label: 'Build Orders', to: '/app/production/orders', icon: Factory },
      { label: 'Inventory & Ledger', to: '/app/inventory/balances', icon: Boxes },
      { label: 'Receipts & Transfers', to: '/app/inventory/goods-receipts', icon: Boxes },
      { label: 'Shipments & Delivery', to: '/app/logistics/shipments', icon: Truck },
    ],
  },
  {
    label: 'Governance',
    items: [
      { label: 'Data & Imports', to: '/app/data/sources', icon: Database },
      { label: 'Administration', to: '/app/admin/users', icon: Settings },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPermission } = useAuth();
  const { pathname, navigate } = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<
    { entityType: string; id: string; code: string; title: string; route: string; status: string }[]
  >([]);
  const [notifs, setNotifs] = useState<
    { notification_id: string; title: string; message: string; target_route: string; is_read: number; created_at: string }[]
  >([]);
  const [notifOpen, setNotifOpen] = useState(false);

  const loadNotifications = () => {
    apiFetch<typeof notifs>('/notifications').then(setNotifs).catch(() => {});
  };

  useEffect(() => {
    loadNotifications();
  }, [pathname]);

  useEffect(() => {
    const trimmed = searchQ.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<typeof searchResults>(`/search?q=${encodeURIComponent(trimmed)}`)
        .then(setSearchResults)
        .catch(() => setSearchResults([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQ]);

  const canSeeRoute = (to: string) => {
    if (to === '/app/overview') return true;
    if (to === '/app/approvals') return hasPermission('approvals.read');
    if (to === '/app/reports') return hasPermission('reports.read');
    if (to.startsWith('/app/demand')) return hasPermission('demand.read');
    if (to.startsWith('/app/procurement')) return hasPermission('procurement.read');
    if (to.startsWith('/app/production')) return hasPermission('production.read');
    if (to.startsWith('/app/inventory')) return hasPermission('inventory.read');
    if (to.startsWith('/app/logistics')) return hasPermission('logistics.read');
    if (to.startsWith('/app/data')) return hasPermission('data.read');
    if (to.startsWith('/app/admin')) return hasPermission('admin.users', 'audit.read');
    return true;
  };

  const unreadCount = notifs.filter((n) => n.is_read === 0).length;

  const markRead = async (id: string, targetRoute: string) => {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
      loadNotifications();
    } catch {
      // ignore
    }
    setNotifOpen(false);
    navigate(targetRoute);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0]">
      <div className="h-16 px-5 border-b border-[#EEF2F6] flex items-center justify-between">
        <Link to="/app/overview" className="flex items-center gap-2.5" onClick={() => setSidebarOpen(false)}>
          <div className="w-8 h-8 rounded-lg bg-[#3979C9] text-white flex items-center justify-center font-bold text-sm font-display">
            sn
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-[15px] tracking-[-0.02em] text-[#0F172A] leading-none">
              scmnexus.
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5 truncate">Supply Chain Portal</div>
          </div>
        </Link>
        <button type="button" className="lg:hidden p-1 text-[#475569]" onClick={() => setSidebarOpen(false)} aria-label="Close navigation">
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {INTERNAL_NAV.map((group) => {
          const visibleItems = group.items.filter((i) => canSeeRoute(i.to));
          if (!visibleItems.length) return null;
          return (
            <div key={group.label}>
              <div className="px-2.5 mb-1.5 text-xs font-medium text-[#64748B]">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.to || (item.to !== '/app/overview' && pathname.startsWith(item.to.split('/').slice(0, 4).join('/')));
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors ${
                        active
                          ? 'bg-[#EDF2FA] text-[#1E4D8C] font-semibold'
                          : 'text-[#475569] font-medium hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#3979C9]' : 'text-[#64748B]'}`} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3.5 border-t border-[#EEF2F6] bg-[#F8FAFC]">
        <div className="text-xs font-semibold text-[#0F172A] truncate">{user?.displayName}</div>
        <div className="text-[11px] text-[#64748B] mt-0.5 truncate">{user?.roleName || user?.roleCode}</div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate('/login');
          }}
          className="mt-3 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#475569] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F1F5F9] cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F7FC] flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{renderSidebarContent()}</aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{renderSidebarContent()}</div>
          <div className="flex-1 bg-[#0F172A]/40" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 text-[#0F172A] border border-[#CBD5E1] rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-2.5" />
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search plans, purchase orders, builds, or shipments..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-[#F8FAFC] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3979C9]"
              />
              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-10 bg-white border border-[#E2E8F0] rounded-xl shadow-lg z-40 divide-y divide-[#EEF2F6] max-h-64 overflow-y-auto">
                  {searchResults.map((r) => (
                    <button
                      key={`${r.entityType}-${r.id}`}
                      type="button"
                      onClick={() => {
                        setSearchQ('');
                        setSearchResults([]);
                        navigate(r.route);
                      }}
                      className="w-full text-left px-3 py-2.5 hover:bg-[#F8FAFC] flex items-center justify-between text-xs cursor-pointer"
                    >
                      <div className="truncate pr-2">
                        <span className="font-mono font-semibold text-[#1E4D8C]">{r.code}</span>
                        <span className="ml-2 text-[#0F172A]">{r.title}</span>
                      </div>
                      <span className="text-[11px] font-medium text-[#64748B] shrink-0">{formatStatusLabel(r.status)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden md:inline-block text-xs text-[#64748B]">{user?.email}</span>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative p-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#0F172A] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#B91C1C] text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E2E8F0] rounded-xl shadow-lg z-40">
                  <div className="px-4 py-2.5 border-b border-[#EEF2F6] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0F172A]">Notifications ({unreadCount} unread)</span>
                    <button type="button" onClick={() => setNotifOpen(false)} className="text-xs text-[#64748B] hover:text-[#0F172A]">Close</button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#EEF2F6]">
                    {notifs.length === 0 ? (
                      <div className="p-4 text-xs text-[#64748B] text-center">No notifications.</div>
                    ) : (
                      notifs.map((n) => (
                        <button
                          key={n.notification_id}
                          type="button"
                          onClick={() => markRead(n.notification_id, n.target_route)}
                          className={`w-full text-left px-4 py-2.5 hover:bg-[#F8FAFC] cursor-pointer ${n.is_read === 0 ? 'bg-[#EFF6FF]/60' : ''}`}
                        >
                          <div className="text-xs font-semibold text-[#0F172A]">{n.title}</div>
                          <div className="text-[11px] text-[#475569] mt-0.5">{n.message}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
