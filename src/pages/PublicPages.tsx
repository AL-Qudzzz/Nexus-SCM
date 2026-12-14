import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  Eye,
  EyeOff,
  Factory,
  KeyRound,
  Lock,
  Menu,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { Link, useRouter } from '../lib/router.tsx';
import { formatNumber, formatProvenanceDescription, formatProvenanceLabel } from '../lib/format.ts';
import { AlertBanner, Button, InfoTooltip } from '../components/ui/Primitives.tsx';

interface HomeSummary {
  latestGlobalSales?: { period_code: string; value: number; yoy_rate: number; source_document_code: string; data_status: string };
  latestGlobalProd?: { period_code: string; value: number; yoy_rate: number; source_document_code: string; data_status: string };
  latestExports?: { period_code: string; value: number; yoy_rate: number; source_document_code: string; data_status: string };
}

const MODULES = [
  {
    code: 'M1',
    title: 'Permintaan & Penjualan',
    icon: BarChart3,
    summary: 'Data penjualan bulanan/tahunan, forecast dasar, pesanan dealer, dan rencana permintaan.',
    rule: 'Rencana permintaan yang disetujui tetap terpisah dari jadwal pabrik sampai dirilis secara eksplisit ke produksi.',
  },
  {
    code: 'M2',
    title: 'Pengadaan & Pemasok',
    icon: Users,
    summary: 'Katalog pemasok, penilaian berkala, tindakan perbaikan (CAR), PR, PO, dan portal pemasok.',
    rule: 'Konfirmasi pemasok hanya memperbarui estimasi kedatangan; saldo stok fisik hanya bertambah lewat GRN gudang.',
  },
  {
    code: 'M3',
    title: 'Produksi & MRP',
    icon: Factory,
    summary: 'Kapasitas pabrik, BOM, perhitungan MRP, deteksi kekurangan komponen, dan order produksi.',
    rule: 'Keluaran produksi yang selesai masuk antrean penerimaan barang jadi (GRN) sebelum menjadi stok siap alokasi.',
  },
  {
    code: 'M4',
    title: 'Persediaan & Gudang',
    icon: Boxes,
    summary: 'Saldo multi-gudang, buku stok kronologis, GRN, pengeluaran material, transfer, dan kebijakan ROP.',
    rule: 'Setiap perubahan stok dicatat atomik bersama jurnal pergerakan sehingga saldo dapat direkonsiliasi penuh.',
  },
  {
    code: 'M5',
    title: 'Logistik & Pengiriman',
    icon: Truck,
    summary: 'Alokasi kendaraan jadi ke dealer, jadwal pengiriman, pelacakan milestone, POD, dan estimasi CO2e.',
    rule: 'Bukti terima (POD) memvalidasi unit diterima dan ditolak terhadap jumlah kirim; CO2e dihitung bila parameter lengkap.',
  },
];

const ROLE_DIRECTORY = [
  { role: 'Administrator Sistem', email: 'admin@scmnexus.demo', scope: 'Pengguna, peran, data master, impor data, kebijakan alur kerja, dan log audit' },
  { role: 'Perencana Permintaan', email: 'sales@scmnexus.demo', scope: 'Data penjualan, forecast, pesanan dealer, rencana permintaan, dan rilis ke produksi' },
  { role: 'Petugas Pengadaan', email: 'procurement@scmnexus.demo', scope: 'Pemasok, penilaian, CAR, PR, dan PO' },
  { role: 'Perencana Produksi', email: 'production@scmnexus.demo', scope: 'Pabrik, kapasitas, BOM, rencana produksi, MRP, dan order produksi' },
  { role: 'Staf Gudang', email: 'warehouse@scmnexus.demo', scope: 'GRN, pengeluaran barang, transfer stok, kebijakan ROP, dan rekonsiliasi buku stok' },
  { role: 'Koordinator Logistik', email: 'logistics@scmnexus.demo', scope: 'Alokasi kendaraan, pengiriman, skenario rute, pelacakan, dan POD' },
  { role: 'Portal Pemasok A', email: 'supplier.a@scmnexus.demo', scope: 'Konfirmasi PO dan tindakan perbaikan khusus Pemasok A' },
  { role: 'Portal Pemasok B', email: 'supplier.b@scmnexus.demo', scope: 'Konfirmasi PO dan tindakan perbaikan khusus Pemasok B' },
  { role: 'Manajemen & Auditor', email: 'auditor@scmnexus.demo', scope: 'Ringkasan eksekutif read-only, laporan, benchmark industri, dan log audit' },
];

