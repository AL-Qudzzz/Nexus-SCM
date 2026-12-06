# SCM NEXUS — USER FLOW DIAGRAM (UFD)
## End-to-End User Journeys, Role-Based Navigation, Screen Flows, and Major-to-Minor UI Interactions

| Metadata | Detail |
|---|---|
| Product | SCM Nexus — Toyota Integrated Supply Chain Management |
| PRD baseline | Version 1.0 — 1 December 2026 |
| Sources | `PRD_SCM_Nexus_Toyota.md`, `SCM_Nexus_Complete_Flowchart.md`, `SCM_Nexus_DFD_Level_0_1_2.md` |
| Artifact | User Flow Diagram & Interaction Specification |
| Scope | Public visitor → authentication → role-based workspace → five SCM modules → governance, reports, data, administration |
| Format | Markdown + Mermaid |
| Detail level | Major journeys, screen-level interaction, minor controls, validations, disabled/error states, and role handoffs |

> **Context and data boundary:** SCM Nexus is a conceptual/academic platform based on public Toyota sources, historical process references, synthetic operational transactions, and industry benchmarks. It is not Toyota's internal system. Public actual data, case references, synthetic records, and industry benchmarks must remain explicitly separated.

---

# 0. Purpose and reading guide

A **User Flow Diagram (UFD)** describes how a person navigates the interface to complete a goal: where they enter, what pages they open, what data they view or enter, which controls they use, what validations or decisions occur, and what outcome they receive.

| Project artifact | Main question answered |
|---|---|
| PRD | What must the product do? |
| Functional Flowchart | In what order do business actions and state transitions occur? |
| DFD | Where does data originate, move, transform, and persist? |
| **UFD (this document)** | How does each role navigate and interact with product capabilities? |
| ERD / Schema | How are records and relationships stored? |
| API Specification | How does the frontend call backend operations? |

## 0.1 Detail levels

- **Level 0:** Homepage through login, workspace, and logout.
- **Level 1:** Role-based user journeys.
- **Level 2:** Page-to-page navigation inside each module.
- **Level 3:** Buttons, fields, filters, tabs, row actions, dialogs, and drawers.
- **Level 4:** Validation, disabled, empty/loading/error/success, permission denial, conflict, and partial completion.
- **Level 5:** Cross-role journey from demand to delivery.

## 0.2 Priority labels

| Label | Meaning |
|---|---|
| P0 | Required MVP capability stated in PRD |
| P1 | Important capability planned after the core flow is stable |
| UX support | Interface behavior required to use a feature (filter, confirmation, tab, toast, validation) |
| Scope guard | Must not be represented as a live or real-world capability in the MVP |

A UX support control does not silently add business scope. For example, `Refresh` reloads data; it does not create a new MRP run.

## 0.3 Diagram notation

| Shape | Meaning |
|---|---|
| `[Page / Screen]` | Page or interface region |
| `([User action])` | User-initiated action |
| `{Decision?}` | User choice or system validation |
| `[/Form/]` | Form/data-entry surface |
| `[(Outcome)]` | Completed state |
| `-->|Button label|` | Button-driven action/navigation |
| `-.->` | Optional, contextual, or read-only route |

## 0.4 Provenance labels

| Data status | UI label | Interpretation |
|---|---|---|
| `REAL_PUBLIC` | PUBLIC DATA | Public Toyota actuals from workbooks/reports |
| `CASE_REFERENCE` | CASE REFERENCE | Historical process/parameter with year, market and source context |
| `SYNTHETIC` | SIMULATED | Demo suppliers, dealers, BOM, stock, PO, production, shipment transactions |
| `INDUSTRY_CONTEXT` | INDUSTRY BENCHMARK | OICA or other industry context, separate from Toyota actuals |

Provenance must use visible text, not color alone.

---

# 1. Actors and task ownership

| Actor | Role | Main goal | Typical landing page | Main completion outcome |
|---|---|---|---|---|
| U1 | Public Visitor / Guest | Understand the platform and enter the application | `/` | Navigate to module overview, source information, About, or Login |
| U2 | Regional Sales Planner | Analyze demand, prepare forecast, capture dealer orders, approve/release demand plan | `/app/overview` | Approved and released Demand Plan |
| U3 | Procurement Staff | Manage demo suppliers, assessment/CAPA, PR/PO and supplier responses | `/app/overview` | Procurement requirements processed and PO/receipt status visible |
| U4 | Production Planner | Convert demand released to production into production plan, BOM/MRP and production orders | `/app/overview` | Production order executed and completion recorded |
| U5 | Warehouse Staff | Maintain stock accuracy and post inventory transactions | `/app/overview` | Receipt/issue/transfer/adjustment posted and ledger reconciled |
| U6 | Logistics Staff | Allocate finished goods, dispatch, track and confirm delivery | `/app/overview` | Shipment delivered/partially delivered with POD |
| U7 | Supplier Portal User | Respond to assigned PO and corrective-action items | `/supplier/dashboard` | Confirmation/evidence submitted under own supplier scope |
| U8 | Management / Auditor | Review KPI, exceptions, approval, source and audit history | `/app/overview` | Read-only oversight and traceability |
| U9 | System Administrator | Manage users, roles, sources, master data, parameters and configuration | `/app/overview` | Valid access/master data and published source data |

## 1.1 Role handoff matrix

| Task | Initiates | Reviews / approves | Executes / posts | Reads result |
|---|---|---|---|---|
| Forecast | Sales Planner | Configured authorized reviewer | Forecast process | Sales Planner, Management |
| Dealer Order | Sales Planner | Configured authorized reviewer | Demand module | Production, Logistics, Management |
| Demand Plan | Sales Planner | Authorized approver | Sales Planner releases approved plan | Production Planner |
| Production Plan | Production Planner | Authorized approver | Production Planner releases | Procurement, Warehouse |
| MRP | Production Planner | Planner reviews result | MRP process | Procurement, Production, Warehouse |
| PR/PO | Procurement | Required approver | Procurement sends approved PO | Supplier Portal, Warehouse, Production |
| Supplier Confirmation | Supplier Portal User | Procurement reviews exceptions | Supplier Portal | Procurement and MRP |
| Physical supplier receipt | Warehouse Staff | If configured | Warehouse posts receipt | Procurement, Production, Inventory |
| Material issue/completion | Production/Warehouse workflow | As configured | Warehouse posts stock movement | Production, Inventory |
| Stock transfer | Warehouse Staff | Authorized approver | Warehouse dispatches/receives | Inventory, Logistics |
| Allocation/shipment | Logistics Staff | As configured | Logistics dispatches | Warehouse, Management |
| Tracking/POD | Logistics Staff | Validation rules | Logistics records event/delivery | Sales, Inventory, Management |
| User/role/source import | Administrator | Administrator authorization | Admin/import process | Audit and permitted report users |

**Approval note:** the PRD defines role permissions but does not hard-code every approver identity. The user flow must resolve approvers from configured workflow routes, not invent a new role.

---

# 2. Level 0 — Complete product journey

```mermaid
flowchart TD
    A([Open SCM Nexus URL]) --> B[Homepage]
    B --> C{Visitor goal}
    C -->|Learn product| D[About]
    C -->|Explore features| E[Modules]
    C -->|Understand data| F[Data & Method]
    C -->|Enter app| G[Login]
    D --> G
    E --> G
    F --> G
    G --> H[Enter email and password]
    H --> I{Client validation passes?}
    I -->|No| J[Show field errors]
    J --> H
    I -->|Yes| K[Submit login]
    K --> L{Credentials and account valid?}
    L -->|No| M[Generic login error]
    M --> N{Retry or reset?}
    N -->|Retry| H
    N -->|Forgot password| O[Forgot Password]
    N -->|Leave| B
    O --> P[Reset Password]
    P --> G
    L -->|Yes| Q[Create session]
    Q --> R[Resolve role, permissions and data scope]
    R --> S{Account active and role permitted?}
    S -->|No| T[Access denied / administrator-managed account]
    S -->|Yes| U[Role-based Overview]
    U --> V{Role}
    V -->|Sales Planner| W[Demand & Sales]
    V -->|Procurement| X[Supplier & Procurement]
    V -->|Production Planner| Y[Production & MRP]
    V -->|Warehouse| Z[Inventory & Warehouse]
    V -->|Logistics| AA[Logistics & Fulfillment]
    V -->|Supplier User| AB[Supplier Portal]
    V -->|Management/Auditor| AC[Reports / Read-only Overview]
    V -->|Administrator| AD[Administration / Data & Sources]
    W --> AE[Integrated workflows]
    X --> AE
    Y --> AE
    Z --> AE
    AA --> AE
    AB --> AE
    AC --> AE
    AD --> AE
    AE --> AF{Continue or sign out?}
    AF -->|Continue| U
    AF -->|Sign out| AG[Revoke session and clear client state]
    AG --> B
```

## 2.1 Entry routes

| Route | User | Behavior |
|---|---|---|
| `/` | Guest | Public homepage |
| `/about` | Guest | Product purpose, case-study framing, disclaimer |
| `/login` | Guest / redirect | Login; authenticated users go to permitted app page |
| `/forgot-password` | Guest | Password reset request |
| `/reset-password` | Guest with token | Validate token and update password |
| `/access` | Guest | Explain administrator-managed access |
| `/app/overview` | Internal authenticated role | Role-specific Control Tower |
| `/supplier/dashboard` | Supplier Portal user | Supplier-scoped dashboard |

## 2.2 Main navigation map

```mermaid
flowchart LR
    HOME[Homepage] --> ABOUT[About]
    HOME --> MODULES[Modules]
    HOME --> DATA[Data & Method]
    HOME --> LOGIN[Login]
    LOGIN --> APP[Protected App]
    APP --> OVERVIEW[Overview]
    OVERVIEW --> DEMAND[Demand & Sales]
    OVERVIEW --> PROC[Supplier & Procurement]
    OVERVIEW --> PROD[Production & MRP]
    OVERVIEW --> INV[Inventory & Warehouse]
    OVERVIEW --> LOG[Logistics & Fulfillment]
    OVERVIEW --> REPORTS[Reports]
    OVERVIEW --> APPROVALS[Approvals]
    OVERVIEW --> SOURCES[Data & Sources]
    OVERVIEW --> ADMIN[Administration]
    PROC -. scoped separate login .-> SUPPLIER[Supplier Portal]
```

---

# 3. Public website user flows

## 3.1 Homepage `/`

**Goal:** understand the product and identify the correct entry point.

