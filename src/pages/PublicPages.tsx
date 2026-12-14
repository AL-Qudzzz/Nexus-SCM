import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import {
  Boxes,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Menu,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { Link, useRouter } from '../lib/router.tsx';
import { AlertBanner, Button, ImageWithFallback } from '../components/ui/Primitives.tsx';

gsap.registerPlugin(ScrollTrigger);

interface HomeSummary {
  latestGlobalSales?: { period_code: string; value: number; yoy_rate: number; source_document_code: string };
  latestGlobalProd?: { period_code: string; value: number; yoy_rate: number; source_document_code: string };
  latestExports?: { period_code: string; value: number; yoy_rate: number; source_document_code: string };
  supplierAgg?: { fiscal_year: string; supplier_count: number; category: string };
}

interface StageSpec {
  id: string;
  shortLabel: string;
  title: string;
  shortSummary: string;
  cardTone: 'blue' | 'amber';
  imagePath: string;
  imageBg: string;
  summary: string;
  rule: string;
  pipelineMetrics: { label: string; value: string }[];
  checkpoints: { label: string; stage: string; state: 'done' | 'active' | 'pending' }[];
}

const STAGES: StageSpec[] = [
  {
    id: 'demand',
    shortLabel: 'Demand',
    title: 'Demand & Sales Planning',
    shortSummary: 'Align market history, baseline forecasts, and production release timing.',
    cardTone: 'blue',
    imagePath: '/src/assets/images/card_m1_demand_3d_1796212401705.jpg',
    imageBg: 'bg-[#e7f0ff]',
    summary:
      'Keeps annual and monthly sales history separate, generates reproducible baseline forecasts, reconciles dealer orders, and locks commercial plans until sales planners approve release.',
    rule: 'Approved demand plans stay separate from factory schedules until planners explicitly release them to production.',
    pipelineMetrics: [
      { label: 'History', value: 'Monthly' },
      { label: 'Models', value: '2 Baselines' },
      { label: 'Release', value: 'Two-step' },
    ],
    checkpoints: [
      { label: 'Historical sales data synced', stage: 'Step 1', state: 'done' },
      { label: 'Demand plan reviewed & approved', stage: 'In review', state: 'active' },
      { label: 'Released to production schedule', stage: 'Next', state: 'pending' },
    ],
  },
  {
    id: 'procurement',
    shortLabel: 'Procurement',
    title: 'Supplier & Procurement',
    shortSummary: 'Manage purchase requests, supplier orders, and delivery dates in one portal.',
    cardTone: 'blue',
    imagePath: '/src/assets/images/card_m2_procurement_3d_1796212402358.jpg',
    imageBg: 'bg-[#e9f1ff]',
    summary:
      'Connects Tier-1 supplier profiles with purchase requisitions, order dispatches, corrective actions, and an isolated supplier portal for confirming expected arrival dates.',
    rule: 'Supplier delivery confirmations update expected inbound schedules only; physical stock increases after warehouse inspection.',
    pipelineMetrics: [
      { label: 'Network', value: 'Tier-1' },
      { label: 'Portal', value: 'Scoped' },
      { label: 'Receiving', value: 'Warehouse' },
    ],
    checkpoints: [
      { label: 'Material shortage request approved', stage: 'Step 1', state: 'done' },
      { label: 'Purchase order confirmed by supplier', stage: 'Confirmed', state: 'active' },
      { label: 'Goods receipt posted at warehouse', stage: 'Next', state: 'pending' },
    ],
  },
  {
    id: 'production',
    shortLabel: 'Production',
    title: 'Production & MRP',
    shortSummary: 'Check plant capacity, explode bills of material, and schedule shop orders.',
    cardTone: 'blue',
    imagePath: '/src/assets/images/card_m3_production_3d_1796212402356.jpg',
    imageBg: 'bg-[#edf3ff]',
    summary:
      'Validates plant capacity scenarios, explodes active bill-of-material revisions, nets component availability through background jobs, and issues floor manufacturing orders.',
    rule: 'Finished units from completed shop orders enter quality inspection hold before joining sellable warehouse stock.',
    pipelineMetrics: [
      { label: 'Netting', value: 'Background' },
      { label: 'States', value: '3 Statuses' },
      { label: 'Output', value: 'QA Hold' },
    ],
    checkpoints: [
      { label: 'Released demand locked for planning', stage: 'Step 1', state: 'done' },
      { label: 'Material netting job completed', stage: 'Running', state: 'active' },
      { label: 'Finished goods queued for inspection', stage: 'Next', state: 'pending' },
    ],
  },
  {
    id: 'inventory',
    shortLabel: 'Inventory',
    title: 'Inventory & Warehouse',
    shortSummary: 'Track on-hand balances, goods receipts, and warehouse transfers accurately.',
    cardTone: 'amber',
    imagePath: '/src/assets/images/card_m4_inventory_3d_1796212402896.jpg',
    imageBg: 'bg-[#faf2e1]',
    summary:
      'Tracks multi-warehouse stock states across on-hand, reserved, quarantined, and in-transit balances with an immutable movement ledger and safety stock alerts.',
    rule: 'Every warehouse balance is backed by an append-only ledger of receipts, issues, reservations, and transfers.',
    pipelineMetrics: [
      { label: 'Ledger', value: 'Immutable' },
      { label: 'Match', value: '100%' },
      { label: 'Control', value: 'Warehouse' },
    ],
    checkpoints: [
      { label: 'Incoming receipt inspected & posted', stage: 'Posted', state: 'done' },
      { label: 'On-hand balance matched to ledger', stage: 'Verified', state: 'active' },
      { label: 'Stock allocated for outbound dispatch', stage: 'Next', state: 'pending' },
    ],
  },
  {
    id: 'logistics',
    shortLabel: 'Logistics',
    title: 'Logistics & Fulfillment',
    shortSummary: 'Reserve finished vehicles, dispatch carriers, and confirm proof of delivery.',
    cardTone: 'amber',
    imagePath: '/src/assets/images/card_m5_logistics_3d_1796212403667.jpg',
    imageBg: 'bg-[#faf2e1]',
    summary:
      'Allocates finished vehicles to approved dealer orders, dispatches carrier shipments, records ordered transit milestones, and reconciles final delivery quantities.',
    rule: 'Proof of delivery checks accepted and rejected counts against dispatched units and records emissions when inputs are complete.',
    pipelineMetrics: [
      { label: 'Milestones', value: 'Ordered' },
      { label: 'Delivery', value: 'Verified' },
      { label: 'Emissions', value: 'Route CO2e' },
    ],
    checkpoints: [
      { label: 'Vehicles reserved for dealer order', stage: 'Allocated', state: 'done' },
      { label: 'Carrier shipment currently in transit', stage: 'In transit', state: 'active' },
      { label: 'Proof of delivery & emissions logged', stage: 'Next', state: 'pending' },
    ],
  },
];

const DATA_LAYERS = [
  {
    category: 'Public disclosures',
    title: 'Toyota sales and production',
    description:
      'Verified annual and monthly production, global sales, and export figures kept on separate time grains so historical totals remain intact.',
    surface: 'bg-[#f4f7fc]',
    note: 'Official corporate disclosures',
  },
  {
    category: 'Industry context',
    title: 'Global auto benchmarks',
    description:
      'World automotive production statistics stored in a dedicated benchmark table and displayed only for market comparison.',
    surface: 'bg-[#eaf2fc]',
    note: 'Never mixed into Toyota totals',
  },
  {
    category: 'Reference parameters',
    title: 'Logistics case benchmarks',
    description:
      'Published lead-time, buffer, and transport emission parameters used with clear scope notes when modeling baseline routes.',
    surface: 'bg-[#f4f7fc]',
    note: 'Baseline modeling defaults',
  },
  {
    category: 'Sandbox operations',
    title: 'Simulated daily records',
    description:
      'Sample supplier orders, bills of material, warehouse stock balances, and carrier shipments tagged for end-to-end workflow testing.',
    surface: 'bg-[#eaf2fc]',
    note: 'Isolated demo transactions',
  },
];

const GOVERNANCE_PILLARS = [
  {
    icon: ShieldCheck,
    tone: 'bg-[#e8f2ff] text-[#3979c9]',
    title: 'Two-step demand release',
    body: 'Demand plans remain separate from factory schedules until commercial approval and explicit production release.',
  },
  {
    icon: Boxes,
    tone: 'bg-[#fff4d9] text-[#9c772d]',
    title: 'Single-owner goods receipts',
    body: 'Only authorized warehouse staff record physical receipts so uninspected supplier updates never alter stock.',
  },
  {
    icon: Lock,
    tone: 'bg-[#e8f2ff] text-[#3979c9]',
    title: 'Scoped supplier access',
    body: 'External supplier accounts see strictly their own assigned purchase orders and corrective action requests.',
  },
  {
    icon: CheckCircle2,
    tone: 'bg-[#e8f5ef] text-[#28714f]',
    title: 'Reconciled stock ledger',
    body: 'Every receipt, issue, transfer, and delivery adjustment writes a permanent movement entry tied to user audit logs.',
  },
];

const ARCHITECTURE_FAQS = [
  {
    q: 'How are industry benchmarks separated from Toyota figures?',
    a: 'Global automotive output benchmarks live in their own table and appear only as reference context in executive oversight views, never added into Toyota sales or production totals.',
  },
  {
    q: 'Why are demand approval and production release separate steps?',
    a: 'Sales planners can finalize commercial forecasts first without immediately committing factory lines. Production planning reads only from plans explicitly released to the floor.',
  },
  {
    q: "Why can't suppliers update warehouse stock directly?",
    a: 'Supplier delivery updates adjust expected arrival schedules only. Physical on-hand stock increases exclusively after warehouse staff inspect and post a goods receipt.',
  },
  {
    q: 'How does the platform prevent inventory count drift?',
    a: 'Every stock change writes an immutable movement entry inside the same database transaction as the balance update, keeping on-hand totals matched to the movement history.',
  },
];

const ROLE_DIRECTORY = [
  { role: 'System Administrator', email: 'admin@scmnexus.demo', scope: 'Users, roles, workflow approvals, data imports, master data, audit logs' },
  { role: 'Sales & Demand Planner', email: 'sales@scmnexus.demo', scope: 'Public actuals, baseline forecasts, dealer orders, demand plans & production release' },
  { role: 'Procurement Officer', email: 'procurement@scmnexus.demo', scope: 'Suppliers, assessments, corrective actions, purchase requests & orders' },
  { role: 'Production Planner', email: 'production@scmnexus.demo', scope: 'Factory capacity, bills of material, production plans, MRP & manufacturing orders' },
  { role: 'Warehouse Staff', email: 'warehouse@scmnexus.demo', scope: 'Physical goods receipts, goods issues, transfers, ledger reconciliation & alerts' },
  { role: 'Logistics Coordinator', email: 'logistics@scmnexus.demo', scope: 'Vehicle allocations, carrier dispatch, transit milestones & proof of delivery' },
  { role: 'Supplier Portal User (A)', email: 'supplier.a@scmnexus.demo', scope: 'Isolated portal restricted to Supplier A purchase orders & actions' },
  { role: 'Supplier Portal User (B)', email: 'supplier.b@scmnexus.demo', scope: 'Isolated portal restricted to Supplier B purchase orders & actions' },
  { role: 'Management & Auditor', email: 'auditor@scmnexus.demo', scope: 'Read-only executive oversight, industry benchmarks, exports & audit logs' },
];

function HeroArtIllustration({
  supplierCount,
  prefersReduced,
}: {
  supplierCount: number;
  prefersReduced: boolean;
}) {
  const artRef = useRef<HTMLDivElement>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced || !artRef.current) return;
    if (typeof window !== 'undefined' && !window.matchMedia('(pointer: fine)').matches) return;
    const rect = artRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    artRef.current.style.transform = `perspective(1000px) rotateY(${(x * 4).toFixed(2)}deg) rotateX(${(-y * 4).toFixed(2)}deg)`;
  };

  const handlePointerLeave = () => {
    if (!artRef.current) return;
    artRef.current.style.transform = 'perspective(1000px) rotateY(0deg) rotateX(0deg)';
  };

  return (
    <div
      ref={artRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="hero-visual-card relative min-h-[340px] sm:min-h-[420px] lg:min-h-[470px] flex items-center justify-center transition-transform duration-200 ease-out will-change-transform"
    >
      <div className="logist-orbit pointer-events-none absolute -top-2 right-[8%] w-24 h-24 border border-[#3979c9]/20 rounded-full" />
      <div className="pointer-events-none absolute top-[6%] right-[14%] w-3 h-3 rounded-full bg-[#e8b63e] shadow-[0_0_0_9px_rgba(232,182,62,0.14)]" />
      <div className="pointer-events-none absolute -bottom-2 left-[10%] w-[80%] h-10 rounded-full bg-[#c8d9ef]/60 blur-xl" />

      <div className="relative w-full aspect-[4/3] rounded-[34px] overflow-hidden bg-[#e1edfc] border border-[#dce4ef] logist-shadow-soft">
        <ImageWithFallback
          src="/src/assets/images/hero_scm_3d_1796212401307.jpg"
          alt="3D isometric automotive supply chain network with cargo truck, shipping containers, and delivery route"
          className="w-full h-full object-cover"
        />
      </div>

      <div className="logist-float-slow absolute -left-2 sm:left-[1%] top-[56%] rounded-2xl bg-white logist-shadow-soft px-4 py-3 flex items-center gap-3 border border-[#eaf1fb]">
        <span className="w-10 h-10 rounded-xl bg-[#e8f2ff] text-[#3979c9] grid place-items-center shrink-0">
          <CheckCircle2 className="w-5 h-5" />
        </span>
        <div>
          <b className="block text-sm text-[#101827] whitespace-nowrap">Inventory balanced</b>
          <small className="text-xs text-[#667085] whitespace-nowrap">Every movement logged</small>
        </div>
      </div>

      <div className="logist-float absolute right-1 sm:right-[2%] bottom-[2%] rounded-2xl bg-white logist-shadow-soft px-4 py-3 border border-[#eaf1fb]">
        <small className="text-xs text-[#667085] block whitespace-nowrap">Tier-1 network</small>
        <div className="font-extrabold text-xl logist-display tabular-nums text-[#101827]">
          {supplierCount.toLocaleString('en-US')} <span className="text-sm font-medium text-[#3979c9]">suppliers</span>
        </div>
      </div>
    </div>
  );
}

