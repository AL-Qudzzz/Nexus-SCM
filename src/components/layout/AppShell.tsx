import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  CheckCheck,
  CheckSquare,
  ClipboardList,
  PackageCheck,
  ShoppingCart,
  TrendingUp,
  Wrench,
  ChevronDown,
  ChevronRight,
  Database,
  Factory,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
  Truck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { formatStatusLabel } from '../../lib/format.ts';
import { Link, useRouter } from '../../lib/router.tsx';
import { InfoTooltip, Modal } from '../ui/Primitives.tsx';
import { AccountSecurityPanel } from '../ui/EntityExtensions.tsx';

interface NavGroup {
  id: string;
  label: string;
  items: { label: string; to: string; icon: React.ComponentType<{ className?: string }> }[];
}

const INTERNAL_NAV: NavGroup[] = [
  {
    id: 'workspace',
    label: 'Ruang Kerja',
    items: [
      { label: 'Ringkasan', to: '/app/overview', icon: LayoutDashboard },
      { label: 'Persetujuan', to: '/app/approvals', icon: CheckSquare },
      { label: 'Laporan & Benchmark', to: '/app/reports', icon: FileSpreadsheet },
    ],
  },
  {
    id: 'supply-chain',
    label: 'Rantai Pasok',
    items: [
      { label: 'Penjualan & Permintaan', to: '/app/demand/sales', icon: BarChart3 },
      { label: 'Forecast', to: '/app/demand/forecasts', icon: TrendingUp },
      { label: 'Rencana & Pesanan', to: '/app/demand/plans', icon: ClipboardList },
      { label: 'Pemasok & Penilaian', to: '/app/procurement/suppliers', icon: Users },
      { label: 'Pembelian (PR & PO)', to: '/app/procurement/purchase-orders', icon: ShoppingCart },
      { label: 'Rencana Produksi & MRP', to: '/app/production/plans', icon: Factory },
      { label: 'Order Produksi', to: '/app/production/orders', icon: Wrench },
      { label: 'Stok & Buku Stok', to: '/app/inventory/balances', icon: Boxes },
      { label: 'Penerimaan & Transfer', to: '/app/inventory/goods-receipts', icon: PackageCheck },
      { label: 'Logistik & Pengiriman', to: '/app/logistics/shipments', icon: Truck },
    ],
  },
  {
    id: 'governance',
    label: 'Tata Kelola',
    items: [
      { label: 'Data & Impor', to: '/app/data/sources', icon: Database },
      { label: 'Administrasi', to: '/app/admin/users', icon: Settings },
      { label: 'Log Audit', to: '/app/admin/audit-logs', icon: ShieldCheck },
    ],
  },
];

const SEGMENT_LABELS: Record<string, string> = {
  app: 'Ruang Kerja',
  overview: 'Ringkasan',
  approvals: 'Persetujuan',
  reports: 'Laporan & Benchmark',
  profile: 'Profil & Keamanan',
  demand: 'Permintaan',
  sales: 'Penjualan',
  'regional-analysis': 'Analisis Wilayah',
  forecasts: 'Forecast',
  plans: 'Rencana',
  'dealer-orders': 'Pesanan Dealer',
  procurement: 'Pengadaan',
  suppliers: 'Pemasok',
  assessments: 'Penilaian',
  'corrective-actions': 'Tindakan Perbaikan',
  'purchase-requests': 'PR',
  'purchase-orders': 'PO',
  confirmations: 'Konfirmasi',
  receipts: 'Penerimaan',
  production: 'Produksi',
  factories: 'Pabrik',
  'capacity-scenarios': 'Kapasitas',
  bom: 'BOM',
  'mrp-runs': 'MRP',
  shortages: 'Kekurangan Material',
  orders: 'Order Produksi',
  inventory: 'Persediaan',
  warehouses: 'Gudang',
  balances: 'Saldo Stok',
  ledger: 'Buku Stok',
  'goods-receipts': 'GRN',
  'goods-issues': 'Pengeluaran Barang',
  transfers: 'Transfer',
  'stock-policies': 'Kebijakan Stok',
  alerts: 'Peringatan',
  'dealer-stock-swap': 'Pertukaran Stok Dealer',
  logistics: 'Logistik',
  allocations: 'Alokasi',
  shipments: 'Pengiriman',
  'route-scenarios': 'Rute',
  tracking: 'Pelacakan',
  pod: 'POD',
  data: 'Data & Impor',
  sources: 'Sumber Data',
  imports: 'Impor',
  quality: 'Kualitas Data',
  lineage: 'Jejak Data',
  parameters: 'Parameter',
  admin: 'Administrasi',
  users: 'Pengguna',
  roles: 'Peran',
  'master-data': 'Data Master',
  'workflow-settings': 'Kebijakan Alur Kerja',
  'audit-logs': 'Log Audit',
  'system-settings': 'Pengaturan Sistem',
  traceability: 'Ketertelusuran',
  'industry-benchmark': 'Benchmark Industri',
};