```mermaid
flowchart TD
    A([Open /]) --> B[Navigation bar]
    B --> C[Hero section]
    C --> D{Choose CTA}
    D -->|Explore Modules| E[Five Modules section]
    D -->|Sign in| Z[Login]
    E --> F[Problem statement]
    F --> G[Five module cards]
    G --> H[End-to-end workflow]
    H --> I[Data transparency]
    I --> J[Source library]
    J --> K[Prototype disclaimer]
    K --> L[Footer]
    L --> Z
    G --> M1[Demand overview]
    G --> M2[Supplier overview]
    G --> M3[Production overview]
    G --> M4[Inventory overview]
    G --> M5[Logistics overview]
    M1 --> Z
    M2 --> Z
    M3 --> Z
    M4 --> Z
    M5 --> Z
```

### Homepage minor interactions

| UI element | User action | Response / next step |
|---|---|---|
| Wordmark `SCM NEXUS` | Click | Navigate `/` or scroll top |
| About | Click | Open `/about` or About section |
| Modules | Click | Scroll to module cards |
| Workflow | Click | Scroll to workflow section |
| Data & Method | Click | Scroll to source/provenance section |
| Sign in | Click | Open `/login` |
| Explore Modules | Click | Scroll to five module cards |
| Module card | Click | Open module explanation/anchor |
| Workflow node | Click | Navigate to module explanation |
| Source item | Click | Open configured source reference/metadata |
| Footer About | Click | `/about` |
| Footer Sign in | Click | `/login` |
| Back-to-top if designed | Click | Scroll to top |

**Homepage section order:** Navigation → Hero → Problem statement → Five modules → End-to-end workflow → Data transparency → Source library → Disclaimer → Footer.

**Scope guard:** public cards and illustrations are explanatory; they do not expose private records or perform operational transactions.

## 3.2 About page `/about`

```mermaid
flowchart TD
    A[Homepage] -->|About| B[About SCM Nexus]
    B --> C[Read purpose]
    C --> D[Read Toyota case-study context]
    D --> E[Read five module overview]
    E --> F[Read provenance boundaries]
    F --> G[Read scope and disclaimer]
    G --> H{Enter app?}
    H -->|Yes| I[Sign in]
    H -->|No| J[Return Home]
    I --> K[Login]
```

Controls: `Sign in` → `/login`; `Modules` → module section; `Data & Method` → provenance section; `Back to Home` → `/`; source reference → configured source metadata/reference.

## 3.3 Modules section

```mermaid
flowchart TD
    A[Five Modules] --> B{Select module}
    B -->|01| C[Demand & Sales]
    B -->|02| D[Supplier & Procurement]
    B -->|03| E[Production & MRP]
    B -->|04| F[Inventory & Warehouse]
    B -->|05| G[Logistics & Fulfillment]
    C --> H[Workflow explanation]
    D --> H
    E --> H
    F --> H
    G --> H
    H --> I{Sign in?}
    I -->|Yes| J[Login]
    I -->|No| A
```

Each card shows module number, title, short purpose, illustration, and `Explore module` link. A `Sign in to use` CTA may be added.

---

# 4. Authentication and account recovery

## 4.1 Login `/login`

```mermaid
flowchart TD
    A[Open Login] --> B[Enter email]
    B --> C[Enter password]
    C --> D{Show password?}
    D -->|Yes| E[Reveal password]
    D -->|No| F[Keep masked]
    E --> G[Click Sign in]
    F --> G
    G --> H[Validate required fields and email format]
    H --> I{Valid?}
    I -->|No| J[Inline validation]
    J --> B
    I -->|Yes| K[Submit authentication request]
    K --> L{Authentication successful?}
    L -->|No| M[Generic error and rate-limit feedback]
    M --> N{Forgot password?}
    N -->|Yes| O[Forgot Password]
    N -->|No| B
    L -->|Yes| P{Account active?}
    P -->|No| Q[Access denied]
    P -->|Yes| R[Create session]
    R --> S[Resolve role and permissions]
    S --> T{Requested destination allowed?}
    T -->|Yes| U[Open requested route]
    T -->|No| V[Role Overview]
```

| Control | Interaction | Validation/state | Result |
|---|---|---|---|
| Email | Type | Required, valid email format | Retain normalized input |
| Password | Type | Required, masked | Keep value |
| Show/Hide | Click icon | Toggle only | Reveal/mask without clearing value |
| Remember me, only if session policy enables it | Toggle | Must match implemented policy | Session preference |
| Sign in | Click/Enter | Disabled while pending | Submit once |
| Forgot password | Click | No credential needed | `/forgot-password` |
| Back to Home | Click | No request | `/` |
| Error alert | Read/dismiss if dismissible | Generic message | Retry or reset |
| Loading | Wait | Prevent duplicate action | Show result |

Security constraints: no public self-registration; inactive accounts are rejected; errors must not disclose account existence; login attempts are rate-limited.

## 4.2 Forgot Password

```mermaid
flowchart TD
    A[Forgot Password] --> B[Enter email]
    B --> C[Send reset instructions]
    C --> D{Email format valid?}
    D -->|No| E[Show format error]
    E --> B
    D -->|Yes| F[Submit reset request]
    F --> G[Generic confirmation]
    G --> H{Reset link available?}
    H -->|Yes| I[Open reset link]
    H -->|No| J[Return Login / request again later]
    I --> K[Reset Password]
```

Controls: Email input (required/format), `Send reset instructions` (generic response), `Back to Login`, optional `Request another link`. Response must not reveal whether the account exists.

## 4.3 Reset Password

```mermaid
flowchart TD
    A[Open reset link] --> B[Validate token]
    B --> C{Valid, unused, unexpired?}
    C -->|No| D[Invalid/expired token]
    D --> E[Request new link]
    E --> F[Forgot Password]
    C -->|Yes| G[Enter new password]
    G --> H[Confirm password]
    H --> I{Policy passes and fields match?}
    I -->|No| J[Field-level errors]
    J --> G
    I -->|Yes| K[Reset password]
    K --> L[Update password and consume token]
    L --> M[Invalidate active sessions]
    M --> N[Success]
    N --> O[Go to Login]
```

Controls: New Password, Confirm Password, Show/Hide, password-rule helper, `Reset password`, `Request new reset link`, `Go to Login`. Reset token is one-time and expires; active sessions are invalidated after reset.

## 4.4 Access Information `/access`

Explain that accounts are administrator-managed or invitation-based. `Back to Login` returns to `/login`. A `Contact administrator` item is informational unless a real destination is configured.

## 4.5 Session expiry and logout

```mermaid
flowchart TD
    A[Authenticated page] --> B{Session valid?}
    B -->|Yes| C[Continue]
    B -->|No| D[Show session expired]
    D --> E[Redirect Login]
    C --> F[Open user menu]
    F --> G{Sign out?}
    G -->|No| C
    G -->|Yes| H[Revoke server session]
    H --> I[Clear client auth state]
    I --> J[Redirect Homepage/Login]
    J --> K[Protected route requested]
    K --> L[Redirect Login]
```

---

# 5. Role resolution and shared application shell

## 5.1 Post-login resolution

```mermaid
flowchart TD
    A[Successful authentication] --> B[Load account]
    B --> C[Load role]
    C --> D[Load permissions]
    D --> E[Load data scope]
    E --> F{Account active?}
    F -->|No| G[Access denied]
    F -->|Yes| H{Role enabled?}
    H -->|No| G
    H -->|Yes| I[Build authorized sidebar]
    I --> J[Build role-specific Overview]
    J --> K[Backend checks every protected action]
```

## 5.2 Role landing and quick actions

| Role | Overview focus | Quick actions |
|---|---|---|
| Administrator | Import/data quality, users/roles, configuration, audit | Upload source, manage users, master data |
| Sales Planner | Sales trends, forecast, dealer orders, demand plan | Create Forecast, Dealer Order, Demand Plan |
| Procurement | Suppliers, assessment/CAPA, PR/PO, confirmations | New Assessment, Open PR/PO Queue |
| Production Planner | Production actual, plans, capacity, MRP shortages | Create Capacity Scenario, Plan, Run MRP |
| Warehouse | Raw/finished stock, low stock, receipt/issue/transfer | New Receipt, Issue, Transfer, Adjustment Request |
| Logistics | Allocation, availability, in-transit, exceptions, POD | Create Allocation/Shipment, Add Tracking Event |
| Supplier Portal | Assigned POs and CAPA tasks | Confirm PO, Report Exception, Submit Evidence |
| Management/Auditor | KPI, reports, approval history, audit and lineage | Open Reports, Approval History, Lineage |

## 5.3 Shared app shell

```mermaid
flowchart TD
    A[Open authenticated route] --> B[Session guard]
    B --> C{Valid session?}
    C -->|No| D[Redirect Login]
    C -->|Yes| E[Render AppShell]
    E --> F[Sidebar]
    E --> G[Topbar]
    E --> H[DEMO / data trust banner]
    E --> I[Page header and content]
    F --> J[Module navigation]
    G --> K[Breadcrumb]
    G --> L[Global search]
    G --> M[Context selectors]
    G --> N[Notifications]
    G --> O[User menu]
    I --> P[Filters/table/chart/form/detail]
```

### Sidebar controls

| Control | Action | Result |
|---|---|---|
| Overview | Click | `/app/overview` |
| Demand & Sales | Click | Open module landing page if permitted |
| Supplier & Procurement | Click | Open module landing page if permitted |
| Production & MRP | Click | Open module landing page if permitted |
| Inventory & Warehouse | Click | Open module landing page if permitted |
| Logistics & Fulfillment | Click | Open module landing page if permitted |
| Reports | Click | `/app/reports/*` |
| Approvals | Click | `/app/approvals` |
| Data & Sources | Click | `/app/data/*` if permitted |
| Administration | Click | `/app/admin/*` for Administrator |
| Collapse/Expand | Click | Change width; keep active route |
| Collapsed item | Hover/focus | Accessible tooltip |

### Topbar and global controls

| Control | Minor interaction | Result |
|---|---|---|
| Breadcrumb | Click parent | Navigate to ancestor |
| Global search | Type | Search authorized entities |
| Clear search | Click `×` | Clear query/results |
| Search result | Click | Open record if authorized |
| Period selector | Choose | Refresh supported data |
| Region selector | Choose | Refresh supported scope |
| Data status selector | Choose | Filter provenance |
| Notification bell | Click | Open notification panel |
| Notification item | Click | Open linked entity if authorized |
| Mark as read | Click | Update read state |
| Mark all as read | Click | Mark visible eligible notifications read |
| Close panel | Click | Return to current page |
| User menu | Click avatar | Open account menu |
| Account/Profile | Click | Open permitted account details |
| Sign out | Click | Revoke session |
| DEMO badge | Hover/focus | Explain demonstrative environment |

