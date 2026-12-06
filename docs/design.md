# DESIGN SYSTEM & INTERACTION SPECIFICATION
# SCM Nexus — Toyota Integrated Supply Chain Management

**Dokumen:** `design.md`  
**Versi:** 1.0  
**Tanggal:** 1 Desember 2026  
**Basis:** PRD SCM Nexus v1.0 dan referensi visual Logist — Musemind  
**Status:** Design baseline untuk Figma dan implementasi frontend

---

## 1. Design intent

SCM Nexus mengadopsi karakter visual dari referensi Logist: minimalis, terang, editorial, tipografi tegas, ilustrasi isometrik logistik, bidang biru luas, kartu layanan, dan interaksi scroll yang halus. Referensi tersebut digunakan sebagai arah visual, bukan disalin secara literal.

Referensi:
- Website: https://muselogist.webflow.io/
- Showcase: https://showcased.webflow.io/projects/muselogist

Deskripsi showcase menyebut konsep logistics landing page minimalis dengan layanan, cerita perusahaan, review, slider, mouse effects, hover effects, dan page transitions. Detail animasi di dokumen ini merupakan rekomendasi implementasi SCM Nexus berdasarkan screenshot referensi dan kebutuhan produk; bukan klaim bahwa setiap efek berikut identik dengan implementasi asli Logist.

### 1.1 Karakter visual

- **Clean editorial layout:** ruang kosong luas, komposisi asimetris terkontrol, judul besar dan paragraf singkat.
- **Logistics visual language:** ilustrasi isometrik pabrik, kendaraan, kontainer, rak gudang, pallet, komponen, dan jalur distribusi.
- **Blue information panels:** bidang biru langit untuk section penting, insight, dan highlight proses.
- **Yellow operational accent:** warna kuning hanya untuk penanda material, alert, status perhatian, atau objek ilustrasi.
- **Enterprise clarity:** dashboard harus lebih padat daripada landing page tetapi tetap lapang, mudah dipindai, dan konsisten.
- **Motion with purpose:** animasi menjelaskan hubungan proses dan hierarki konten, bukan dekorasi yang menghambat pekerjaan.

### 1.2 Prinsip yang tidak boleh dilanggar

1. Visual homepage boleh ekspresif; aplikasi operasional harus mengutamakan kecepatan dan keterbacaan.
2. Jangan gunakan ilustrasi besar sebagai pengganti tabel, form, chart, atau kontrol transaksi.
3. Hindari glassmorphism berlebihan, neon gradient, terlalu banyak shadow, dan kartu yang semuanya memiliki bentuk berbeda.
4. Jangan meniru logo, brand assets, copywriting, atau ilustrasi proprietary dari referensi.
5. Jangan menampilkan data simulasi seolah-olah data operasional aktual Toyota.
6. Animasi tidak boleh mengubah nilai, status, atau urutan data bisnis.
7. Hormati `prefers-reduced-motion`; semua informasi tetap tersedia tanpa animasi.
8. Hindari animasi layout yang membuat tabel bergeser ketika pengguna sedang memilih atau menginput data.

---

## 2. Product context translated into design

SCM Nexus adalah prototipe/solusi konseptual berbasis data publik, referensi historis, dan transaksi simulasi. Bukan sistem internal Toyota.

### 2.1 Lima modul inti

| Modul | Warna identifikasi | Visual/metafora | Tugas utama |
|---|---|---|---|
| 01 Demand & Sales Planning | Blue `#3979C9` | Demand curve, dealer, sales chart | Sales actual, regional analysis, forecast, dealer orders, demand plan |
| 02 Supplier Collaboration & Procurement | Amber `#D89A24` | Supplier, component boxes, PO | Supplier directory, assessment, corrective action, PR/PO, confirmation, receipt |
| 03 Production & Material Planning | Indigo `#6269B5` | Factory, assembly line, BOM | Production plan, capacity scenario, BOM, MRP, production orders |
| 04 Inventory & Warehouse Control | Teal `#328C83` | Warehouse, racks, stock bins | Stock balance, ledger, GR/ GI, transfer, stock policy, stock swap |
| 05 Logistics & Fulfillment | Sky `#6AA9E8` | Truck, route, shipment, POD | Allocation, shipment, route scenario, tracking, proof of delivery |

Warna modul hanya menjadi aksen identifikasi. Status bisnis tetap menggunakan token status global agar makna warna konsisten.

### 2.2 Data trust labels

Gunakan chip yang terlihat di dashboard, tabel, detail record, chart tooltip, dan ekspor:

| `data_status` | Label UI | Token | Keterangan |
|---|---|---|---|
| `REAL_PUBLIC` | PUBLIC DATA | Blue | Angka publik dari workbook/laporan Toyota |
| `CASE_REFERENCE` | CASE REFERENCE | Violet | Prinsip/parameter historis dari paper atau laporan |
| `SYNTHETIC` | SIMULATED | Amber | Transaksi/master operasional demo |
| `INDUSTRY_CONTEXT` | INDUSTRY BENCHMARK | Teal | Data pembanding industri, misalnya OICA |

Jangan hanya membedakan data berdasarkan warna. Selalu tampilkan teks label atau ikon + teks.

---

## 3. Design tokens

### 3.1 Color palette

#### Base palette