function PublicTopBar({ showProgress = false }: { showProgress?: boolean }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useAuth();
  const dashboardRoute = user?.roleCode === 'SUPPLIER_PORTAL_USER' ? '/supplier/dashboard' : '/app/overview';

  return (
    <header className="sticky top-0 z-40 bg-white/88 backdrop-blur-xl border-b border-slate-100/90">
      <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto h-[74px] flex items-center justify-between gap-8">
        <Link to="/" className="flex items-center gap-2.5 shrink-0" aria-label="SCM Nexus home">
          <span className="w-9 h-9 rounded-xl bg-[#3979c9] text-white grid place-items-center shadow-md shadow-[#3979c9]/20">
            <Truck className="w-4 h-4" />
          </span>
          <span className="logist-display font-extrabold text-[20px] text-[#101827] whitespace-nowrap">
            scmnexus<span className="text-[#3979c9]">.</span>
          </span>
        </Link>

        <nav className="hidden lg:flex items-center gap-8 text-[14px] font-semibold">
          <Link to="/#modules" className="logist-nav-link whitespace-nowrap shrink-0">Capabilities</Link>
          <Link to="/#operations" className="logist-nav-link whitespace-nowrap shrink-0">Operations</Link>
          <Link to="/#provenance" className="logist-nav-link whitespace-nowrap shrink-0">Data Lineage</Link>
          <Link to="/#governance" className="logist-nav-link whitespace-nowrap shrink-0">Controls</Link>
          <Link to="/access" className="logist-nav-link whitespace-nowrap shrink-0">Roles</Link>
        </nav>

        <div className="hidden lg:flex items-center shrink-0">
          <Link
            to={user ? dashboardRoute : '/login'}
            className="logist-btn-primary px-5 py-2.5 text-sm whitespace-nowrap shrink-0"
          >
            {user ? 'Open Workspace' : 'Sign in'} <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <button
          type="button"
          className="lg:hidden w-11 h-11 rounded-xl border border-[#dce4ef] grid place-items-center text-[#101827] cursor-pointer"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-100 bg-white px-5 py-5 space-y-3">
          <Link to="/#modules" className="block text-sm font-semibold text-[#101827] py-1" onClick={() => setMobileOpen(false)}>Capabilities</Link>
          <Link to="/#operations" className="block text-sm font-semibold text-[#101827] py-1" onClick={() => setMobileOpen(false)}>Operations</Link>
          <Link to="/#provenance" className="block text-sm font-semibold text-[#101827] py-1" onClick={() => setMobileOpen(false)}>Data Lineage</Link>
          <Link to="/#governance" className="block text-sm font-semibold text-[#101827] py-1" onClick={() => setMobileOpen(false)}>Controls</Link>
          <Link to="/access" className="block text-sm font-semibold text-[#101827] py-1" onClick={() => setMobileOpen(false)}>Roles & Access</Link>
          <div className="pt-3 border-t border-slate-100">
            <Link
              to={user ? dashboardRoute : '/login'}
              onClick={() => setMobileOpen(false)}
              className="logist-btn-primary w-full py-3 text-sm"
            >
              {user ? 'Open Workspace' : 'Sign in'} <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>
      )}

      {showProgress && (
        <div className="h-[2px] w-full bg-transparent overflow-hidden">
          <div className="scroll-progress-bar h-full w-full bg-[#3979c9] origin-left scale-x-0" />
        </div>
      )}
    </header>
  );
}