const NAV_ROUTE_ALIASES: Record<string, string[]> = {
  '/app/data/sources': ['/app/data/'],
  '/app/admin/users': ['/app/admin/roles', '/app/admin/master-data', '/app/admin/workflow-settings', '/app/admin/system-settings'],
  '/app/demand/sales': ['/app/demand/regional-analysis'],
  '/app/demand/plans': ['/app/demand/dealer-orders'],
  '/app/procurement/suppliers': ['/app/procurement/assessments', '/app/procurement/corrective-actions'],
  '/app/procurement/purchase-orders': ['/app/procurement/purchase-requests', '/app/procurement/confirmations', '/app/procurement/receipts'],
  '/app/production/plans': ['/app/production/factories', '/app/production/capacity-scenarios', '/app/production/bom', '/app/production/mrp-runs', '/app/production/shortages'],
  '/app/inventory/balances': ['/app/inventory/ledger', '/app/inventory/warehouses', '/app/inventory/stock-policies', '/app/inventory/alerts'],
  '/app/inventory/goods-receipts': ['/app/inventory/goods-issues', '/app/inventory/transfers', '/app/inventory/dealer-stock-swap'],
  '/app/logistics/shipments': ['/app/logistics/allocations', '/app/logistics/route-scenarios', '/app/logistics/tracking', '/app/logistics/pod'],
};

function isRouteActive(pathname: string, to: string): boolean {
  return (
    pathname === to ||
    (to !== '/app/overview' && pathname.startsWith(to.split('/').slice(0, 4).join('/'))) ||
    (NAV_ROUTE_ALIASES[to] ?? []).some((routePrefix) => pathname.startsWith(routePrefix))
  );
}