| Token | Hex | Penggunaan |
|---|---|---|
| `canvas` | `#F4F7FC` | Background utama public website |
| `surface` | `#FFFFFF` | Card, form, table surface |
| `surface-soft` | `#EAF1FB` | Section alternatif, subtle panels |
| `surface-blue` | `#8DBAF4` | Hero panel, section highlight |
| `surface-blue-deep` | `#D9E9FF` | Soft blue card |
| `ink` | `#111827` | Heading dan teks utama |
| `ink-soft` | `#475569` | Body copy |
| `muted` | `#718096` | Helper text, secondary labels |
| `line` | `#DCE4EF` | Border, divider |
| `navy` | `#101827` | Sidebar gelap opsional, footer, dark framing |
| `white` | `#FFFFFF` | Teks di atas navy |

#### Accent palette

| Token | Hex | Penggunaan |
|---|---|---|
| `blue-600` | `#3979C9` | Primary action, link, focus |
| `blue-500` | `#5B98E5` | Chart series, hover |
| `blue-300` | `#8DBAF4` | Feature panel |
| `yellow-500` | `#E8B63E` | Alert accent, isometric cargo |
| `teal-600` | `#328C83` | Inventory / positive secondary |
| `violet-600` | `#6269B5` | Planning / case reference |

#### Semantic status palette

| Status | Foreground | Background | Contoh |
|---|---|---|---|
| Success | `#176B4D` | `#E5F5ED` | Approved, Received, Delivered |
| Warning | `#8A5A08` | `#FFF4D6` | Pending, At Risk, Low Stock |
| Danger | `#A33B3B` | `#FCEAEA` | Rejected, Shortage, Exception |
| Info | `#285F9E` | `#E8F1FC` | In Review, On Order |
| Neutral | `#586477` | `#EEF1F5` | Draft, Archived |

Status badge selalu menggunakan teks. Hindari warna merah untuk informasi yang bukan error.

### 3.2 Typography

Gunakan **Manrope** atau **Inter**. Pilih satu keluarga utama agar implementasi konsisten. Rekomendasi: Manrope untuk display/heading dan Inter untuk data-heavy interface hanya jika memang diperlukan; pilihan paling sederhana adalah Inter di seluruh aplikasi.

| Style | Desktop | Mobile | Weight | Line height |
|---|---:|---:|---:|---:|
| Display XL | 64 px | 42 px | 600 | 1.02 |
| Display L | 52 px | 38 px | 600 | 1.06 |
| H1 | 40 px | 32 px | 600 | 1.12 |
| H2 | 32 px | 26 px | 600 | 1.18 |
| H3 | 24 px | 21 px | 600 | 1.25 |
| H4 | 18 px | 17 px | 600 | 1.3 |
| Body L | 18 px | 16 px | 400 | 1.55 |
| Body | 15 px | 14 px | 400 | 1.55 |
| Label | 13 px | 12 px | 500 | 1.4 |
| Caption | 12 px | 11 px | 400 | 1.45 |
| KPI | 36 px | 28 px | 600 | 1.0 |
| Table | 13 px | 12 px | 450 | 1.45 |

Gunakan angka tabular (`font-variant-numeric: tabular-nums`) untuk KPI, quantity, tanggal, dan nilai tabel.

### 3.3 Layout & spacing

- Base spacing: 4 px.
- Spacing scale: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 120.
- Public page max-width: 1280 px.
- Dashboard content max-width: 1440 px.
- Public horizontal padding: 5vw, maksimum 88 px.
- Dashboard content padding: 28–32 px desktop, 20 px tablet, 16 px mobile.
- Grid desktop: 12 columns, gap 24 px.
- Grid tablet: 8 columns, gap 20 px.
- Grid mobile: 4 columns, gap 12–16 px.
- Section vertical spacing public page: 112–144 px desktop, 72–88 px mobile.
- Dashboard section spacing: 24–32 px.

### 3.4 Radius, border, shadow

| Token | Value | Penggunaan |
|---|---|---|
| `radius-sm` | 6 px | Input, compact badge |
| `radius-md` | 10 px | Button, small card |
| `radius-lg` | 16 px | Standard card |
| `radius-xl` | 22 px | Feature panel |
| `radius-2xl` | 28 px | Hero visual, large section |
| `radius-pill` | 999 px | Chip, avatar |
| `border-default` | 1 px solid `#DCE4EF` | Cards, table, inputs |
| `shadow-soft` | 0 8px 28px rgba(17,24,39,.06) | Floating panel |
| `shadow-popover` | 0 16px 40px rgba(17,24,39,.12) | Dropdown/dialog |

Jangan memberi shadow pada semua card. Border dan perbedaan surface adalah pemisah utama.

---

## 4. Visual language & illustration

### 4.1 Ilustrasi utama

Gunakan ilustrasi isometrik 2.5D dengan:
- Outline tipis navy/abu gelap.
- Permukaan putih, biru, dan abu kebiruan.
- Aksen kuning untuk pallet, crate, safety marking, dan material.
- Perspektif konsisten (isometric 30°).
- Detail secukupnya; hindari visual terlalu ramai.
- Background transparan atau canvas sangat pucat.
- Jangan gunakan logo Toyota, emblem kendaraan, atau identitas vendor nyata.

### 4.2 Objek ilustrasi yang dibutuhkan