## 5.4 Shared table flow

```mermaid
flowchart TD
    A[Open list page] --> B[Load table]
    B --> C{Data available?}
    C -->|No| D[Empty state]
    D --> E{Create/import permitted?}
    E -->|Yes| F[Show primary next action]
    E -->|No| G[Show explanation]
    C -->|Yes| H[Display table]
    H --> I{User interaction}
    I -->|Search| J[Filter query]
    I -->|Filter| K[Apply filters]
    I -->|Sort| L[Change sort]
    I -->|Pagination| M[Change page]
    I -->|Row click| N[Open detail]
    I -->|Overflow| O[Show allowed actions]
    I -->|Export| P[Export authorized result]
    J --> H
    K --> H
    L --> H
    M --> H
    O --> Q{Permitted for role and state?}
    Q -->|No| R[Hide/disable and explain]
    Q -->|Yes| S[Run action]
```

Common minor controls: search/clear, filter dropdown, Apply/Reset, sort header, pagination, page-size selector if supported, row checkbox only if bulk actions exist, row click, overflow menu, export, refresh, column visibility if implemented, empty/loading/error states.

## 5.5 Shared detail-page flow

| Tab/component | User goal | Interaction |
|---|---|---|
| Overview | See identity/current state | Read core attributes |
| Related Records | Trace upstream/downstream | Click linked entity |
| Activity | Review status events | Open event detail |
| Data Lineage | Trace source/transaction origin | Open source/batch/reference |
| Approval Panel | See required approvals | Open approval if permitted |
| Primary action | Perform next valid action | Open form/dialog |
| Back to list | Return to results | Preserve filters where possible |

## 5.6 Shared form flow

```mermaid
flowchart TD
    A[Open Create/Edit form] --> B[Load defaults/reference data]
    B --> C[Fill required fields]
    C --> D[Use selectors/helper controls]
    D --> E{Save, Validate, Submit, or Cancel?}
    E -->|Cancel| F{Unsaved changes?}
    F -->|Yes| G[Confirm discard]
    G -->|Discard| H[Return]
    G -->|Keep editing| C
    F -->|No| H
    E -->|Save/Submit| I[Client validation]
    I --> J{Fields valid?}
    J -->|No| K[Show field errors]
    K --> C
    J -->|Yes| L[Backend permission/business validation]
    L --> M{Authorized and valid?}
    M -->|No| N[Permission/validation/conflict state]
    N --> C
    M -->|Yes| O[Commit record]
    O --> P[Show ID and new status]
    P --> Q[View Detail / Back to List]
```

Shared buttons: Save Draft, Save Changes, Validate, Preview, Submit/Submit for Review, Cancel, Reset, Add Line, Remove unsaved Line, Upload Evidence, Confirm.

## 5.7 Universal states

| State | UI behavior | User response |
|---|---|---|
| Loading | Skeleton/progress; disable duplicate submit | Wait |
| Empty | Explain why no records and next valid action | Create/import/filter if permitted |
| Validation error | Inline errors and summary | Correct fields |
| Permission denied | Explain insufficient access without leaking records | Return/request access |
| Not found | Record unavailable | Back to list |
| Conflict | Record/stock changed | Refresh and review latest state |
| Server error | Generic error; retry only when safe | Retry if safe |
| Success | Toast/confirmation, transaction ID, status | Open detail/continue |
| Disabled action | Explain missing prerequisite | Complete prerequisite |
| Partial completion | Show completed/outstanding quantity | Continue valid partial process |
| Exception | Persistent status and event details | Resolve/acknowledge/follow up |

---

# 6. User journey U2 — Regional Sales Planner

**Primary module:** Demand & Sales Planning. **Main output:** Approved and Released Demand Plan → Production & Material Planning.

## 6.1 End-to-end Sales Planner journey

```mermaid
flowchart TD
    A[Login as Sales Planner] --> B[Role Overview]
    B --> C[Review KPI/attention queue]
    C --> D[Sales Overview]
    D --> E[Apply filters and inspect chart/detail]
    E --> F[Regional Analysis]
    F --> G[Review region mapping/comparison]
    G --> H[Forecast Runs]
    H --> I[Create Forecast Run]
    I --> J[Select metric, region, input range, horizon, frequency, method]
    J --> K{Compatible data?}
    K -->|No| L[Fix inputs or stop]
    L --> J
    K -->|Yes| M[Run Forecast]
    M --> N[Review WAPE/Bias and forecast detail]
    N --> O{Submit for review?}
    O -->|No| P[Revise/create new run]
    O -->|Yes| Q[Forecast review]
    Q --> R{Decision}
    R -->|Approved| S[Approved Forecast]
    R -->|Rejected/Revision| P
    S --> T[Dealer Orders]
    T --> U[Create Dealer Order]
    U --> V[Select dealer/region/period/model/variant/quantity]
    V --> W{Use recommendation?}
    W -->|Yes| X[Review factors and accept/edit]
    W -->|No| Y[Enter quantity manually]
    X --> Z[Save and submit]
    Y --> Z
    Z --> AA{Approved?}
    AA -->|No| AB[Review reason/revise]
    AA -->|Yes| AC[Approved Dealer Order]
    S --> AD[Demand Plans]
    AC --> AD
    AD --> AE[Create plan and select approved forecast/orders]
    AE --> AF[Review quantities by region/period]
    AF --> AG[Submit and approve]
    AG --> AH{Approved?}
    AH -->|No| AI[Revise plan version]
    AI --> AE
    AH -->|Yes| AJ[Release to Production]
```

## 6.2 Sales Overview

```mermaid
flowchart TD
    A[Sales Overview] --> B[Choose metric]
    B --> C[Choose annual/monthly grain]
    C --> D[Choose year/date range]
    D --> E[Choose region/country]
    E --> F[Choose provenance]
    F --> G[Apply Filters]
    G --> H[Review KPI and chart]
    H --> I{Drill-down action}
    I -->|Chart point| J[Filtered data table]
    I -->|KPI card| K[KPI definition/detail]
    I -->|View table| L[Tabular dataset]
    I -->|Lineage| M[Source lineage]
    I -->|Export| N[Export filtered selection]
```

| Control | Action | Result/condition |
|---|---|---|
| Metric selector | Toyota sales (incl. Lexus), Lexus sales, Electrified sales | Refresh selected metric |
| Period grain | Annual or Monthly | Keep annual 2017–2023 separate from monthly 2024 onward |
| Year/date | Choose period | Limit range |
| Region | Select region/country | Apply region mapping |
| Provenance | Select status | Filter data class |
| Apply Filters | Click | Refresh KPI/chart/table |
| Reset Filters | Click | Restore defaults |
| Chart point/bar | Click | Drill down into facts |
| View Data Table | Click | Open table view |
| Sort/pagination | Click | Sort/move through result rows |
| View Lineage | Click | Source file/sheet/period/row/column metadata |
| Export | Click | Export authorized result with provenance |
| Refresh | Click | Reload query |
| Tooltip | Hover/focus | Metric definition, unit, period, source |

**Data guard:** annual 2017–2023 and monthly 2024–September 2026 are not one homogeneous series. Sales, Lexus sales, and electrified sales are distinct metrics; avoid double counting.

## 6.3 Regional Sales Analysis

```mermaid
flowchart TD
    A[Regional Analysis] --> B[Choose period]
    B --> C[Choose region mapping version]
    C --> D[Choose region/country]
    D --> E[Apply]
    E --> F[Review comparison]
    F --> G{Compare periods?}
    G -->|Yes| H{Mapping compatible/harmonized?}
    H -->|No| I[Show comparability warning]
    H -->|Yes| J[Display comparison and mapping note]
    G -->|No| K[Inspect one period]
    J --> L{Next action}
    K --> L
    L -->|Detail| M[Open detail table]
    L -->|Mapping note| N[Read classification note]
    L -->|Export| O[Export]
    L -->|Lineage| P[Open lineage]
```

Controls: Period, Region, Country, Mapping Version, Apply, View Details, Mapping Note, Export, View Lineage. Cross-period comparisons must warn when region mapping is not compatible.

## 6.4 Forecast Runs

```mermaid
flowchart TD
    A[Forecast Runs] --> B[Create Forecast Run]
    B --> C[Metric and region]
    C --> D[Input history range]
    D --> E[Horizon and frequency]
    E --> F[Method and parameters]
    F --> G[Validate Inputs]
    G --> H{Compatible history and values?}
    H -->|No| I[Show grain/missing/insufficient-data issue]
    I --> C
    H -->|Yes| J[Run Forecast]
    J --> K[Loading/job state]
    K --> L[Forecast generated]
    L --> M[Forecast Detail: actual vs forecast, WAPE, bias]
    M --> N{Next action}
    N -->|Submit| O[Under Review]
    N -->|Revise| P[Create new immutable run]
    N -->|Export| Q[Export run metadata]
    N -->|Back| A
    O --> R{Reviewer decision}
    R -->|Approve| S[Forecast Approved]
    R -->|Reject/Revise| P
```

| Control | Action | Validation/result |
|---|---|---|
| Create Forecast Run | Click | Open configuration |
| Metric/Region | Select | Required supported values |
| Input Start/End | Select | Valid range and correct grain |
| Horizon | Enter | Positive forecast horizon |
| Frequency | Select | Monthly only when monthly history is comparable |
| Method | Select Seasonal Naive / Moving Average | MVP baseline methods |
| Window parameter | Enter for moving average | Configured rule |
| Validate Inputs | Click | Availability, grain, missing, comparability |
| Run Forecast | Click | Execute; disable duplicate submit |
| Cancel | Click | Return; warn for unsaved configuration |
| Compare Backtest | Click | Actual vs predicted holdout |
| Submit for Review | Click | Create approval request |
| Approve/Reject | Click if authorized | Decision; reject requires reason |
| Revise | Click | New run/version; old run retained |
| Export | Click | Values, method and source metadata |

Forecast detail must show evaluation range, WAPE, bias, method/parameters, input range/source version, generated by/time, provenance and lineage.

## 6.5 Dealer Orders

```mermaid
flowchart TD
    A[Dealer Orders] --> B[Create Dealer Order]
    B --> C[Active demo dealer and region]
    C --> D[Requested period/date]
    D --> E[Vehicle model and variant]
    E --> F[Positive quantity and notes]
    F --> G{Get Recommendation?}
    G -->|Yes| H[Review history, stock, open orders, ABCD factors]
    H --> I{Accept?}
    I -->|Yes| J[Copy recommendation to editable quantity]
    I -->|No| K[Keep manual quantity]
    G -->|No| K
    J --> L[Validate]
    K --> L
    L --> M{Dealer/model/variant active and qty valid?}
    M -->|No| N[Field errors]
    N --> C
    M -->|Yes| O[Save Draft]
    O --> P[Order Detail]
    P --> Q[Submit for approval]
    Q --> R{Decision}
    R -->|Approved| S[Eligible for Demand Plan]
    R -->|Rejected/Revision| T[Review reason and revise]
```

