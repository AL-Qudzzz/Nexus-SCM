import React from 'react';
import { AuthProvider, useAuth } from './lib/authContext.tsx';
import { matchRoute, RouterProvider, useRouter } from './lib/router.tsx';
import {
  AboutPage,
  AccessGuidePage,
  ForgotPasswordPage,
  LoginPage,
  PublicLandingPage,
  ResetPasswordPage,
} from './pages/PublicPages.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import {
  AdminPage,
  CentralApprovalsPage,
  DataGovernancePage,
  OverviewPage,
  ReportsAndOicaPage,
} from './pages/OverviewAndGovernancePages.tsx';
import { DemandForecastsPage, DemandPlansAndOrdersPage, DemandSalesPage } from './pages/DemandPages.tsx';
import { ProcurementOrdersPage, SuppliersAndAssessmentsPage } from './pages/ProcurementPages.tsx';
import { ProductionOrdersPage, ProductionPlansAndMrpPage } from './pages/ProductionPages.tsx';
import { GoodsReceiptsAndTransfersPage, InventoryBalancesAndLedgerPage } from './pages/InventoryPages.tsx';
import { LogisticsShipmentsPage } from './pages/LogisticsPages.tsx';
import {
  SupplierCorrectiveActionsPage,
  SupplierDashboardPage,
  SupplierPortalShell,
  SupplierProfilePage,
  SupplierPurchaseOrdersPage,
} from './pages/SupplierPortalPages.tsx';
import { AlertBanner, Button, LoadingState } from './components/ui/Primitives.tsx';

function ForbiddenView({ target }: { target: string }) {
  const { navigate } = useRouter();
  return (
    <div className="max-w-lg mx-auto mt-12 space-y-4">
      <AlertBanner tone="error" message="Access Restricted: Your active role does not hold permission for this workspace." />
      <Button variant="primary" onClick={() => navigate(target)}>Return to Authorized Workspace</Button>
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
      <LoadingState label="Redirecting to workspace..." />
    </div>
  );
}

function AppRouterView() {
  const { pathname } = useRouter();
  const { user, loading, hasPermission } = useAuth();

  // Public routes
  if (pathname === '/' || pathname === '') return <PublicLandingPage />;
  if (pathname === '/about') return <AboutPage />;
  if (pathname === '/access') return <AccessGuidePage />;
  if (pathname === '/login') return <LoginPage />;
  if (pathname === '/forgot-password') return <ForgotPasswordPage />;
  if (pathname === '/reset-password') return <ResetPasswordPage />;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center">
        <LoadingState label="Verifying authenticated session..." />
      </div>
    );
  }

  if (!user) {
    return <RedirectTo to="/login" />;
  }

  // Supplier Portal Route Isolation
  if (pathname.startsWith('/supplier')) {
    if (user.roleCode !== 'SUPPLIER_PORTAL_USER') {
      return <RedirectTo to="/app/overview" />;
    }
    let content: React.ReactNode = <SupplierDashboardPage />;
    const poMatch = matchRoute('/supplier/purchase-orders/:id', pathname) || matchRoute('/supplier/purchase-orders/:id/confirmation', pathname);
    if (pathname === '/supplier/dashboard') content = <SupplierDashboardPage />;
    else if (poMatch) content = <SupplierPurchaseOrdersPage poId={poMatch.id} />;
    else if (pathname.startsWith('/supplier/purchase-orders')) content = <SupplierPurchaseOrdersPage />;
    else if (pathname.startsWith('/supplier/corrective-actions')) content = <SupplierCorrectiveActionsPage />;
    else if (pathname === '/supplier/profile') content = <SupplierProfilePage />;
    return <SupplierPortalShell>{content}</SupplierPortalShell>;
  }

  // Internal Workspace Route Isolation
  if (pathname.startsWith('/app')) {
    if (user.roleCode === 'SUPPLIER_PORTAL_USER') {
      return <RedirectTo to="/supplier/dashboard" />;
    }

    const dpDetail = matchRoute('/app/demand/plans/:id', pathname);
    const mrpDetail = matchRoute('/app/production/mrp-runs/:id', pathname);
    const shpDetail = matchRoute('/app/logistics/shipments/:id', pathname) ||
      matchRoute('/app/logistics/shipments/:id/tracking', pathname) ||
      matchRoute('/app/logistics/shipments/:id/pod', pathname);

    let view: React.ReactNode = <OverviewPage />;

    if (pathname === '/app/overview' || pathname === '/app') {
      view = <OverviewPage />;
    } else if (pathname === '/app/approvals') {
      view = hasPermission('approvals.read') ? <CentralApprovalsPage /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname.startsWith('/app/reports')) {
      view = hasPermission('reports.read') ? <ReportsAndOicaPage /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname === '/app/demand/sales' || pathname === '/app/demand/regional-analysis') {
      view = hasPermission('demand.read') ? <DemandSalesPage /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname.startsWith('/app/demand/forecasts')) {
      view = hasPermission('demand.read') ? <DemandForecastsPage /> : <ForbiddenView target="/app/overview" />;
    } else if (dpDetail || pathname === '/app/demand/plans' || pathname === '/app/demand/dealer-orders') {
      view = hasPermission('demand.read') ? <DemandPlansAndOrdersPage detailPlanId={dpDetail?.id} /> : <ForbiddenView target="/app/overview" />;
    } else if (
      pathname.startsWith('/app/procurement/suppliers') ||
      pathname.startsWith('/app/procurement/assessments') ||
      pathname.startsWith('/app/procurement/corrective-actions')
    ) {
      view = hasPermission('procurement.read') ? <SuppliersAndAssessmentsPage /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname.startsWith('/app/procurement')) {
      view = hasPermission('procurement.read') ? <ProcurementOrdersPage /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname.startsWith('/app/production/orders')) {
      view = hasPermission('production.read') ? <ProductionOrdersPage /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname.startsWith('/app/production')) {
      view = hasPermission('production.read') ? <ProductionPlansAndMrpPage detailMrpId={mrpDetail?.id} /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname.startsWith('/app/inventory/goods-receipts') || pathname.startsWith('/app/inventory/transfers')) {
      view = hasPermission('inventory.read') ? <GoodsReceiptsAndTransfersPage /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname.startsWith('/app/inventory')) {
      view = hasPermission('inventory.read') ? <InventoryBalancesAndLedgerPage /> : <ForbiddenView target="/app/overview" />;
    } else if (shpDetail || pathname.startsWith('/app/logistics')) {
      view = hasPermission('logistics.read') ? <LogisticsShipmentsPage detailShipmentId={shpDetail?.id} /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname.startsWith('/app/data')) {
      view = hasPermission('data.read') ? <DataGovernancePage /> : <ForbiddenView target="/app/overview" />;
    } else if (pathname.startsWith('/app/admin')) {
      view = hasPermission('admin.users', 'audit.read') ? <AdminPage /> : <ForbiddenView target="/app/overview" />;
    }

    return <AppShell>{view}</AppShell>;
  }

  return <PublicLandingPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider>
        <AppRouterView />
      </RouterProvider>
    </AuthProvider>
  );
}