1. Factory assembly scene: bangunan pabrik, conveyor, kendaraan, komponen.
2. Supplier procurement: pallet komponen, paket, dokumen PO, supplier nodes.
3. Warehouse inventory: rak, bin, forklift, stock boxes.
4. Logistics fulfillment: truck, container, route nodes, delivery package.
5. Demand planning: dealer, vehicle lineup, demand chart abstractions.

### 4.3 Aturan penggunaan

- Homepage hero: satu ilustrasi komposisi besar.
- Modul landing cards: crop ilustrasi tiap modul secara terpisah.
- Dashboard: ilustrasi hanya untuk empty state, onboarding, atau section overview.
- Halaman transaksi: gunakan iconography sederhana, bukan ilustrasi besar.
- Gunakan aset SVG/WebP yang dioptimalkan; jangan render scene 3D berat hanya untuk dekorasi.

---

## 5. Public website — sitemap & page composition

### 5.1 Homepage `/`

Homepage mengambil struktur editorial dari referensi, tetapi isi disesuaikan dengan SCM Nexus.

#### Section 01 — Navigation

**Layout**
- Wordmark `SCM NEXUS` kiri.
- Menu: Platform, Modules, Workflow, Data & Sources, About.
- CTA kanan: `Sign in`.
- Navbar transparan/solid sesuai posisi scroll.

**Behavior**
- Sticky setelah melewati hero.
- Saat scroll down, navbar dapat mengecil ringan.
- Saat scroll up, navbar muncul kembali bila disembunyikan.
- Mobile memakai drawer menu dengan focus trap.

#### Section 02 — Hero

**Copy direction**
- Eyebrow: `INTEGRATED SUPPLY CHAIN PLATFORM`
- Headline: `One connected view from demand to delivery.`
- Supporting copy: `Connect planning, suppliers, production, inventory, and fulfillment in one traceable workflow.`
- CTA primary: `Explore the platform`
- CTA secondary: `Sign in`

**Composition**
- Headline besar, 2–3 baris, dominan kiri/tengah.
- Supporting copy dibatasi lebar 440–520 px.
- Hero illustration di bagian bawah/kanan: factory + truck + warehouse + cargo.
- Tambahkan label proses kecil yang terhubung secara visual: `DEMAND → MATERIAL → PRODUCTION → DELIVERY`.
- Jangan menggunakan angka pelanggan/testimonial fiktif.

#### Section 03 — Platform facts / trust strip

Ganti social proof logo pada referensi dengan trust strip:
- `5 connected modules`
- `1 end-to-end workflow`
- `4 data provenance classes`
- `Auditable transactions`

Semua angka tersebut merupakan karakteristik produk, bukan klaim performa Toyota.

#### Section 04 — Five modules

Heading: `Everything connected. Nothing isolated.`

Tampilkan lima kartu modular:
- Nomor modul.
- Nama modul.
- Ringkasan satu kalimat.
- Ilustrasi crop kecil.
- Link `Explore module`.
- Hover: card naik 3–4 px, image bergerak 2–3 px, arrow bergeser.

Desktop: 3 kartu pada baris pertama dan 2 kartu pada baris kedua dengan komposisi editorial. Alternatif: grid 5 kartu horizontal hanya jika lebar memadai. Mobile: horizontal snap carousel atau stack.

#### Section 05 — End-to-end workflow

Heading: `From the first signal to the final handoff.`

Visual workflow:
`Sales & Dealer Demand → Demand Plan → Production & MRP → Procurement → Inventory → Logistics → Proof of Delivery`

- Node aktif dapat di-hover untuk menampilkan ringkasan.
- Garis konektor digambar saat section masuk viewport.
- Klik node membawa ke anchor/penjelasan modul.
- Tampilkan procurement sebagai conditional branch ketika MRP menemukan shortage.

#### Section 06 — Feature spotlight

Dua kolom asimetris:
- Kiri: judul dan deskripsi proses.
- Kanan: visual UI screenshot/mockup yang mewakili dashboard atau MRP.
- Spotlight 1: `Plan with context` — actual, forecast, demand plan.
- Spotlight 2: `Know what is missing` — BOM, MRP, shortage, PO.
- Spotlight 3: `Trace every movement` — inventory ledger, shipment events, POD.

#### Section 07 — Data transparency

Panel biru lebar terinspirasi panel testimonial pada referensi, tetapi isi adalah data transparency.

Empat chip:
- PUBLIC DATA
- CASE REFERENCE
- SIMULATED
- INDUSTRY BENCHMARK

Teks: `Every number has a source. Every simulated transaction is clearly identified.`

Link ke Data & Sources. Jangan membuat testimonial atau nama perusahaan fiktif.

#### Section 08 — Why SCM Nexus

Layout editorial dengan 4 feature items:
- Order-to-delivery traceability
- Role-based approvals
- Inventory movement ledger
- Data lineage and source context

Icon kecil + judul + deskripsi singkat.

#### Section 09 — Final CTA & Footer

- Headline: `See the full supply chain, not just one step.`
- CTA: `Open SCM Nexus`
- Footer berisi About, Modules, Data & Sources, Sign in, disclaimer, version.

### 5.2 About `/about`

- Hero ringkas.
- Project purpose dan Toyota case-study context.
- Lima modul.
- Data boundaries: actual public vs historical reference vs synthetic.
- Source list.
- Disclaimer bahwa sistem bukan sistem internal Toyota.

### 5.3 Login `/login`