function PublicFooter() {
  return (
    <footer className="bg-white border-t border-slate-100 pt-12 pb-10">
      <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto flex flex-col md:flex-row justify-between gap-10">
        <div className="max-w-[360px]">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#3979c9] text-white grid place-items-center">
              <Truck className="w-4 h-4" />
            </span>
            <b className="logist-display text-xl tracking-tight text-[#101827]">
              scmnexus<span className="text-[#3979c9]">.</span>
            </b>
          </Link>
          <p className="text-sm text-[#667085] leading-6 mt-4">
            Automotive supply chain prototype pairing public Toyota disclosures with traceable planning, warehouse stock ledgers, and delivery confirmation.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-10 text-sm">
          <div>
            <b className="text-[#101827]">Platform</b>
            <div className="mt-4 grid gap-3 text-[#667085]">
              <Link to="/#modules" className="hover:text-[#3979c9]">Capabilities</Link>
              <Link to="/#operations" className="hover:text-[#3979c9]">Operations Flow</Link>
              <Link to="/#provenance" className="hover:text-[#3979c9]">Data Lineage</Link>
            </div>
          </div>
          <div>
            <b className="text-[#101827]">Controls</b>
            <div className="mt-4 grid gap-3 text-[#667085]">
              <Link to="/#governance" className="hover:text-[#3979c9]">Governance</Link>
              <Link to="/about" className="hover:text-[#3979c9]">System Design</Link>
              <Link to="/#faq" className="hover:text-[#3979c9]">FAQ</Link>
            </div>
          </div>
          <div>
            <b className="text-[#101827]">Workspace</b>
            <div className="mt-4 grid gap-3 text-[#667085]">
              <Link to="/access" className="hover:text-[#3979c9]">Role Directory</Link>
              <Link to="/login" className="hover:text-[#3979c9]">Sign in</Link>
              <Link to="/forgot-password" className="hover:text-[#3979c9]">Password Reset</Link>
            </div>
          </div>
        </div>
      </div>

      <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto mt-10 pt-6 border-t border-slate-100 flex flex-col sm:flex-row justify-between gap-3 text-xs text-[#667085]">
        <span>SCM Nexus — Integrated Automotive Supply Chain Prototype. Not an official Toyota Motor Corporation system.</span>
        <span>Conceptual Architecture Showcase</span>
      </div>
    </footer>
  );
}

export function PublicLandingPage() {
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [activeStage, setActiveStage] = useState<StageSpec>(STAGES[0]);
  const [layerShift, setLayerShift] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [selectedRoleEmail, setSelectedRoleEmail] = useState(ROLE_DIRECTORY[1].email);
  const [prefersReduced, setPrefersReduced] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const detailBodyRef = useRef<HTMLDivElement>(null);
  const hasSwitchedRef = useRef(false);
  const { navigate } = useRouter();

  useEffect(() => {
    apiFetch<HomeSummary>('/public/home-summary').then(setSummary).catch(() => {});
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setPrefersReduced(reduced);
    if (reduced) return;

    const lenis = new Lenis({ duration: 1.0, smoothWheel: true });
    lenis.on('scroll', ScrollTrigger.update);

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      gsap.to('.scroll-progress-bar', {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: rootRef.current,
          start: 'top top',
          end: 'bottom bottom',
          scrub: true,
        },
      });

      gsap.from('.hero-stagger', {
        y: 18,
        opacity: 0,
        duration: 0.52,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });

      gsap.from('.hero-visual-card', {
        y: 22,
        opacity: 0,
        duration: 0.65,
        delay: 0.14,
        ease: 'power2.out',
        clearProps: 'opacity',
      });

      gsap.to('.hero-visual-card', {
        y: -16,
        ease: 'none',
        scrollTrigger: {
          trigger: '#hero-section',
          start: 'top top',
          end: 'bottom top',
          scrub: 0.8,
        },
      });

      gsap.from('.module-card-reveal', {
        y: 22,
        opacity: 0,
        duration: 0.5,
        stagger: 0.07,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#modules-grid',
          start: 'top 86%',
          once: true,
        },
      });

      gsap.from('.ops-split-reveal', {
        y: 22,
        opacity: 0,
        duration: 0.55,
        stagger: 0.1,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#operations',
          start: 'top 84%',
          once: true,
        },
      });

      gsap.from('.provenance-card-reveal', {
        y: 20,
        opacity: 0,
        duration: 0.5,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#provenance-grid',
          start: 'top 86%',
          once: true,
        },
      });

      gsap.from('.governance-card-reveal', {
        y: 20,
        opacity: 0,
        duration: 0.5,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#governance-grid',
          start: 'top 86%',
          once: true,
        },
      });
    }, rootRef);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      ctx.revert();
    };
  }, []);

  useEffect(() => {
    if (!summary) return;
    if (!prefersReduced) {
      const ctx = gsap.context(() => {
        rootRef.current?.querySelectorAll<HTMLElement>('[data-kpi-target]').forEach((el) => {
          const target = Number(el.dataset.kpiTarget || '0');
          if (!Number.isFinite(target) || target <= 0) return;
          const counter = { val: Math.round(target * 0.7) };
          gsap.to(counter, {
            val: target,
            duration: 0.7,
            ease: 'power2.out',
            onUpdate: () => {
              el.textContent = Math.round(counter.val).toLocaleString('en-US');
            },
          });
        });
      }, rootRef);
      ScrollTrigger.refresh();
      return () => ctx.revert();
    }
  }, [summary, prefersReduced]);

  useEffect(() => {
    if (!hasSwitchedRef.current) {
      hasSwitchedRef.current = true;
      return;
    }
    if (prefersReduced || !detailBodyRef.current) return;
    gsap.fromTo(
      detailBodyRef.current,
      { opacity: 0, y: 10 },
      { opacity: 1, y: 0, duration: 0.22, ease: 'power2.out', clearProps: 'transform,opacity' }
    );
  }, [activeStage.id, prefersReduced]);

  const fmtNum = (val?: number) => (val !== undefined ? val.toLocaleString('en-US') : '—');
  const activeIdx = STAGES.findIndex((m) => m.id === activeStage.id);
  const progressPct = Math.round(((activeIdx + 1) / STAGES.length) * 100);

  const rotatedLayers = DATA_LAYERS.map(
    (_, idx) => DATA_LAYERS[(idx + layerShift) % DATA_LAYERS.length]
  );

  const handleStageSelect = (stage: StageSpec, scrollToOps = false) => {
    setActiveStage(stage);
    if (scrollToOps) {
      const el = document.getElementById('operations');
      el?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
    }
  };

  return (
    <div ref={rootRef} className="min-h-screen bg-white text-[#101827] overflow-x-hidden">
      <PublicTopBar showProgress />

      {/* Hero */}
      <section id="hero-section" className="relative overflow-hidden pt-10 pb-16 lg:pt-16 lg:pb-24 bg-[#f4f7fc]">
        <div className="pointer-events-none absolute w-[430px] h-[430px] rounded-full bg-[#dceaff] -right-40 -top-24 opacity-80" />
        <div className="pointer-events-none absolute w-[190px] h-[190px] rounded-full bg-[#fff0c8] left-[42%] -bottom-28 opacity-75" />

        <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto relative grid lg:grid-cols-[0.95fr_1.05fr] items-center gap-10 lg:gap-12">
          <div className="relative z-10">
            <p className="hero-stagger text-sm font-semibold text-[#3979c9]">
              Toyota Integrated Supply Chain
            </p>
            <h1 className="hero-stagger logist-display mt-4 text-[38px] leading-[1.08] sm:text-5xl lg:text-[58px] font-extrabold text-[#101827] max-w-[600px] [text-wrap:balance]">
              Coordinate automotive supply{' '}
              <span className="text-[#3979c9]">from demand to delivery.</span>
            </h1>
            <p className="hero-stagger mt-5 text-[16px] leading-7 text-[#667085] max-w-[500px]">
              Pair verified Toyota production and sales disclosures with traceable material planning, warehouse stock ledgers, supplier confirmations, and proof of delivery.
            </p>

            <div className="hero-stagger flex flex-wrap items-center gap-3 mt-8">
              <Link to="/login" className="logist-btn-primary px-6 py-3.5 text-sm whitespace-nowrap">
                Sign in to Workspace <span aria-hidden="true">↗</span>
              </Link>
              <Link to="/access" className="logist-btn-light px-5 py-3 text-sm whitespace-nowrap">
                <span className="w-7 h-7 rounded-full bg-[#eaf1fb] text-[#3979c9] grid place-items-center text-xs" aria-hidden="true">
                  ▶
                </span>
                Explore Role Access
              </Link>
            </div>

            <div className="hero-stagger grid grid-cols-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-y-5 gap-x-5 mt-10 pt-7 border-t border-[#dce4ef] max-w-[580px]">
              <div>
                <div
                  className="text-2xl font-extrabold logist-display tabular-nums text-[#101827] whitespace-nowrap"
                  data-kpi-target={summary?.latestGlobalSales?.value ?? undefined}
                >
                  {fmtNum(summary?.latestGlobalSales?.value)}
                </div>
                <div className="text-xs text-[#667085] mt-1 whitespace-nowrap">
                  Global sales · {summary?.latestGlobalSales?.period_code ?? 'Sep 2026'}
                </div>
              </div>
              <div className="hidden sm:block w-px h-10 bg-[#dce4ef]" />
              <div>
                <div
                  className="text-2xl font-extrabold logist-display tabular-nums text-[#101827] whitespace-nowrap"
                  data-kpi-target={summary?.latestGlobalProd?.value ?? undefined}
                >
                  {fmtNum(summary?.latestGlobalProd?.value)}
                </div>
                <div className="text-xs text-[#667085] mt-1 whitespace-nowrap">
                  Global production · +{summary?.latestGlobalProd?.yoy_rate ?? '2.7'}% YoY
                </div>
              </div>
              <div className="hidden sm:block w-px h-10 bg-[#dce4ef]" />
              <div className="col-span-2 sm:col-span-1">
                <div
                  className="text-2xl font-extrabold logist-display tabular-nums text-[#101827] whitespace-nowrap"
                  data-kpi-target={summary?.latestExports?.value ?? undefined}
                >
                  {fmtNum(summary?.latestExports?.value)}
                </div>
                <div className="text-xs text-[#667085] mt-1 whitespace-nowrap">
                  Japan exports · {summary?.latestExports?.period_code ?? 'Sep 2026'}
                </div>
              </div>
            </div>
          </div>

          <HeroArtIllustration
            supplierCount={summary?.supplierAgg?.supplier_count ?? 218}
            prefersReduced={prefersReduced}
          />
        </div>
      </section>

      {/* Core Capabilities */}
      <section id="modules" className="py-20 lg:py-24 bg-white">
        <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
            <div className="max-w-[610px]">
              <h2 className="logist-display text-3xl sm:text-4xl lg:text-[46px] leading-[1.1] font-extrabold text-[#101827]">
                One connected flow across{' '}
                <span className="text-[#3979c9]">every supply stage.</span>
              </h2>
            </div>
            <p className="text-[#667085] leading-7 max-w-[410px] text-[15px]">
              Select any operational stage below to inspect its workflow handoffs and inventory controls.
            </p>
          </div>

          <div id="modules-grid" className="flex flex-wrap justify-center gap-4">
            {STAGES.map((stage) => {
              const isSelected = activeStage.id === stage.id;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => handleStageSelect(stage, true)}
                  className={`module-card-reveal logist-card-lift w-full md:w-[calc(50%-8px)] lg:w-[calc(33.333%-11px)] text-left rounded-[26px] p-5 border cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'border-[#3979c9] bg-[#f8fbff] shadow-sm'
                      : 'border-[#dce4ef] bg-white'
                  }`}
                >
                  <div>
                    <div className={`logist-card-visual aspect-[4/3] w-full rounded-2xl ${stage.imageBg} relative overflow-hidden`}>
                      <ImageWithFallback
                        src={stage.imagePath}
                        alt={`${stage.title} 3D isometric illustration`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 mt-5">
                      <h3 className="logist-display text-xl font-extrabold text-[#101827]">{stage.title}</h3>
                      <span
                        className={`logist-icon-circle w-9 h-9 rounded-full grid place-items-center shrink-0 text-sm font-bold ${
                          isSelected ? 'bg-[#3979c9] text-white' : 'bg-[#eaf1fb] text-[#3979c9]'
                        }`}
                        aria-hidden="true"
                      >
                        ↗
                      </span>
                    </div>
                    <p className="text-sm text-[#667085] leading-6 mt-2">{stage.shortSummary}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Connected Operations */}
      <section id="operations" className="py-20 lg:py-24 bg-[#f4f7fc] overflow-hidden">
        <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto grid lg:grid-cols-2 gap-12 lg:gap-14 items-center">
          <div className="ops-split-reveal relative min-h-[430px] sm:min-h-[470px] pb-6 sm:pb-10">
            <div className="hidden sm:block absolute left-0 top-4 w-[84%] h-[360px] rounded-[34px] bg-[#dceaff]" />
            <div className="relative sm:ml-[7%] sm:mt-8 w-full sm:w-[86%] rounded-[30px] bg-white logist-shadow-soft overflow-hidden border border-[#dce4ef]/80">
              <div className="px-6 py-4 flex items-center justify-between border-b border-[#dce4ef]">
                <b className="text-sm text-[#101827] logist-display">
                  {activeStage.title}
                </b>
                <span className="text-xs font-semibold text-[#28714f] whitespace-nowrap">
                  Balanced
                </span>
              </div>
              <div className="p-6 pb-8">
                <div className="grid grid-cols-3 gap-3">
                  {activeStage.pipelineMetrics.map((metric) => (
                    <div key={metric.label} className="bg-[#f4f7fc] rounded-xl p-3">
                      <small className="text-xs text-[#667085] block truncate">{metric.label}</small>
                      <b className="block text-base sm:text-lg logist-display tabular-nums text-[#101827] mt-1 truncate">
                        {metric.value}
                      </b>
                    </div>
                  ))}
                </div>

                <div className="mt-6">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-[#101827]">End-to-end chain progress</span>
                    <span className="text-[#3979c9] tabular-nums">Stage {activeIdx + 1} of {STAGES.length}</span>
                  </div>
                  <div className="h-2 bg-[#e9eff7] rounded-full mt-2.5 overflow-hidden">
                    <div
                      className="h-full bg-[#3979c9] rounded-full transition-all duration-300 ease-out"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-6 space-y-3.5">
                  {activeStage.checkpoints.map((cp) => (
                    <div
                      key={cp.label}
                      className={`flex items-center gap-3 ${cp.state === 'pending' ? 'opacity-55' : ''}`}
                    >
                      <span
                        className={`w-8 h-8 rounded-full grid place-items-center text-xs font-bold shrink-0 ${
                          cp.state === 'pending'
                            ? 'bg-slate-100 text-[#667085]'
                            : 'bg-[#eaf1fb] text-[#3979c9]'
                        }`}
                      >
                        {cp.state === 'done' ? '✓' : cp.state === 'active' ? '↗' : '•'}
                      </span>
                      <span className="text-sm text-[#101827] truncate">{cp.label}</span>
                      <span className="ml-auto text-xs font-medium text-[#667085] shrink-0">{cp.stage}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="hidden sm:flex logist-float absolute bottom-0 right-[1%] bg-white rounded-2xl logist-shadow-soft p-3.5 items-center gap-3 border border-[#eaf1fb]">
              <div className="w-10 h-10 bg-[#fff3d9] text-[#9c772d] rounded-xl grid place-items-center font-bold">
                ◎
              </div>
              <div>
                <b className="text-sm block text-[#101827]">Live workflow preview</b>
                <small className="text-xs text-[#667085]">Interactive sample flow</small>
              </div>
            </div>
          </div>

          <div className="ops-split-reveal">
            <p className="text-sm font-semibold text-[#3979c9]">
              Connected operations
            </p>
            <h2 className="logist-display mt-2 text-3xl sm:text-4xl lg:text-[44px] font-extrabold leading-[1.1] text-[#101827]">
              Clear handoffs across{' '}
              <span className="text-[#3979c9]">every transition.</span>
            </h2>

            <div className="flex flex-wrap gap-1.5 mt-6" role="tablist" aria-label="Select supply chain stage">
              {STAGES.map((stage) => {
                const active = activeStage.id === stage.id;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleStageSelect(stage, false)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#3979c9] text-white shadow-sm'
                        : 'bg-white text-[#586477] border border-[#dce4ef] hover:border-[#b7cce7] hover:text-[#101827]'
                    }`}
                  >
                    {stage.shortLabel}
                  </button>
                );
              })}
            </div>

            <div ref={detailBodyRef} className="mt-6 space-y-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#3979c9]">
                  <span>Stage {activeIdx + 1} of {STAGES.length}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#667085] font-medium">Operational workflow</span>
                </div>
                <h3 className="logist-display text-2xl font-extrabold text-[#101827] mt-1">
                  {activeStage.title}
                </h3>
              </div>

              <p className="text-[#667085] leading-7 text-[15px] max-w-[520px]">
                {activeStage.summary}
              </p>

              <div className="bg-white border border-[#dce4ef] rounded-2xl p-4">
                <p className="text-xs font-semibold text-[#3979c9] mb-1">
                  Operational rule
                </p>
                <p className="text-sm text-[#586477] leading-6">{activeStage.rule}</p>
              </div>

              <Link
                to="/login"
                className="inline-flex items-center gap-3 font-bold text-[#3979c9] group pt-1"
              >
                <span>Open {activeStage.shortLabel} in workspace</span>
                <span className="w-9 h-9 rounded-full border border-[#3979c9]/30 grid place-items-center group-hover:bg-[#3979c9] group-hover:text-white transition-colors">
                  ↗
                </span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Data Transparency */}
      <section id="provenance" className="py-20 lg:py-24 bg-white">
        <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-sm font-semibold text-[#3979c9]">
                Data transparency
              </p>
              <h2 className="logist-display mt-2 text-3xl sm:text-4xl lg:text-[44px] font-extrabold text-[#101827]">
                Public figures kept separate from{' '}
                <span className="text-[#3979c9]">simulated workflows.</span>
              </h2>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLayerShift((s) => (s + DATA_LAYERS.length - 1) % DATA_LAYERS.length)}
                aria-label="Previous data layer"
                className="w-11 h-11 rounded-full border border-[#dce4ef] grid place-items-center text-lg text-[#101827] hover:bg-[#3979c9] hover:text-white hover:border-[#3979c9] transition-colors cursor-pointer"
              >
                ←
              </button>
              <button
                type="button"
                onClick={() => setLayerShift((s) => (s + 1) % DATA_LAYERS.length)}
                aria-label="Next data layer"
                className="w-11 h-11 rounded-full border border-[#dce4ef] grid place-items-center text-lg text-[#101827] hover:bg-[#3979c9] hover:text-white hover:border-[#3979c9] transition-colors cursor-pointer"
              >
                →
              </button>
            </div>
          </div>

          <div id="provenance-grid" className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {rotatedLayers.map((item) => (
              <article
                key={item.title}
                className={`provenance-card-reveal rounded-[26px] ${item.surface} p-6 flex flex-col justify-between min-h-[225px]`}
              >
                <div>
                  <span className="text-xs font-semibold text-[#3979c9]">
                    {item.category}
                  </span>
                  <h3 className="logist-display text-lg font-extrabold text-[#101827] mt-2">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-6 text-[#586477]">{item.description}</p>
                </div>
                <p className="mt-5 pt-4 border-t border-[#dce4ef]/70 text-xs font-medium text-[#667085]">
                  {item.note}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Governance & Controls */}
      <section id="governance" className="py-20 lg:py-24 bg-[#f5f8fc]">
        <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto grid lg:grid-cols-[0.82fr_1.18fr] gap-12 items-start">
          <div>
            <p className="text-sm font-semibold text-[#3979c9]">
              Built-in safeguards
            </p>
            <h2 className="logist-display mt-2 text-3xl sm:text-4xl lg:text-[44px] leading-[1.1] font-extrabold text-[#101827]">
              Controls that keep{' '}
              <span className="text-[#3979c9]">inventory accurate.</span>
            </h2>
            <p className="text-[#667085] leading-7 mt-5 max-w-[420px] text-[15px]">
              Server-side role permissions, explicit approval gates, and single-owner receiving keep stock balances aligned across teams.
            </p>
            <Link to="/about" className="logist-btn-primary px-6 py-3.5 text-sm mt-8 whitespace-nowrap">
              View System Architecture <span aria-hidden="true">↗</span>
            </Link>
          </div>

          <div id="governance-grid" className="grid sm:grid-cols-2 gap-4">
            {GOVERNANCE_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <article
                  key={pillar.title}
                  className="governance-card-reveal bg-white rounded-[24px] p-7 border border-[#dce4ef]"
                >
                  <span className={`w-12 h-12 ${pillar.tone} rounded-2xl grid place-items-center`}>
                    <Icon className="w-5 h-5" />
                  </span>
                  <h3 className="logist-display font-extrabold text-xl text-[#101827] mt-5">
                    {pillar.title}
                  </h3>
                  <p className="text-sm text-[#667085] leading-6 mt-2">{pillar.body}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Navy Workspace Launch Banner */}
      <section className="py-16 lg:py-20 bg-white">
        <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto">
          <div className="relative overflow-hidden rounded-[34px] bg-[#142b49] px-7 py-12 sm:px-10 lg:px-16 lg:py-16 text-white">
            <div className="pointer-events-none absolute w-[430px] h-[430px] rounded-full border border-white/10 -right-20 -top-48" />
            <div className="pointer-events-none absolute w-[300px] h-[300px] rounded-full border border-white/10 right-16 -bottom-56" />
            <div className="pointer-events-none absolute right-[12%] top-[15%] w-36 h-36 rounded-full bg-[#3979c9]/25 blur-3xl" />

            <div className="relative grid lg:grid-cols-[1fr_auto] gap-8 items-center">
              <div>
                <span className="text-sm font-semibold text-[#a9caf1]">
                  Workspace access
                </span>
                <h2 className="logist-display mt-3 text-3xl sm:text-4xl lg:text-[48px] font-extrabold leading-[1.08] max-w-[640px]">
                  Explore the full{' '}
                  <span className="text-[#9fc8fa]">supply chain workflow.</span>
                </h2>
                <p className="mt-5 text-white/75 max-w-[520px] leading-7 text-[15px]">
                  Sign in with a role profile to test demand planning, supplier confirmations, material runs, warehouse receiving, and proof of delivery.
                </p>
                <Link
                  to="/login"
                  className="inline-flex mt-8 items-center gap-3 bg-white text-[#101827] rounded-full px-6 py-3.5 font-extrabold text-sm hover:-translate-y-0.5 transition-transform whitespace-nowrap"
                >
                  Sign in to Workspace <span className="text-[#3979c9]" aria-hidden="true">↗</span>
                </Link>
              </div>

              <div className="hidden lg:block relative w-[260px] h-[210px]">
                <svg viewBox="0 0 260 210" className="w-full h-full" aria-hidden="true">
                  <path
                    d="M20 150c45-60 95 25 140-36s45-42 80-72"
                    fill="none"
                    stroke="#9fc8fa"
                    strokeWidth="2"
                    strokeDasharray="6 8"
                  />
                  <g className="logist-float">
                    <path d="m66 100 66-31-21 26 45 6 3 8-53-4-19 22-7-2 8-24Z" fill="#ffffff" />
                    <circle cx="143" cy="69" r="4" fill="#e8b63e" />
                  </g>
                  <g className="logist-float-slow">
                    <rect x="165" y="115" width="55" height="48" rx="6" fill="#3979c9" />
                    <path d="m165 127 27-15 28 15-28 15Z" fill="#8dbaf4" />
                    <path d="M192 142v21" stroke="#d7e9ff" strokeWidth="2" />
                  </g>
                </svg>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-20 lg:py-24 bg-[#f4f7fc]">
        <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto grid lg:grid-cols-[0.75fr_1.25fr] gap-12 items-start">
          <div>
            <p className="text-sm font-semibold text-[#3979c9]">Common questions</p>
            <h2 className="logist-display mt-2 text-3xl sm:text-4xl lg:text-[42px] leading-[1.1] font-extrabold text-[#101827]">
              How the platform{' '}
              <span className="text-[#3979c9]">handles data.</span>
            </h2>
            <p className="text-[#667085] mt-5 leading-7 max-w-[360px] text-[15px]">
              Key rules enforced across planning, supplier collaboration, and warehouse stock control.
            </p>
            <Link to="/access" className="inline-flex items-center gap-2 text-[#3979c9] font-bold mt-6 text-sm hover:underline">
              Explore role directory <span aria-hidden="true">↗</span>
            </Link>
          </div>

          <div className="divide-y divide-[#dce4ef] border-y border-[#dce4ef]">
            {ARCHITECTURE_FAQS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="logist-faq-item py-5" data-open={isOpen}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between gap-5 text-left font-extrabold text-[#101827] logist-display text-base sm:text-lg cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <span className="logist-faq-plus text-2xl text-[#3979c9] font-normal shrink-0" aria-hidden="true">
                      ＋
                    </span>
                  </button>
                  <div className="logist-faq-answer">
                    <div>
                      <p className="pt-3 pr-8 text-sm text-[#667085] leading-7">{item.a}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Quick Workspace Launch */}
      <section className="pt-20 pb-10 bg-white">
        <div className="w-[min(1180px,calc(100%-32px))] sm:w-[min(1180px,calc(100%-48px))] mx-auto grid lg:grid-cols-[1fr_0.9fr] gap-12 pb-16">
          <div>
            <p className="text-sm font-semibold text-[#3979c9]">Role sign-in</p>
            <h2 className="logist-display mt-2 text-3xl sm:text-4xl lg:text-[44px] font-extrabold leading-[1.1] text-[#101827]">
              Start a session by{' '}
              <span className="text-[#3979c9]">assigned role.</span>
            </h2>
            <p className="text-[#667085] leading-7 mt-5 max-w-[460px] text-[15px]">
              Choose a provisioned corporate or supplier account to pre-fill the sign-in screen with role-based permissions.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                navigate(`/login?email=${encodeURIComponent(selectedRoleEmail)}`);
              }}
              className="mt-7 max-w-[520px]"
            >
              <label htmlFor="quick-role-select" className="block text-xs font-semibold text-[#586477] mb-2">
                Select role account
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <select
                  id="quick-role-select"
                  value={selectedRoleEmail}
                  onChange={(e) => setSelectedRoleEmail(e.target.value)}
                  className="min-w-0 flex-1 rounded-full border border-[#dce4ef] bg-[#f4f7fc] px-5 py-3.5 text-sm font-medium text-[#101827] outline-none focus:ring-4 focus:ring-[#3979c9]/10 focus:border-[#3979c9]"
                >
                  {ROLE_DIRECTORY.map((r) => (
                    <option key={r.email} value={r.email}>
                      {r.role} ({r.email})
                    </option>
                  ))}
                </select>
                <button type="submit" className="logist-btn-primary px-6 py-3.5 text-sm whitespace-nowrap shrink-0 cursor-pointer">
                  Open Sign-In <span aria-hidden="true">↗</span>
                </button>
              </div>
            </form>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 content-start">
            <div className="rounded-[24px] bg-[#f4f7fc] p-6">
              <b className="block text-[#101827] logist-display">Role Access Directory</b>
              <p className="text-sm text-[#667085] leading-6 mt-2">
                Review permissions across internal planning teams and external supplier accounts.
              </p>
              <Link to="/access" className="text-[#3979c9] text-sm font-bold inline-block mt-4 hover:underline">
                View directory ↗
              </Link>
            </div>

            <div className="rounded-[24px] bg-[#f4f7fc] p-6">
              <b className="block text-[#101827] logist-display">Architecture Notes</b>
              <p className="text-sm text-[#667085] leading-6 mt-2">
                Read how background jobs, approval gates, and ledger reconciliation work together.
              </p>
              <Link to="/about" className="text-[#3979c9] text-sm font-bold inline-block mt-4 hover:underline">
                Read methodology ↗
              </Link>
            </div>

            <div className="rounded-[24px] bg-[#eaf2fc] p-6 sm:col-span-2 flex items-center justify-between gap-5">
              <div>
                <b className="block text-[#101827] logist-display">Ready to test end-to-end workflows?</b>
                <p className="text-sm text-[#667085] mt-1">
                  Launch the authenticated SCM Nexus operational portal.
                </p>
              </div>
              <Link
                to="/login"
                aria-label="Go to Workspace Sign In"
                className="w-12 h-12 rounded-full bg-[#3979c9] text-white grid place-items-center text-xl hover:bg-[#2d69b3] transition-colors shrink-0"
              >
                ↗
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="min-h-screen bg-[#f4f7fc] text-[#101827] flex flex-col">
      <PublicTopBar />
      <main className="flex-1 w-[min(960px,calc(100%-32px))] sm:w-[min(960px,calc(100%-48px))] mx-auto py-12 space-y-6">
        <p className="text-sm font-semibold text-[#3979c9]">Methodology &amp; Design</p>
        <h1 className="logist-display text-3xl sm:text-4xl font-extrabold text-[#101827]">
          System Architecture &amp; Governance Principles
        </h1>
        <div className="bg-white border border-[#dce4ef] rounded-[26px] p-6 sm:p-8 space-y-4 text-sm text-[#475569] leading-relaxed">
          <p>
            SCM Nexus combines an Express REST API, a relational SQLite/PostgreSQL-compatible database, and an asynchronous worker for workbook imports, baseline forecasting, and MRP netting.
          </p>
          <ul className="space-y-3 list-disc pl-5">
            <li>
              <strong className="text-[#101827]">Two-Step Demand Release:</strong> Demand plans require formal approval and an explicit production release transition before driving factory schedules.
            </li>
            <li>
              <strong className="text-[#101827]">Single-Owner Physical Stock Posting:</strong> Supplier portal confirmations update expected inbound dates only; warehouse goods receipts atomically post stock movements.
            </li>
            <li>
              <strong className="text-[#101827]">Finished Goods Inspection Hold:</strong> Completed manufacturing orders queue a pending receipt reference; sellable inventory updates only upon warehouse inspection.
            </li>
            <li>
              <strong className="text-[#101827]">Full Ledger Reconciliation:</strong> Every warehouse balance row reconciles against the sum of recorded inventory movements.
            </li>
          </ul>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function AccessGuidePage() {
  return (
    <div className="min-h-screen bg-[#f4f7fc] text-[#101827] flex flex-col">
      <PublicTopBar />
      <main className="flex-1 w-[min(1080px,calc(100%-32px))] sm:w-[min(1080px,calc(100%-48px))] mx-auto py-12 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#3979c9]">Role Directory</p>
            <h1 className="logist-display text-3xl sm:text-4xl font-extrabold text-[#101827] mt-1">
              Internal &amp; Supplier Portal Roles
            </h1>
          </div>
          <Link to="/login" className="logist-btn-primary px-6 py-3 text-sm whitespace-nowrap">
            Go to Sign In <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div className="bg-white border border-[#dce4ef] rounded-[26px] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#dce4ef] bg-[#f8fafc] flex items-center gap-2.5 text-xs text-[#475569]">
            <ShieldCheck className="w-4 h-4 text-[#3979c9] shrink-0" />
            <span>Public self-registration is disabled. Accounts are provisioned exclusively by System Administrators.</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f8fafc] text-[#475569] border-b border-[#dce4ef]">
                <tr>
                  <th className="py-3.5 px-5 font-semibold">Role</th>
                  <th className="py-3.5 px-5 font-semibold">Provisioned Account Email</th>
                  <th className="py-3.5 px-5 font-semibold">Authorized Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2f7]">
                {ROLE_DIRECTORY.map((r) => (
                  <tr key={r.email} className="hover:bg-[#f8fbff]">
                    <td className="py-3.5 px-5 font-semibold text-[#101827]">{r.role}</td>
                    <td className="py-3.5 px-5 font-mono text-[#1e4d8c]">{r.email}</td>
                    <td className="py-3.5 px-5 text-[#475569]">{r.scope}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function LoginPage() {
  const { login, user } = useAuth();
  const { navigate, search } = useRouter();
  const prefilledEmail = new URLSearchParams(search).get('email') || '';
  const [email, setEmail] = useState(prefilledEmail);
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedDemoEmail, setSelectedDemoEmail] = useState<string | null>(prefilledEmail || null);
  const [autofillingEmail, setAutofillingEmail] = useState<string | null>(null);
  const autofillSeqRef = useRef(0);

  const handleSelectDemoRole = async (targetEmail: string) => {
    const seq = ++autofillSeqRef.current;
    setError(null);
    setEmail(targetEmail);
    setSelectedDemoEmail(targetEmail);
    setAutofillingEmail(targetEmail);
    try {
      const creds = await apiFetch<{ email: string; password: string }>('/auth/demo-autofill', {
        method: 'POST',
        body: { email: targetEmail },
      });
      if (seq !== autofillSeqRef.current) return;
      setEmail(creds.email);
      setPassword(creds.password);
    } catch (err) {
      if (seq !== autofillSeqRef.current) return;
      setError(err instanceof ApiError ? err.message : 'Unable to auto-fill credentials for this role.');
    } finally {
      if (seq === autofillSeqRef.current) {
        setAutofillingEmail(null);
      }
    }
  };

  useEffect(() => {
    if (!prefilledEmail) return;
    setEmail(prefilledEmail);
    const matched = ROLE_DIRECTORY.find((r) => r.email.toLowerCase() === prefilledEmail.trim().toLowerCase());
    if (matched) {
      void handleSelectDemoRole(matched.email);
    }
  }, [prefilledEmail]);

  useEffect(() => {
    if (user) {
      navigate(user.roleCode === 'SUPPLIER_PORTAL_USER' ? '/supplier/dashboard' : '/app/overview');
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await login(email, password);
      navigate(signedIn.roleCode === 'SUPPLIER_PORTAL_USER' ? '/supplier/dashboard' : '/app/overview');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in. Verify your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fc] flex flex-col">
      <PublicTopBar />
      <div className="flex-1 w-[min(1120px,calc(100%-32px))] sm:w-[min(1120px,calc(100%-48px))] mx-auto py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-6 hidden lg:block">
          <div className="bg-white border border-[#dce4ef] rounded-[28px] p-6 logist-shadow-soft space-y-5">
            <div className="aspect-[4/3] rounded-2xl bg-[#faf2e1] overflow-hidden">
              <ImageWithFallback
                src="/src/assets/images/card_m4_inventory_3d_1796212402896.jpg"
                alt="3D warehouse inventory storage crates and pallet artwork"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#3979c9]">
                Inventory &amp; fulfillment governance
              </p>
              <p className="text-sm text-[#475569] mt-1.5 leading-6">
                Server-side permissions, single-owner physical goods receipts, and supplier record isolation enforced across every workspace route.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-[#dce4ef] rounded-[28px] p-6 sm:p-8 logist-shadow-soft">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#3979c9] mb-2">
            <Lock className="w-3.5 h-3.5" />
            <span>Authenticated access</span>
          </div>
          <h1 className="logist-display text-2xl sm:text-3xl font-extrabold text-[#101827]">
            Sign in to SCM Nexus
          </h1>
          <p className="text-sm text-[#667085] mt-1.5 mb-6">
            Enter your provisioned corporate or supplier portal credentials. Public registration is disabled.
          </p>

          {error && <AlertBanner tone="error" message={error} onDismiss={() => setError(null)} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-bold text-[#101827] mb-1.5">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@scmnexus.demo"
                className="w-full px-4 py-3 text-sm border border-[#dce4ef] rounded-xl bg-[#f8fafc] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3979c9]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="block text-xs font-bold text-[#101827]">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs font-semibold text-[#3979c9] hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-4 py-3 pr-10 text-sm border border-[#dce4ef] rounded-xl bg-[#f8fafc] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3979c9]"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3 top-3 text-[#667085] hover:text-[#101827] cursor-pointer"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="logist-btn-primary w-full py-3 text-sm disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#eef2f7]">
            <p className="text-xs font-bold text-[#101827] mb-2">Seeded role accounts</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#475569]">
              {ROLE_DIRECTORY.map((r) => {
                const isSelected = selectedDemoEmail === r.email && email.toLowerCase() === r.email.toLowerCase();
                const isFilling = autofillingEmail === r.email;
                return (
                  <button
                    key={r.email}
                    type="button"
                    onClick={() => void handleSelectDemoRole(r.email)}
                    aria-pressed={isSelected}
                    aria-busy={isFilling}
                    className={`text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#eaf1fb] border-[#3979c9]'
                        : 'bg-[#f8fafc] border-[#e2e8f0] hover:bg-[#eaf1fb]/70 hover:border-[#b9d0ef]'
                    }`}
                    title={r.scope}
                  >
                    <span className="block text-[11px] font-semibold text-[#101827] truncate">
                      {r.role}
                    </span>
                    <span className="block text-[11px] text-[#3979c9] truncate mt-0.5">
                      {isFilling ? 'Filling credentials...' : r.email}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#667085] mt-2.5">
              Click any role account above to automatically fill both email and password, then select Sign in.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ accepted: boolean; devResetToken?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      setResultMsg(
        'If an active account matches that email, a single-use reset token has been generated (expires in 20 minutes).'
      );
      if (res.devResetToken) setDevToken(res.devResetToken);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to process request.');
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fc] flex flex-col">
      <PublicTopBar />
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="bg-white border border-[#dce4ef] rounded-[28px] p-6 sm:p-8 w-full max-w-md logist-shadow-soft">
          <KeyRound className="w-6 h-6 text-[#3979c9] mb-3" />
          <h1 className="logist-display text-2xl font-extrabold text-[#101827]">Reset Your Password</h1>
          <p className="text-sm text-[#667085] mt-1 mb-5">
            Enter your provisioned email to request a single-use password reset token.
          </p>
          {error && <AlertBanner tone="error" message={error} />}
          {resultMsg && <AlertBanner tone="success" message={resultMsg} />}
          {devToken && (
            <div className="p-3 mb-4 bg-[#eff6ff] border border-[#bfdbfe] rounded-xl text-xs">
              <p className="font-semibold text-[#1e40af]">Local Dev Reset Token:</p>
              <code className="block font-mono break-all mt-1 text-[#101827]">{devToken}</code>
              <Link
                to={`/reset-password?token=${encodeURIComponent(devToken)}`}
                className="inline-block mt-2 font-semibold text-[#3979c9] hover:underline"
              >
                Proceed to Reset Password →
              </Link>
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@scmnexus.demo"
              className="w-full px-4 py-3 text-sm border border-[#dce4ef] rounded-xl bg-[#f8fafc] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3979c9]"
            />
            <Button type="submit" variant="primary" className="w-full rounded-full py-2.5">
              Request Reset Token
            </Button>
          </form>
          <div className="mt-4 text-center">
            <Link to="/login" className="text-xs font-semibold text-[#3979c9] hover:underline">
              Back to Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ResetPasswordPage() {
  const { search, navigate } = useRouter();
  const initialToken = new URLSearchParams(search).get('token') || '';
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: { token, newPassword },
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reset password.');
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fc] flex flex-col">
      <PublicTopBar />
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="bg-white border border-[#dce4ef] rounded-[28px] p-6 sm:p-8 w-full max-w-md logist-shadow-soft">
          <CheckCircle2 className="w-6 h-6 text-[#3979c9] mb-3" />
          <h1 className="logist-display text-2xl font-extrabold text-[#101827]">Set New Password</h1>
          <p className="text-sm text-[#667085] mt-1 mb-5">
            Completing this reset invalidates all prior active sessions.
          </p>
          {error && <AlertBanner tone="error" message={error} />}
          {done ? (
            <div className="space-y-4">
              <AlertBanner
                tone="success"
                message="Password updated successfully. You may now sign in with your new password."
              />
              <Button variant="primary" className="w-full rounded-full py-2.5" onClick={() => navigate('/login')}>
                Go to Sign in
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#101827] mb-1">Reset Token</label>
                <input
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs font-mono border border-[#dce4ef] rounded-xl bg-[#f8fafc]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#101827] mb-1">
                  New Password (min 10 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#dce4ef] rounded-xl bg-[#f8fafc]"
                />
              </div>
              <Button type="submit" variant="primary" className="w-full rounded-full py-2.5">
                Update Password
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