Controls: Create Dealer Order; dealer/region/period/date/model/variant selectors; quantity; notes; Get Recommendation (advisory only); Accept Recommendation (copy, still editable); Save Draft; Submit; Approve; Reject (reason); Revise; Cancel (where allowed, reason); View Activity; View Demand Plan. Orders are `SIMULATED`.

## 6.6 Demand Plans

```mermaid
flowchart TD
    A[Demand Plans] --> B[Create Plan]
    B --> C[Plan name, period, region]
    C --> D[Select approved forecast]
    D --> E[Select approved dealer orders]
    E --> F[Add/adjust plan lines]
    F --> G[Recalculate totals]
    G --> H[Review source contribution]
    H --> I[Save Draft]
    I --> J[Submit for Review]
    J --> K{Approval?}
    K -->|Rejected/Revision| L[Read reason and create new version]
    L --> C
    K -->|Approved| M[Review release summary]
    M --> N[Release to Production]
    N --> O[Production Planner opens linked Production Plan]
```

Controls: Create Demand Plan; Plan Name; Period/Region; Select Forecast (approved only); Add Approved Dealer Orders; Add Plan Line; Edit Quantity; Recalculate Totals; Save Draft; Submit for Review; Approve; Reject (reason); Revise (new version); Release to Production; View Production Plan; Related Records; Lineage; Export.

**Completion:** only an Approved and Released Demand Plan is eligible for Production Planning.

---

# 7. User journey U3 — Procurement Staff

**Primary module:** Supplier Collaboration & Procurement. **Main output:** approved PO, supplier confirmation/projected inbound, corrective-action closure, and reconciled physical receipt status. Procurement is a conditional branch when MRP produces a shortage.

## 7.1 End-to-end Procurement journey

```mermaid
flowchart TD
    A[Procurement Overview] --> B[Supplier Directory]
    B --> C[Supplier Detail]
    C --> D[Assessment]
    D --> E[Finding]
    E --> F[Corrective Action]
    F --> G[Supplier response and evidence]
    G --> H[Procurement review / close]
    I[MRP Material Shortage] --> J[Create linked PR Draft]
    J --> K[PR Detail and Validation]
    K --> L[Submit for Approval]
    L --> M{PR approved?}
    M -->|No - revise| K
    M -->|Rejected| N[PR rejected with reason]
    M -->|Yes| O[Create PO from approved PR]
    O --> P[PO Detail and Approval]
    P --> Q{Required PO approvals complete?}
    Q -->|No| P
    Q -->|Yes| R[Send PO to assigned Supplier Portal]
    R --> S[Supplier Confirmation]
    S --> T[Projected inbound updated]
    T --> U[Warehouse physical Goods Receipt]
    U --> V[Receipt progress reconciled to PO]
```

## 7.2 Supplier Directory and Supplier Detail

**Purpose:** distinguish public supplier aggregates from synthetic supplier master records and provide an operational directory for demonstration workflows.

| Control | Minor interaction | Validation / result |
|---|---|---|
| Search | Enter supplier code/name | Search only permitted supplier records |
| Clear Search | Clear query | Restore current filter result |
| Region/category/status filter | Select one or more values | Apply only supported dimensions |
| Apply / Reset | Apply or clear filters | Refresh list and preserve safe context |
| Sort / Pagination | Sort columns and change page | Stable sort and correct page counts |
| Create Supplier | Open supplier form | Generated/demo code; persist `SYNTHETIC` and `is_synthetic=true` |
| Edit Supplier | Edit permitted fields | Do not convert demo supplier to real Toyota supplier |
| Activate / Deactivate | Change eligibility | Prevent new assignment when inactive; retain historic references |
| Open Supplier | Select row | Open detail with Overview, Related Records, Activity and permitted Lineage |
| Source/Provenance | Open source footnote | Public SDB25 aggregate remains separate from each supplier demo record |
| Export | Export filtered list | Include `SIMULATED` data labels and authorized fields |

## 7.3 Supplier Sustainability Assessment

**P0 outcome:** create assessment, capture review outcome and evidence, and preserve a record of the rubric and period.

| Control | Action | Validation / state |
|---|---|---|
| Create Assessment | Start assessment | Supplier must be active/eligible |
| Assessment Period | Select fiscal/assessment period | Required and stored with assessment |
| Rubric Version | Select configured rubric | Persist exact rubric/version; do not claim proprietary Toyota weights |
| Criterion Response | Enter response / score | Validate permitted score range and required fields |
| Add Evidence | Attach evidence file/reference | Private storage and authorized access |
| Save Draft | Save incomplete assessment | Draft is not treated as reviewed |
| Validate | Check completeness | List missing evidence/criteria |
| Submit for Review | Create approval/review item | Actor and timestamp stored |
| Approve / Reject | Record review outcome | Reject requires reason; reviewer permission checked |
| View History | Open activity | Show previous versions/review events |

## 7.4 Corrective Actions (CAPA)

**P0 outcome:** assessment finding becomes an assigned corrective action that can be verified before closure.

```mermaid
flowchart TD
    A[Assessment Finding] --> B[Create Corrective Action]
    B --> C[Assign supplier and owner]
    C --> D[Set action and due date]
    D --> E[Supplier response / evidence]
    E --> F[Procurement review]
    F --> G{Evidence acceptable?}
    G -->|No| H[Request revision with reason]
    H --> E
    G -->|Yes| I[Verify and close]
```

Controls: Create CAPA; select related finding; choose assigned supplier; enter action, responsible party and due date; Save Draft; Submit/Assign; view status; supplier adds response and evidence; procurement reviews; Request Revision (reason required); Verify; Close. Closing without required review/evidence must be blocked.

## 7.5 Purchase Requests (PR)

**P0 outcome:** create a PR draft from MRP shortage while retaining traceability to the originating run and material requirement.

| Control | Action | Validation / result |
|---|---|---|
| Create from Shortage | Open PR form with source data | Prefill part, shortage quantity, need-by, plant/warehouse, MRP run and requirement IDs |
| Add / Remove Line | Adjust draft lines | Only unsent draft lines may be edited/removed |
| Quantity | Enter requested quantity | Must be positive and consistent with requirement |
| Validate | Check part, location and requirement | Reject invalid/inactive master references |
| Save Draft | Save PR | Persist synthetic status and actor |
| Submit for Approval | Create approval item | Route from workflow configuration |
| Approve | Approve eligible PR | Approver permission and separation-of-duties rules apply |
| Reject / Request Revision | Return or reject | Reason mandatory; previous decisions retained |
| View MRP Reference | Navigate to run/requirement | Source shortage link must remain visible |

A shortage-generated PR must not lose the originating MRP requirement reference during edit or revision.

## 7.6 Purchase Orders (PO)

**P0 outcome:** create PO from eligible approved PR; send only after all configured approvals.

Controls: Create PO from PR; choose linked eligible supplier; edit allowed line quantities/delivery dates; check remaining quantity; Save Draft; Validate; Submit for Approval; Approve/Reject/Request Revision; View Approval History; Send PO after approval; Cancel eligible unsent draft with reason; View Supplier Confirmation and Receipt Progress.

**Hard guard:** the Send/Issue PO action is disabled until approvals are complete and the backend rejects direct API attempts that bypass this state.

## 7.7 Supplier Confirmations and Supplier Receipt Progress

**P0 outcome:** supplier response updates expected inbound projection and procurement can inspect the physical receipt progress.

| Control | Action | Validation / result |
|---|---|---|
| Confirmation Queue | Filter by PO/status/ETA | Show only permitted records |
| PO Detail | Open supplier response | Display ordered, confirmed, received and outstanding quantities separately |
| ETA / Quantity Exception | Review variance | Exception is visible and auditable |
| Acknowledge / Resolve | Record procurement follow-up | Actor, timestamp and note recorded |
| Receipt Progress | Open linked physical receipt | Navigate to Warehouse GRN record; no second stock posting |
| Related Records | Navigate PO → confirmation → GRN → inventory movement | Preserve traceability |

**Critical distinction:** Supplier confirmation changes projected inbound only; it is not physical receipt. Procurement owns PO follow-up and receipt visibility. Warehouse Staff posts the physical Goods Receipt (GRN) to inventory. The Supplier Receipts page must link to the GRN and must not create a duplicate inventory movement.

**P1:** Procurement dashboard KPIs (`FR-SUP-09`) are delivered after the core P0 procurement workflow is stable.

---

# 8. User journey U7 — Supplier Portal User

**Primary workspace:** Supplier Portal. **Main output:** supplier-scoped PO confirmation and corrective-action response/evidence. Supplier users are external demo accounts and can access only records linked to their authenticated supplier identity.

## 8.1 End-to-end Supplier Portal journey

```mermaid
flowchart TD
    A[/supplier/dashboard] --> B[Assigned Purchase Orders]
    A --> C[Assigned Corrective Actions]
    B --> D[Supplier PO Detail]
    D --> E[Confirm / Partial Confirm]
    E --> F[Enter confirmed quantity, ETA and note]
    F --> G{Supplier scope and validation pass?}
    G -->|No| F
    G -->|Yes| H[Submit Confirmation]
    H --> I[Projected inbound updated]
    I --> J[Procurement notified]
    C --> K[Corrective Action Detail]
    K --> L[Submit response / evidence]
    L --> M[Procurement review]
    M --> N{Accepted?}
    N -->|No| O[Revision request]
    O --> L
    N -->|Yes| P[Corrective action verified / closed]
```

## 8.2 Supplier Dashboard and Assigned POs

**P0 outcome:** show only POs and corrective actions assigned to the authenticated supplier account.

| Control | Minor interaction | Validation / result |
|---|---|---|
| PO List | View assigned POs | Server filters by authenticated supplier ID |
| Search / Clear | Search PO number/status | Search cannot escape supplier scope |
| Status / ETA Filter | Filter assigned POs | Filter only the supplier's permitted rows |
| Sort / Pagination | Sort and page list | Stable result ordering |
| Open PO | Open PO detail | Re-check supplier-to-PO link on the detail request |
| PO Item Table | Read lines and quantities | Show ordered, confirmed, received and outstanding separately |
| Confirmation History | Open prior responses | Read only own supplier's confirmation history |
| Assigned CAPA | Open corrective action | Must be assigned to authenticated supplier |
| Notifications | Open linked work item | Destination authorization rechecked |
| Profile | View/edit permitted contact fields | Supplier identity cannot be changed by user |
| Sign Out | Revoke session | Return to public entry/login |