**Layout**
- Desktop split-screen 45/55 atau 40/60.
- Panel kiri: form, wordmark, headline `Welcome back`.
- Panel kanan: crop ilustrasi isometrik warehouse/factory dengan bidang biru.
- Mobile: form penuh; ilustrasi menjadi header pendek atau dihilangkan.

**Form**
- Email.
- Password + show/hide.
- Remember me hanya jika kebijakan session mendukung.
- Forgot password.
- Submit `Sign in`.
- Error generik, loading, disabled, success redirect.
- Helper text: `Access is provided by your SCM Nexus administrator.`

Tidak ada public self-registration pada MVP.

### 5.4 Forgot password `/forgot-password`

- Form email.
- Success state generik yang tidak mengungkap apakah akun terdaftar.
- Kembali ke login.
- Tidak menggunakan animasi dekoratif yang memperlambat proses.

### 5.5 Reset password `/reset-password`

- New password, confirm password.
- Password rule helper.
- Token invalid/expired state.
- Success state dan CTA login.

### 5.6 Access information `/access`

- Penjelasan bahwa akun dibuat oleh administrator.
- Link kembali login.
- Tidak menyediakan pendaftaran terbuka.

---

## 6. Authenticated application — visual framework

### 6.1 Overall shell

Aplikasi internal tidak memakai komposisi landing page penuh. Gunakan dashboard enterprise minimal.

**Desktop**
- Sidebar kiri: 248 px expanded, 76 px collapsed.
- Topbar: 68 px.
- Content: fluid, max-width 1440 px.
- Canvas: `#F4F7FC`.
- Main content cards: putih, border halus.

**Tablet**
- Sidebar collapsed secara default.
- Topbar tetap.
- Tables menggunakan horizontal overflow dengan sticky first column bila dibutuhkan.

**Mobile**
- Sidebar berubah menjadi drawer.
- Bottom navigation hanya untuk 4–5 area yang paling sering digunakan, atau gunakan drawer.
- Data table boleh horizontal scroll; jangan memaksa semua kolom menjadi card bila mengurangi keterbacaan.

### 6.2 Sidebar information architecture

1. Overview
2. Demand & Sales
3. Supplier & Procurement
4. Production & MRP
5. Inventory & Warehouse
6. Logistics & Fulfillment
7. Reports
8. Approvals
9. Data & Sources
10. Administration (admin only)

Sidebar item:
- Icon 18–20 px.
- Label.
- Active state berupa background blue-soft dan left indicator.
- Badge count untuk pending approvals/alerts hanya bila relevan.
- Tooltip saat collapsed.

### 6.3 Topbar

- Breadcrumb.
- Global search.
- Period / region context selector jika relevan.
- Notification center.
- Environment label `DEMO`.
- Avatar + role + account menu.

### 6.4 Persistent data-trust banner

Banner ringkas pada app shell:
`Prototype based on public, historical-reference, and simulated data.`

Banner dapat di-collapse tetapi status DEMO tetap tampak pada topbar.

### 6.5 Dashboard overview `/app/overview`

**Hierarchy**
1. Greeting + period context.
2. Attention queue (shortage, overdue PO, low stock, shipment exception, pending approvals).
3. KPI row (demand plan, production plan, material shortage, available stock, in-transit shipment).
4. Cross-module flow/status board.
5. Recent activity timeline.
6. Data source / provenance summary.

**Important**
- KPI diambil dari backend, bukan angka hardcoded.
- KPI actual Toyota dan transaksi simulasi berada dalam kelompok berbeda.
- Tiap KPI memiliki tooltip definisi, unit, period, data status, dan source.
- Klik KPI menuju halaman detail/filter terkait.

---

## 7. Module page design

### 7.1 Shared module page pattern

Semua halaman modul mengikuti pola:

1. Breadcrumb.
2. Page title + description.
3. Primary action di kanan (sesuai role).
4. Filter row.
5. KPI/summary cards jika dibutuhkan.
6. Main content (table/chart/board).
7. Detail drawer atau detail page.
8. Activity / related records / lineage.

### 7.2 Demand & Sales Planning

**Sales Overview**
- KPI cards: Total Sales, Japan Sales, Outside Japan Sales, YoY.
- Historical chart: annual 2017–2023 dan monthly 2024–Sep 2026 dipisah/ditandai jelas.
- Region breakdown.
- Metric switcher: Sales / Lexus Sales / Electrified Sales.
- Source label `PUBLIC DATA`.
- Tooltip menampilkan definisi metric dan period grain.

**Regional Analysis**
- Region selector.
- Ranked bar chart.
- Detail table.
- Region mapping note/version.

**Forecast Runs**
- Run configuration panel.
- Metric, region, horizon, frequency, method.
- Forecast vs actual chart.
- Backtesting metric WAPE dan bias.
- Run metadata drawer.

**Dealer Orders**
- Table dengan status.
- Create order form.
- Dealer, region, model demo, variant, quantity, requested period/date.
- SIMULATED chip.
- Recommendation panel tidak auto-submit.

**Demand Plan**
- Scenario summary.
- Forecast contribution + dealer order contribution.
- Review/approval timeline.
- Version history.

### 7.3 Supplier Collaboration & Procurement

**Supplier Directory**
- Supplier code demo, category, region, assessment state, open corrective actions.
- Prominent `SIMULATED SUPPLIER MASTER` label.