const DATA_LAYERS = [
  { status: 'REAL_PUBLIC', source: 'Publikasi Toyota', scope: 'Penjualan, produksi, dan ekspor bulanan/tahunan (grain terpisah)' },
  { status: 'INDUSTRY_CONTEXT', source: 'Benchmark OICA', scope: 'Statistik produksi otomotif global sebagai pembanding terpisah' },
  { status: 'OPERATIONAL', source: 'CRUD & Transaksi Aplikasi', scope: 'Input fakta penjualan/benchmark langsung dan mutasi operasional M1–M5' },
  { status: 'SYNTHETIC', source: 'Seed & Referensi Kasus', scope: 'Master data awal, BOM, stok awal, dan parameter acuan logistik' },
];

function PublicTopBar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useAuth();
  const dashboardRoute = user?.roleCode === 'SUPPLIER_PORTAL_USER' ? '/supplier/dashboard' : '/app/overview';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#E2E8F0]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
        <Link to="/" className="flex items-center gap-2 shrink-0" aria-label="Beranda SCM Nexus">
          <span className="w-7 h-7 rounded-lg bg-[#3979C9] text-white grid place-items-center text-xs font-bold font-display">
            sn
          </span>
          <span className="font-display font-bold text-base text-[#0F172A] tracking-tight">
            scmnexus<span className="text-[#3979C9]">.</span>
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-[#475569]">
          <Link to="/#modules" className="hover:text-[#0F172A] transition-colors">Modul</Link>
          <Link to="/about" className="hover:text-[#0F172A] transition-colors">Arsitektur</Link>
          <Link to="/access" className="hover:text-[#0F172A] transition-colors">Akses Peran</Link>
        </nav>

        <div className="hidden md:flex items-center shrink-0">
          <Link
            to={user ? dashboardRoute : '/login'}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#3979C9] text-white text-xs font-semibold hover:bg-[#2B62A8] transition-colors"
          >
            {user ? 'Buka Ruang Kerja' : 'Masuk'}
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <button
          type="button"
          className="md:hidden p-2 rounded-lg border border-[#E2E8F0] text-[#0F172A] cursor-pointer"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Menu navigasi"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#E2E8F0] bg-white px-4 py-3 space-y-2 text-xs font-semibold">
          <Link to="/#modules" className="block py-1.5 text-[#0F172A]" onClick={() => setMobileOpen(false)}>Modul</Link>
          <Link to="/about" className="block py-1.5 text-[#0F172A]" onClick={() => setMobileOpen(false)}>Arsitektur</Link>
          <Link to="/access" className="block py-1.5 text-[#0F172A]" onClick={() => setMobileOpen(false)}>Akses Peran</Link>
          <div className="pt-2 border-t border-[#EEF2F6]">
            <Link
              to={user ? dashboardRoute : '/login'}
              onClick={() => setMobileOpen(false)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#3979C9] text-white"
            >
              {user ? 'Buka Ruang Kerja' : 'Masuk'}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

function PublicFooter() {
  return (
    <footer className="bg-white border-t border-[#E2E8F0] py-6">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#64748B]">
        <div className="flex items-center gap-2">
          <span className="font-display font-bold text-[#0F172A]">SCM Nexus</span>
          <span aria-hidden="true">·</span>
          <span>Sistem Rantai Pasok Otomotif</span>
          <InfoTooltip
            title="Catatan Lingkungan"
            content="Prototipe akademik rantai pasok otomotif. Bukan sistem resmi Toyota Motor Corporation. Data publik, benchmark OICA, input CRUD, dan simulasi dicatat terpisah."
          />
        </div>
        <div className="flex items-center gap-5 font-medium">
          <Link to="/about" className="hover:text-[#0F172A]">Arsitektur</Link>
          <Link to="/access" className="hover:text-[#0F172A]">Akses Peran</Link>
          <Link to="/login" className="hover:text-[#0F172A]">Masuk</Link>
        </div>
      </div>
    </footer>
  );
}

export function PublicLandingPage() {
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [selectedRoleEmail, setSelectedRoleEmail] = useState(ROLE_DIRECTORY[0].email);
  const { navigate } = useRouter();

  useEffect(() => {
    apiFetch<HomeSummary>('/public/home-summary').then(setSummary).catch(() => {});
  }, []);

  const kpiCards = [
    {
      label: 'Penjualan Global',
      item: summary?.latestGlobalSales,
      meta: summary?.latestGlobalSales
        ? `${summary.latestGlobalSales.period_code}${summary.latestGlobalSales.yoy_rate != null ? ` · YoY ${summary.latestGlobalSales.yoy_rate}%` : ''}`
        : 'Memuat...',
    },
    {
      label: 'Produksi Global',
      item: summary?.latestGlobalProd,
      meta: summary?.latestGlobalProd
        ? `${summary.latestGlobalProd.period_code}${summary.latestGlobalProd.yoy_rate != null ? ` · YoY ${summary.latestGlobalProd.yoy_rate}%` : ''}`
        : 'Memuat...',
    },
    {
      label: 'Ekspor dari Jepang',
      item: summary?.latestExports,
      meta: summary?.latestExports
        ? `${summary.latestExports.period_code}${summary.latestExports.yoy_rate != null ? ` · YoY ${summary.latestExports.yoy_rate}%` : ''}`
        : 'Memuat...',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7FC] text-[#0F172A] flex flex-col">
      <PublicTopBar />

      <main className="flex-1">
        <section className="bg-white border-b border-[#E2E8F0] py-14 sm:py-20">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="max-w-2xl space-y-4">
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.12] tracking-[-0.025em] text-[#0F172A]">
                Manajemen Rantai Pasok Otomotif Terintegrasi
              </h1>
              <p className="text-sm sm:text-base text-[#475569] leading-relaxed">
                Satu ruang kerja untuk perencanaan permintaan, pengadaan pemasok, produksi MRP, persediaan gudang, dan pengiriman kendaraan.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#3979C9] text-white text-sm font-semibold hover:bg-[#2B62A8] transition-colors"
                >
                  Masuk ke Ruang Kerja
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/access"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#CBD5E1] text-[#0F172A] text-sm font-medium hover:bg-[#F8FAFC] transition-colors"
                >
                  Direktori Peran
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {kpiCards.map((k) => (
                <div key={k.label} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#64748B]">
                    <span>{k.label}</span>
                    {k.item && (
                      <InfoTooltip
                        title={formatProvenanceLabel(k.item.data_status)}
                        content={`${formatProvenanceDescription(k.item.data_status)} Dokumen sumber: ${k.item.source_document_code || '—'}.`}
                      />
                    )}
                  </div>
                  <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-[#0F172A]">
                    {formatNumber(k.item?.value)}
                  </div>
                  <div className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">{k.meta}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="modules" className="py-14">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F172A]">Modul Operasional</h2>
              <Link to="/about" className="text-xs font-semibold text-[#3979C9] hover:underline">
                Detail arsitektur →
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {MODULES.map((m) => {
                const Icon = m.icon;
                return (
                  <div key={m.code} className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-8 h-8 rounded-lg bg-[#EDF2FA] text-[#3979C9] grid place-items-center shrink-0">
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-[#64748B]">{m.code}</span>
                        </div>
                        <InfoTooltip title={`Aturan Kontrol ${m.code}`} content={m.rule} />
                      </div>
                      <h3 className="font-display font-semibold text-sm text-[#0F172A] mt-3">{m.title}</h3>
                      <p className="text-xs text-[#64748B] leading-relaxed mt-1">{m.summary}</p>
                    </div>
                  </div>
                );
              })}

              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-[#3979C9]">Akses Cepat</div>
                  <h3 className="font-display font-semibold text-sm text-[#0F172A] mt-1">Masuk Berdasarkan Peran</h3>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    navigate(`/login?email=${encodeURIComponent(selectedRoleEmail)}`);
                  }}
                  className="space-y-2.5"
                >
                  <select
                    aria-label="Pilih akun peran"
                    value={selectedRoleEmail}
                    onChange={(e) => setSelectedRoleEmail(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-[#F8FAFC] text-[#0F172A]"
                  >
                    {ROLE_DIRECTORY.map((r) => (
                      <option key={r.email} value={r.email}>
                        {r.role}
                      </option>
                    ))}
                  </select>
                  <Button type="submit" variant="primary" size="sm" className="w-full">
                    Lanjut ke Masuk
                  </Button>
                </form>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="min-h-screen bg-[#F4F7FC] text-[#0F172A] flex flex-col">
      <PublicTopBar />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">Arsitektur & Tata Kelola</h1>
          <p className="text-xs text-[#64748B] mt-1">Express/TypeScript modular monolith · SQLite / PostgreSQL · RBAC sisi server</p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#EEF2F6] text-sm font-display font-semibold text-[#0F172A]">
            Klasifikasi Sumber Data
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Klasifikasi</th>
                  <th className="py-2.5 px-4 font-semibold">Sumber</th>
                  <th className="py-2.5 px-4 font-semibold">Cakupan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {DATA_LAYERS.map((layer) => (
                  <tr key={layer.status}>
                    <td className="py-2.5 px-4 font-semibold text-[#0F172A] whitespace-nowrap">
                      {formatProvenanceLabel(layer.status)}
                    </td>
                    <td className="py-2.5 px-4 text-[#475569] whitespace-nowrap">{layer.source}</td>
                    <td className="py-2.5 px-4 text-[#64748B]">{layer.scope}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {MODULES.slice(0, 4).map((m) => (
            <div key={m.code} className="bg-white border border-[#E2E8F0] rounded-xl p-4">
              <div className="text-xs font-semibold text-[#1E4D8C]">{m.title}</div>
              <p className="text-xs text-[#475569] mt-1 leading-relaxed">{m.rule}</p>
            </div>
          ))}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function AccessGuidePage() {
  return (
    <div className="min-h-screen bg-[#F4F7FC] text-[#0F172A] flex flex-col">
      <PublicTopBar />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-[#0F172A]">Direktori Peran</h1>
            <InfoTooltip
              title="Kebijakan Akun"
              content="Registrasi mandiri dinonaktifkan. Akun baru hanya dibuat oleh Administrator Sistem melalui menu Administrasi."
            />
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#3979C9] text-white text-xs font-semibold hover:bg-[#2B62A8]"
          >
            Halaman Masuk <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Peran</th>
                  <th className="py-3 px-4 font-semibold">Email</th>
                  <th className="py-3 px-4 font-semibold">Cakupan Akses</th>
                  <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {ROLE_DIRECTORY.map((r) => (
                  <tr key={r.email} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 font-semibold text-[#0F172A] whitespace-nowrap">{r.role}</td>
                    <td className="py-3 px-4 font-mono text-[#1E4D8C] whitespace-nowrap">{r.email}</td>
                    <td className="py-3 px-4 text-[#475569]">{r.scope}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Link
                        to={`/login?email=${encodeURIComponent(r.email)}`}
                        className="text-[#3979C9] font-semibold hover:underline"
                      >
                        Masuk →
                      </Link>
                    </td>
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
      setError(err instanceof ApiError ? err.message : 'Gagal mengisi kredensial demo.');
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
      setError(err instanceof ApiError ? err.message : 'Gagal masuk. Periksa email dan kata sandi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FC] flex flex-col">
      <PublicTopBar />
      <div className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-7 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#3979C9]" />
              <h1 className="font-display text-xl font-bold text-[#0F172A]">Masuk</h1>
            </div>
            <InfoTooltip
              title="Akses Ruang Kerja"
              content="Gunakan akun internal atau portal pemasok yang telah disediakan. Registrasi mandiri dinonaktifkan."
            />
          </div>

          {error && <AlertBanner tone="error" message={error} onDismiss={() => setError(null)} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-[#0F172A] mb-1">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@scmnexus.demo"
                className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-lg bg-[#F8FAFC] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3979C9]/25 focus:border-[#3979C9]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="login-password" className="block text-xs font-semibold text-[#0F172A]">
                  Kata Sandi
                </label>
                <Link to="/forgot-password" className="text-xs font-medium text-[#3979C9] hover:underline">
                  Lupa kata sandi?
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
                  className="w-full px-3.5 py-2.5 pr-10 text-sm border border-[#CBD5E1] rounded-lg bg-[#F8FAFC] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3979C9]/25 focus:border-[#3979C9]"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3 top-2.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  aria-label={showPw ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" variant="primary" disabled={submitting} className="w-full py-2.5">
              {submitting ? 'Memproses...' : 'Masuk'}
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#EEF2F6]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#475569] mb-2.5">
              <span>Isi Cepat Akun Demo</span>
              <InfoTooltip
                title="Akun Demo"
                content="Klik salah satu peran untuk mengisi email dan kata sandi bawaan secara otomatis."
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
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
                    title={r.scope}
                    className={`text-left px-2.5 py-2 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EDF2FA] border-[#3979C9]'
                        : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#CBD5E1]'
                    }`}
                  >
                    <span className="block font-semibold text-[#0F172A] truncate">{r.role}</span>
                    <span className="block font-mono text-[10px] text-[#3979C9] truncate mt-0.5">
                      {isFilling ? 'Mengisi...' : r.email}
                    </span>
                  </button>
                );
              })}
            </div>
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
      setResultMsg('Jika email terdaftar, instruksi reset kata sandi telah dikirim (berlaku 20 menit).');
      if (res.devResetToken) setDevToken(res.devResetToken);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Permintaan gagal diproses.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FC] flex flex-col">
      <PublicTopBar />
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-7 w-full max-w-md shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <KeyRound className="w-4 h-4 text-[#3979C9]" />
            <h1 className="font-display text-xl font-bold text-[#0F172A]">Reset Kata Sandi</h1>
          </div>
          {error && <AlertBanner tone="error" message={error} />}
          {resultMsg && <AlertBanner tone="success" message={resultMsg} />}
          {devToken && (
            <div className="p-3 mb-4 bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg text-xs">
              <p className="font-semibold text-[#1E40AF]">Token reset (mode pengembangan):</p>
              <code className="block font-mono break-all mt-1 text-[#0F172A]">{devToken}</code>
              <Link
                to={`/reset-password?token=${encodeURIComponent(devToken)}`}
                className="inline-block mt-2 font-semibold text-[#3979C9] hover:underline"
              >
                Lanjut atur kata sandi →
              </Link>
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Email Terdaftar</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@scmnexus.demo"
                className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-lg bg-[#F8FAFC] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3979C9]/25"
              />
            </div>
            <Button type="submit" variant="primary" className="w-full py-2.5">
              Kirim Permintaan Reset
            </Button>
          </form>
          <div className="mt-4 text-center">
            <Link to="/login" className="text-xs font-medium text-[#3979C9] hover:underline">
              Kembali ke halaman masuk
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
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui kata sandi.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FC] flex flex-col">
      <PublicTopBar />
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-7 w-full max-w-md shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <CheckCircle2 className="w-4 h-4 text-[#3979C9]" />
            <h1 className="font-display text-xl font-bold text-[#0F172A]">Atur Kata Sandi Baru</h1>
          </div>
          {error && <AlertBanner tone="error" message={error} />}
          {done ? (
            <div className="space-y-4">
              <AlertBanner tone="success" message="Kata sandi diperbarui dan sesi lama diakhiri." />
              <Button variant="primary" className="w-full py-2.5" onClick={() => navigate('/login')}>
                Ke Halaman Masuk
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Token Reset</label>
                <input
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs font-mono border border-[#CBD5E1] rounded-lg bg-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Kata Sandi Baru (min. 10 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-lg bg-[#F8FAFC]"
                />
              </div>
              <Button type="submit" variant="primary" className="w-full py-2.5">
                Simpan Kata Sandi
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