## 8.3 PO Confirmation

**P0 outcome:** submit full or partial confirmation with quantity, ETA and exception context where applicable.

Controls: choose confirmation type; input confirmed quantity; set ETA; enter optional/required exception note according to selected response; Validate; Submit; Cancel; view server response and confirmation history.

Validations:
- Positive quantity and current PO outstanding quantity check.
- Supplier-to-PO relationship checked on every API request, not trusted from URL or hidden UI.
- PO state must permit confirmation.
- Duplicate submission/retry is idempotent.
- A submitted confirmation updates projected inbound only; it must not create a Goods Receipt or update on-hand stock.

## 8.4 Corrective Action Response and Evidence

**P0 outcome:** supplier responds to an assigned corrective action and submits evidence for procurement review.

Controls: open assigned CAPA; read finding, required action and due date; enter response; upload evidence to private storage; Validate; Submit; view status; respond to revision request; replace/add evidence where permitted. Supplier cannot close its own corrective action unless workflow permission explicitly allows it; closure requires procurement verification.

## 8.5 Supplier Profile and Access Boundary

Supplier users may view or update only explicitly permitted demo contact/profile fields. They cannot:
- Browse another supplier's PO, confirmation, assessment or CAPA.
- Modify their supplier identity or attach themselves to another supplier.
- Open the internal workspace or admin routes.
- View company-wide PR/PO queues or unrestricted supplier aggregate data beyond allowed public views.
- Edit PO commercial contracts, invoices or payments (outside MVP scope).

Every list/detail/mutation endpoint repeats the supplier-scope check. Hiding menu items is not sufficient security.

---

# 9. User journey U4 — Production Planner

**Route:** `/app/production/*` · **Output:** versioned production plan, reproducible MRP result, shortage-to-PR handoff, released production order and completion.

## 9.1 End-to-end journey

```mermaid
flowchart TD
 A[Production Overview] --> B[Review public actual and synthetic plan KPIs]
 B --> C[Factory Master and Capacity Scenarios]
 C --> D[Create/select scenario: factory, model, period, shifts, capacity, downtime]
 D --> E[Validate and save scenario]
 E --> F[Create Production Plan from Demand Plan released to production]
 F --> G[Select factory mapping and capacity scenario]
 G --> H[Allocate quantities over rolling three-month horizon]
 H --> I{Frozen period or capacity issue?}
 I -->|Yes| J[Show blocker; authorized override requires reason]
 J --> G
 I -->|No| K[Save new plan version and submit for approval]
 K --> L{Approved?}
 L -->|No| M[Review reason and create revised version]
 M --> G
 L -->|Yes| N[Resolve effective BOM and run MRP]
 N --> O[Review gross requirement, stock, reserved, inbound and net requirement]
 O --> P{Material status}
 P -->|SHORTAGE| Q[Create linked PR draft and hand off to Procurement]
 Q --> R[Wait for physical receipt; supplier confirmation is inbound only]
 R --> S[Rerun MRP with new stock snapshot]
 S --> O
 P -->|ON_ORDER| T[Review confirmed inbound and ETA]
 T --> R
 P -->|AVAILABLE| U[Create Production Order]
 U --> V[Check capacity and material gates]
 V --> W{Release permitted?}
 W -->|No| X[Show blocker or request authorized override]
 X --> V
 W -->|Yes| Y[Release order]
 Y --> Z[Record progress and material issue]
 Z --> AA[Record completion and create finished-goods receipt reference for Warehouse]
 AA --> AB[Update Inventory and Logistics availability]
```

## 9.2 Production Overview — minor controls

| Control | Action | Result |
|---|---|---|
| Actual Production KPI | Click | Public production detail with source lineage |
| Production Plans KPI | Click | Filtered synthetic plan list |
| Released Orders KPI | Click | Released production orders |
| Material Shortage KPI | Click | MRP shortage list |
| Progress KPI | Click | Production progress events |
| Period/region/factory filters | Select | Refresh supported datasets only |
| Data status filter | Select | Separate `REAL_PUBLIC`, `CASE_REFERENCE`, `SYNTHETIC` |
| Apply / Reset | Click | Apply or clear filters |
| Chart point | Click | Drill down to compatible rows |
| Actual vs Plan | Toggle | Compare only compatible metric, period, region and grain; otherwise warn |
| View Lineage | Click | Open source or synthetic scenario origin |
| Export / Refresh | Click | Export with provenance / reload query |

## 9.3 Factory Master and Capacity Scenarios

**Factory Master controls:** search code/name; type/status filters; Create Factory; unique code; name; location label; type/process; status; Save; Edit; Deactivate; View Stock/Capacity; Source Context. Deactivate rather than delete referenced factories. Factory references may be sourced, but current factory/model capacity and shift calendars are not public actuals.

**Capacity Scenario flow:**

```mermaid
flowchart TD
 A[Capacity Scenarios] --> B[Create Scenario]
 B --> C[Select factory, model and period]
 C --> D[Set shifts/calendar and capacity]
 D --> E[Set planned downtime and notes]
 E --> F[Set provenance/source reference]
 F --> G[Validate non-negative values and compatibility]
 G --> H{Valid?}
 H -->|No| I[Show field errors]
 I --> C
 H -->|Yes| J[Save versioned scenario]
 J --> K{Compare or use?}
 K -->|Compare| L[Compare scenario snapshots]
 K -->|Use| M[Attach to Production Plan]
```

Controls: Create Scenario; factory/model/period; shift/calendar; capacity and downtime inputs; units; notes; provenance; Validate; Save; Compare; Duplicate; Use in Plan; Deactivate. Capacity assumptions must be `SYNTHETIC` or `CASE_REFERENCE`; changing a scenario creates a new version.

## 9.4 Production Plans

```mermaid
flowchart TD
 A[Production Plans] --> B[Create Plan]
 B --> C[Select Demand Plan released to production]
 C --> D[Load period, region, model and quantity]
 D --> E[Select factory and capacity scenario]
 E --> F[Review rolling three-month horizon]
 F --> G{Frozen period?}
 G -->|Yes| H[Require authorized override and reason]
 H --> I{Authorized?}
 I -->|No| E
 I -->|Yes| J[Allocate quantities]
 G -->|No| J
 J --> K[Validate capacity]
 K --> L{Within capacity?}
 L -->|No| M[Show over-capacity by factory/model/period]
 M --> E
 L -->|Yes| N[Save draft version]
 N --> O[Submit for approval]
 O --> P{Decision}
 P -->|Approved and Released to Production| Q[Eligible plan; run MRP]
 P -->|Rejected/revise| R[Read comment and create new version]
 R --> E
```

Controls: Create Plan; Demand Plan selector limited to `Released to Production`; factory/model/variant; capacity scenario; add/remove plan line; quantity with unit; frozen-period indicator; override reason; Validate Capacity; Save Draft; Submit; Approve/Reject/Revise (authorized only); Compare Versions; View Demand Source; Activity; Run MRP. Frozen-period edits require permission, reason and audit. Revisions never overwrite approved/released versions.

## 9.5 Bill of Materials (BOM)

```mermaid
flowchart TD
 A[BOM List] --> B[Create Header]
 B --> C[Select model and variant]
 C --> D[Enter revision and effective dates]
 D --> E[Add component lines]
 E --> F[Select part, quantity per vehicle and unit]
 F --> G[Optional scrap/yield factor]
 G --> H[Validate duplicate parts, units, dates and part status]
 H --> I{Valid?}
 I -->|No| J[Show header/line errors]
 J --> E
 I -->|Yes| K[Save Draft]
 K --> L[Review and Activate revision]
 L --> M[MRP references this BOM snapshot]
```

Controls: search by model/revision; Create BOM; model/variant; revision; effective-from/to; Add Component; part selector; quantity per vehicle; unit; optional scrap/yield factor; Remove Draft Line; Validate; Save Draft; Activate/Deactivate; View MRP Usage. BOMs and lines are `SYNTHETIC`, not Toyota actual recipes. Preserve old revisions.

## 9.6 MRP Runs and Material Shortages

```mermaid
flowchart TD
 A[MRP Runs] --> B[Create Run]
 B --> C[Select approved Production Plan]
 C --> D[Resolve effective BOM revision]
 D --> E[Select warehouse/stock snapshot]
 E --> F[Load reserved stock and confirmed inbound]
 F --> G[Run BOM explosion and netting]
 G --> H[Persist immutable MRP result]
 H --> I[Review requirements]
 I --> J{Status}
 J -->|AVAILABLE| K[Material gate passed]
 J -->|ON_ORDER| L[Review inbound quantity and ETA]
 J -->|SHORTAGE| M[Open shortage and create linked PR draft]
 L --> N[Wait for physical receipt and rerun]
 M --> N
 N --> I
```

Controls: Create Run; plan selector; BOM revision; warehouse scope; Run MRP; job status/refresh; status filters (`AVAILABLE`, `ON_ORDER`, `SHORTAGE`); requirement row/detail; Create PR Draft; Export; Rerun; Compare Runs. Rerun creates a new immutable run. Snapshot BOM, stock, parameter versions, formula version, input plan and timestamp. Supplier confirmation contributes to projected inbound, not on-hand stock.

## 9.7 Production Orders and Progress

```mermaid
flowchart TD
 A[Eligible Plan/MRP lines] --> B[Create Production Order]
 B --> C[Load material and capacity checks]
 C --> D{Release gates passed?}
 D -->|No| E[Show blockers]
 E --> F{Authorized override permitted?}
 F -->|No| C
 F -->|Yes| G[Enter reason and submit override approval]
 G --> H{Approved?}
 H -->|No| E
 H -->|Yes| I[Release Order]
 D -->|Yes| I
 I --> J[Record progress event]
 J --> K[Post raw-material issue]
 K --> L[Validate quantity and stock]
 L --> M{Valid?}
 M -->|No| N[Show conflict/shortage]
 N --> J
 M -->|Yes| O[Atomic issue and ledger update]
 O --> P[Record completed quantity]
 P --> Q[Create finished-goods receipt reference]
 Q --> R[Warehouse receives GRN task]
 R --> S[Warehouse posts GRN; finished goods become on-hand]
```