**Supplier Detail**
- Overview, supplied parts, assessment, corrective action, PO, receipt, activity.
- Public supplier aggregates berada di panel terpisah dan tidak disatukan dengan supplier demo.

**Assessment**
- Checklist kategori sustainability.
- Evidence/reference attachment.
- Score and reviewer.
- Assessment status chip.

**Corrective Action**
- Kanban/list view.
- Open, Assigned, Submitted, Under Review, Verified, Rejected, Closed.
- Due date dan owner.

**PR / PO**
- Line-item table.
- Source MRP run.
- Approval history.
- Supplier confirmation.
- Receipt progress (ordered, confirmed, received, outstanding).

**Supplier Portal**
- UI lebih sederhana.
- Hanya menampilkan PO dan corrective action milik supplier login.
- CTA confirm, partial confirm, report exception, submit evidence.

### 7.4 Production & Material Planning

**Production Overview**
- Actual production chart diberi `PUBLIC DATA`.
- Demo plan/order progress berada di panel terpisah.
- Shortage alert.

**Production Plan**
- Planning horizon tiga bulan.
- Month columns / calendar grid.
- Capacity scenario selector.
- Freeze status.
- Version history.
- Approval action.

**BOM**
- BOM header dan item table.
- Revision/effective date.
- Part quantity per vehicle.
- `SIMULATED` chip.

**MRP**
- Summary: Gross Requirement, Available, Confirmed Inbound, Net Requirement.
- Material shortage table.
- Status AVAILABLE / SHORTAGE / ON_ORDER.
- Create PR draft action.
- MRP run immutable; tombol rerun membuat run baru.

**Production Orders**
- List/board.
- Status Planned, Released, In Progress, Completed, On Hold.
- Material issue dan production completion action.
- Progress timeline.

### 7.5 Inventory & Warehouse Control

**Inventory Overview**
- Available, Reserved, On Order, In Transit.
- Raw materials vs finished goods.
- Low-stock/safety-stock alerts.
- Movement trend.

**Stock Balance**
- Filter item, warehouse, stock status.
- Table dengan on-hand, reserved, blocked, available.
- Klik row membuka ledger.

**Stock Ledger**
- Immutable transaction list.
- Timestamp, movement type, reference, quantity in/out, balance, actor.
- Adjustment dilakukan melalui workflow, bukan edit langsung.

**Goods Receipt / Issue**
- Form terstruktur.
- Source PO/production order.
- Qty validation.
- Confirmation dialog untuk transaksi yang mengubah stok.

**Transfers / Stock Swap**
- Origin, destination, part/vehicle, quantity.
- Availability check.
- Transfer timeline.
- In-transit state.

### 7.6 Logistics & Fulfillment

**Fulfillment Overview**
- Allocation pending.
- Ready to dispatch.
- In transit.
- Delivered.
- Exceptions.
- On-time delivery hanya jika timestamp lengkap.

**Allocation**
- Eligible demand/order.
- Finished goods available.
- Partial allocation indicator.
- Reservation confirmation.

**Shipment Detail**
- Shipment summary.
- Origin/destination.
- Mode/route scenario.
- Item and quantity.
- Tracking timeline.
- POD card.
- Related allocation and inventory movements.

**Tracking**
- Timeline event-based; jangan tampilkan peta live/GPS karena tidak tersedia pada MVP.
- Location label adalah lokasi demo.
- Event timestamp, actor/source, note.

**POD**
- Received quantity.
- Rejected quantity bila ada.
- Receiver demo.
- Timestamp.
- Attachment bila diaktifkan.
- Confirm delivery dialog.

---

## 8. Component library

### 8.1 Buttons

Variants:
- Primary: blue background, white text.
- Secondary: white background, border.
- Tertiary: text-only.
- Danger: red semantic.
- Icon button: square hit area min 40×40 px.

Sizes:
- Small 32 px.
- Medium 40 px.
- Large 48 px.

Motion:
- Hover: translateY(-1px), slight shadow.
- Press: scale(0.98), duration 100 ms.
- Loading: spinner replaces icon; button width remains stable.
- Disabled: no hover animation.

### 8.2 Cards

- Standard card: white, 1 px border, 16 px radius.
- Feature card: pale blue background, 20–24 px radius.
- KPI card: compact, title + value + delta + optional sparkline.
- Alert card: semantic border/accent; avoid saturated background.
- Module card: illustration + number + title + description + arrow.

### 8.3 Tables

- Header background `#F7F9FC`.
- Row height 48–56 px.
- Sticky header for long lists.
- Hover background subtle.
- Selected row blue-soft.
- Sort/filter controls visible.
- Status chip text-first.
- Row actions in overflow menu.
- Pagination bottom right.
- Bulk actions only when selection is active.
- Skeleton rows for loading.
- Empty state with clear next action.

### 8.4 Forms

- Label above field.
- Helper/error text below.
- Required indicator.
- Validation on blur and submit; avoid aggressive validation on every keystroke.
- Select supports search for long master data.
- Date/time inputs use consistent timezone display.
- Quantity fields use numeric formatting and unit labels.
- Dirty form warning when leaving with unsaved changes.

### 8.5 Charts

- Use restrained palette; one primary series and limited secondary series.
- Axis labels readable.
- Tooltip includes metric, value, unit, period, provenance.
- Legend is interactive but keyboard accessible.
- Do not mix annual and monthly grain on one continuous axis without clear separation.
- Empty chart state explains missing data.
- Chart animations should be short and disabled under reduced motion.

