import React from 'react';
import { AuthProvider, useAuth } from './lib/authContext.tsx';
import { matchRoute, RouterProvider, useRouter } from './lib/router.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { ErrorBoundary, NotFoundPage, ProfilePage } from './components/ui/EntityExtensions.tsx';
import { AlertBanner, Button, LoadingState } from './components/ui/Primitives.tsx';

const PublicLandingPage = React.lazy(() => import('./pages/PublicPages.tsx').then((m) => ({ default: m.PublicLandingPage })));
const AboutPage = React.lazy(() => import('./pages/PublicPages.tsx').then((m) => ({ default: m.AboutPage })));
const AccessGuidePage = React.lazy(() => import('./pages/PublicPages.tsx').then((m) => ({ default: m.AccessGuidePage })));
const LoginPage = React.lazy(() => import('./pages/PublicPages.tsx').then((m) => ({ default: m.LoginPage })));
const ForgotPasswordPage = React.lazy(() => import('./pages/PublicPages.tsx').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = React.lazy(() => import('./pages/PublicPages.tsx').then((m) => ({ default: m.ResetPasswordPage })));

const OverviewPage = React.lazy(() => import('./pages/OverviewAndGovernancePages.tsx').then((m) => ({ default: m.OverviewPage })));
const CentralApprovalsPage = React.lazy(() => import('./pages/OverviewAndGovernancePages.tsx').then((m) => ({ default: m.CentralApprovalsPage })));
const ReportsAndOicaPage = React.lazy(() => import('./pages/OverviewAndGovernancePages.tsx').then((m) => ({ default: m.ReportsAndOicaPage })));
const DataGovernancePage = React.lazy(() => import('./pages/OverviewAndGovernancePages.tsx').then((m) => ({ default: m.DataGovernancePage })));
const AdminPage = React.lazy(() => import('./pages/OverviewAndGovernancePages.tsx').then((m) => ({ default: m.AdminPage })));

const DemandSalesPage = React.lazy(() => import('./pages/DemandPages.tsx').then((m) => ({ default: m.DemandSalesPage })));
const DemandForecastsPage = React.lazy(() => import('./pages/DemandPages.tsx').then((m) => ({ default: m.DemandForecastsPage })));
const DemandPlansAndOrdersPage = React.lazy(() => import('./pages/DemandPages.tsx').then((m) => ({ default: m.DemandPlansAndOrdersPage })));

const SuppliersAndAssessmentsPage = React.lazy(() => import('./pages/ProcurementPages.tsx').then((m) => ({ default: m.SuppliersAndAssessmentsPage })));
const ProcurementOrdersPage = React.lazy(() => import('./pages/ProcurementPages.tsx').then((m) => ({ default: m.ProcurementOrdersPage })));

const ProductionPlansAndMrpPage = React.lazy(() => import('./pages/ProductionPages.tsx').then((m) => ({ default: m.ProductionPlansAndMrpPage })));
const ProductionOrdersPage = React.lazy(() => import('./pages/ProductionPages.tsx').then((m) => ({ default: m.ProductionOrdersPage })));

const InventoryBalancesAndLedgerPage = React.lazy(() => import('./pages/InventoryPages.tsx').then((m) => ({ default: m.InventoryBalancesAndLedgerPage })));
const GoodsReceiptsAndTransfersPage = React.lazy(() => import('./pages/InventoryPages.tsx').then((m) => ({ default: m.GoodsReceiptsAndTransfersPage })));

const LogisticsShipmentsPage = React.lazy(() => import('./pages/LogisticsPages.tsx').then((m) => ({ default: m.LogisticsShipmentsPage })));

const SupplierPortalShell = React.lazy(() => import('./pages/SupplierPortalPages.tsx').then((m) => ({ default: m.SupplierPortalShell })));
const SupplierDashboardPage = React.lazy(() => import('./pages/SupplierPortalPages.tsx').then((m) => ({ default: m.SupplierDashboardPage })));
const SupplierPurchaseOrdersPage = React.lazy(() => import('./pages/SupplierPortalPages.tsx').then((m) => ({ default: m.SupplierPurchaseOrdersPage })));
const SupplierCorrectiveActionsPage = React.lazy(() => import('./pages/SupplierPortalPages.tsx').then((m) => ({ default: m.SupplierCorrectiveActionsPage })));
const SupplierProfilePage = React.lazy(() => import('./pages/SupplierPortalPages.tsx').then((m) => ({ default: m.SupplierProfilePage })));

function ForbiddenView({ target }: { target: string }) {
  const { navigate } = useRouter();
  return (
    <div className="max-w-lg mx-auto mt-12 space-y-4">
      <AlertBanner
        tone="error"
        message="Akses dibatasi: peran aktif Anda tidak memiliki izin untuk membuka halaman ini."
      />
      <Button variant="primary" onClick={() => navigate(target)}>
        Kembali ke Ruang Kerja
      </Button>
    </div>
  );
}

function RedirectTo({ to }: { to: string }) {
  const { navigate } = useRouter();
  React.useEffect(() => {
    navigate(to);
  }, [navigate, to]);
  return (
    <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center">
      <LoadingState label="Mengarahkan ke ruang kerja..." />
    </div>
  );
}

const REPORT_SECTIONS = new Set([
  'demand',
  'procurement',
  'production',
  'inventory',
  'logistics',
  'traceability',
  'industry-benchmark',
]);

function AppRouterView() {
  const { pathname } = useRouter();
  const { user, loading, hasPermission } = useAuth();

  if (pathname === '/' || pathname === '') return <PublicLandingPage />;
  if (pathname === '/about') return <AboutPage />;
  if (pathname === '/access') return <AccessGuidePage />;
  if (pathname === '/login') return <LoginPage />;
  if (pathname === '/forgot-password') return <ForgotPasswordPage />;
  if (pathname === '/reset-password') return <ResetPasswordPage />;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center">
        <LoadingState label="Memverifikasi sesi..." />
      </div>
    );
  }

  if (!user) {
    if (pathname.startsWith('/app') || pathname.startsWith('/supplier')) {
      return <RedirectTo to="/login" />;
    }
    return (
      <div className="min-h-screen bg-[#F4F7FC] p-6">
        <NotFoundPage fallbackRoute="/" fallbackLabel="Kembali ke Beranda" />
      </div>
    );
  }

  if (pathname.startsWith('/supplier')) {
    if (user.roleCode !== 'SUPPLIER_PORTAL_USER') {
      return <RedirectTo to="/app/overview" />;
    }
    let content: React.ReactNode = (
      <NotFoundPage fallbackRoute="/supplier/dashboard" fallbackLabel="Kembali ke Portal Pemasok" />
    );
    const poMatch =
      matchRoute('/supplier/purchase-orders/:id', pathname) ||
      matchRoute('/supplier/purchase-orders/:id/confirmation', pathname);
    const carMatch = matchRoute('/supplier/corrective-actions/:id', pathname);

    if (pathname === '/supplier' || pathname === '/supplier/dashboard') {
      content = <SupplierDashboardPage />;
    } else if (poMatch) {
      content = <SupplierPurchaseOrdersPage poId={poMatch.id} />;
    } else if (pathname === '/supplier/purchase-orders') {
      content = <SupplierPurchaseOrdersPage />;
    } else if (carMatch) {
      content = <SupplierCorrectiveActionsPage actionId={carMatch.id} />;
    } else if (pathname === '/supplier/corrective-actions') {
      content = <SupplierCorrectiveActionsPage />;
    } else if (pathname === '/supplier/profile') {
      content = <SupplierProfilePage />;
    }
    return <SupplierPortalShell>{content}</SupplierPortalShell>;
  }

  if (pathname.startsWith('/app')) {
    if (user.roleCode === 'SUPPLIER_PORTAL_USER') {
      return <RedirectTo to="/supplier/dashboard" />;
    }

    const fcDetail = matchRoute('/app/demand/forecasts/:id', pathname);
    const doDetail = matchRoute('/app/demand/dealer-orders/:id', pathname);
    const dpDetail = matchRoute('/app/demand/plans/:id', pathname);

    const supDetail = matchRoute('/app/procurement/suppliers/:id', pathname);
    const assessDetail = matchRoute('/app/procurement/assessments/:id', pathname);
    const prDetail = matchRoute('/app/procurement/purchase-requests/:id', pathname);
    const poDetail = matchRoute('/app/procurement/purchase-orders/:id', pathname);

    const prodPlanDetail = matchRoute('/app/production/plans/:id', pathname);
    const mrpDetail = matchRoute('/app/production/mrp-runs/:id', pathname);
    const prodOrderDetail = matchRoute('/app/production/orders/:id', pathname);

    const shpOverview = matchRoute('/app/logistics/shipments/:id', pathname);
    const shpTracking = matchRoute('/app/logistics/shipments/:id/tracking', pathname);
    const shpPod = matchRoute('/app/logistics/shipments/:id/pod', pathname);

    const importBatchDetail = matchRoute('/app/data/imports/:id', pathname);
    const reportSectionMatch = matchRoute('/app/reports/:section', pathname);

    let view: React.ReactNode = (
      <NotFoundPage fallbackRoute="/app/overview" fallbackLabel="Kembali ke Ringkasan" />
    );

    if (pathname === '/app/overview' || pathname === '/app') {
      view = <OverviewPage />;
    } else if (pathname === '/app/profile') {
      view = <ProfilePage />;
    } else if (pathname === '/app/approvals') {
      view = hasPermission('approvals.read') ? <CentralApprovalsPage /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname === '/app/reports') {
      view = hasPermission('reports.read') ? <ReportsAndOicaPage /> : <ForbiddenView target="/app/overview" />;
    } else if (reportSectionMatch && REPORT_SECTIONS.has(reportSectionMatch.section)) {
      view = hasPermission('reports.read') ? (
        <ReportsAndOicaPage initialSection={reportSectionMatch.section} />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/demand/sales' || pathname === '/app/demand/regional-analysis') {
      view = hasPermission('demand.read') ? <DemandSalesPage /> : <ForbiddenView target="/app/overview" />;
    } else if (fcDetail || pathname === '/app/demand/forecasts') {
      view = hasPermission('demand.read') ? (
        <DemandForecastsPage detailForecastId={fcDetail?.id} />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (doDetail || pathname === '/app/demand/dealer-orders') {
      view = hasPermission('demand.read') ? (
        <DemandPlansAndOrdersPage detailOrderId={doDetail?.id} />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (dpDetail || pathname === '/app/demand/plans' || pathname === '/app/demand') {
      view = hasPermission('demand.read') ? (
        <DemandPlansAndOrdersPage detailPlanId={dpDetail?.id} />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (supDetail || pathname === '/app/procurement/suppliers') {
      view = hasPermission('procurement.read') ? (
        <SuppliersAndAssessmentsPage detailSupplierId={supDetail?.id} initialSection="suppliers" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (assessDetail || pathname === '/app/procurement/assessments') {
      view = hasPermission('procurement.read') ? (
        <SuppliersAndAssessmentsPage detailAssessmentId={assessDetail?.id} initialSection="assessments" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/procurement/corrective-actions') {
      view = hasPermission('procurement.read') ? (
        <SuppliersAndAssessmentsPage initialSection="corrective-actions" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (prDetail || pathname === '/app/procurement/purchase-requests') {
      view = hasPermission('procurement.read') ? (
        <ProcurementOrdersPage detailPrId={prDetail?.id} initialSection="requests" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (poDetail || pathname === '/app/procurement/purchase-orders' || pathname === '/app/procurement') {
      view = hasPermission('procurement.read') ? (
        <ProcurementOrdersPage detailPoId={poDetail?.id} initialSection="orders" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/procurement/confirmations') {
      view = hasPermission('procurement.read') ? (
        <ProcurementOrdersPage initialSection="confirmations" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/procurement/receipts') {
      view = hasPermission('procurement.read') ? (
        <ProcurementOrdersPage initialSection="receipts" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (prodOrderDetail || pathname === '/app/production/orders') {
      view = hasPermission('production.read') ? (
        <ProductionOrdersPage detailOrderId={prodOrderDetail?.id} />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/production') {
      view = hasPermission('production.read') ? (
        <ProductionPlansAndMrpPage initialSection="overview" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/production/factories') {
      view = hasPermission('production.read') ? (
        <ProductionPlansAndMrpPage initialSection="factories" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/production/capacity-scenarios') {
      view = hasPermission('production.read') ? (
        <ProductionPlansAndMrpPage initialSection="capacity" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (prodPlanDetail || pathname === '/app/production/plans') {
      view = hasPermission('production.read') ? (
        <ProductionPlansAndMrpPage detailPlanId={prodPlanDetail?.id} initialSection="plans" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/production/bom') {
      view = hasPermission('production.read') ? (
        <ProductionPlansAndMrpPage initialSection="bom" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (mrpDetail || pathname === '/app/production/mrp-runs') {
      view = hasPermission('production.read') ? (
        <ProductionPlansAndMrpPage detailMrpId={mrpDetail?.id} initialSection="mrp" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/production/shortages') {
      view = hasPermission('production.read') ? (
        <ProductionPlansAndMrpPage initialSection="shortages" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/inventory') {
      view = hasPermission('inventory.read') ? (
        <InventoryBalancesAndLedgerPage initialSection="overview" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/inventory/warehouses') {
      view = hasPermission('inventory.read') ? (
        <InventoryBalancesAndLedgerPage initialSection="warehouses" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/inventory/balances') {
      view = hasPermission('inventory.read') ? (
        <InventoryBalancesAndLedgerPage initialSection="balances" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/inventory/ledger' || pathname === '/app/inventory/goods-issues') {
      view = hasPermission('inventory.read') ? (
        <InventoryBalancesAndLedgerPage initialSection="ledger" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/inventory/stock-policies') {
      view = hasPermission('inventory.read') ? (
        <InventoryBalancesAndLedgerPage initialSection="stock-policies" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/inventory/alerts') {
      view = hasPermission('inventory.read') ? (
        <InventoryBalancesAndLedgerPage initialSection="alerts" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/inventory/goods-receipts' || pathname === '/app/inventory/receipts') {
      view = hasPermission('inventory.read') ? (
        <GoodsReceiptsAndTransfersPage initialSection="goods-receipts" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/inventory/transfers') {
      view = hasPermission('inventory.read') ? (
        <GoodsReceiptsAndTransfersPage initialSection="transfers" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/inventory/dealer-stock-swap') {
      view = hasPermission('inventory.read') ? (
        <GoodsReceiptsAndTransfersPage initialSection="dealer-stock-swap" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (shpTracking) {
      view = hasPermission('logistics.read') ? (
        <LogisticsShipmentsPage detailShipmentId={shpTracking.id} subTab="tracking" initialSection="shipments" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (shpPod) {
      view = hasPermission('logistics.read') ? (
        <LogisticsShipmentsPage detailShipmentId={shpPod.id} subTab="pod" initialSection="shipments" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (shpOverview) {
      view = hasPermission('logistics.read') ? (
        <LogisticsShipmentsPage detailShipmentId={shpOverview.id} subTab="overview" initialSection="shipments" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/logistics') {
      view = hasPermission('logistics.read') ? (
        <LogisticsShipmentsPage initialSection="overview" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/logistics/allocations') {
      view = hasPermission('logistics.read') ? (
        <LogisticsShipmentsPage initialSection="allocations" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/logistics/shipments') {
      view = hasPermission('logistics.read') ? (
        <LogisticsShipmentsPage initialSection="shipments" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/logistics/route-scenarios') {
      view = hasPermission('logistics.read') ? (
        <LogisticsShipmentsPage initialSection="routes" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (importBatchDetail) {
      view = hasPermission('data.read') ? (
        <DataGovernancePage initialSection="imports" detailBatchId={importBatchDetail.id} />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/data' || pathname === '/app/data/sources') {
      view = hasPermission('data.read') ? <DataGovernancePage initialSection="sources" /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname === '/app/data/imports') {
      view = hasPermission('data.read') ? <DataGovernancePage initialSection="imports" /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname === '/app/data/quality') {
      view = hasPermission('data.read') ? <DataGovernancePage initialSection="quality" /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname === '/app/data/lineage') {
      view = hasPermission('data.read') ? <DataGovernancePage initialSection="lineage" /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname === '/app/data/parameters') {
      view = hasPermission('data.read') ? <DataGovernancePage initialSection="parameters" /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname === '/app/admin' || pathname === '/app/admin/users') {
      view = hasPermission('admin.users') ? (
        <AdminPage initialSection="users" />
      ) : hasPermission('audit.read') ? (
        <RedirectTo to="/app/admin/audit-logs" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/admin/roles') {
      view = hasPermission('admin.users') ? (
        <AdminPage initialSection="roles" />
      ) : hasPermission('audit.read') ? (
        <RedirectTo to="/app/admin/audit-logs" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/admin/master-data') {
      view = hasPermission('admin.users') ? (
        <AdminPage initialSection="master-data" />
      ) : hasPermission('audit.read') ? (
        <RedirectTo to="/app/admin/audit-logs" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/admin/workflow-settings') {
      view = hasPermission('admin.users') ? (
        <AdminPage initialSection="workflow-settings" />
      ) : hasPermission('audit.read') ? (
        <RedirectTo to="/app/admin/audit-logs" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/admin/audit-logs') {
      view = hasPermission('admin.users', 'audit.read') ? (
        <AdminPage initialSection="audit-logs" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    } else if (pathname === '/app/admin/system-settings') {
      view = hasPermission('admin.users') ? (
        <AdminPage initialSection="system-settings" />
      ) : hasPermission('audit.read') ? (
        <RedirectTo to="/app/admin/audit-logs" />
      ) : (
        <ForbiddenView target="/app/overview" />
      );
    }

    return <AppShell>{view}</AppShell>;
  }

  return (
    <div className="min-h-screen bg-[#F4F7FC] p-6">
      <NotFoundPage
        fallbackRoute={user.roleCode === 'SUPPLIER_PORTAL_USER' ? '/supplier/dashboard' : '/app/overview'}
        fallbackLabel="Kembali ke Ruang Kerja"
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <RouterProvider>
          <React.Suspense
            fallback={
              <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center">
                <LoadingState label="Memuat modul..." />
              </div>
            }
          >
            <AppRouterView />
          </React.Suspense>
        </RouterProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