Controls: Create Order from eligible plan/MRP; planned quantity; Check Material; Check Capacity; Release; Request Override; Progress Event (stage/time/quantity/note); Record Material Issue; Issue Quantity; Post Issue; Record Completion; Create Finished-Goods Receipt Reference; View Receipt Progress (Warehouse GRN); Hold/Resume with reason; Complete; View MRP; View Inventory; Activity. Material issue decreases raw material; finished-goods on-hand increases only after Warehouse posts the linked GRN. Inventory posting is transactional and idempotent.

---

# 10. User journey U5 — Warehouse Staff

**Primary module:** Inventory & Warehouse Control (`/app/inventory/*`). **Main output:** accurate balances and immutable stock ledger.

## 10.1 End-to-end journey

```mermaid
flowchart TD
 A[Inventory Overview] --> B[Review raw material and finished goods]
 B --> C[Stock Balances and Ledger]
 C --> D{Transaction type}
 D -->|Supplier/production receipt| E[Select eligible source and receipt quantity]
 D -->|Production consumption/dispatch| F[Create Goods Issue]
 D -->|Warehouse/dealer transfer| G[Create Transfer]
 D -->|Count correction| H[Create Adjustment Request]
 E --> I[Validate source, outstanding qty and warehouse]
 F --> J[Validate available balance]
 G --> K[Validate source, destination and qty]
 H --> L[Submit adjustment for approval]
 I --> M[Post Receipt]
 J --> N{Enough available?}
 N -->|No| O[Stop and show current balance]
 N -->|Yes| P[Post Issue]
 K --> Q[Submit/approve and dispatch]
 Q --> R[In Transit]
 R --> S[Receive at destination]
 L --> T{Approved?}
 T -->|No| U[Review reason]
 T -->|Yes| V[Post adjustment movement]
 M --> W[Refresh balance and ledger]
 P --> W
 S --> W
 V --> W
 W --> X[Review alerts/policy]
```

## 10.2 Inventory Overview and Stock Balance controls

| Control | Action | Result |
|---|---|---|
| Raw Material / Finished Goods | Select | Separate stock class |
| Available / Reserved / On-order / In-transit KPI | Click | Open corresponding detail list |
| Safety Stock Breach / Low Stock Alert | Click | Open alert queue |
| Stock Movement chart | Click point | Open ledger filtered by period/item |
| Warehouse/item/category/status filters | Select | Refresh supported result set |
| Period filter | Select | Applies to movement trends, not current balance |
| Apply / Reset | Click | Apply or clear filters |
| Balance row | Click | Open Stock Detail |
| Export / Refresh | Click | Export snapshot with formula metadata / reload |
| Ledger tab | Click | Open immutable movements |
| Reservations tab | Click | Show active reservations |
| Inbound tab | Click | Show expected inbound from PO/production |
| Policy tab | Click | Show active stock policy |
| View Source | Click | Open linked transaction |

Display definitions for on-hand, reserved, available, on-order and in-transit. Supplier confirmation contributes to projected inbound; never add it to on-hand stock.

## 10.3 Warehouse Master and Stock Ledger

**Warehouse Master controls:** search code/name; type/status filters; Create Warehouse; unique code; name; simulated location; type (raw material/finished goods/mixed); optional area/bin; active/inactive; Save; Edit; Deactivate; View Stock; View Ledger. Deactivate rather than delete referenced warehouses.

**Stock Ledger controls:** search movement/document ID; movement type; item/warehouse; date range; source type; movement row/detail; View Source Transaction; Export. Historical movement has no Edit/Delete action. Corrections use linked reversal or adjustment records with audit.

## 10.4 Goods Receipt (GRN)

```mermaid
flowchart TD
 A[Goods Receipts] --> B[Create Receipt]
 B --> C[Select supplier receipt or production completion]
 C --> D[Load outstanding eligible lines]
 D --> E[Select receiving warehouse]
 E --> F[Enter received quantity/date/batch]
 F --> G[Validate source, qty, warehouse and duplicate key]
 G --> H{Valid?}
 H -->|No| I[Show errors]
 I --> F
 H -->|Yes| J[Review Summary]
 J --> K[Post Receipt]
 K --> L[Atomic receipt + ledger + balance + source status]
```

Controls: Create Receipt; source type/record; warehouse; receipt date; line/received quantity; optional batch/lot, notes and evidence; Validate; Review Summary; Post; Cancel before post; View Ledger; View PO/Production Order. Quantity must not exceed outstanding source quantity. Posting is atomic and idempotent.

## 10.5 Goods Issue

```mermaid
flowchart TD
 A[Goods Issues] --> B[Create Issue]
 B --> C[Select purpose and linked production order/allocation]
 C --> D[Select warehouse/item/quantity]
 D --> E[Validate latest available stock]
 E --> F{Enough available?}
 F -->|No| G[Show shortage and stop]
 F -->|Yes| H[Review and Post]
 H --> I[Atomic issue + ledger + balance update]
 I --> J[Update linked production/allocation state]
```

Controls: Create Issue; purpose; source document; warehouse; item; quantity; notes; Validate Availability; Review; Post Issue; Cancel before post; View Ledger. Quantity must be positive and not exceed latest available/allowed quantity.

## 10.6 Stock Transfers

```mermaid
flowchart TD
 A[Transfers] --> B[Create Transfer]
 B --> C[Select source and destination]
 C --> D[Select item and quantity]
 D --> E[Validate available stock and destination]
 E --> F{Valid?}
 F -->|No| G[Show errors]
 G --> C
 F -->|Yes| H[Save Requested]
 H --> I[Submit for Approval]
 I --> J{Approved?}
 J -->|No| K[Revise/cancel with reason]
 J -->|Yes| L[Dispatch; create in-transit movement]
 L --> M[Destination receives]
 M --> N[Post destination quantity]
 N --> O[Received/Partially Received]
```

Controls: Create Transfer; source/destination; item; quantity; optional need-by; mandatory reason; Save Draft; Submit; Approve/Reject; Dispatch; Receive; record discrepancy; Cancel if permitted; View both movement legs. Destination on-hand increases only when received.

## 10.7 Stock Adjustment

Controls: Create Adjustment; warehouse/item; read-only current balance/version; counted quantity or delta; mandatory reason and note; evidence if required; Submit; Approve/Reject; revalidate latest balance; Post Adjustment; View Before/After; View Audit. Adjustment requires approval and is an appended movement; stale balance requires recount/revision.

## 10.8 Stock Policies, Alerts, Days of Supply and Dealer Stock Swap

- Policy controls: create/edit versioned policy; market/part/warehouse scope; safety stock; reorder point; minimum lot; lead time; demand-rate period; unit; valid dates; provenance/source; Save/Activate; Compare Versions.
- Alert controls: open alert, filter by severity/status/item/warehouse, acknowledge, resolve when condition is cleared, export. Acknowledge does not change stock.
- Days of Supply (P1): calculate `available stock / average daily demand`; show demand period, formula and source.
- Dealer Stock Swap (P1): generate advisory candidates; show source/destination, quantity, available stock and DoS impact; Accept creates a transfer draft, never an automatic transfer; Reject may record reason.

P0 includes balance, GR/issue, transfer, adjustment, stock components, low-stock alerts and reservation validation. Days of supply and swap recommendations are P1.

---

# 11. User journey U6 — Logistics Staff

**Primary module:** Logistics & Fulfillment (`/app/logistics/*`). **Main output:** allocation, reservation, shipment, event tracking and POD.

## 11.1 End-to-end journey

```mermaid
flowchart TD
 A[Fulfillment Overview] --> B[Allocation Queue]
 B --> C[Select demand released to production]
 C --> D[Check finished goods available]
 D --> E{Full quantity available?}
 E -->|Yes| F[Allocate full quantity]
 E -->|No| G{Partial allocation allowed?}
 G -->|No| H[Show shortage and wait]
 G -->|Yes| I[Allocate permitted partial quantity]
 F --> J[Review and approve allocation]
 I --> J
 J --> K[Create inventory reservation]
 K --> L[Create Shipment from approved allocation]
 L --> M[Select origin, destination, carrier, mode and route scenario]
 M --> N[Set dispatch and promised dates]
 N --> O[Validate reservation and unshipped quantity]
 O --> P[Submit/approve shipment]
 P --> Q[Dispatch and post stock movement]
 Q --> R[Append tracking events]
 R --> S{Delivery or exception?}
 S -->|Exception| T[Record exception and resolution]
 T --> R
 S -->|Delivered| U[Create POD]
 U --> V[Validate accepted/rejected quantity]
 V --> W[Post POD and update delivered quantity]
 W --> X[Update dealer demo stock if configured]
 X --> Y[Reports and traceability]
```

## 11.2 Fulfillment Overview and Allocation

Overview controls: Available Finished Goods, Allocation Pending, Shipment Planned, In Transit, Delivered, Exception and On-time Delivery KPI cards; period/region/dealer/status filters; Apply/Reset; chart drill-down; refresh; export. KPI cards open eligible record lists.

Allocation controls: Allocation Queue; eligible demand row/detail; warehouse selector; item/variant; available/reserved quantities; allocation quantity; partial-allocation option only when policy allows; Validate; Save Draft; Submit/Approve; Reserve Stock; Cancel Allocation with reason; View Inventory; View Demand. Recheck stock at commit; quantity cannot exceed requested or available quantity. Reservation is idempotent.

## 11.3 Shipment Planning

```mermaid
flowchart TD
 A[Shipment Plans] --> B[Create Shipment]
 B --> C[Select approved allocation and lines]
 C --> D[Enter shipment quantity]
 D --> E[Select origin/destination, carrier and transport mode]
 E --> F[Select route scenario]
 F --> G[Set planned dispatch and promised delivery]
 G --> H[Validate reservation and unshipped quantity]
 H --> I{Valid?}
 I -->|No| J[Show blocker]
 J --> C
 I -->|Yes| K[Save Draft]
 K --> L[Submit/Approve]
 L --> M{Approved?}
 M -->|No| N[Revise/cancel]
 M -->|Yes| O[Dispatch]
 O --> P[Post inventory dispatch and set In Transit]
```

Controls: Create Shipment; approved Allocation; allocation line; quantity; origin/destination; demo carrier; mode; route scenario; planned dispatch; promised delivery; Save Draft; Submit/Approve; Dispatch; Cancel when permitted; View Allocation; View Route. Shipment quantity must be linked to reserved allocation quantity.

## 11.4 Route Scenarios

Controls: list/search; Create Scenario; origin/destination; mode (road/rail/sea/configured combination); simulated distance/unit; estimated duration; notes; optional emission factor with source/unit; Validate; Save version; Compare; Use in Shipment; Edit/Deactivate. Dispatched shipment keeps its scenario snapshot. MVP does not provide live traffic or commercial route optimization.