### 8.6 Status & provenance chips

- Status chip uses semantic color.
- Provenance chip always includes explicit label.
- Do not use the same amber chip for `SIMULATED` and `SHORTAGE` without text distinction.
- Tooltip may provide expanded definition.

### 8.7 Dialogs, drawers, notifications

- Dialog max-width 560 px for standard confirmation.
- Destructive or stock-changing action requires explicit confirmation.
- Detail drawer width 480–560 px desktop.
- Toast appears bottom-right, 3–5 seconds for non-critical feedback.
- Persistent errors remain inline.
- Notifications link to the relevant entity.

### 8.8 Navigation and tabs

- Active state clearly visible.
- Tabs preserve page context.
- Avoid nested tabs deeper than two levels.
- Breadcrumbs support navigation back to list.

---

## 9. Motion & animation specification

### 9.1 Library responsibility

| Library | Responsibility | Do not use for |
|---|---|---|
| **Lenis** | Smooth scrolling pada public landing page dan long-form content | Replacing native scroll in data-heavy tables, dialogs, or nested scroll containers |
| **GSAP + ScrollTrigger** | Section reveal, hero timeline, route-line drawing, pinned workflow storytelling, count-up | Every small UI component, form validation, table state |
| **Motion (Framer Motion)** | Component transitions, hover/tap, dropdown, dialog, drawer, tab/accordion, list presence | Large scroll-driven timelines already handled by GSAP |
| CSS transitions | Focus, color, border, simple hover | Complex multi-step choreography |

**Avoid dual ownership:** satu elemen tidak boleh sekaligus dianimasikan oleh GSAP dan Motion. Tentukan pemilik animasi per component.

### 9.2 Global motion tokens

| Token | Duration | Easing | Usage |
|---|---:|---|---|
| `instant` | 100 ms | ease-out | Press, toggle |
| `fast` | 160 ms | cubic-bezier(.2,.8,.2,1) | Hover, focus |
| `standard` | 240 ms | cubic-bezier(.22,1,.36,1) | Dropdown, tooltip |
| `emphasis` | 420 ms | cubic-bezier(.22,1,.36,1) | Card/section entrance |
| `reveal` | 650 ms | power3.out | Landing section reveal |
| `story` | 900–1200 ms | power2.out | Hero / workflow narrative |

### 9.3 Landing page scroll choreography

#### A. Page entrance / preloader

- Prefer no blocking preloader.
- Optional short wordmark reveal, max 500 ms.
- Hero content fades/slides in after first paint.
- Avoid delaying interaction until animation completes.

#### B. Hero entrance

GSAP timeline:
1. Eyebrow opacity 0 → 1, y 14 → 0.
2. Headline lines reveal with clip-path or y 28 → 0, stagger 0.08 s.
3. Supporting text fade-up.
4. CTA group fade-up.
5. Isometric illustration rises 20 px and settles; small object parallax only on pointer devices.
6. Process labels appear in sequence.

Total target: 0.9–1.3 s. Once per page load, not on every scroll return.

#### C. Hero illustration parallax

- Very subtle pointer-based movement (max 6–10 px).
- Use pointer position only on fine-pointer devices.
- Disable on touch devices and reduced motion.
- Do not move text or interactive controls.

#### D. Module cards reveal

ScrollTrigger:
- Trigger when section top reaches 78% viewport.
- Cards fade-up 18 px with stagger 0.08 s.
- Illustration drifts 4 px.
- Once only.
- No pinned scroll.

#### E. Workflow line drawing

- SVG path stroke-dashoffset animation.
- Start when workflow section enters 70% viewport.
- Nodes reveal sequentially.
- Conditional procurement branch appears after MRP decision node.
- On mobile, convert to vertical stepper; no horizontal pinned animation.

#### F. Feature spotlight

- Two-column section.
- Text enters first, visual follows by 120 ms.
- Visual can use small parallax.
- No sticky/pinned effect on mobile.
- Avoid pinning more than one section on the entire homepage.

#### G. Data transparency panel

- Background color transition subtle.
- Provenance chips reveal with stagger.
- Avoid animated gradients.

#### H. Footer CTA

- Simple fade-up and arrow hover.
- No looping motion.

### 9.4 Component motion

| Component | Trigger | Motion |
|---|---|---|
| Button | Hover | y -1 px, shadow subtle |
| Button | Tap | scale 0.98 |
| Module card | Hover | y -4 px, illustration x/y 2 px |
| Nav link | Hover | underline scaleX 0 → 1 |
| Dropdown | Open | opacity 0 → 1, y -6 → 0 |
| Dialog | Open | opacity 0 → 1, scale .98 → 1 |
| Drawer | Open | x 24 → 0 (right) / x -24 → 0 (left) |
| Accordion | Toggle | height auto + opacity |
| Tabs | Change | indicator spring; content fade 120 ms |
| Toast | Enter | y 12 → 0, opacity 0 → 1 |
| Table row | Hover | background only; no movement |
| KPI value | Initial load | optional count-up 500–700 ms |
| Chart | Initial load | draw bars/lines 500–800 ms |
| Status chip | Status update | brief color fade, no bounce |

### 9.5 Dashboard motion rules