function buildBreadcrumbs(pathname: string) {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 0) return [];
  const crumbs: { label: string; to: string }[] = [];
  let acc = '';
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    acc += `/${seg}`;
    const label = SEGMENT_LABELS[seg] || (seg.includes('-') ? seg.toUpperCase() : formatStatusLabel(seg));
    crumbs.push({ label, to: acc === '/app' ? '/app/overview' : acc });
  }
  return crumbs;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPermission } = useAuth();
  const { pathname, navigate } = useRouter();
  const activeNavGroup =
    pathname.startsWith('/app/data/') || pathname.startsWith('/app/admin/')
      ? INTERNAL_NAV[2]
      : ['/app/demand/', '/app/procurement/', '/app/production/', '/app/inventory/', '/app/logistics/'].some(
            (routePrefix) => pathname.startsWith(routePrefix)
          )
        ? INTERNAL_NAV[1]
        : INTERNAL_NAV[0];

  const [expandedGroups, setExpandedGroups] = useState<string[]>(() => [activeNavGroup?.id ?? INTERNAL_NAV[0].id]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<
    { entityType: string; id: string; code: string; title: string; route: string; status: string }[]
  >([]);
  const [notifs, setNotifs] = useState<
    { notification_id: string; title: string; message: string; target_route: string; is_read: number; created_at: string }[]
  >([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeNavGroup) return;
    setExpandedGroups((current) =>
      current.includes(activeNavGroup.id) ? current : [...current, activeNavGroup.id]
    );
  }, [activeNavGroup]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchResults([]);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setSearchResults([]);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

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
    if (to === '/app/overview' || to === '/app/profile') return true;
    if (to === '/app/approvals') return hasPermission('approvals.read');
    if (to === '/app/reports') return hasPermission('reports.read');
    if (to.startsWith('/app/demand')) return hasPermission('demand.read');
    if (to.startsWith('/app/procurement')) return hasPermission('procurement.read');
    if (to.startsWith('/app/production')) return hasPermission('production.read');
    if (to.startsWith('/app/inventory')) return hasPermission('inventory.read');
    if (to.startsWith('/app/logistics')) return hasPermission('logistics.read');
    if (to.startsWith('/app/data')) return hasPermission('data.read');
    if (to === '/app/admin/audit-logs') return hasPermission('admin.users', 'audit.read');
    if (to.startsWith('/app/admin')) return hasPermission('admin.users');
    return true;
  };

  const unreadCount = notifs.filter((n) => n.is_read === 0).length;
  const breadcrumbs = buildBreadcrumbs(pathname);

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

  const markAllRead = async () => {
    try {
      await apiFetch('/notifications/read-all', { method: 'POST' });
      loadNotifications();
    } catch {
      // ignore
    }
  };

  const renderSidebarContent = (compact = false) => (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0]">
      <div
        className={`h-14 border-b border-[#EEF2F6] flex items-center ${
          compact ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <Link to="/app/overview" className="flex items-center gap-2.5" onClick={() => setSidebarOpen(false)}>
          <div className="w-7 h-7 rounded-lg bg-[#3270BC] text-white flex items-center justify-center font-bold text-xs font-display shrink-0">
            sn
          </div>
          {!compact && (
            <span className="font-display font-bold text-[15px] tracking-[-0.02em] text-[#0F172A] leading-none">
              scmnexus<span className="text-[#3270BC]">.</span>
            </span>
          )}
        </Link>
        <button
          type="button"
          className="lg:hidden p-1 text-[#475569]"
          onClick={() => setSidebarOpen(false)}
          aria-label="Tutup navigasi"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3.5 space-y-4">
        {INTERNAL_NAV.map((group) => {
          const visibleItems = group.items.filter((i) => canSeeRoute(i.to));
          if (!visibleItems.length) return null;
          return (
            <div key={group.id}>
              {!compact && (
                <button
                  type="button"
                  aria-expanded={expandedGroups.includes(group.id)}
                  aria-controls={`nav-group-${group.id}`}
                  onClick={() =>
                    setExpandedGroups((current) =>
                      current.includes(group.id)
                        ? current.filter((id) => id !== group.id)
                        : [...current, group.id]
                    )
                  }
                  className="w-full flex items-center justify-between px-2.5 py-1 mb-1 rounded-md text-left text-[11px] font-semibold text-[#64748B] hover:text-[#475569] cursor-pointer"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      expandedGroups.includes(group.id) ? '' : '-rotate-90'
                    }`}
                  />
                </button>
              )}
              <div
                id={`nav-group-${group.id}`}
                className={`space-y-0.5 ${!compact && !expandedGroups.includes(group.id) ? 'hidden' : ''}`}
              >
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = isRouteActive(pathname, item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      title={item.label}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center ${compact ? 'justify-center px-2' : 'gap-2.5 px-2.5'} py-2 rounded-lg text-[13px] transition-colors ${
                        active
                          ? 'bg-[#EDF2FA] text-[#1E4D8C] font-semibold'
                          : 'text-[#475569] font-medium hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#3270BC]' : 'text-[#64748B]'}`} />
                      {!compact && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#EEF2F6] bg-[#F8FAFC]">
        {!compact && (
          <>
            <Link to="/app/profile" className="block text-xs font-semibold text-[#0F172A] truncate hover:text-[#3270BC]">
              {user?.displayName}
            </Link>
            <div className="text-[11px] text-[#64748B] mt-0.5 truncate">{user?.roleName || user?.roleCode}</div>
          </>
        )}
        <div className={`${compact ? 'flex flex-col gap-1.5' : 'mt-2.5 flex items-center gap-2'}`}>
          <button
            type="button"
            title="Akun & Keamanan"
            onClick={() => {
              setSidebarOpen(false);
              setAccountOpen(true);
            }}
            className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1E4D8C] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#EDF2FA] cursor-pointer"
          >
            <UserCog className="w-3.5 h-3.5" /> {!compact && 'Akun'}
          </button>
          <button
            type="button"
            title="Keluar"
            onClick={async () => {
              await logout();
              navigate('/login');
            }}
            className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#475569] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F1F5F9] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> {!compact && 'Keluar'}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F7FC] flex">
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          sidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-60 h-full">{renderSidebarContent(false)}</div>
          <div className="flex-1 bg-[#0F172A]/40" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 text-[#0F172A] border border-[#CBD5E1] rounded-lg cursor-pointer"
              aria-label="Buka navigasi"
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Perluas menu samping' : 'Ciutkan menu samping'}
              className="hidden lg:inline-flex p-1.5 text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] cursor-pointer"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>

            <div ref={searchContainerRef} className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-2.5" />
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Cari dokumen, PO, order, atau pengiriman..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3270BC]/25 focus:border-[#3270BC]"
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
                      <span className="text-[11px] font-medium text-[#64748B] shrink-0">
                        {formatStatusLabel(r.status)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link to="/app/profile" className="hidden md:inline-block text-xs text-[#475569] hover:text-[#1E4D8C] font-medium">
              {user?.email}
            </Link>

            <div ref={notifContainerRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative p-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#0F172A] cursor-pointer"
                aria-label="Notifikasi"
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
                  <div className="px-4 py-2.5 border-b border-[#EEF2F6] flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F172A]">Notifikasi ({unreadCount})</span>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3270BC] hover:underline cursor-pointer"
                        >
                          <CheckCheck className="w-3 h-3" /> Tandai dibaca
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      >
                        Tutup
                      </button>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#EEF2F6]">
                    {notifs.length === 0 ? (
                      <div className="p-4 text-xs text-[#64748B] text-center">Belum ada notifikasi.</div>
                    ) : (
                      notifs.map((n) => (
                        <button
                          key={n.notification_id}
                          type="button"
                          onClick={() => markRead(n.notification_id, n.target_route)}
                          className={`w-full text-left px-4 py-2.5 hover:bg-[#F8FAFC] cursor-pointer ${
                            n.is_read === 0 ? 'bg-[#EFF6FF]/60' : ''
                          }`}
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

        <div className="bg-[#F8FAFC] border-b border-[#E2E8F0] px-4 sm:px-6 py-1.5 flex items-center justify-between gap-2 text-[11px]">
          <nav aria-label="Jejak navigasi" className="flex items-center gap-1 text-[#64748B] flex-wrap">
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={`${crumb.to}-${idx}`}>
                {idx > 0 && <ChevronRight className="w-3 h-3 text-[#CBD5E1] shrink-0" />}
                {idx === breadcrumbs.length - 1 ? (
                  <span className="font-semibold text-[#0F172A]">{crumb.label}</span>
                ) : (
                  <Link to={crumb.to} className="hover:text-[#1E4D8C]">
                    {crumb.label}
                  </Link>
                )}
              </React.Fragment>
            ))}
          </nav>
          <span className="inline-flex items-center gap-1 text-[#64748B] shrink-0">
            <span>Info data</span>
            <InfoTooltip
              title="Pemisahan Asal Data"
              content="Data publik Toyota, benchmark industri OICA, data operasional, dan input pengguna disimpan dengan asal data terpisah. Rinciannya ada di Tata Kelola."
              placement="bottom"
            />
          </span>
        </div>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      <Modal open={accountOpen} title="Akun & Keamanan" onClose={() => setAccountOpen(false)}>
        <AccountSecurityPanel />
      </Modal>
    </div>
  );
}