## 11.5 Shipment Detail and Tracking Timeline

```mermaid
flowchart TD
 A[Shipment Detail] --> B[Overview / Items / Route / Timeline / POD]
 B --> C[Add Tracking Event]
 C --> D[Select allowed next event]
 D --> E[Enter timestamp, demo location, actor/source and note]
 E --> F[Validate chronology and state transition]
 F --> G{Valid?}
 G -->|No| H[Show error]
 H --> D
 G -->|Yes| I[Append event idempotently]
 I --> J[Update shipment status]
 J --> K{Delivered?}
 K -->|Yes| L[Open POD]
 K -->|No| B
```

Controls: Add Event; event type; timestamp; demo location label; actor/source; note (required for exception); Save; event detail; Resolve Exception with note; Refresh; View Allocation; View Inventory Movement. Event vocabulary: `PICKED_UP`, `DEPARTED`, `IN_TRANSIT`, `ARRIVED_AT_HUB`, `OUT_FOR_DELIVERY`, `DELIVERED`, `EXCEPTION`, subject to valid transitions. No live GPS.

## 11.6 Proof of Delivery

Controls: Create POD; received timestamp; demo recipient name/role; accepted quantity; rejected quantity; mandatory rejection reason when rejected quantity > 0; optional attachment; Review; Submit; View Shipment; View Inventory; Activity. Accepted + rejected quantity cannot exceed dispatched outstanding quantity. POD is idempotent and updates delivered quantity only for accepted units.

## 11.7 Logistics KPI (P1)

- On-time delivery: eligible delivered shipments with valid promised/delivered timestamps.
- Shipment lead time: delivered timestamp minus dispatched timestamp.
- Allocation fulfilment: allocated quantity / eligible demand quantity.
- Route distance and transport mode mix: scenario-based.
- CO2e estimate only when activity data and a sourced emission factor exist; label simulated estimate.
- Every KPI exposes formula, unit, eligibility, exclusions, period and provenance. Export includes calculation metadata.

---

# 12. Reports and Cross-Module Traceability

**Route:** `/app/reports/*`. Operational roles see scoped reports; Management/Auditor is read-only.

## 12.1 Reports flow

```mermaid
flowchart TD
 A[Reports] --> B{Report family}
 B --> C[Demand / Forecast]
 B --> D[Procurement / Supplier]
 B --> E[Production / MRP]
 B --> F[Inventory]
 B --> G[Logistics]
 B --> H[Cross-module Traceability]
 B --> I[OICA Benchmark]
 C --> J[Set filters]
 D --> J
 E --> J
 F --> J
 G --> J
 H --> J
 I --> J
 J --> K[Run report]
 K --> L[Review chart/table]
 L --> M{Drill down, lineage or export?}
 M -->|Drill down| N[Open authorized record]
 M -->|Lineage| O[Open source/transaction lineage]
 M -->|Export| P[Generate selected format]
```

## 12.2 Report micro-controls

- Report family card; period/date range; region/market; model/variant; supplier (demo); factory/warehouse; status; data status; Apply/Reset.
- Save View only if implemented; chart legend toggles series visibility only; chart point drills down.
- Table sort, pagination, row detail, KPI definition, View Lineage, Refresh and Export CSV/XLSX/PDF only for formats actually implemented.
- Exports include generated timestamp, applied filters, data status, source references, metric definitions and simulation disclaimer.

## 12.3 Cross-module Traceability Explorer

```mermaid
flowchart TD
 A[Traceability Explorer] --> B[Search demand/order/plan/document ID]
 B --> C[Resolve authorized root record]
 C --> D[Show upstream and downstream links]
 D --> E[Demand / Dealer Order]
 E --> F[Demand Plan Released to Production]
 F --> G[Production Plan]
 G --> H[MRP and Material Requirements]
 H --> I[PR / PO]
 I --> J[Supplier Confirmation / Physical Receipt]
 J --> K[Inventory Movements]
 K --> L[Production Order / Completion]
 L --> M[Finished Goods]
 M --> N[Allocation / Reservation]
 N --> O[Shipment / Tracking]
 O --> P[POD / Delivery]
 P --> Q[End-to-end timeline, lineage and audit]
```

Controls: Search ID; Trace Upstream; Trace Downstream; expand/collapse node; click node to open detail; Timeline; Data Lineage; Audit; Export Trace. Missing links must display as missing/incomplete. A public aggregate must never be falsely linked to an individual synthetic transaction.

## 12.4 OICA Benchmark

Select country/region, year and production metric. Show `INDUSTRY BENCHMARK` label and source metadata. Keep OICA separate from Toyota public actuals. Comparisons must disclose scope, metric, coverage and period differences.

---

# 13. Approval Inbox and Approval History

**Route:** `/app/approvals`.

```mermaid
flowchart TD
 A[Approvals] --> B[My Pending Approvals]
 B --> C[Filter and open item]
 C --> D[Review record, related data, provenance and versions]
 D --> E{Decision}
 E -->|Approve| F[Confirm approval]
 E -->|Reject| G[Enter mandatory reason]
 E -->|Request Revision| H[Enter revision comment]
 F --> I[Commit decision]
 G --> I
 H --> I
 I --> J[Update workflow, approval action and audit]
 J --> K[Notify requester/next role]
 K --> L[Approval History]
```

Minor controls: Pending/History tabs; search; type/requester/age/status filters; Apply/Reset; approval row/detail; Open Source Record; Compare Versions; View Lineage; Approve confirmation; Reject with required reason; Request Revision with required comment; Cancel Dialog; Confirm Decision; history detail. Backend checks permission, record scope, current state/version and separation-of-duties rules. Self-approval is prohibited where configured.

---

# 14. Data & Sources, Import Center and Provenance

**Routes:** `/app/data/*`. Administrator/data steward may import/publish; authorized auditors may have read-only lineage access.

## 14.1 Governance journey

```mermaid
flowchart TD
 A[Data & Sources] --> B[Source Catalog]
 B --> C[Register/open source and inspect metadata]
 C --> D[Import Center]
 D --> E[Upload file and choose mapping]
 E --> F[Preview sheets, headers and rows]
 F --> G[Map columns, metric, period, unit and region]
 G --> H[Validate schema, duplicates, totals and provenance]
 H --> I{Issues?}
 I -->|Yes| J[Data Quality issue list]
 J --> K[Correct mapping or document accepted exception]
 K --> F
 I -->|No| L[Reconcile accepted/rejected/duplicate totals]
 L --> M{Publish authorized?}
 M -->|No| N[Save staging batch]
 M -->|Yes| O[Publish normalized records]
 O --> P[Persist lineage and quality result]
 P --> Q[Lineage Explorer]
```

## 14.2 Source Catalog

Controls: search code/title/publisher; source type/data status filters; Open Source; Register Source; unique source code; title/publisher; publication date/version; coverage/period; URL or private file reference; provenance; Save; View Imports; View Lineage. Case references require year, market, limitation and source page where applicable.

## 14.3 Import Center and Import Detail

Controls: New Import; registered source selector; file upload; file type; sheet; header row; parser/mapping; column-to-canonical-field mapping; metric; period/grain; unit; region mapping version; Preview; Validate; row-level issue detail; exclude/reject with reason; Reconcile; Save Staging; Publish (authorized); job status/Refresh; Retry safely; View Lineage; Download validation report. Re-import must be idempotent and must not duplicate natural-key rows. Publish only after required quality/reconciliation checks.

## 14.4 Data Quality

Controls: dashboard; severity/status/batch filters; issue row/detail; source row reference; Resolve with note; Accept Exception with rationale; Revalidate Batch; Export Issues. Never silently drop invalid rows.

## 14.5 Lineage Explorer

Search metric, fact row, transaction, batch or source document. Display applicable `source_file`, `source_document_code`, `source_sheet_or_page`, `source_row_reference`, `source_column_reference`, `source_period`, `period_grain`, `period_type`, `unit`, `import_batch_id`, timestamps, `data_status`, `is_synthetic`, and `region_mapping_version`. For synthetic records show `created_by`, `created_at`, scenario and upstream transaction references.

## 14.6 Parameter Catalog

Controls: search; category filter; detail; create parameter; value/unit; market/part/factory scope; valid-from/to; provenance; source page/reference for `CASE_REFERENCE`; Save/Activate; Compare Versions. Parameters are versioned and preserve validity dates. Do not silently reinterpret historical parameters as current operating standards.

---

# 15. Administration

**Routes:** `/app/admin/*`. System Administrator only unless a specific read-only permission is granted.

## 15.1 Admin navigation

```mermaid
flowchart TD
 A[Administration] --> B{Area}
 B --> C[Users]
 B --> D[Roles and Permissions]
 B --> E[Master Data]
 B --> F[Workflow Settings]
 B --> G[Audit Logs]
 B --> H[System Settings]
 C --> I[Create/edit/deactivate managed account]
 D --> J[Assign permission and record scope]
 E --> K[Manage demo/reference masters]
 F --> L[Configure future approval routes]
 G --> M[Search/read audit records]
 H --> N[Manage safe application configuration]
 I --> O[Validate, persist and audit]
 J --> O
 K --> O
 L --> O
 N --> O
```

## 15.2 Users

Controls: search name/email; status/role filters; Create User; unique email; display name; role; supplier scope for supplier users; region/warehouse/factory scope where required; secure invite/one-time reset; Activate/Deactivate; Reset Access; View Sessions/Revoke if implemented; Save; View Audit. Never display or store plaintext passwords.

## 15.3 Roles and Permissions

Create/edit role metadata; assign resource/action permissions (`read`, `create`, `update`, `submit`, `approve`, `export`, `admin`); assign supplier/region/warehouse/factory scope; preview effective permission; protect the last active administrator; confirm privilege escalation; audit before/after. Backend policy is authoritative.

## 15.4 Master Data

Manage countries, regions and mapping versions, periods, vehicle categories/models/variants, parts, demo suppliers/supplier-part links, demo dealers, warehouses, factories, carriers and route references. Controls: search/category/status filter; create/edit; unique code and FK validation; deactivate; import; detail; activity. Never delete master records referenced by transactions. Public references retain source metadata; demo masters are `SYNTHETIC`.

## 15.5 Workflow Settings

Controls: workflow list/detail; states/transitions; edit future route; add approver rule by role/scope/threshold; separation-of-duties setting; effective date; Validate; Activate version; View History. Validate reachable states and approver eligibility. Existing in-flight approvals retain their original route snapshot unless an explicit migration rule exists.

## 15.6 Audit Logs