- Dashboard page transition: content fade 120–160 ms; avoid full-screen transitions.
- Sidebar collapse: width 180–220 ms.
- Dropdown/popover: 160–220 ms.
- Modal: 180–240 ms.
- Data refresh: skeleton or subtle opacity transition; do not animate every number continuously.
- Workflow state transition: status chip crossfade and timeline append.
- Stock balance changes: highlight changed cell for 800–1200 ms, then return to normal.
- New notification: small dot fade; no attention-grabbing bounce loop.
- Table sorting/filtering: update content with short crossfade; preserve row focus where possible.

### 9.6 Lenis implementation notes

- Use Lenis only on public pages and optional long-form About page.
- Keep native scroll in app shell by default.
- Ensure anchor links, keyboard navigation, browser history, sticky header, and ScrollTrigger stay synchronized.
- Integrate Lenis RAF with GSAP ticker if GSAP is used on the same page.
- Avoid applying Lenis to nested scroll regions such as tables, dialogs, dropdown lists, and side panels.
- Provide a reduced-motion path that restores native scrolling.

### 9.7 GSAP implementation notes

- Register ScrollTrigger once in the client runtime.
- Scope animations to page/section component refs.
- Use `gsap.context()` and revert/cleanup on unmount.
- Use `invalidateOnRefresh` where responsive measurements change.
- Avoid global selectors that animate elements from other routes.
- Avoid pinning dynamic-height content.
- Use `prefers-reduced-motion` to skip timelines and show final state.

### 9.8 Motion implementation notes

- Use Motion for component-level interactions.
- Use `AnimatePresence` for dialog/drawer/toast/list item presence.
- Prefer transform and opacity; avoid animating layout-heavy properties.
- Use reduced-motion preferences.
- Keep focus management and keyboard interaction independent of animation completion.

### 9.9 Accessibility and performance

- Respect `prefers-reduced-motion: reduce`.
- No essential information may only appear during animation.
- All hover states must have keyboard focus equivalents.
- No auto-playing video/audio.
- Avoid flashing, rapid parallax, and looping attention effects.
- Target 60 fps on common devices; avoid expensive blur/filter layers.
- Lazy-load below-the-fold illustrations.
- Use SVG for line art and WebP/AVIF for raster illustrations.
- Use `will-change` only while an animation is active.
- Disable parallax on coarse pointer and low-power/mobile devices.

---

## 10. Responsive behavior

### 10.1 Breakpoints

| Name | Width | Behavior |
|---|---:|---|
| Mobile S | 320–374 px | Single column, compact padding |
| Mobile | 375–767 px | Single column, stacked sections |
| Tablet | 768–1023 px | 8-column grid, compact nav |
| Desktop | 1024–1439 px | Full nav and dashboard sidebar |
| Wide | 1440 px+ | Max-width content, increased whitespace |

### 10.2 Homepage responsive

- Hero headline scales with `clamp()`.
- Hero illustration shifts below copy on mobile.
- Module cards stack or become horizontal snap cards.
- Workflow becomes vertical stepper.
- Feature split becomes stacked.
- Blue panel keeps readable padding; no text over busy illustration.
- Navigation becomes drawer.
- Buttons full-width only when needed on narrow mobile.

### 10.3 Dashboard responsive

- Sidebar becomes drawer.
- KPI cards: 4 columns desktop, 2 tablet, 1–2 mobile.
- Chart controls wrap.
- Tables retain essential columns and horizontal scrolling.
- Detail drawer becomes full-screen sheet on mobile.
- Forms use single column on mobile.
- Primary action remains reachable and not hidden behind sticky footer.

---

## 11. Figma file structure

Create these Figma pages:

1. `00 — Cover & Overview`
2. `01 — Foundations`
3. `02 — Components`
4. `03 — Public Website`
5. `04 — App Shell`
6. `05 — Demand & Sales`
7. `06 — Supplier & Procurement`
8. `07 — Production & MRP`
9. `08 — Inventory & Warehouse`
10. `09 — Logistics & Fulfillment`
11. `10 — Supplier Portal`
12. `11 — Responsive`
13. `12 — Prototype Flows`

### 11.1 Required frames

#### Public
- Homepage Desktop 1440
- Homepage Tablet 834
- Homepage Mobile 390
- About Desktop
- Login Desktop 1440
- Login Mobile 390
- Forgot Password
- Reset Password
- Access Information

#### App shell
- Overview Desktop
- Overview Mobile
- Sidebar expanded/collapsed
- Notification panel
- Global search panel
- User menu

#### Demand
- Sales Overview
- Regional Analysis
- Forecast Runs
- Forecast Detail
- Dealer Orders
- Create Dealer Order
- Demand Plan Detail
- Approval state

#### Supplier & Procurement
- Supplier Directory
- Supplier Detail
- Sustainability Assessment
- Corrective Action Board
- PR List/Detail
- PO List/Detail
- Supplier Confirmation
- Supplier Portal dashboard

#### Production
- Production Overview
- Production Plan
- Capacity Scenario
- BOM Detail
- MRP Run
- Material Shortage
- Production Order Detail

#### Inventory
- Inventory Overview
- Stock Balance
- Stock Ledger
- Goods Receipt
- Goods Issue
- Transfer Detail
- Stock Swap Recommendation

#### Logistics
- Fulfillment Overview
- Allocation
- Shipment List
- Shipment Detail
- Tracking Timeline
- POD Form