Controls: search actor/entity/request/correlation ID; date range; action/entity/user filters; audit row/detail; permitted before/after diff; copy correlation ID; export if authorized. Append-only. Never expose passwords, tokens, reset links, secrets or private file contents.

## 15.7 System Settings

Manage application label/environment banner, timezone/locale, file type/size limits, session timeout, import defaults, notification preferences, retention/backup visibility and feature flags. Never expose environment variables or secrets. Security/retention changes require confirmation and audit.

---

# 16. Shared global search, notifications, profile and error recovery

## 16.1 Global search

```mermaid
flowchart TD
 A[Open global search] --> B[Enter query]
 B --> C[Debounced authorized search]
 C --> D{Results?}
 D -->|Yes| E[Group by entity type]
 D -->|No| F[Empty/no results state]
 E --> G[Select result]
 G --> H[Backend rechecks access]
 H --> I{Allowed?}
 I -->|Yes| J[Open detail]
 I -->|No| K[Generic unavailable state]
```

Search may cover demand plans, dealer orders, suppliers, PR, PO, production plans, MRP, parts, inventory movements, transfers, allocations, shipments and sources. Keyboard: Enter opens highlighted result, arrows navigate, Escape closes. Search must be permission/scope-aware and must not leak existence of forbidden records.

## 16.2 Notifications

Bell opens panel with unread count. Filters: All/Unread/Approvals/Transactions/Exceptions where implemented. Item shows title, short message, timestamp, category and read state. Click opens linked record only if authorized. `Mark as read` and `Mark all as read` change notification read state, not the business event. Notifications derive from workflow events.

## 16.3 Profile and session

Show display name, email, role, scope and account status. Edit only permitted profile fields. Password change follows secure verification/reset policy. Supplier user sees only own identity. Sign out revokes session and clears client auth state.

## 16.4 Universal recovery states

| Error/state | UI behavior | Recovery |
|---|---|---|
| Loading | Skeleton/progress; disable duplicate submit | Wait |
| Empty | Explain why no records and valid next action | Create/import/filter if permitted |
| 401 | Session expired | Re-authenticate |
| 403 | Permission denied without leaking record details | Return/request access |
| 404 | Record unavailable | Back to list |
| 409 | Stale state/concurrency conflict | Refresh, compare and resubmit |
| 422 | Field/line errors | Correct input |
| 429 | Rate limit | Follow retry guidance |
| 5xx | Generic error + request ID | Retry only if safe |
| Job failed | Safe error summary and job history | Retry if permitted |
| Partial completion | Completed and outstanding quantities | Continue remaining valid quantity |

Mutation retries use idempotency keys. Never display success before the server confirms the mutation.

---

# 17. Cross-role end-to-end journey — Demand to Delivery

```mermaid
flowchart TD
 A[Admin imports Toyota public workbooks] --> B[Validate and publish public actuals]
 B --> C[Sales Planner reviews actuals]
 C --> D[Forecast run and approval]
 D --> E[Synthetic dealer orders]
 E --> F[Demand Plan approval/release]
 F --> G[Production Plan and capacity scenario]
 G --> H[BOM and MRP]
 H --> I{Material sufficient?}
 I -->|No| J[PR and PO approval]
 J --> K[Supplier Portal confirmation]
 K --> L[Physical Warehouse receipt]
 L --> M[Inventory ledger update]
 M --> N[MRP rerun]
 I -->|Yes| O[Release Production Order]
 N --> O
 O --> P[Material issue]
 P --> Q[Production progress/completion]
 Q --> R[Warehouse posts finished-goods GRN]
 R --> S[Allocation and reservation]
 S --> T[Shipment dispatch]
 T --> U[Tracking events]
 U --> V[POD]
 V --> W[Dealer demo inventory and fulfillment KPI]
 W --> X[Reports, audit and traceability]
```

| Handoff | Source | Receiving role/module | Result |
|---|---|---|---|
| Public actuals → Demand | Published import batch | Sales Planner | Public actual context with lineage |
| Demand → Production | Demand Plan in `Released to Production` state after approval | Production Planner | Eligible plan input |
| MRP → Procurement | Shortage requirement | Procurement | Linked PR draft |
| Approved PO → Supplier Portal | Approved/sent PO | Supplier user | Supplier-scoped response task |
| Confirmation → projected inbound | Supplier confirmation | Procurement/MRP | On-order quantity/ETA only |
| Physical receipt → Inventory | Posted receipt | Warehouse | Ledger and on-hand balance update |
| Material issue → Production | Posted issue | Production | Material consumption recorded |
| Completion → Inventory | Production completion receipt reference | Warehouse | Warehouse posts GRN; finished-goods on-hand is updated |
| Finished goods → Logistics | Available stock | Logistics | Allocation candidate |
| Allocation → Inventory | Approved allocation | Inventory | Reservation |
| Dispatch → Shipment | Dispatched shipment | Logistics/Inventory | In-transit state and stock movement |
| POD → Fulfillment | Valid POD | Logistics/Sales/Inventory | Delivered quantity and KPI |

### 17.1 Cross-module consistency rules

1. Approval stores actor, timestamp, decision, comment and target record.
2. Every mutation validates current backend state and record version.
3. Approved/released revisions are not overwritten.
4. Inventory movement and balance update commit atomically.
5. Supplier confirmation is projected inbound; physical receipt changes on-hand.
6. Material issue decreases raw material; production completion creates a receipt reference; Warehouse GRN posting increases finished-goods on-hand.
7. Allocation requires eligible stock; reservation prevents double allocation.
8. Dispatch and POD are idempotent.
9. Tracking events are append-only and chronologically validated.
10. Upstream/downstream links are shown only when they exist.
11. Provenance is visible in records, KPI, reports and exports.
12. Public aggregates are not falsely linked to synthetic individual transactions.

---

# 18. User flow coverage matrix

| Area | Major journey | Minor controls | Priority baseline |
|---|---|---|---|
| Public Website | Homepage → About/Modules/Data → Login | Navigation, CTA, cards, source links, footer | P0 |
| Authentication | Login, reset, logout | Fields, show/hide, validation, loading/errors | P0 |
| Shared App Shell | Role dashboard and navigation | Sidebar, breadcrumbs, search, notifications, profile | P0 |
| Demand & Sales | Actuals → forecast → dealer order → demand plan | Filters, forms, approval, versioning, export | P0 core; enhanced analytics P1 |
| Supplier & Procurement | Assessment/CAPA → PR → PO → confirmation/receipt | Supplier search, evidence, line items, approvals | P0 core; dashboard P1 |
| Supplier Portal | PO confirmation and CAPA response | Partial quantity, ETA, exception, evidence, scoped profile | P0 |
| Production & MRP | Capacity → plan → BOM → MRP → order → completion | Scenario forms, freeze, BOM lines, shortage, progress | P0 core; plan-vs-actual P1 |
| Inventory & Warehouse | Balance → GR/issue → transfer/adjustment | Ledger, quantities, approval, policy/alerts | P0 core; DoS/swap P1 |
| Logistics & Fulfillment | Allocation → shipment → tracking → POD | Route, mode, dates, events, recipient, quantities | P0 core; KPI/CO2e P1 |
| Reports | Module reports and OICA benchmark | Filters, drill-down, definitions, export, lineage | Basic reports P0; enhanced KPI P1 |
| Approvals | Pending → review → decision → history | Search, filters, compare, comments, confirm | P0 |
| Data & Sources | Catalog → import → quality → publish → lineage | Upload, mapping, preview, validate, reconcile | P0 |
| Administration | Users/roles/master/workflow/audit/settings | Forms, scopes, preview, versioning, confirmation | P0 |
| Cross-module | Demand-to-delivery | Related records, timeline, idempotency, exception recovery | P0 |

---

# 19. Implementation notes for UX and frontend

## 19.1 Suggested screen design order

1. Shared app shell and design tokens.
2. Login and role-specific overview.
3. Table/list/detail/form patterns.
4. Approval, activity, audit and lineage components.
5. Provenance badge and source panel.
6. Demand module.
7. Procurement and Supplier Portal.
8. Production and MRP.
9. Inventory and Warehouse.
10. Logistics and Fulfillment.
11. Reports and Data & Sources.
12. Administration and responsive/error states.

## 19.2 Reusable components

`PageHeader`, `FilterBar`, `DataTable`, `StatusBadge`, `DataStatusBadge`, `KpiCard`, `DetailTabs`, `ApprovalPanel`, `ActivityTimeline`, `LineagePanel`, `ConfirmDialog`, `FormSection`, `FormField`, `QuantityInput`, `JobStatus`, and `ExceptionPanel`.

## 19.3 Interaction quality checklist

- Every visible button performs a real action or is disabled with explanation.
- Forms identify required/optional fields, units, helper text and validation.
- Irreversible actions require confirmation and reason where appropriate.
- Loading prevents duplicate submissions.
- Mutation retries are idempotent.
- Large tables use server pagination/filtering.
- Keyboard navigation, focus and screen-reader labels are implemented.
- Responsive behavior covers desktop/tablet/mobile.
- Empty, loading, error, no-access, conflict and success states exist.
- No fabricated live data, identities, GPS, ERP integration or unsupported Toyota claims.

## 19.4 Out-of-scope interactions

Do not add live Toyota system integrations, live supplier feeds, GPS, live traffic optimization, actual customer/VIN data, contract pricing/invoice/payment/accounting, current internal factory capacity, complex AI/ML forecasting or automatic procurement/stock-transfer decisions.

---

# 20. UFD acceptance checklist

- [ ] Every PRD route family has a user journey.
- [ ] Every role has permitted navigation and landing page.
- [ ] Supplier Portal is supplier-scoped.
- [ ] All five modules have major workflows.
- [ ] Minor controls (fields, filters, tabs, actions, dialogs) have defined behavior.
- [ ] P0/P1 distinctions are preserved.
- [ ] Approval, rejection, revision, conflict and exception branches are represented.
- [ ] Stock mutations are atomic and traceable.
- [ ] Supplier confirmation is not confused with physical receipt.
- [ ] MRP can create linked PR draft.
- [ ] Allocation/shipment cannot exceed eligible/reserved quantity.
- [ ] POD reconciles against dispatched outstanding quantity.
- [ ] Provenance and lineage remain visible.
- [ ] Toyota actuals, synthetic transactions and OICA benchmarks remain distinct.
- [ ] Cross-module traceability covers demand-to-delivery.
- [ ] No out-of-scope live integration is implied.

**Document status:** Detailed UFD baseline for UX design, frontend implementation, API planning and UAT scenario derivation. Reconcile with PRD and DFD whenever workflow or permission changes.