#### Shared states
- Empty
- Loading
- Error
- Permission denied
- Confirmation dialog
- Success toast
- Validation error
- Data lineage drawer

### 11.2 Figma component conventions

- Use Auto Layout for all components and page sections.
- Use variables for colors, spacing, radius, typography, and status.
- Component variants: `size`, `state`, `type`, `status`, `role`.
- Use semantic names: `Button/Primary/Default`, `Badge/Provenance/Simulated`, `Table/Row/Selected`.
- Use constraints and responsive variants; do not position all elements absolutely.
- Maintain consistent 8 px grid rhythm where practical.
- Create interactive component variants for hover, pressed, focused, disabled, loading.
- Add prototype connections for all key CTAs and workflow transitions.

---

## 12. Prototype interaction flows

Figma prototype should demonstrate these journeys:

### Flow A — Public entry to app
`Homepage → Explore Modules → Login → Role-based Overview`

### Flow B — Demand to production
`Sales Overview → Forecast Run → Forecast Review → Dealer Order → Demand Plan → Approve → Production Plan`

### Flow C — Shortage to procurement
`Production Plan → MRP Run → Shortage Detail → Create PR → Approve PR → Create PO → Supplier Confirmation → Receipt`

### Flow D — Production to inventory
`MRP Available → Release Production Order → Material Issue → Production Completion → Finished Goods Stock`

### Flow E — Fulfillment
`Eligible Demand → Allocation → Shipment Plan → Dispatch → Tracking Events → POD → Delivered`

### Flow F — Supplier sustainability
`Supplier Detail → Assessment → Finding → Corrective Action → Supplier Evidence → Review → Close`

### Flow G — Data trust
`Dashboard KPI → Detail → Data Lineage → Source file/sheet/page metadata`

Prototype should use clearly labelled demo data. It does not replace backend behavior specified in the PRD.

---

## 13. Content & microcopy guidelines

- Use concise, operational language.
- Page title describes the task, not a marketing slogan.
- Button labels use verbs: `Create plan`, `Run MRP`, `Submit for approval`, `Confirm receipt`.
- Destructive actions use explicit labels: `Cancel purchase order`.
- Avoid vague labels such as `Proceed`, `Continue` where the action can be named.
- Empty state should explain why it is empty and what action can populate it.
- Error messages explain what failed and how to resolve it.
- Every synthetic entity should show `SIMULATED` in list/detail views.
- Do not create fictional customer testimonials, Toyota endorsement, or client logos.
- Use `Toyota case study` only to explain study context; do not imply Toyota endorses SCM Nexus.

---

## 14. Design acceptance criteria

### Visual quality
- [ ] Visual direction clearly reflects the reference's light editorial logistics style without copying it.
- [ ] Isometric logistics illustrations share one perspective and consistent palette.
- [ ] Typography, spacing, radius, and color use shared tokens.
- [ ] Public pages and authenticated application feel like one product.
- [ ] Dashboard remains information-dense but readable.

### Functional clarity
- [ ] All five modules have a clear page hierarchy.
- [ ] All key forms, tables, filters, approval states, and detail views are represented.
- [ ] Cross-module links are visible in detail pages.
- [ ] Data provenance is visible and distinguishable.
- [ ] Role-based navigation states are represented.
- [ ] Empty, loading, error, disabled, and permission states are designed.

### Motion
- [ ] Hero and section reveal animations have a defined trigger and duration.
- [ ] Workflow path animation explains process order.
- [ ] Motion is restrained in data-heavy screens.
- [ ] Reduced-motion state is represented.
- [ ] No component has competing GSAP and Motion ownership.
- [ ] Animations do not block input or transaction completion.

### Responsive & accessibility
- [ ] Desktop, tablet, and mobile frames exist.
- [ ] Mobile workflow is vertical and usable.
- [ ] Focus, hover, pressed, disabled, and error states are designed.
- [ ] Contrast and touch target sizes are sufficient.
- [ ] No essential information is conveyed by color or motion alone.

---

## 15. Implementation handoff notes

Recommended implementation alignment with PRD:
- Frontend: Next.js + React + TypeScript.
- Styling: Tailwind CSS + shadcn/ui, customized to these tokens.
- Component motion: Motion.
- Scroll choreography: GSAP + ScrollTrigger.
- Smooth scroll: Lenis on public pages only.
- Charts: Recharts or equivalent accessible chart library.
- Icons: Lucide.
- Backend and transaction logic follow PRD; Figma is not the source of truth for business rules.

### Suggested frontend structure

```text
src/
  app/
    (public)/
      page.tsx
      about/page.tsx
      login/page.tsx
      forgot-password/page.tsx
      reset-password/page.tsx
    (app)/
      app/
        overview/page.tsx
        demand/
        procurement/
        production/
        inventory/
        logistics/
        reports/
        approvals/
        data/
        admin/
      supplier/
  components/
    ui/
    layout/
    navigation/
    data-display/
    forms/
    feedback/
    motion/
  features/
    demand/
    procurement/
    production/
    inventory/
    logistics/
    provenance/
  lib/
    api/
    auth/
    permissions/
    formatters/
    motion/
  styles/
    tokens.css
```

### Final design principle

**The public website should feel like a confident logistics editorial brand. The authenticated product should feel like a dependable operations workspace.** Both share the same visual language, but the application must prioritize traceability, data clarity, transaction safety, and speed over visual spectacle.
