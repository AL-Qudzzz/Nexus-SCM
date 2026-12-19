# SCM NEXUS — COMPLETE FUNCTIONAL FLOWCHART
## Homepage, Authentication, Role-Based Application, Five Integrated Modules, and Button-Level Interactions

| Metadata | Detail |
|---|---|
| Product | SCM Nexus — Toyota Integrated Supply Chain Management |
| Source baseline | PRD SCM Nexus — Toyota Case Study, Version 1.0, 1 December 2026 |
| Artifact | Functional Flowchart & Interaction Specification |
| Scope | Public website → authentication → role-based application → all five modules → cross-module workflows → reports, governance, administration |
| Diagram format | Mermaid |
| Status | Functional design baseline for Figma prototyping and frontend/backend implementation |

> **Data and product boundary:** SCM Nexus is a conceptual/academic prototype based on public Toyota sources, historical case references, synthetic operational transactions, and industry benchmarks. It is not Toyota's internal system. Public actual data, historical case references, synthetic records, and industry benchmarks must remain distinguishable throughout the application.

---

# 0. How to read this document

This document contains multiple linked flowcharts because a single diagram containing every screen, field, decision, and button would become unreadable.

- **Level 0 — Product journey:** Homepage through login, dashboard, and all major modules.
- **Level 1 — Page navigation:** route/page map and shared application shell.
- **Level 2 — Module workflows:** detailed processes, decisions, approvals, and transitions.
- **Level 3 — Button-level interactions:** the expected action, validation, result, and next state for each major/minor control.
- **Level 4 — Cross-module integration:** how one transaction triggers downstream records and updates upstream visibility.

### Diagram conventions

| Shape | Meaning |
|---|---|
| Rounded node | Page, screen, or process |
| Diamond | Decision / validation |
| Database cylinder | Persistent data / transaction record |
| Document node | Report, export, evidence, or source file |
| Arrow label | Event, action, or condition |
| Red/exception branch | Validation failure, rejection, shortage, or exception |
| Dashed arrow | Read-only reference, optional path, or notification/event relationship |

### Priority

- **P0:** required for the MVP's core operational workflow.
- **P1:** important enhancement after the core flow is stable.
- **P2:** future extension only where stated by the PRD or explicitly marked as a proposed UX convenience.

### Provenance labels used in the UI

| Data status | UI label | Meaning |
|---|---|---|
| `REAL_PUBLIC` | `PUBLIC DATA` | Actual public data from Toyota workbooks/reports |
| `CASE_REFERENCE` | `CASE REFERENCE` | Historical process/practice or parameter from a source |
| `SYNTHETIC` | `SIMULATED` | Demo master data and operational transactions |
| `INDUSTRY_CONTEXT` | `INDUSTRY BENCHMARK` | OICA or other industry context |

---

# 1. Level 0 — Complete product journey

```mermaid
flowchart TD
    A([User opens SCM Nexus URL]) --> B[Public Homepage]
    B --> C{Choose navigation action}
    C -->|Explore Modules| D[Modules section]
    C -->|About| E[About SCM Nexus]
    C -->|Data & Method| F[Data transparency and sources]
    C -->|Sign in| G[Login page]
    D --> G
    E --> G
    F --> G

    G --> H[Enter email and password]
    H --> I{Input valid?}
    I -->|No| H1[Show field validation]
    H1 --> H
    I -->|Yes| J[Submit login]
    J --> K{Credentials and account valid?}
    K -->|No| K1[Generic authentication error]
    K1 --> K2{Retry or reset password?}
    K2 -->|Retry| H
    K2 -->|Forgot password| L[Forgot Password]
    K2 -->|Leave| B
    K -->|Yes| M[Create authenticated session]
    M --> N[Load user, role, permission, and data scope]
    N --> O{Account active and role permitted?}
    O -->|No| O1[Access denied / contact administrator]
    O -->|Yes| P[Role-based Overview / Control Tower]

    P --> Q[Demand & Sales Planning]
    P --> R[Supplier Collaboration & Procurement]
    P --> S[Production & Material Planning]
    P --> T[Inventory & Warehouse Control]
    P --> U[Logistics & Fulfillment]
    P --> V[Reports]
    P --> W[Approvals]
    P --> X[Data & Sources]
    P --> Y[Administration — Admin only]

    R -. scoped external access .-> Z[Supplier Portal]
    Q --> AA[Demand Plan Released to Production]
    AA --> S
    S --> AB{Material sufficient?}
    AB -->|No| R
    R --> AC[Supplier confirmation: projected inbound only]
    AC --> S
    T --> AC2[Warehouse posts physical Goods Receipt / GRN]
    AC2 --> S
    AB -->|Yes| AD[Reserve material]
    T --> S
    S --> AE[Production execution]
    AE --> T
    T --> AF[Finished goods available]
    AF --> U
    U --> AG[Shipment and tracking]
    AG --> AH[Proof of Delivery]
    AH --> AI[Delivery result and KPI update]
    AI --> P

    P --> AJ{User action}
    AJ -->|Sign out| AK[Revoke session]
    AK --> B
```

## 1.1 Primary navigation map

```mermaid
flowchart LR
    HOME[Homepage /] --> ABOUT[/about]
    HOME --> LOGIN[/login]
    HOME --> SOURCES[Data & Method section]
    LOGIN --> FORGOT[/forgot-password]
    FORGOT --> RESET[/reset-password]
    RESET --> LOGIN
    LOGIN --> APP[Protected application]
    APP --> OVERVIEW[/app/overview]
    APP --> DEMAND[/app/demand/*]
    APP --> PROCUREMENT[/app/procurement/*]
    APP --> PRODUCTION[/app/production/*]
    APP --> INVENTORY[/app/inventory/*]
    APP --> LOGISTICS[/app/logistics/*]
    APP --> REPORTS[/app/reports/*]
    APP --> APPROVALS[/app/approvals]
    APP --> DATA[/app/data/*]
    APP --> ADMIN[/app/admin/*]
    PROCUREMENT --> SUPPLIER[/supplier/*]
```

## 1.2 Public website — Homepage section flow

```mermaid
flowchart TD
    A[Homepage /] --> B[Navigation bar]
    B --> C[Hero: One connected view from demand to delivery]
    C --> D{CTA}
    D -->|Explore Modules| E[Five Modules section]
    D -->|Sign in| Z[Login]
    E --> F[Problem statement]
    F --> G[Five connected modules]
    G --> H[End-to-end workflow]
    H --> I[Data transparency]
    I --> J[Source library]
    J --> K[Prototype disclaimer]
    K --> L[Footer]
    L --> Z

    E --> M1[Demand & Sales]
    E --> M2[Supplier & Procurement]
    E --> M3[Production & MRP]
    E --> M4[Inventory & Warehouse]
    E --> M5[Logistics & Fulfillment]
    M1 --> Z
    M2 --> Z
    M3 --> Z
    M4 --> Z
    M5 --> Z
```

### Homepage controls and expected behavior

| Component / button | Action | Destination / result |
|---|---|---|
| SCM Nexus wordmark | Click | Navigate to `/` |
| About | Click | Navigate to `/about` or About section |
| Modules | Click | Scroll to five modules section |
| Data & Method | Click | Scroll to data transparency/source section |
| Sign in | Click | Navigate to `/login` |
| Explore Modules | Click | Scroll to modules section |
| Module card | Click | Scroll to module explanation or open relevant public module detail |
| Workflow node | Click | Scroll to its module explanation |
| Source item | Click | Open the configured source reference or source metadata view |
| Footer Sign in | Click | Navigate to `/login` |
| Footer About | Click | Navigate to `/about` |

**Homepage validation:** every navigation control must have a real destination or anchor. No fake customer logos, fabricated testimonials, or unsupported Toyota performance claims.

---

# 2. Authentication and session flow

## 2.1 Login flow

```mermaid
flowchart TD
    A[/login] --> B[Render email and password fields]
    B --> C[User enters email]
    C --> D[User enters password]
    D --> E{User clicks Show password?}
    E -->|Yes| F[Toggle password visibility]
    E -->|No| G[Keep password masked]
    F --> H[Click Sign in]
    G --> H
    H --> I[Client-side required/email validation]
    I --> J{Form valid?}
    J -->|No| K[Show inline field errors]
    K --> B
    J -->|Yes| L[Submit authentication request]
    L --> M[Rate limit / credential verification]
    M --> N{Authentication successful?}
    N -->|No| O[Show generic error]
    O --> P{Forgot password?}
    P -->|Yes| Q[/forgot-password]
    P -->|No| B
    N -->|Yes| R{Account active?}
    R -->|No| S[Access denied message]
    R -->|Yes| T[Create session]
    T --> U[Load role and permissions]
    U --> V{Requested destination allowed?}
    V -->|Yes| W[Open requested destination]
    V -->|No / no destination| X[Open role-based overview]
```

### Login page controls

| Control | Behavior | Validation / result |
|---|---|---|
| Email field | Accept account email | Required; valid email format |
| Password field | Accept password | Required; masked by default |
| Show/Hide password icon | Toggle masked/plain text | Does not change password value |
| Sign in | Submit login request | Disabled while request is pending |
| Forgot password | Open reset request page | `/forgot-password` |
| Back to Homepage | Return to public page | `/` |
| Error message | Explain authentication failure generically | Must not disclose whether an email exists |
| Loading indicator | Show request in progress | Prevent duplicate submission |

## 2.2 Forgot password and reset password

```mermaid
flowchart TD
    A[/forgot-password] --> B[Enter account email]
    B --> C[Click Send reset instructions]
    C --> D{Email format valid?}
    D -->|No| E[Show email validation]
    E --> B
    D -->|Yes| F[Request password reset]
    F --> G[Return generic confirmation]
    G --> H[User opens reset link]
    H --> I[/reset-password]
    I --> J{Reset token valid, unused, and not expired?}
    J -->|No| K[Show invalid/expired token]
    K --> L[Request a new reset link]
    L --> A
    J -->|Yes| M[Enter new password]
    M --> N[Confirm new password]
    N --> O{Password rules and confirmation pass?}
    O -->|No| P[Show password validation]
    P --> M
    O -->|Yes| Q[Click Reset password]
    Q --> R[Update password hash]
    R --> S[Invalidate reset token and active sessions]
    S --> T[Show success]
    T --> U[Go to Login]
```

### Forgot/reset controls

| Page | Control | Action | Expected result |
|---|---|---|---|
| Forgot Password | Email | Enter email | Required and format validation |
| Forgot Password | Send reset instructions | Request token | Generic success response |
| Forgot Password | Back to Login | Navigate | `/login` |
| Reset Password | New password | Enter new password | Configurable password rules |
| Reset Password | Confirm password | Repeat password | Must match |
| Reset Password | Show/Hide | Toggle visibility | Input value retained |
| Reset Password | Reset password | Submit | Token consumed; password updated |
| Reset Password | Request new link | Navigate | `/forgot-password` |
| Success state | Go to Login | Navigate | `/login` |

**Security rules from PRD:** reset token is one-time and expires; active sessions are invalidated after password reset; public self-registration is not part of the MVP.

## 2.3 Session and logout flow

```mermaid
flowchart TD
    A[Authenticated user] --> B[User menu]
    B --> C{Menu action}
    C -->|Profile / account| D[Account details]
    C -->|Sign out| E[Click Sign out]
    E --> F[Revoke session]
    F --> G[Clear client auth state]
    G --> H[Redirect to Homepage or Login]
    H --> I[Protected route requested again]
    I --> J{Valid session?}
    J -->|No| K[Redirect to Login]
    J -->|Yes| A
```

---

# 3. Role-based access control and application shell

## 3.1 Role resolution

```mermaid
flowchart TD
    A[Successful login] --> B[Read user account]
    B --> C[Read assigned role]
    C --> D[Read permission set]
    D --> E[Read data scope]
    E --> F{Account active?}
    F -->|No| X[Block access]
    F -->|Yes| G{Role exists and enabled?}
    G -->|No| X
    G -->|Yes| H[Build authorized navigation]
    H --> I[Build role-based overview]
    I --> J[Apply backend permission checks on every API]
    J --> K{User opens protected page/action}
    K --> L{Permission + record scope valid?}
    L -->|No| M[403 / permission denied]
    L -->|Yes| N[Allow action]
```

### PRD roles

| Role | Primary dashboard / access |
|---|---|
| System Administrator | All application areas, users/roles, master data, import, configuration, audit |
| Regional Sales Planner | Sales, regional analysis, forecast, dealer orders, demand plans |
| Procurement Staff | Supplier demo, assessment, corrective actions, PR, PO, confirmation, receipts |
| Production Planner | Production actual, capacity scenarios, production plans, BOM, MRP, production orders |
| Warehouse Staff | Inventory balances, ledger, GR/issue, transfers, adjustments, stock policy |
| Logistics Staff | Allocation, shipment planning, route scenarios, tracking, POD |
| Supplier Portal User | Only assigned POs, PO confirmation, assigned corrective actions, own profile |
| Management / Auditor | Read-only dashboards, reports, approvals history, lineage, audit within scope |

> Hiding a button in the frontend is not sufficient authorization. Backend endpoints must enforce the same permissions and record scopes.

## 3.2 Shared app shell

```mermaid
flowchart TD
    A[Open protected route] --> B[Check session]
    B --> C{Session valid?}
    C -->|No| D[Redirect Login]
    C -->|Yes| E[Load App Shell]
    E --> F[Sidebar]
    E --> G[Topbar]
    E --> H[Persistent DEMO / data trust banner]
    E --> I[Page content]
    G --> J[Global search]
    G --> K[Notifications]
    G --> L[Context selectors]
    G --> M[User menu]
    F --> N[Module navigation]
    I --> O[Page-level filters and actions]
```

### Shared topbar controls

| Control | Action | Expected behavior |
|---|---|---|
| Breadcrumb item | Navigate to ancestor | Return to parent page/list |
| Global search input | Search permitted entities | Search only records the user is authorized to see |
| Search result | Open record | Open authorized detail page |
| Period selector | Change reporting period | Refresh relevant read-only data |
| Region/country selector | Change geographic context | Refresh supported pages |
| Data status selector | Filter provenance | Show selected data class |
| Notification bell | Open notification panel | Show relevant unread/read notifications |
| Notification item | Open linked record | Navigate to source record if permitted |
| Mark as read | Update notification state | Notification becomes read |
| Mark all as read | Update visible notifications | All applicable notifications become read |
| User avatar/menu | Open account menu | Show account, role, sign out |
| Sign out | Revoke session | Redirect to public/auth page |
| Sidebar module item | Navigate module | Open module landing page |
| Sidebar collapse | Toggle sidebar width | Preserve current route |
| Sidebar tooltip | Reveal label | Only when sidebar collapsed |

### Shared page controls

| Control | Behavior |
|---|---|
| Page title | Identifies current task |
| Primary action | Create/run/submit action allowed by role |
| Filter | Filters current dataset; does not mutate records |
| Search within table | Searches current table scope |
| Sort header | Sorts current result set |
| Pagination | Changes result page |
| Column visibility | Show/hide supported columns, if implemented |
| Row click | Opens record detail |
| Row overflow menu | Open allowed actions for that record |
| Export | Export authorized filtered data with provenance metadata |
| Refresh | Re-fetch current page data |
| Reset filters | Restore default filter values |
| Tabs | Switch detail sections without losing record context |
| Activity tab | Read workflow/activity events |
| Data Lineage tab | Read source and record lineage |
| Related Records tab | Navigate linked upstream/downstream records |
| Back to list | Return to list with filters where possible |

---

# 4. Overview / Control Tower

**Route:** `/app/overview`

## 4.1 Overview page flow

```mermaid
flowchart TD
    A[/app/overview] --> B[Load role-specific dashboard data]
    B --> C[Apply global context]
    C --> D[Render attention queue]
    C --> E[Render KPI cards]
    C --> F[Render cross-module status]
    C --> G[Render recent activity]
    C --> H[Render provenance summary]
    D --> I{User selects attention item?}
    I -->|Yes| J[Open relevant record]
    I -->|No| K{User selects KPI?}
    K -->|Yes| L[Open filtered module detail]
    K -->|No| M{User selects activity?}
    M -->|Yes| N[Open activity record]
    M -->|No| O[Remain on Overview]
```

### Overview content and actions

| Component | Button / interaction | Destination / result |
|---|---|---|
| Attention queue | Open item | Open shortage, overdue PO, low-stock alert, shipment exception, or pending approval |
| Attention queue | View all | Open relevant module list with attention filter |
| KPI card | Click card | Open supporting module page filtered to KPI context |
| KPI tooltip | Hover/focus | Show definition, unit, period, provenance, source |
| Cross-module status | Click stage | Open corresponding record/list |
| Recent activity | Click activity | Open entity detail/activity |
| Provenance summary | Click data class | Open Data & Sources filtered by class |
| Refresh dashboard | Click | Reload dashboard data |
| Global filter | Change | Refresh supported dashboard panels |
| Quick action | Click | Open create/run form only if role is authorized |

### Role-based quick actions

- Sales Planner: Create Forecast Run, Create Dealer Order, Create Demand Plan.
- Procurement Staff: Create Supplier Assessment, Open PR Queue, Open PO Queue.
- Production Planner: Create Capacity Scenario, Create Production Plan, Run MRP.
- Warehouse Staff: Create Goods Receipt, Goods Issue, Transfer Request, Stock Adjustment request.
- Logistics Staff: Create Allocation, Create Shipment Plan, Add Tracking Event.
- Administrator: Import Data, Manage Users, Configure Master Data.
- Management/Auditor: Open Reports, Approval History, Data Lineage.

---

# 5. Module 1 — Demand & Sales Planning

**Base route:** `/app/demand/*`  
**Primary role:** Regional Sales Planner  
**Main output:** Demand Plan in `Released to Production` state → Module 3 Production & Material Planning. Approval and release are separate transitions; approval alone does not make the plan selectable in Module 3.

## 5.1 Module navigation

```mermaid
flowchart TD
    A[Demand & Sales menu] --> B[Sales Overview]
    A --> C[Regional Sales Analysis]
    A --> D[Forecast Runs]
    A --> E[Dealer Orders]
    A --> F[Demand Plans]

    B --> B1[Sales KPI and history]
    B1 --> B2[Chart detail]
    B2 --> B3[Fact rows / Data Lineage]

    C --> C1[Region hierarchy]
    C1 --> C2[Country comparison]
    C2 --> C3[Mapping version note]

    D --> D1[Create Forecast Run]
    D1 --> D2[Forecast Detail]
    D2 --> D3[Backtesting / WAPE / Bias]
    D3 --> D4[Submit for Review]
    D4 --> D5{Review decision}
    D5 -->|Approve| D6[Approved Forecast]
    D5 -->|Reject| D7[Rejected Forecast]
    D5 -->|Revise| D8[New revised run]

    E --> E1[Dealer Order List]
    E1 --> E2[Create Dealer Order]
    E2 --> E3[Order Detail]
    E3 --> E4[Submit]
    E4 --> E5{Order review}
    E5 -->|Approve| E6[Approved Dealer Order]
    E5 -->|Reject| E7[Rejected Dealer Order]

    F --> F1[Demand Plan List]
    F1 --> F2[Create Demand Plan]
    F2 --> F3[Select approved forecast]
    F3 --> F4[Select approved dealer orders]
    F4 --> F5[Build scenario by region / period]
    F5 --> F6[Review Demand Plan]
    F6 --> F7{Approval}
    F7 -->|Approve| F8[Release to Production Module]
    F7 -->|Reject| F9[Return with reason]
    F7 -->|Revise| F10[Create new version]
```

## 5.2 Sales Overview

**Page content**
- Global sales KPI.
- Japan sales.
- Outside Japan sales.
- YoY change.
- Annual history 2017–2023.
- Monthly history 2024–2025 and January–September 2026.
- Separate metrics: Toyota sales (incl. Lexus), Lexus sales, electrified sales.
- Filters: period grain, region, year, metric, provenance.
- Chart detail table and lineage.

### Button-level flow

```mermaid
flowchart TD
    A[Sales Overview] --> B[Choose metric]
    B --> C[Choose period grain]
    C --> D[Choose year / date range]
    D --> E[Choose region]
    E --> F[Choose provenance]
    F --> G[Apply filters]
    G --> H[Refresh KPI and chart]
    H --> I{Click chart point/bar?}
    I -->|Yes| J[Open detail table filtered to point]
    I -->|No| K{Click KPI?}
    K -->|Yes| L[Open metric detail]
    K -->|No| M{Open lineage?}
    M -->|Yes| N[Open Data Lineage]
    M -->|No| O[Remain on Sales Overview]
```

| Control | Action / validation | Result |
|---|---|---|
| Metric selector | Select Sales / Lexus Sales / Electrified Sales | Refresh metric-specific figures; prevent double counting |
| Period grain | Select Annual / Monthly | Show only compatible grain |
| Year/date filter | Select valid period | Filter chart and KPI |
| Region filter | Select region/country | Filter actuals by workbook mapping |
| Provenance filter | Select PUBLIC DATA etc. | Filter by data class |
| Apply filters | Submit filters | Refresh current view |
| Reset filters | Clear filters | Restore default period/region/metric |
| Chart data point | Click | Open matching detail rows |
| View data table | Click | Show tabular values behind chart |
| View lineage | Click | Open source file, sheet, period, row/column metadata |
| Export | Click | Export filtered data with provenance/source metadata |
| Refresh | Click | Reload data from API |

**Important data rule:** annual 2017–2023 and monthly 2024–September 2026 must not be treated as one homogeneous monthly series. Sales, production, and exports are separate metrics.

## 5.3 Regional Sales Analysis

```mermaid
flowchart TD
    A[Regional Sales Analysis] --> B[Select period]
    B --> C[Select region mapping version]
    C --> D[Select region or country]
    D --> E[Apply filters]
    E --> F[Render regional comparison]
    F --> G{Compare across periods?}
    G -->|Yes| H{Mapping compatible or harmonized?}
    H -->|No| I[Show warning / prevent misleading comparison]
    H -->|Yes| J[Show comparison with mapping note]
    G -->|No| K[Open country/region detail]
    J --> L[Export / Lineage]
    K --> L
```

| Button | Action |
|---|---|
| Region selector | Select region |
| Country selector | Drill down to country if present |
| Period selector | Select comparison period |
| Mapping version | Select region classification version |
| Apply | Refresh comparison |
| View details | Open regional table |
| View mapping note | Explain January 2022 classification change |
| Export | Download filtered regional data |
| View lineage | Trace selected figure to workbook sheet/row |

## 5.4 Forecast Runs

**MVP methods:** seasonal naive when comparable monthly history exists; moving average as baseline alternative.

```mermaid
flowchart TD
    A[Forecast Runs list] --> B[Click Create Forecast Run]
    B --> C[Select metric]
    C --> D[Select region]
    D --> E[Select input history range]
    E --> F[Select horizon]
    F --> G[Select frequency]
    G --> H[Select baseline method]
    H --> I[Validate comparable historical data]
    I --> J{Sufficient compatible data?}
    J -->|No| K[Show validation issue]
    K --> C
    J -->|Yes| L[Click Run Forecast]
    L --> M[Create immutable forecast run]
    M --> N[Calculate forecast values]
    N --> O[Calculate backtesting metrics]
    O --> P[Open Forecast Detail]
    P --> Q{Planner action}
    Q -->|Submit for Review| R[Under Review]
    Q -->|Revise parameters| S[Create a new run]
    Q -->|Back to list| A
    R --> T{Reviewer decision}
    T -->|Approve| U[Approved Forecast]
    T -->|Reject| V[Rejected with reason]
    T -->|Revise| S
```

### Forecast form controls

| Field/control | Expected behavior |
|---|---|
| Create Forecast Run | Open forecast configuration form |
| Metric | Required; choose supported sales metric |
| Region | Required; choose compatible region |
| Input range | Select historical input range |
| Horizon | Required; forecast period count |
| Frequency | Monthly where monthly comparable history exists |
| Method | Seasonal naive / Moving average |
| Parameter/window | Required for moving average |
| Validate inputs | Check data availability, grain, missing values, and comparability |
| Run Forecast | Execute run; disabled while running |
| Cancel | Discard unsaved form and return to list |
| Open result | Navigate to Forecast Detail |
| Compare backtest | Display actual vs predicted historical window |
| Submit for Review | Change status to Under Review |
| Revise | Create new run/version; preserve old run |
| Approve | Reviewer approves forecast according to permission |
| Reject | Reviewer rejects and must provide reason |
| Export | Export forecast and metadata |

### Forecast detail contents

- Actual vs forecast chart.
- Forecast range if available.
- WAPE.
- Forecast bias.
- Model/method and parameters.
- Input date range and data version.
- Generated timestamp and generated by.
- Backtesting view.
- Provenance and lineage.

## 5.5 Dealer Orders

```mermaid
flowchart TD
    A[Dealer Orders list] --> B[Create Dealer Order]
    B --> C[Select active demo dealer]
    C --> D[Select region]
    D --> E[Select requested period/date]
    E --> F[Add vehicle model and variant]
    F --> G[Enter quantity and notes]
    G --> H[Optional: Get recommendation]
    H --> I[Review recommendation factors]
    I --> J[User confirms or edits quantity]
    J --> K[Validate order]
    K --> L{Dealer/model active and quantity positive?}
    L -->|No| M[Show validation errors]
    M --> C
    L -->|Yes| N[Save Draft]
    N --> O[Order Detail]
    O --> P[Submit for approval]
    P --> Q{Decision}
    Q -->|Approve| R[Approved Dealer Order]
    Q -->|Reject| S[Rejected with reason]
    Q -->|Edit / Revise| T[Return to Draft or new version]
    R --> U[Eligible for Demand Plan]
```

| Button / field | Behavior |
|---|---|
| Create Dealer Order | Open form |
| Dealer | Select active synthetic dealer |
| Region | Select applicable region |
| Requested period | Select valid demand period |
| Requested date | Select valid date |
| Vehicle model | Select active demo model |
| Variant/specification | Select compatible variant |
| Quantity | Positive quantity only |
| Notes | Optional explanation |
| Get recommendation | Show decision-support suggestion; never auto-submit |
| Accept recommendation | Copy suggested quantity into editable field |
| Save Draft | Persist order as `SYNTHETIC` |
| Submit | Send for review/approval |
| Approve | Approve if user has permission |
| Reject | Require rejection reason |
| Revise | Update draft/new version and preserve history |
| Cancel order | Cancel only where state rules allow; require reason |
| View activity | Show status/actor/time |
| View related demand plan | Open linked plan if one exists |

Recommendation factors in PRD: historical synthetic demand, demo stock, outstanding orders, and A/B/C/D variant class. It is advisory only.

## 5.6 Demand Plans

```mermaid
flowchart TD
    A[Demand Plans list] --> B[Create Demand Plan]
    B --> C[Enter plan name / period / region]
    C --> D[Select approved forecast]
    D --> E[Select approved dealer orders]
    E --> F[Review quantities and coverage]
    F --> G[Create scenario / plan lines]
    G --> H[Save Draft]
    H --> I[Demand Plan Detail]
    I --> J[Submit for Review]
    J --> K{Approval decision}
    K -->|Approve| L[Approved]
    K -->|Reject| M[Rejected with reason]
    K -->|Revise| N[New plan version]
    L --> O[Release to Production]
    O --> P[Create downstream production planning input]
    P --> Q[Show linked Production Plan]
```

| Button | Action |
|---|---|
| Create Demand Plan | Start new plan |
| Select Forecast | Choose approved forecast run |
| Add Dealer Orders | Choose approved orders only |
| Add plan line | Add supported region/period line |
| Recalculate totals | Refresh plan aggregation |
| Save Draft | Save current version |
| Submit for Review | Send to authorized reviewer |
| Approve | Approve demand plan |
| Reject | Require comment/reason |
| Revise | Create new version; preserve prior version |
| Release to Production | Explicitly release an Approved plan; only after this action can Module 3 select it |
| View Production Plan | Open downstream linked plan |
| View lineage | Show forecast/order sources and plan derivation |
| Export | Export plan and source metadata |

**Module 1 integration output:** demand plan in `Released to Production` state, selected forecast reference, approved dealer-order references, region, period, quantity, version, approval actor/time, release actor/time.

---

# 6. Module 2 — Supplier Collaboration & Procurement

**Base route:** `/app/procurement/*`  
**Primary role:** Procurement Staff  
**Supplier-facing route:** `/supplier/*`  
**Main inputs:** MRP shortage (Module 3), optional authorized manual PR.  
**Main outputs:** approved PO, supplier confirmation/projected inbound and receipt progress linked to Warehouse GRN → Module 4 inventory. Procurement does not post physical stock.

## 6.1 Module navigation

```mermaid
flowchart TD
    A[Supplier & Procurement menu] --> B[Supplier Directory]
    A --> C[Supplier Aggregate Dashboard]
    A --> D[Purchase Requests]
    A --> E[Purchase Orders]
    A --> F[Supplier Confirmations]
    A --> G[Supplier Receipt Progress]
    A --> H[Corrective Actions]

    B --> B1[Supplier Detail]
    B1 --> B2[Parts supplied]
    B1 --> B3[Sustainability Assessment]
    B3 --> B4[Assessment Review]
    B4 --> B5{Finding exists?}
    B5 -->|Yes| H
    B5 -->|No| B6[Assessment completed]

    H --> H1[Assign owner and due date]
    H1 --> H2[Supplier submits evidence]
    H2 --> H3[Reviewer checks evidence]
    H3 --> H4{Verified?}
    H4 -->|Yes| H5[Close action]
    H4 -->|No| H6[Reject / request resubmission]

    D --> D1[PR Detail]
    D1 --> D2[Submit PR]
    D2 --> D3{PR approval}
    D3 -->|Approve| D4[Approved PR]
    D3 -->|Reject| D5[Rejected PR]
    D4 --> E

    E --> E1[Create PO from approved PR]
    E1 --> E2[Assign demo supplier]
    E2 --> E3[PO Detail]
    E3 --> E4[Submit PO approval]
    E4 --> E5{PO approval}
    E5 -->|Approve| E6[Send PO to Supplier Portal]
    E5 -->|Reject| E7[Return / reject]
    E6 --> F
    F --> F1[Supplier confirms full / partial / exception]
    F1 --> F2[Update confirmed inbound projection]
    F2 --> G
    G --> G1[Open linked Warehouse GRN / receipt progress]
    G1 --> G2[Display received and outstanding quantity]
    G2 --> G3[Procurement follows up PO status; no stock posting here]
```

## 6.2 Supplier Directory and Supplier Detail

| Button / control | Action |
|---|---|
| Create Supplier | Create synthetic supplier record (authorized role) |
| Search | Search supplier code/name within permitted scope |
| Filter category | Filter parts category |
| Filter region | Filter supplier region |
| Filter status | Filter active/inactive |
| Filter assessment status | Filter assessment state |
| Filter open corrective action | Show suppliers with open actions |
| Clear filters | Reset filter |
| Supplier row | Open Supplier Detail |
| Edit Supplier | Edit allowed demo master fields; audit changes |
| Deactivate Supplier | Deactivate supplier; block new PO assignment where rule requires |
| View supplied parts | Open supplier-part relationships |
| View assessments | Open assessment history |
| View POs | Open supplier-related PO list |
| View confirmations | Open supplier confirmations |
| View receipts | Open receipt history |
| View activity | Open audit/activity history |

**Supplier data boundary:** supplier aggregate statistics from Sustainability Data Book are public aggregate context. Individual supplier profiles and procurement records are synthetic demo data. Never combine them as though public aggregate data described an individual supplier.

## 6.3 Sustainability Assessment

```mermaid
flowchart TD
    A[Supplier Detail] --> B[Open Assessment]
    B --> C[Create Assessment]
    C --> D[Choose assessment period]
    D --> E[Fill rubric items]
    E --> F[Attach evidence/reference]
    F --> G[Enter score, notes, reviewer context]
    G --> H[Save Draft]
    H --> I[Submit Assessment]
    I --> J[Reviewer opens assessment]
    J --> K{Assessment complete and evidence sufficient?}
    K -->|No| L[Return for revision]
    L --> E
    K -->|Yes| M[Record review result]
    M --> N{Finding / nonconformity?}
    N -->|Yes| O[Create Corrective Action]
    N -->|No| P[Mark assessment reviewed]
    O --> Q[Assign owner and due date]
    Q --> R[Corrective Action workflow]
```

Assessment rubric categories:
1. Corporate management.
2. Human rights and labor.
3. Occupational health and safety.
4. Corporate ethics.
5. Environment.
6. Responsible supply chain management.
7. Responsible material sourcing.

| Button | Action / validation |
|---|---|
| New Assessment | Create assessment for selected demo supplier |
| Add rubric item | Add/select rubric category |
| Enter score | Validate score against configured scale |
| Add note | Record reviewer/assessor note |
| Add evidence | Attach evidence/reference if supported |
| Save Draft | Save incomplete assessment |
| Submit Assessment | Validate required rubric items and submit |
| Review | Open review state |
| Return for Revision | Require comment; return to editable state |
| Complete Review | Save reviewer and review timestamp |
| Create Corrective Action | Create action linked to finding |
| View history | Show previous assessment versions |

## 6.4 Corrective Actions

```mermaid
flowchart TD
    A[Finding from Assessment] --> B[Create Corrective Action]
    B --> C[Enter action title and description]
    C --> D[Assign owner]
    D --> E[Set due date]
    E --> F[Save Open action]
    F --> G[Assign / notify supplier]
    G --> H[Supplier prepares response and evidence]
    H --> I[Submit response]
    I --> J[Under Review]
    J --> K{Reviewer decision}
    K -->|Verify| L[Verified]
    L --> M[Close with closure notes]
    K -->|Reject / insufficient evidence| N[Rejected / resubmission requested]
    N --> H
    K -->|Need clarification| O[Return for more information]
    O --> H
```

| Button | Action |
|---|---|
| Create Corrective Action | Create from assessment finding |
| Assign Owner | Select responsible internal owner |
| Set Due Date | Set deadline |
| Save | Persist Open action |
| Notify Supplier | Notify assigned supplier user |
| Submit Evidence | Supplier submits response/evidence |
| Review Evidence | Reviewer opens evidence |
| Verify | Mark verified with reviewer and notes |
| Reject | Require reason; return for follow-up |
| Request Clarification | Return to supplier with comment |
| Close | Close only after verification; require closure notes |
| Reopen | Only if permitted by configured workflow; audit reason |
| View timeline | Show all status transitions |

## 6.5 Purchase Requests (PR)

```mermaid
flowchart TD
    A[MRP Material Shortage] --> B[Create PR Draft]
    X[Authorized manual PR] --> B
    B --> C[Populate part, quantity, need-by date]
    C --> D[Set plant / warehouse]
    D --> E[Link source MRP run if applicable]
    E --> F[Validate PR lines]
    F --> G{Valid?}
    G -->|No| H[Show line errors]
    H --> C
    G -->|Yes| I[Save Draft]
    I --> J[Submit PR]
    J --> K[Approval Inbox]
    K --> L{Approver decision}
    L -->|Approve| M[PR Approved]
    L -->|Reject| N[PR Rejected with reason]
    L -->|Revise| O[Return to requester]
    O --> C
    M --> P[Create PO from PR]
```

| Button / field | Action |
|---|---|
| Create PR | Start PR; from MRP shortage or authorized manual creation |
| Add PR line | Add part and requested quantity |
| Part selector | Select demo part |
| Quantity | Positive quantity; respect configured unit |
| Need-by date | Required date |
| Plant/Warehouse | Choose destination |
| Source MRP Run | Preserve shortage reference if generated by MRP |
| Save Draft | Save PR |
| Submit PR | Send for approval |
| Approve | Approve if role permits |
| Reject | Require reason |
| Return for Revision | Return to requester with comment |
| Convert to PO | Available only for approved PR |
| Cancel PR | Allowed only before conversion/where state permits; require reason |
| View MRP source | Navigate to originating shortage/run |

## 6.6 Purchase Orders (PO)

```mermaid
flowchart TD
    A[Approved PR] --> B[Create PO]
    B --> C[Select synthetic supplier]
    C --> D[Set order and expected delivery dates]
    D --> E[Populate PO lines from PR]
    E --> F[Validate quantities and supplier-part relation]
    F --> G{Valid?}
    G -->|No| H[Show validation error]
    H --> C
    G -->|Yes| I[Save PO Draft]
    I --> J[Submit PO Approval]
    J --> K{PO approval}
    K -->|Approve| L[PO Approved]
    K -->|Reject| M[PO Rejected / returned]
    K -->|Revise| N[Edit PO]
    N --> I
    L --> O[Send PO to Supplier Portal]
    O --> P[Await supplier response]
```

| Button | Action / condition |
|---|---|
| Create PO | Available from approved PR |
| Supplier | Select active synthetic supplier |
| Order date | Set document date |
| Expected delivery date | Set expected arrival |
| Add/Edit PO line | Configure part and quantity from PR |
| Save Draft | Save PO draft |
| Submit for Approval | Send to approval inbox |
| Approve PO | Approve PO |
| Reject PO | Require reason |
| Revise PO | Return to editable state/version |
| Send to Supplier | Available only after required approval |
| Cancel PO | Only under allowed state; reason and audit required |
| View PR | Open originating PR |
| View MRP shortage | Open upstream MRP record |
| View confirmation | Open supplier response |
| View receipt | Open receipt records |

**PRD rule:** PO must not be sent before required approval. Contract pricing, invoice, payment, and accounting are outside MVP scope.

## 6.7 Supplier Portal

**Route:** `/supplier/*`  
**Access:** Supplier Portal User only; records scoped to the logged-in synthetic supplier.

```mermaid
flowchart TD
    A[Supplier user login] --> B[Supplier Dashboard]
    B --> C[Assigned POs]
    B --> D[Assigned Corrective Actions]
    B --> E[Supplier Profile]

    C --> F[Open PO Detail]
    F --> G{PO action}
    G -->|Confirm full| H[Enter confirmed quantity and ETA]
    G -->|Confirm partial| I[Enter partial quantity and ETA]
    G -->|Report exception| J[Enter exception note]
    H --> K[Submit confirmation]
    I --> K
    J --> K
    K --> L[Validate against outstanding quantity]
    L --> M{Valid?}
    M -->|No| N[Show error]
    N --> F
    M -->|Yes| O[Save supplier confirmation]
    O --> P[Update inbound projection, not on-hand stock]
    P --> Q[Notify Procurement / Warehouse]

    D --> R[Open Corrective Action]
    R --> S[Prepare response]
    S --> T[Attach evidence / note]
    T --> U[Submit response]
    U --> V[Under Review]
    V --> W[Wait for reviewer result]

    E --> X[View / update allowed profile fields]
```

### Supplier Portal controls

| Page | Button/control | Action |
|---|---|---|
| Dashboard | View assigned POs | Open only this supplier's POs |
| Dashboard | View corrective actions | Open assigned actions |
| Dashboard | Profile | Open own profile |
| Assigned POs | Search/filter | Filter own records |
| PO Detail | Confirm full quantity | Enter full outstanding quantity and ETA |
| PO Detail | Confirm partial quantity | Enter partial quantity and ETA |
| PO Detail | Report exception | Enter exception note and submit |
| PO Detail | Submit confirmation | Validate and save response |
| PO Detail | Back to PO list | Return to assigned PO list |
| Corrective Action | Submit response | Submit notes/evidence |
| Corrective Action | Add evidence | Attach evidence where supported |
| Profile | Save changes | Save only permitted profile fields |
| Topbar | Sign out | Revoke supplier session |

**Critical stock rule:** supplier confirmation changes projected inbound/on-order information. It does not increase on-hand stock. Only Warehouse Staff's physical receipt transaction increases inventory.

## 6.8 Supplier Receipt Progress (read-only Procurement view)

**Purpose:** let Procurement Staff reconcile supplier confirmation with physical receipt progress without creating a second inventory transaction. The physical GRN is posted by Warehouse Staff in Module 4 under section 8.5.

```mermaid
flowchart TD
    A[PO sent / goods expected] --> B[Open Supplier Receipt Progress]
    B --> C[Select PO and PO line]
    C --> D[Read ordered, confirmed, received and outstanding quantities]
    D --> E[Open linked Warehouse GRN if a receipt exists]
    E --> F[Review receipt status and inventory movement reference]
    F --> G{Outstanding quantity remains?}
    G -->|Yes| H[Follow up ETA / exception with supplier]
    G -->|No| I[Show PO received status]
    H --> D
```

| Button / control | Action | Result |
|---|---|---|
| Open Receipt Progress | Open PO receipt summary | Display ordered, confirmed, received and outstanding quantities separately |
| Select PO / PO line | Filter receipt progress | Only permitted PO records are shown |
| View GRN | Navigate to the linked Warehouse GRN | Read receipt detail and posting status; no duplicate posting |
| View Ledger | Navigate to the stock movement created by Warehouse | Read-only movement reference |
| Refresh | Reload persisted receipt status | Does not create a receipt or stock movement |
| Follow Up | Record procurement note/exception | Actor, timestamp and note are audited |
| Export Progress | Export receipt reconciliation | Include PO/GRN references and data status |

**Module 2 integration output:** approved PO, supplier confirmation, confirmed ETA/quantity, linked Warehouse GRN reference, received/outstanding quantity and receipt status. The inventory movement is created only by the Warehouse GRN workflow in Module 4.

---

# 7. Module 3 — Production & Material Planning

**Base route:** `/app/production/*`  
**Primary role:** Production Planner  
**Inputs:** Demand Plan in `Released to Production` state after approval (Module 1), inventory and inbound material (Module 4/2).  
**Outputs:** PR draft for shortage (Module 2), material reservation/issue, production completion event and finished-goods receipt reference for Module 4. Warehouse posts the GRN that makes finished goods on-hand.

## 7.1 Module navigation

```mermaid
flowchart TD
    A[Production & MRP menu] --> B[Production Overview]
    A --> C[Factory Master]
    A --> D[Capacity Scenarios]
    A --> E[Production Plans]
    A --> F[BOM]
    A --> G[MRP Runs]
    A --> H[Material Shortages]
    A --> I[Production Orders]
    A --> J[Production Progress]

    B --> B1[Public production actual]
    B --> B2[Synthetic plan and order summary]

    C --> C1[Factory Detail]
    C1 --> C2[Factory reference and demo metadata]

    D --> D1[Create Scenario]
    D1 --> D2[Set capacity, shifts, downtime]
    D2 --> D3[Save / Compare Scenario]

    E --> E1[Create from demand released to production]
    E1 --> E2[Select factory / market mapping]
    E2 --> E3[Select capacity scenario]
    E3 --> E4[Build rolling 3-month plan]
    E4 --> E5[Review and approve]
    E5 --> E6[Release / Freeze]

    E6 --> F
    F --> F1[Select BOM revision]
    F1 --> G
    G --> G1[Run BOM explosion and MRP]
    G1 --> G2{Material sufficient?}
    G2 -->|Yes| G3[Available]
    G2 -->|No| H
    G2 -->|Inbound expected| G4[On Order]
    H --> H1[Create PR Draft]
    H1 --> H2[Procurement workflow]

    G3 --> I
    G4 --> I
    I --> I1[Material and capacity check]
    I1 --> I2{Release allowed?}
    I2 -->|No| I3[Block / request override]
    I2 -->|Yes| I4[Release Production Order]
    I4 --> J
    J --> J1[Material issue]
    J1 --> J2[Progress events]
    J2 --> J3[Production completion event]
    J3 --> J4[Create finished-goods receipt reference for Warehouse GRN]
```

## 7.2 Production Overview

| Component / button | Action |
|---|---|
| Actual production KPI | Open public actual production detail |
| Production plan KPI | Open synthetic production plan list |
| Released orders KPI | Open production orders filtered to Released |
| Material shortage KPI | Open shortage list |
| Progress KPI | Open production progress |
| Period filter | Filter actual/plan data by compatible period |
| Region filter | Filter supported regional records |
| Provenance filter | Separate PUBLIC DATA from SIMULATED |
| View plan | Open production plan detail |
| View MRP | Open MRP runs |
| Refresh | Reload dashboard |

## 7.3 Factory Master

| Button | Action |
|---|---|
| Factory list row | Open factory detail |
| Create Factory Reference | Create demo/reference record if authorized |
| Edit | Update permitted master attributes |
| Activate/Deactivate | Change status; prevent new planning against inactive factory |
| View capacity scenarios | Open scenarios for factory |
| View plans | Open plans using factory |
| Save | Persist changes |
| Cancel | Discard unsaved changes |

**Boundary:** current actual factory capacity and shift calendar are not supplied by the public sources. Capacity used in planning is a synthetic scenario.

## 7.4 Capacity Scenarios

```mermaid
flowchart TD
    A[Capacity Scenarios list] --> B[Create Scenario]
    B --> C[Select factory / model / period]
    C --> D[Set available capacity]
    D --> E[Set shift assumptions]
    E --> F[Set planned downtime]
    F --> G[Add scenario notes]
    G --> H[Validate scenario]
    H --> I{Valid values?}
    I -->|No| J[Show validation]
    J --> D
    I -->|Yes| K[Save Scenario]
    K --> L[Compare scenarios]
    L --> M[Select scenario for Production Plan]
```

| Button | Action |
|---|---|
| Create Scenario | Start new synthetic capacity scenario |
| Factory selector | Choose factory reference |
| Model selector | Choose applicable demo model |
| Period selector | Choose planning period |
| Capacity input | Enter scenario capacity |
| Shift input | Enter shift assumption |
| Planned downtime | Enter planned downtime |
| Scenario notes | Record assumptions |
| Validate | Check required values and consistency |
| Save Scenario | Save scenario version |
| Compare | Compare capacity scenarios |
| Select for Plan | Attach scenario to production plan |
| Duplicate | Create a new scenario based on current values |
| Archive | Archive scenario if not used by active plan |

## 7.5 Production Plans

```mermaid
flowchart TD
    A[Production Plans] --> B[Create Plan]
    B --> C[Select Demand Plan released to production]
    C --> D[Select region / period]
    D --> E[Select factory / market mapping]
    E --> F[Select capacity scenario]
    F --> G[Build rolling 3-month plan]
    G --> H[Review plan quantity vs capacity]
    H --> I{Capacity feasible?}
    I -->|No| J[Revise scenario / quantities]
    J --> F
    I -->|Yes| K[Save Draft]
    K --> L[Submit for Review]
    L --> M{Approval decision}
    M -->|Approve| N[Approved Plan]
    M -->|Reject| O[Rejected with reason]
    M -->|Revise| P[New version]
    N --> Q[Release Plan]
    Q --> R[Create plan lines for MRP]
    R --> S{Current period frozen?}
    S -->|Yes| T[Block ordinary edit]
    S -->|No| U[Allow authorized adjustment]
    T --> V[Controlled adjustment request + reason]
    V --> W[Approval and audit]
    W --> U
```

| Button | Action / validation |
|---|---|
| Create Plan | Start plan |
| Select Demand Plan | Only demand plans that are Approved and explicitly Released to Production are eligible |
| Select Factory | Choose valid factory reference |
| Select Capacity Scenario | Choose active scenario |
| Generate Plan Lines | Create plan lines across rolling horizon |
| Recalculate | Recompute quantity/capacity comparison |
| Save Draft | Persist draft |
| Submit for Review | Send to approval inbox |
| Approve | Approve plan |
| Reject | Require reason |
| Revise | Create new version |
| Release Plan | Make plan eligible for MRP |
| Freeze Period | Freeze configured period |
| Request Adjustment | Request authorized change to frozen plan |
| View versions | Show plan version history |
| View demand source | Open upstream Demand Plan |
| View MRP runs | Open downstream MRP runs |

## 7.6 BOM management

| Button / field | Action |
|---|---|
| BOM list row | Open BOM detail |
| Create BOM | Create synthetic BOM header |
| Model/variant | Select demo vehicle model and variant |
| Revision | Enter revision identifier |
| Effective from/to | Set validity dates |
| Add component | Add demo part |
| Quantity per vehicle | Enter positive component quantity |
| Unit | Choose configured unit |
| Scrap/yield factor | Optional configured factor |
| Save Draft | Save BOM |
| Activate Revision | Activate valid revision; preserve prior revision |
| Duplicate Revision | Create next revision |
| Deactivate | Prevent use in new MRP runs where allowed |
| View usage | Show production plans/MRP runs using BOM |
| Export BOM | Export BOM lines and metadata |

**BOM rule:** every MRP run must preserve the BOM revision used so the result can be reproduced.

## 7.7 MRP Runs

```mermaid
flowchart TD
    A[MRP Runs list] --> B[Create MRP Run]
    B --> C[Select Released Production Plan]
    C --> D[Select BOM revision(s)]
    D --> E[Read inventory balances]
    E --> F[Read reservations]
    F --> G[Read confirmed inbound / eligible PO]
    G --> H[Read safety stock and lead-time policy]
    H --> I[Run BOM explosion]
    I --> J[Calculate gross requirement]
    J --> K[Calculate net requirement]
    K --> L{Material state}
    L -->|Available| M[Mark AVAILABLE]
    L -->|Confirmed inbound can cover| N[Mark ON_ORDER]
    L -->|Insufficient| O[Mark SHORTAGE]
    M --> P[Save immutable MRP run]
    N --> P
    O --> P
    P --> Q[MRP Detail]
    Q --> R{User action}
    R -->|Create PR Draft| S[Create PR linked to shortage]
    R -->|Review requirements| T[Material Requirements table]
    R -->|Export| U[Export MRP result]
    R -->|Rerun| V[Create a new MRP run]
```

### MRP detail and button controls

| Button / control | Action |
|---|---|
| Create MRP Run | Open run configuration |
| Select Production Plan | Select released plan |
| Select BOM revision | Choose applicable version |
| Run MRP | Execute calculation |
| View Gross Requirement | Show total material need |
| View Available Stock | Show stock considered by calculation |
| View Reserved | Show reserved quantity |
| View Confirmed Inbound | Show eligible confirmed PO quantities |
| View Safety Stock | Show active policy |
| View Net Requirement | Show calculated remaining need |
| Filter AVAILABLE | Show sufficient material |
| Filter ON_ORDER | Show inbound material |
| Filter SHORTAGE | Show shortage items |
| Create PR Draft | Create PR lines linked to shortage/MRP |
| View PR | Open linked PR |
| Rerun | Create new immutable run using current inputs |
| Export | Export MRP result and calculation metadata |
| View lineage | Open plan/BOM/inventory/policy references |

**MRP rules**
- `AVAILABLE`, `SHORTAGE`, and `ON_ORDER` are distinct states.
- Only confirmed inbound that satisfies configured eligibility rules can be considered.
- Unconfirmed PO is not automatically certain supply.
- Rerun creates a new immutable run; it does not overwrite the old result.

## 7.8 Material Shortages

| Button | Action |
|---|---|
| Shortage row | Open shortage detail |
| Filter by part | Narrow shortage list |
| Filter by need-by date | Prioritize due requirements |
| Filter by production plan | Group shortage by plan |
| View MRP source | Open originating MRP run |
| Create PR Draft | Start procurement request using selected shortage |
| Create PR for selected | Create PR lines for selected eligible shortage items |
| Mark reviewed | Record planner review if supported |
| Export | Export shortage list |

## 7.9 Production Orders and Production Progress

```mermaid
flowchart TD
    A[Production Order Draft] --> B[Select released production plan line]
    B --> C[Check BOM and MRP result]
    C --> D[Check available material]
    D --> E[Check capacity scenario]
    E --> F{All release rules satisfied?}
    F -->|No| G[Block release]
    G --> H{Authorized override requested?}
    H -->|No| I[Return to planning / procurement]
    H -->|Yes| J[Enter override reason]
    J --> K[Approval + audit]
    K --> L{Override approved?}
    L -->|No| G
    L -->|Yes| M[Release Production Order]
    F -->|Yes| M
    M --> N[Status Released]
    N --> O[Start Production]
    O --> P[Status In Progress]
    P --> Q[Record progress event]
    Q --> R{Production complete?}
    R -->|No| Q
    R -->|Yes| S[Complete Production Order]
    S --> T[Production completion event]
    T --> U[Create finished-goods receipt reference for Warehouse]
    U --> V[Warehouse Staff posts GRN in Module 4]
    V --> W[Finished-goods inventory balance updated]
```

| Button | Action / validation |
|---|---|
| Create Production Order | Create from eligible released plan line |
| View MRP | Inspect material availability |
| Check Capacity | Inspect selected scenario |
| Release | Only if material and capacity rules pass |
| Request Override | Require reason and authorization |
| Approve Override | Authorized approver records decision |
| Start Production | Change Released → In Progress |
| Add Progress Event | Record timestamp, progress, quantity, note, actor |
| Put On Hold | Change to On Hold with reason |
| Resume | Return from On Hold where allowed |
| Record Material Issue | Create goods issue for material consumption |
| Complete | Record production completion and create a linked finished-goods receipt reference for Warehouse |
| View Receipt Progress | Open the linked Warehouse GRN; do not post stock from Production |
| View Stock | Open resulting finished goods balance after Warehouse posting |
| View Activity | Show production event history |

**Module 3 integration output:** production plan, MRP run, material requirements, shortage/PR references, production order, material issue, production completion event and linked finished-goods receipt reference for Module 4. Warehouse posts the physical inventory receipt.

---

# 8. Module 4 — Inventory & Warehouse Control

**Base route:** `/app/inventory/*`  
**Primary role:** Warehouse Staff  
**Inputs:** supplier receipts (Module 2), production issues/completions (Module 3), shipment dispatch/POD (Module 5).  
**Outputs:** stock availability to MRP, reservation/allocation, stock policy alerts, transfer and stock swap.

## 8.1 Module navigation

```mermaid
flowchart TD
    A[Inventory & Warehouse menu] --> B[Inventory Overview]
    A --> C[Warehouse Master]
    A --> D[Stock Balances]
    A --> E[Stock Ledger]
    A --> F[Goods Receipts]
    A --> G[Goods Issues]
    A --> H[Transfers]
    A --> I[Stock Policies]
    A --> J[Alerts]
    A --> K[Dealer Stock Swap]

    F --> F1[Supplier receipt / production completion]
    F1 --> F2[Validate source and quantity]
    F2 --> F3[Post receipt]
    F3 --> D
    G --> G1[Select production consumption / dispatch]
    G1 --> G2[Validate available stock]
    G2 --> G3[Post issue]
    G3 --> D

    H --> H1[Create transfer]
    H1 --> H2[Request approval]
    H2 --> H3[Dispatch to in-transit]
    H3 --> H4[Receive at destination]
    H4 --> D

    I --> I1[Configure safety stock / ROP / lead time]
    I1 --> J
    J --> J1[Open alert]
    J1 --> J2[Review / acknowledge]
    J2 --> J3[Create replenishment or transfer action]

    K --> K1[Generate recommendation]
    K1 --> K2[Review source and destination stock]
    K2 --> K3[Approve swap]
    K3 --> H
```

## 8.2 Inventory Overview

| Control | Action |
|---|---|
| Raw Materials tab | Show raw material stock metrics |
| Finished Goods tab | Show finished goods stock metrics |
| Available KPI | Open stock balance filtered to available |
| Reserved KPI | Open reservations |
| On-order KPI | Open eligible inbound PO projection |
| In-transit KPI | Open transfers/shipments in transit |
| Low-stock alert | Open alert list |
| Safety-stock breach | Open affected item/policy |
| Stock movement chart | Open ledger filtered by period/type |
| Warehouse filter | Filter stock by warehouse |
| Item filter | Filter by part/model |
| Refresh | Reload balances |

## 8.3 Warehouse Master

| Button | Action |
|---|---|
| Create Warehouse | Create demo warehouse |
| Edit Warehouse | Update allowed fields |
| Set warehouse type | Configure type |
| Set location/area | Configure simulated location/area |
| Activate/Deactivate | Change warehouse status |
| View balances | Open stock balances for warehouse |
| View ledger | Open warehouse ledger |
| Save | Persist changes |
| Cancel | Discard unsaved changes |

## 8.4 Stock Balances and Stock Ledger

```mermaid
flowchart TD
    A[Stock Balances] --> B[Select warehouse]
    B --> C[Select item / stock status]
    C --> D[View on-hand, reserved, blocked, quarantined]
    D --> E[Calculate available]
    E --> F{Click item row?}
    F -->|Yes| G[Open Stock Detail]
    G --> H[Stock Ledger]
    H --> I[Filter movements]
    I --> J[Open movement reference]
    J --> K[Open source receipt / issue / transfer / adjustment]
    F -->|No| L[Remain in balances]
```

| Button | Action |
|---|---|
| Search item | Search stock item |
| Warehouse filter | Filter warehouse |
| Stock status filter | Filter stock state |
| Refresh | Reload balances |
| Item row | Open item stock detail |
| View Ledger | Open immutable ledger |
| Movement row | Open transaction source |
| Filter movement type | Filter receipt, issue, transfer, adjustment, reservation, dispatch, completion |
| Filter date range | Filter ledger period |
| Export | Export authorized stock/ledger data |
| View lineage | Open origin/transaction reference |

**Stock integrity:** stock balance is derived from opening balance and stock movements. Users must not directly edit a balance cell or historical ledger row.

## 8.5 Goods Receipt (GRN)

Sources:
- Supplier Receipt (Module 2).
- Production Completion (Module 3).

```mermaid
flowchart TD
    A[Goods Receipts list] --> B[New Receipt]
    B --> C{Receipt source}
    C -->|Supplier PO| D[Select PO receipt reference]
    C -->|Production completion| E[Select production completion]
    D --> F[Select item and outstanding quantity]
    E --> F
    F --> G[Enter physically received quantity]
    G --> H[Validate source, quantity, destination]
    H --> I{Valid?}
    I -->|No| J[Show validation error]
    J --> G
    I -->|Yes| K[Review receipt]
    K --> L[Confirm Receipt]
    L --> M[Create receipt record + stock movement]
    M --> N[Update balance atomically]
    N --> O[Update source document status]
    O --> P[Show receipt confirmation]
```

| Button | Action |
|---|---|
| New Receipt | Start receipt |
| Select Source | Choose supplier receipt or production completion |
| Select Item | Choose eligible source line |
| Enter Quantity | Validate positive and not above outstanding quantity |
| Select Warehouse | Choose active destination |
| Add Note | Optional receiving note |
| Review | Display summary before posting |
| Confirm Receipt | Post transaction and stock movement atomically |
| Cancel | Discard draft |
| View Ledger | Open movement created |
| View Source | Open PO/production order |
| Export Receipt | Export receipt document |

## 8.6 Goods Issue

Sources:
- Production consumption.
- Dispatch/fulfillment where the inventory model requires issue.

```mermaid
flowchart TD
    A[Goods Issues list] --> B[New Issue]
    B --> C{Issue purpose}
    C -->|Production consumption| D[Select Production Order]
    C -->|Dispatch| E[Select Approved Shipment / Allocation]
    D --> F[Select item and warehouse]
    E --> F
    F --> G[Enter issue quantity]
    G --> H[Check available stock]
    H --> I{Available >= issue quantity?}
    I -->|No| J[Block / show shortage]
    J --> G
    I -->|Yes| K[Review issue]
    K --> L[Confirm Issue]
    L --> M[Create goods issue and ledger movement]
    M --> N[Update balance]
    N --> O[Update production/shipment reference]
```

| Button | Action |
|---|---|
| New Issue | Start issue transaction |
| Select Purpose | Production consumption / dispatch |
| Select Source | Select production order or shipment |
| Select Warehouse | Select source warehouse |
| Select Item | Select eligible item |
| Quantity | Positive quantity; cannot exceed available |
| Check Availability | Refresh stock validation |
| Review | Display transaction summary |
| Confirm Issue | Post issue and movement |
| Cancel | Discard draft |
| View Ledger | Open resulting movement |

## 8.7 Stock Transfers

```mermaid
flowchart TD
    A[Transfers list] --> B[Create Transfer]
    B --> C[Select origin warehouse/dealer]
    C --> D[Select destination warehouse/dealer]
    D --> E[Select item and quantity]
    E --> F[Check source available stock]
    F --> G{Sufficient?}
    G -->|No| H[Block / revise quantity]
    H --> E
    G -->|Yes| I[Save Draft]
    I --> J[Request Transfer Approval]
    J --> K{Approved?}
    K -->|No| L[Rejected / revise]
    K -->|Yes| M[Approved]
    M --> N[Dispatch Transfer]
    N --> O[Status In Transit]
    O --> P[Destination receives quantity]
    P --> Q{Received quantity valid?}
    Q -->|No| R[Record discrepancy / exception]
    Q -->|Yes| S[Post destination receipt]
    S --> T[Status Received]
    T --> U[Update source and destination balances]
```

| Button | Action |
|---|---|
| Create Transfer | Start transfer |
| Origin | Select source location |
| Destination | Select target location |
| Item | Select transferable item |
| Quantity | Positive; cannot exceed source available |
| Save Draft | Save request |
| Submit for Approval | Request approval |
| Approve | Approve transfer |
| Reject | Require reason |
| Dispatch | Move quantity to in-transit according to inventory model |
| Receive | Record destination received quantity |
| Report Discrepancy | Record received mismatch and reason |
| Cancel | Only where state permits |
| View Ledger | Open source/destination movements |
| View Timeline | Show transfer status events |

**Transfer states:** Draft → Requested → Approved → In Transit → Received / Cancelled.

## 8.8 Stock Policies and Alerts

| Button / field | Action |
|---|---|
| Create Policy | Create stock policy |
| Select part/item | Select item |
| Select market/warehouse | Define scope |
| Safety stock | Set policy value |
| Reorder point | Set policy value |
| Lead time | Set configurable scenario/reference value |
| Minimum lot | Set minimum lot if applicable |
| Days of supply parameters | Set demand-rate period |
| Save Policy | Save version |
| Activate Policy | Make policy active |
| Deactivate Policy | Stop applying policy to new calculations |
| Recalculate Alerts | Evaluate stock against active policy |
| Open Alert | View item and policy context |
| Acknowledge | Record user review; does not alter stock |
| Create PR | Open procurement replenishment flow if authorized |
| Create Transfer | Open transfer flow |
| Export | Export alert/policy data |

**Rules:** alerts do not automatically change stock or create a PO. Days of Supply and ROP must show demand-rate period, source, lead-time assumptions, and provenance.

## 8.9 Dealer Stock Swap

```mermaid
flowchart TD
    A[Dealer Stock Swap] --> B[Generate recommendation]
    B --> C[Read dealer demand]
    C --> D[Read origin and destination stock]
    D --> E[Evaluate quantity and stock coverage]
    E --> F[Show recommendation with reason]
    F --> G{User accepts recommendation?}
    G -->|No| H[Dismiss / adjust filters]
    G -->|Yes| I[Open transfer draft]
    I --> J[Confirm origin, destination, item, quantity]
    J --> K[Submit for approval]
    K --> L{Approved?}
    L -->|No| M[Reject / revise]
    L -->|Yes| N[Create stock transfer]
    N --> O[Dispatch and receive transfer]
    O --> P[Update dealer stock and coverage]
```

| Button | Action |
|---|---|
| Generate Recommendation | Calculate candidate stock swaps |
| Refresh Recommendation | Recalculate from current stock/demand |
| Recommendation row | Open recommendation detail |
| View factors | Show stock availability, demand, and days-of-supply impact |
| Accept Recommendation | Prefill transfer draft; no automatic transfer |
| Adjust Quantity | Edit proposed transfer quantity |
| Create Transfer | Create transfer request |
| Submit for Approval | Request authorization |
| Dismiss | Close recommendation without stock change |
| View Transfer | Open transfer workflow |

**Module 4 integration output:** stock balances, reservations, stock movements, receipt/issue records, transfer status, policy alerts, stock availability for MRP and allocation.

---

# 9. Module 5 — Logistics & Fulfillment

**Base route:** `/app/logistics/*`  
**Primary role:** Logistics Staff  
**Inputs:** approved demand/order and available finished goods from Module 4.  
**Outputs:** shipment, event tracking, POD, dealer inventory feedback, fulfillment KPIs.

## 9.1 Module navigation

```mermaid
flowchart TD
    A[Logistics & Fulfillment menu] --> B[Fulfillment Overview]
    A --> C[Allocation]
    A --> D[Shipment Plans]
    A --> E[Route Scenarios]
    A --> F[Tracking Timeline]
    A --> G[Proof of Delivery]

    C --> C1[Eligible demand/order]
    C1 --> C2[Check finished goods availability]
    C2 --> C3{Full quantity available?}
    C3 -->|Yes| C4[Full allocation]
    C3 -->|No| C5{Partial allocation allowed?}
    C5 -->|No| C6[Wait / shortage queue]
    C5 -->|Yes| C7[Partial allocation]
    C4 --> C8[Reserve finished goods]
    C7 --> C8
    C8 --> D

    D --> D1[Create Shipment Plan]
    D1 --> D2[Select route/mode scenario]
    D2 --> D3[Validate allocation and reservation]
    D3 --> D4[Ready for Dispatch]
    D4 --> D5[Dispatch]
    D5 --> E1[In Transit]
    E1 --> F
    F --> F1[Add tracking events]
    F1 --> F2{Delivery exception?}
    F2 -->|Yes| F3[Exception workflow]
    F2 -->|No| F4[Continue tracking]
    F3 --> F4
    F4 --> G
    G --> G1[Capture accepted/rejected quantity]
    G1 --> G2[Confirm POD]
    G2 --> G3[Update delivered quantity]
    G3 --> G4[Update dealer inventory if managed]
    G4 --> G5[Close shipment / partial fulfillment]
```

## 9.2 Fulfillment Overview

| Control | Action |
|---|---|
| Available finished goods KPI | Open stock balance for finished goods |
| Allocation pending KPI | Open allocation queue |
| Shipment planned KPI | Open planned shipments |
| In-transit KPI | Open active shipments |
| Delivered KPI | Open delivered shipments |
| Exception KPI | Open shipment exceptions |
| On-time delivery KPI | Open eligible shipment detail/report |
| Period filter | Filter fulfillment period |
| Region/destination filter | Filter distribution context |
| Transport mode filter | Filter road/rail/sea or configured combination |
| View shipment | Open shipment detail |
| Refresh | Reload KPI and list |

## 9.3 Allocation

```mermaid
flowchart TD
    A[Allocation queue] --> B[Select eligible demand/order]
    B --> C[Read finished goods availability]
    C --> D[Select source warehouse/factory]
    D --> E[Enter allocation quantity]
    E --> F[Validate available stock and demand outstanding]
    F --> G{Can allocate full quantity?}
    G -->|Yes| H[Full allocation]
    G -->|No| I{Partial allocation policy allows?}
    I -->|No| J[Reject allocation / keep pending]
    I -->|Yes| K[Partial allocation]
    H --> L[Review allocation]
    K --> L
    L --> M[Submit for approval if required]
    M --> N{Approved?}
    N -->|No| O[Return / revise]
    N -->|Yes| P[Create reservation]
    P --> Q[Allocation Approved]
    Q --> R[Eligible for Shipment Plan]
```

| Button / field | Action |
|---|---|
| Create Allocation | Start allocation |
| Select demand/order | Select eligible approved order/demand |
| Select source | Choose warehouse/factory demo |
| Enter quantity | Must be positive and within available/demand outstanding |
| Check Availability | Recalculate available finished goods |
| Partial Allocation | Use only if policy allows |
| Review | Display item, quantity, source, destination |
| Save Draft | Save draft |
| Submit for Approval | Submit if workflow requires |
| Approve | Approve allocation |
| Reject | Require reason |
| Reserve | Reserve allocated finished goods |
| Create Shipment | Available only from approved allocation/reservation |
| Cancel | Only before dispatch and where allowed |
| View stock | Open source stock balance |

**Allocation rule:** allocation cannot exceed available finished goods. Partial allocation is supported only when policy allows. Reservation is created before shipment.

## 9.4 Shipment Planning

```mermaid
flowchart TD
    A[Shipment Plans] --> B[Create Shipment]
    B --> C[Select approved allocation]
    C --> D[Select allocated lines]
    D --> E[Set origin and destination]
    E --> F[Select demo carrier]
    F --> G[Select transport mode]
    G --> H[Select route scenario]
    H --> I[Set planned dispatch and promised delivery]
    I --> J[Validate quantity against allocation]
    J --> K{Valid?}
    K -->|No| L[Show validation error]
    L --> C
    K -->|Yes| M[Save Shipment Draft]
    M --> N[Submit / approve if required]
    N --> O[Ready for Dispatch]
    O --> P[Dispatch Shipment]
    P --> Q[Update inventory to in-transit / dispatch movement]
    Q --> R[Shipment In Transit]
    R --> S[Open Tracking Timeline]
```

| Button / field | Action |
|---|---|
| Create Shipment | Start shipment from approved allocation |
| Select Allocation | Choose approved allocation |
| Select Allocation Lines | Select lines and quantities |
| Origin | Choose configured origin |
| Destination | Choose demo destination |
| Carrier | Select synthetic carrier |
| Transport Mode | Road / Rail / Sea / configured multimodal option |
| Route Scenario | Select saved demo route |
| Planned Dispatch | Set dispatch date/time |
| Promised Delivery | Set promised delivery date/time |
| Validate | Ensure shipment quantity does not exceed allocation |
| Save Draft | Persist draft |
| Submit for Approval | Submit if configured |
| Approve | Approve shipment if required |
| Ready for Dispatch | Mark operational readiness |
| Dispatch | Create dispatch event and inventory movement |
| Cancel | Only before dispatch and where allowed |
| View Allocation | Open source allocation |
| View Tracking | Open shipment timeline |

**MVP boundary:** route distance and route selection are demo scenarios; MVP does not provide live traffic or commercial real-time route optimization.

## 9.5 Route Scenarios

| Button | Action |
|---|---|
| Create Route Scenario | Create synthetic route |
| Set Origin | Select origin |
| Set Destination | Select destination |
| Add Route Leg | Add road/rail/sea leg if supported |
| Set Distance | Enter scenario distance |
| Set Mode | Select transport mode |
| Add Scenario Note | Record assumptions |
| Save | Save scenario |
| Compare Scenarios | Compare configured alternatives |
| Select for Shipment | Attach scenario to shipment |
| Duplicate | Create alternate scenario |
| Archive | Archive unused scenario |

## 9.6 Tracking Timeline

Supported event examples:
- `PICKED_UP`
- `DEPARTED`
- `IN_TRANSIT`
- `ARRIVED_AT_HUB`
- `OUT_FOR_DELIVERY`
- `DELIVERED`
- `EXCEPTION`

```mermaid
flowchart TD
    A[Shipment In Transit] --> B[Open Tracking Timeline]
    B --> C[Add Tracking Event]
    C --> D[Select event type]
    D --> E[Enter timestamp]
    E --> F[Enter demo location label]
    F --> G[Enter actor/source and note]
    G --> H[Validate state transition]
    H --> I{Transition valid?}
    I -->|No| J[Show invalid transition error]
    J --> D
    I -->|Yes| K[Save event]
    K --> L[Append immutable event]
    L --> M[Update shipment current status]
    M --> N{Event = EXCEPTION?}
    N -->|Yes| O[Open exception follow-up]
    N -->|No| P[Continue tracking]
    O --> P
    P --> Q{Delivery reached?}
    Q -->|Yes| R[Open POD]
    Q -->|No| B
```

| Button | Action |
|---|---|
| Add Event | Open event form |
| Event Type | Select valid next event |
| Timestamp | Enter event time |
| Location label | Enter simulated location |
| Actor/source | Identify who/source recorded event |
| Note | Add optional event note |
| Save Event | Validate transition and append event |
| Report Exception | Record exception state/note |
| Resolve Exception | Record resolution where workflow supports it |
| View Event | Open event details |
| View Shipment | Return to shipment detail |
| Open POD | Start delivery confirmation when appropriate |

**Boundary:** tracking is event-based and simulated, not live GPS/telematics.

## 9.7 Proof of Delivery (POD)

```mermaid
flowchart TD
    A[Shipment arrives at destination] --> B[Open POD form]
    B --> C[Enter receiver demo name/role]
    C --> D[Enter delivery timestamp]
    D --> E[Enter accepted quantity]
    E --> F[Enter rejected quantity if any]
    F --> G[Attach evidence if enabled]
    G --> H[Validate against shipped outstanding quantity]
    H --> I{Valid?}
    I -->|No| J[Show validation error]
    J --> C
    I -->|Yes| K[Review POD]
    K --> L[Confirm Delivery]
    L --> M[Create POD record]
    M --> N[Update delivered quantity]
    N --> O[Update shipment status]
    O --> P[Update dealer demo inventory if configured]
    P --> Q[Update fulfillment KPI]
    Q --> R{All shipment quantity delivered/closed?}
    R -->|Yes| S[Shipment Delivered / Closed]
    R -->|No| T[Partial delivery / exception follow-up]
```

| Button / field | Action |
|---|---|
| Create POD | Open POD form for shipment |
| Receiver | Enter demo receiver name/role |
| Delivered timestamp | Required timestamp |
| Accepted quantity | Enter quantity accepted |
| Rejected quantity | Enter quantity rejected if any |
| Attachment | Add demo evidence if enabled |
| Validate POD | Check quantity and shipment outstanding |
| Confirm Delivery | Save POD and update shipment |
| Report discrepancy | Record rejection/shortage note |
| View shipment | Open shipment detail |
| View dealer inventory | Open dealer stock if managed |
| Export POD | Export proof-of-delivery record |

### Logistics KPI controls

| KPI | Interaction |
|---|---|
| On-time delivery | Click to view delivered shipments with both delivered_at and promised_at |
| Shipment lead time | Click to view dispatched_at and delivered_at records |
| Allocation fulfillment | Click to view allocated vs fulfilled quantities |
| Route distance | Click to view selected route scenario |
| Transport mode mix | Click to filter shipments by mode |
| CO2e estimate | Show only if distance, mode, load/activity data, and emission factor are available; otherwise show `Not calculated` |

**Module 5 integration output:** allocation, reservation reference, shipment, route/mode scenario, tracking events, POD, delivered quantity, dealer inventory feedback (if configured), logistics KPI.

---

# 10. Cross-module end-to-end integration

## 10.1 Main demand-to-delivery workflow

```mermaid
flowchart TD
    A[Public Toyota Sales Actuals] --> B[Data import and validation]
    B --> C[Sales Overview / Regional Analysis]
    C --> D[Baseline Forecast Run]
    D --> E[Forecast Review and Approval]
    E --> F[Approved Forecast]
    G[Dealer Orders — Synthetic] --> H[Dealer Order Approval]
    H --> I[Approved Dealer Orders]
    F --> J[Demand Plan]
    I --> J
    J --> K[Demand Plan Review and Approval]
    K --> L{Demand Plan approved and released to production?}
    L -->|No| J
    L -->|Yes| M[Release Demand Plan]
    M --> N[Production Plan — rolling 3 months]
    N --> O[Capacity Scenario Check]
    O --> P[Approved / Released Production Plan]
    P --> Q[BOM Explosion]
    Q --> R[MRP Run]
    R --> S{Material sufficient?}
    S -->|No| T[Shortage → PR Draft]
    T --> U[PR Approval]
    U --> V[PO Creation and Approval]
    V --> W[Supplier Portal Confirmation]
    W --> X[Supplier confirmation updates projected inbound only]
    X --> X1[Warehouse posts physical GRN on arrival]
    X1 --> Y[Inventory Ledger and Balance Update]
    Y --> R
    S -->|On Order| Z[Check confirmed inbound and expected availability]
    Z --> R
    S -->|Yes| AA[Reserve Material]
    AA --> AB[Release Production Order]
    AB --> AC[Material Issue / Consumption]
    AC --> AD[Production Progress]
    AD --> AE[Production Completion Event]
    AE --> AF[Create Finished-Goods Receipt Reference]
    AF --> AG[Warehouse posts Finished-Goods GRN]
    AG --> AH[Finished-Goods Inventory Available]
    AH --> AI[Allocation to Dealer / Market]
    AI --> AJ[Reservation]
    AJ --> AK[Shipment Plan]
    AK --> AL[Dispatch]
    AL --> AM[Tracking Events]
    AM --> AN[Proof of Delivery]
    AN --> AO[Dealer Inventory / Delivery Result]
    AO --> AP[Update Fulfillment and Cross-module KPIs]
    AP --> AQ[Control Tower / Reports / Traceability]
```

## 10.2 Data handoff map

```mermaid
flowchart LR
    M1["01 Demand & Sales"] -->|"Demand Plan released to production + approved dealer orders"| M3["03 Production & MRP"]
    M3 -->|"BOM requirements + shortage + MRP run"| M2["02 Supplier & Procurement"]
    M2 -->|"Approved PO + supplier confirmation / projected inbound"| M4["04 Inventory & Warehouse"]
    M4 -->|"Available stock + reservation + stock policy"| M3
    M3 -->|"Material issue + production completion receipt reference"| M4
    M4 -->|"Available finished goods"| M5["05 Logistics & Fulfillment"]
    M5 -->|"Dispatch + POD + dealer receipt feedback"| M4
    M5 -->|"Fulfillment status"| M1
    M4 -->|"Stock coverage / availability"| M1
    M1 -->|"Demand context"| M5
```

## 10.3 Cross-module event matrix

| Trigger event | Origin module | Downstream effect | Record / status to update |
|---|---|---|---|
| Demand Plan Released | Demand | Production can create plan | Demand Plan = Approved, then explicit `Released to Production` action completed |
| Demand Plan Released | Demand | Production plan input created | Release event + linked plan |
| Production Plan Released | Production | MRP can run | Production Plan = Released |
| MRP Shortage generated | Production | PR draft can be created | Material Requirement + PR reference |
| PR Approved | Procurement | PO can be created | PR = Approved |
| PO Approved/Sent | Procurement | Supplier Portal receives PO | PO = Sent |
| Supplier confirms PO | Supplier Portal | Inbound projection updates | Confirmation + `ON_ORDER` projection |
| Supplier physical receipt | Warehouse Staff | Inventory increases | GRN + stock movement + PO received qty |
| Material available | Inventory | MRP can be rerun / production can release | Inventory balance |
| Production Order Released | Production | Warehouse can issue material | Production Order = Released |
| Material Issue posted | Inventory | Raw material stock decreases | Goods Issue + ledger movement |
| Production completed | Production | Warehouse receipt reference created | Completion event + receipt reference |
| Finished Goods Receipt posted | Warehouse / Inventory | Allocation can use stock | Finished goods GRN + balance |
| Allocation approved | Logistics | Stock reservation created | Allocation + reservation |
| Shipment dispatched | Logistics | Inventory moves to in-transit/deducted per chosen model | Shipment + dispatch movement |
| Tracking event recorded | Logistics | Shipment status/timeline changes | Tracking Event |
| POD confirmed | Logistics | Shipment closes / dealer stock updates | POD + delivered quantity |
| Delivery completed | Logistics | Demand/fulfillment/report KPI refresh | Fulfillment status + KPI source records |

## 10.4 Important decision gates

1. Only a Demand Plan that is **Approved** and then explicitly **Released to Production** can be sent to Module 3; approval alone is insufficient.
2. Only **Released Production Plan** can be used for the production/MRP workflow.
3. MRP run is immutable; rerun creates a new run.
4. Shortage creates a PR draft linked to MRP and material requirement.
5. PO must pass required approval before being sent to supplier.
6. Supplier confirmation is projected inbound, not on-hand inventory.
7. Goods receipt is the action that increases on-hand stock.
8. Production order release requires material and capacity checks, unless an authorized, audited override is approved.
9. Allocation cannot exceed available finished goods; partial allocation depends on policy.
10. Shipment can include only allocated/reserved items.
11. Dispatch changes stock according to the selected consistent inventory model.
12. Delivered status requires valid POD or an explicitly configured exception rule.
13. Inventory balances are changed through transactions, never direct manual editing.
14. Historical ledger/events are append-only; corrections use reversal/adjustment.

---

# 11. Approvals, notifications, audit, and traceability

## 11.1 Central Approval Inbox

**Route:** `/app/approvals`

```mermaid
flowchart TD
    A[Approval Inbox] --> B[Load approvals for current role/scope]
    B --> C[Filter Pending / Approved / Rejected / History]
    C --> D[Open approval item]
    D --> E[Read entity and supporting context]
    E --> F[Read related records and lineage]
    F --> G{Decision}
    G -->|Approve| H[Enter optional/required comment]
    G -->|Reject| I[Enter mandatory reason]
    G -->|Request Revision| J[Enter revision notes]
    H --> K[Confirm decision]
    I --> K
    J --> K
    K --> L[Persist approval action]
    L --> M[Update entity state]
    M --> N[Write workflow event and audit log]
    N --> O[Notify requester / next role]
    O --> P[Refresh approval inbox]
```

| Button | Action |
|---|---|
| Pending tab | Show approvals awaiting current user |
| History tab | Show prior approval decisions |
| Filter | Filter entity type/status/date |
| Open item | Open approval detail |
| View source entity | Open underlying forecast/plan/PR/PO/transfer/shipment |
| View related records | Open linked upstream/downstream entities |
| View lineage | Open source/transaction lineage |
| Approve | Save approval decision |
| Reject | Require reason |
| Request Revision | Return entity with revision notes |
| Confirm Decision | Commit decision |
| Cancel | Leave without decision |
| Export History | Export authorized approval history |

## 11.2 Notifications

```mermaid
flowchart TD
    A[Domain event occurs] --> B[Notification rule evaluates event]
    B --> C{Recipient role/scope exists?}
    C -->|No| D[No recipient / log rule result]
    C -->|Yes| E[Create in-app notification]
    E --> F[Notification bell unread count]
    F --> G[User opens notification]
    G --> H[Open linked entity if authorized]
    G --> I[Mark as read]
    I --> J[Update read state]
```

Notification examples:
- Forecast/demand plan awaiting review.
- Demand plan approved/rejected.
- MRP shortage created.
- PR/PO awaiting approval.
- Supplier confirmation received.
- PO overdue/partially received.
- Low stock/safety stock breach.
- Transfer awaiting approval/receipt.
- Production order blocked/ready.
- Shipment dispatched/exception/delivered.
- Corrective action due or evidence submitted.

## 11.3 Audit log

**Route:** `/app/admin/audit-logs` and scoped read views.

Every sensitive action should record:
- Actor.
- Timestamp.
- Action.
- Entity type and entity ID.
- Before/after values where applicable.
- Request/reference ID.
- Reason/comment where required.
- Correlation ID/workflow event reference.

```mermaid
flowchart TD
    A[User performs sensitive action] --> B[Backend authorization check]
    B --> C{Authorized?}
    C -->|No| D[Reject request / 403]
    C -->|Yes| E[Validate business rules]
    E --> F{Valid?}
    F -->|No| G[Return validation/conflict error]
    F -->|Yes| H[Commit business transaction]
    H --> I[Write audit log and workflow event]
    I --> J[Emit notification if configured]
    J --> K[Return success response]
```

## 11.4 End-to-end traceability

```mermaid
flowchart LR
    A[Dealer Order / Forecast] --> B[Demand Plan]
    B --> C[Production Plan]
    C --> D[MRP Run]
    D --> E[Material Requirement]
    E --> F[PR]
    F --> G[PO]
    G --> H[Supplier Confirmation]
    H --> I[Supplier Receipt]
    I --> J[Inventory Movement]
    J --> K[Production Order]
    K --> L[Goods Issue]
    L --> M[Production Completion]
    M --> N[Finished Goods Receipt]
    N --> O[Allocation]
    O --> P[Shipment]
    P --> Q[Tracking Events]
    Q --> R[POD]
```

From any detail page, provide contextual links to:
- **Upstream:** source entity that caused this record.
- **Downstream:** records created from this entity.
- **Activity:** chronological status changes.
- **Data Lineage:** source file/sheet/page or synthetic transaction metadata.

---

# 12. Reports and analytics

**Route:** `/app/reports/*`

## 12.1 Reports navigation

```mermaid
flowchart TD
    A[Reports] --> B[Demand Reports]
    A --> C[Procurement Reports]
    A --> D[Production Reports]
    A --> E[Inventory Reports]
    A --> F[Logistics Reports]
    A --> G[Cross-module Traceability]
    A --> H[Industry Benchmark — OICA]

    B --> B1[Sales trend / regional comparison / forecast accuracy]
    C --> C1[Supplier aggregate / assessment / corrective actions / PO]
    D --> D1[Production actual / plan / plan-vs-actual / MRP shortage]
    E --> E1[Stock balance / movements / DoS / alerts]
    F --> F1[Allocation / shipment / delivery / route and mode]
    G --> G1[Demand-to-delivery chain]
    H --> H1[Country/region production benchmark]
```

### Shared report controls

| Button / control | Action |
|---|---|
| Report category | Open selected report |
| Period filter | Select period |
| Region/country filter | Select geographic scope |
| Data status filter | Separate public, reference, synthetic, industry |
| Metric filter | Select supported metric |
| Apply filters | Refresh report |
| Reset | Clear filters |
| Drill down | Open supporting record/fact |
| View lineage | Trace report metric to source |
| Export CSV/XLSX/PDF | Export authorized report if format is implemented |
| Refresh | Reload report |
| Save view | Optional convenience only if included in implementation |

### Report data restrictions

- OICA benchmark is a separate industry context; it must not enter Toyota actual KPI calculations.
- Supplier aggregate statistics must not be interpreted as individual supplier performance.
- On-time delivery and shipment lead time require complete relevant timestamps.
- CO2e estimate must show `Not calculated` when required activity data or emission factor is unavailable.
- Plan-vs-actual comparisons require compatible metric, period, region, and grain.

---

# 13. Data & Sources, import, lineage, and parameter catalog

**Route:** `/app/data/*`  
**Primary role:** System Administrator; limited read access for other roles.

## 13.1 Data management navigation

```mermaid
flowchart TD
    A[Data & Sources] --> B[Source Catalog]
    A --> C[Import Center]
    A --> D[Data Quality]
    A --> E[Lineage Explorer]
    A --> F[Parameter Catalog]
    A --> G[Import Reconciliation]

    B --> B1[Source Detail]
    B1 --> B2[File / sheet / page metadata]

    C --> C1[Upload workbook]
    C1 --> C2[Create staging batch]
    C2 --> C3[Parse sheets]
    C3 --> C4[Normalize and map fields]
    C4 --> C5[Validate rows]
    C5 --> C6{Validation results acceptable?}
    C6 -->|No| D
    C6 -->|Yes| C7[Preview accepted rows]
    C7 --> C8[Publish import batch]
    C8 --> C9[Update actual fact tables and lineage]

    D --> D1[View rejected rows]
    D --> D2[View duplicates]
    D --> D3[View missing values / mapping issues]
    D --> D4[Download error report]

    E --> E1[Search KPI / record]
    E1 --> E2[Trace fact row]
    E2 --> E3[Trace source sheet/page]

    F --> F1[Historical case parameters]
    F --> F2[Stock policies / lead time / capacity / route assumptions]
```

## 13.2 Import Center button flow

| Button / control | Action / validation |
|---|---|
| Upload File | Select supported workbook |
| Choose Source Type | Toyota workbook / OICA / other configured source |
| Upload | Store file and create staging batch |
| View Batch | Open import detail |
| Parse Workbook | Read sheets and metadata |
| Map Columns | Map source columns to normalized fields |
| Validate | Check period, unit, duplicate, region mapping, missing values |
| Preview Accepted | View rows eligible for publish |
| View Rejected | View rows with errors |
| Download Error Report | Export row-level errors |
| Reconcile Snapshot | Compare June and September 2026 overlapping periods |
| Publish Batch | Publish accepted rows after validation and authorization |
| Cancel Batch | Cancel staging batch if not published |
| View Lineage | Open source/row metadata |
| Export Import Summary | Export batch summary |

**Import rules**
1. September 2026 workbook is the primary source.
2. June 2026 workbook is a reconciliation snapshot; overlapping rows must not be appended as duplicate master rows.
3. `Toyota (incl. Lexus)` is the intended company scope for the specified quantitative series.
4. Annual 2017–2023 and monthly 2024–2026 periods must retain their grain.
5. YoY rows are attributes, not vehicle-count records.
6. Missing/N/A is not automatically zero.
7. Sales, production, and exports are separate measures.
8. Region mapping version must be retained, especially around the January 2022 classification change.

## 13.3 Data Lineage Explorer

| Button | Action |
|---|---|
| Search | Search metric, fact, transaction, or entity |
| Open KPI | Inspect KPI definition |
| Trace to fact | Show supporting fact rows |
| Trace to source | Show workbook/source document |
| Open sheet/page | Show source sheet/page reference |
| Show import batch | Open batch metadata |
| Filter provenance | Filter data status |
| Export lineage | Export lineage metadata where permitted |

## 13.4 Parameter Catalog

Parameter types may include:
- Historical case reference: lead time, stock-days, planning practices, market-specific assumptions.
- Synthetic scenario: capacity, shifts, downtime, route distance, safety stock, reorder point, minimum lot.
- Industry benchmark metadata.

| Button | Action |
|---|---|
| Create Parameter | Create parameter record |
| Select category | Select parameter type |
| Enter value/unit | Enter value and unit |
| Set market/scope | Specify market, factory, part, or route scope |
| Set validity period | Specify observed/effective period |
| Add source page/note | Record provenance and limitation |
| Save Draft | Save parameter |
| Activate | Activate parameter version |
| Deactivate | Stop applying parameter to new runs |
| View history | Show prior versions |
| Compare versions | Compare parameter values |

Historical paper parameters must not be presented as current operational SLA or universal target.

---

# 14. Administration

**Route:** `/app/admin/*`  
**Role:** System Administrator.

## 14.1 Administration map

```mermaid
flowchart TD
    A[Administration] --> B[Users]
    A --> C[Roles]
    A --> D[Permissions]
    A --> E[Master Data]
    A --> F[Workflow Settings]
    A --> G[Audit Logs]
    A --> H[System Settings]

    B --> B1[Create / edit / deactivate user]
    C --> C1[Create / edit role]
    D --> D1[Assign permissions to role]
    E --> E1[Dealer / supplier / part / warehouse / model / factory]
    F --> F1[Approval routing and state configuration]
    G --> G1[Search and inspect audit events]
    H --> H1[Session / application / environment settings]
```

### 14.2 Users

| Button | Action |
|---|---|
| Create User | Create account; no public self-registration |
| Edit User | Update allowed account fields |
| Assign Role | Assign one or more configured roles as policy permits |
| Activate | Enable account |
| Deactivate | Block future access and revoke sessions as required |
| Reset Password | Trigger secure reset flow |
| View Activity | View user audit/activity within admin permission |
| Save | Persist changes |
| Cancel | Discard unsaved changes |

### 14.3 Roles and permissions

| Button | Action |
|---|---|
| Create Role | Create role |
| Edit Role | Edit role description |
| Assign Permission | Add permitted action/resource |
| Remove Permission | Remove access |
| View Role Users | List assigned users |
| Save Changes | Persist role/permission changes |
| Test Access | Optional permission preview; must not replace backend enforcement |

### 14.4 Master Data

Master data domains in PRD include:
- Countries and regions.
- Region mapping versions.
- Factories.
- Vehicle categories/models/variants demo.
- Parts demo.
- Warehouses demo.
- Dealers demo.
- Suppliers demo.
- Supplier-part relationships.
- Carrier and route demo.

| Button | Action |
|---|---|
| Create | Add a demo/reference master record |
| Edit | Update permitted fields |
| Activate/Deactivate | Control eligibility in new transactions |
| Import | Load supported master data |
| Export | Export master data |
| View dependencies | Show transactions referencing the master |
| Save | Persist |
| Cancel | Discard unsaved changes |

### 14.5 Workflow Settings and System Settings

| Button | Action |
|---|---|
| Edit Approval Route | Configure authorized approver mapping |
| Set Required Approval | Configure which states require approval |
| Configure Notification | Configure event recipient/rule |
| Save Workflow | Persist workflow configuration |
| Preview State Transition | Inspect configured transition |
| Save System Settings | Save supported system configuration |
| View Audit | Open changes made to settings |

**Do not expose configuration controls to ordinary users.** Any change to roles, permissions, approval routing, or system settings must be audited.

---

# 15. Shared UI states and error/exception flows

## 15.1 Universal action lifecycle

```mermaid
flowchart TD
    A[User clicks action button] --> B[Check frontend permission/visibility]
    B --> C[Submit request]
    C --> D[Backend authentication]
    D --> E[Backend RBAC and record-scope check]
    E --> F{Authorized?}
    F -->|No| G[403 Permission Denied]
    F -->|Yes| H[Validate payload and business rules]
    H --> I{Valid?}
    I -->|No| J[400 Validation Error]
    I -->|Conflict| K[409 State / concurrency conflict]
    I -->|Yes| L[Execute database transaction]
    L --> M{Transaction committed?}
    M -->|No| N[500 / rollback / retry guidance]
    M -->|Yes| O[Write audit + workflow event]
    O --> P[Trigger notification if configured]
    P --> Q[Return success]
    Q --> R[Refresh affected data]
    R --> S[Show success toast / updated status]
```

## 15.2 Universal page states

| State | UI behavior |
|---|---|
| Loading | Skeleton or progress indicator; prevent duplicate submission |
| Empty | Explain why no records exist and provide next valid action |
| Validation error | Inline field errors and summary |
| Permission denied | Explain insufficient permission; no unauthorized data |
| Not found | Show record not found and return link |
| Conflict | Explain stale state/concurrent update; offer refresh |
| Server error | Generic error with retry where safe |
| Success | Toast/confirmation and refreshed record state |
| Disabled action | Explain missing prerequisite/permission if appropriate |
| Partial completion | Show completed quantity and outstanding quantity |
| Exception | Persistent status and follow-up action |

## 15.3 Transaction safety controls

- Disable submit while request is pending.
- Prevent duplicate click/duplicate API requests.
- Important mutations use idempotency keys or equivalent safeguards.
- Use confirmation dialog for irreversible or stock-changing actions.
- Show before/after values for adjustments where appropriate.
- Never allow direct editing of posted ledger entries.
- Corrections use reversal or adjustment transactions.
- Preserve previous versions for forecast, demand plan, production plan, BOM, and scenario records.
- Require reasons for rejection, override, cancellation, stock adjustment, and controlled frozen-plan changes.

---

# 16. Button inventory — cross-module reference

This section is a consolidated checklist for Figma component states and frontend implementation. It is not a request to render every button on every page; show controls only where the user's role and the record state allow them.

## 16.1 Global / navigation buttons

- Logo / Home
- About
- Modules
- Data & Method
- Sign in
- Explore Modules
- Sidebar module links
- Collapse / Expand Sidebar
- Breadcrumb links
- Global Search
- Clear Search
- Period Selector
- Region Selector
- Data Status Selector
- Apply Filters
- Reset Filters
- Notifications
- Mark as Read
- Mark All as Read
- User Menu
- Account / Profile
- Sign out
- Back to List
- Back to Dashboard
- Refresh
- Export
- View Activity
- View Related Records
- View Data Lineage

## 16.2 CRUD and form buttons

- Create
- Add
- Add Line
- Edit
- Save Draft
- Save Changes
- Cancel
- Delete only for eligible draft/master records
- Deactivate
- Activate
- Duplicate
- Archive
- Submit
- Submit for Review
- Return for Revision
- Validate
- Preview
- Confirm
- Close
- Reopen where configured

## 16.3 Approval and workflow buttons

- Approve
- Reject
- Request Revision
- Confirm Decision
- Release
- Freeze
- Request Adjustment
- Approve Override
- Cancel Transaction
- Acknowledge
- Resolve Exception
- View Approval History

## 16.4 Demand buttons

- Create Forecast Run
- Run Forecast
- Compare Backtest
- Submit Forecast for Review
- Approve Forecast
- Reject Forecast
- Revise Forecast
- Create Dealer Order
- Get Recommendation
- Accept Recommendation
- Create Demand Plan
- Select Forecast
- Add Approved Dealer Orders
- Recalculate Demand
- Release to Production

## 16.5 Procurement buttons

- Create Supplier
- View Supplier
- Create Assessment
- Add Rubric Item
- Add Evidence
- Submit Assessment
- Review Assessment
- Create Corrective Action
- Assign Owner
- Notify Supplier
- Submit Evidence
- Verify
- Request Clarification
- Close Action
- Create PR
- Add PR Line
- Convert PR to PO
- Create PO
- Add/Edit PO Line
- Submit PO Approval
- Send PO to Supplier
- Confirm Full Quantity
- Confirm Partial Quantity
- Report Supplier Exception
- Submit Confirmation
- Open Supplier Receipt Progress
- View Linked Warehouse GRN

## 16.6 Production buttons

- Create Factory Reference
- Create Capacity Scenario
- Compare Scenarios
- Select Scenario
- Create Production Plan
- Generate Plan Lines
- Recalculate Capacity
- Submit Plan for Review
- Release Plan
- Freeze Period
- Request Plan Adjustment
- Create BOM
- Add BOM Component
- Activate BOM Revision
- Duplicate BOM Revision
- Create MRP Run
- Run MRP
- Filter Shortage
- Create PR Draft
- Create Production Order
- Check Material
- Check Capacity
- Request Override
- Release Production Order
- Start Production
- Add Progress Event
- Put On Hold
- Resume
- Record Material Issue
- Complete Production
- Receive Finished Goods

## 16.7 Inventory buttons

- Create Warehouse
- View Stock Balance
- View Ledger
- New Goods Receipt
- Select Receipt Source
- Confirm Receipt
- New Goods Issue
- Check Availability
- Confirm Issue
- Create Transfer
- Submit Transfer Approval
- Approve Transfer
- Dispatch Transfer
- Receive Transfer
- Report Discrepancy
- Create Stock Policy
- Activate Policy
- Recalculate Alerts
- Acknowledge Alert
- Generate Stock Swap Recommendation
- Accept Recommendation
- Create Transfer from Recommendation
- Request Stock Adjustment
- Approve Stock Adjustment
- Post Reversal

## 16.8 Logistics buttons

- Create Allocation
- Check Finished Goods Availability
- Partial Allocate
- Submit Allocation
- Approve Allocation
- Reserve Stock
- Create Shipment
- Select Carrier
- Select Transport Mode
- Select Route Scenario
- Validate Shipment
- Ready for Dispatch
- Dispatch
- Add Tracking Event
- Report Exception
- Resolve Exception
- Create POD
- Validate POD
- Confirm Delivery
- Report Delivery Discrepancy
- Export POD

## 16.9 Data, reporting, administration buttons

- Upload File
- Parse Workbook
- Map Columns
- Validate Import
- Preview Accepted Rows
- View Rejected Rows
- Download Error Report
- Reconcile Snapshot
- Publish Import Batch
- Cancel Import Batch
- Search Lineage
- Trace to Fact
- Trace to Source
- Create Parameter
- Activate Parameter
- Create User
- Assign Role
- Create Role
- Assign Permission
- Remove Permission
- Configure Approval Route
- Configure Notification Rule
- View Audit Log
- Export Report
- Drill Down

---

# 17. Figma prototype flow plan

Create clickable prototypes in the following order. Each flow should have normal, loading, success, validation-error, permission-denied, and relevant exception states.

| Prototype | Starting frame | Required connected frames |
|---|---|---|
| A. Public to login | Homepage | Modules, Data & Method, About, Login |
| B. Login and reset | Login | Forgot Password, Reset Password, Success, Error |
| C. Role-based dashboard | Login success | Admin, Sales Planner, Procurement, Production, Warehouse, Logistics, Supplier, Auditor overview |
| D. Demand planning | Sales Overview | Forecast Run, Forecast Detail, Dealer Order, Demand Plan, Approval |
| E. Shortage procurement | MRP Shortage | PR, PR Approval, PO, PO Approval, Supplier Portal, Confirmation, Receipt |
| F. Production execution | Production Plan | BOM, MRP, Production Order, Progress, Material Issue, Completion |
| G. Inventory operations | Inventory Overview | Stock Balance, Ledger, GR, GI, Transfer, Alert, Stock Swap |
| H. Fulfillment | Allocation | Reservation, Shipment, Route, Dispatch, Tracking, POD |
| I. Supplier sustainability | Supplier Detail | Assessment, Finding, Corrective Action, Evidence, Review, Close |
| J. Governance | Dashboard | Approval Inbox, Notification, Audit, Data Lineage |
| K. Data ingestion | Data & Sources | Upload, Mapping, Validation, Reconciliation, Publish, Lineage |
| L. Administration | Admin | Users, Roles, Permissions, Master Data, Workflow Settings |

### Figma interaction rules

1. Every primary CTA must navigate or open a functional overlay.
2. Every form submission must lead to a success, validation, or permission/error state.
3. Every approval button must show the decision confirmation and resulting status.
4. Every stock-changing action must show a confirmation step and resulting ledger/balance state.
5. A Supplier Portal user must not be able to navigate to another supplier's PO.
6. Every data-heavy screen should show loading, empty, and error states.
7. Show disabled buttons when prerequisites are unmet and explain the reason.
8. Keep button labels action-specific: `Run MRP`, `Confirm Receipt`, `Release Production Order`, not vague `Continue`.
9. Prototype links should preserve selected entity context wherever possible.
10. Use synthetic/demo records for transaction demonstrations and visibly label them `SIMULATED`.

---

# 18. Acceptance checklist

## Public and authentication
- [ ] Homepage navigation and CTA work.
- [ ] Modules section links to correct module explanations.
- [ ] Login validates required fields and email format.
- [ ] Authentication error is generic.
- [ ] Forgot/reset password flow includes expiry and one-time token states.
- [ ] No public self-registration is exposed.
- [ ] Logout revokes session.

## Role and shell
- [ ] Dashboard and navigation vary by role.
- [ ] Backend enforces permissions and data scope.
- [ ] Supplier Portal is scoped to the logged-in supplier.
- [ ] Global search returns only authorized records.
- [ ] Notification items open permitted linked records.
- [ ] Data trust banner and provenance labels are visible.

## Demand
- [ ] Sales periods/grains are correctly separated.
- [ ] Sales, Lexus sales, electrified sales are not double-counted.
- [ ] Regional mapping note/version is visible.
- [ ] Forecast run stores method, input range, parameters, data version, timestamp, and user.
- [ ] WAPE and bias are displayed with definitions.
- [ ] Dealer orders are synthetic and validated.
- [ ] Only approved demand plans can be explicitly released to production; only released plans can be selected in Module 3.

## Procurement
- [ ] Supplier aggregate public statistics are separate from synthetic supplier profiles.
- [ ] Assessment rubric and evidence are captured.
- [ ] Findings can create corrective actions.
- [ ] PR from shortage retains MRP reference.
- [ ] PO cannot be sent before required approval.
- [ ] Supplier can only see assigned PO/actions.
- [ ] Supplier confirmation changes inbound projection, not on-hand stock.
- [ ] Receipt updates stock ledger and PO status atomically.

## Production
- [ ] Production actual is separated from synthetic production plan.
- [ ] Capacity scenarios are labelled synthetic/reference.
- [ ] Plan requires demand that is approved and explicitly released to production.
- [ ] Rolling three-month plan and freeze controls exist.
- [ ] BOM revision is preserved in MRP.
- [ ] MRP is immutable and rerun creates a new record.
- [ ] Material state is AVAILABLE / SHORTAGE / ON_ORDER.
- [ ] PR draft links back to MRP requirement.
- [ ] Production release validates material and capacity or audited override.
- [ ] Material issue and completion update inventory.

## Inventory
- [ ] Balance matches ledger.
- [ ] GR and GI are atomic transactions.
- [ ] Transfers preserve in-transit state.
- [ ] Adjustments require reason and approval.
- [ ] Low-stock alert does not automatically alter stock.
- [ ] Allocation checks available stock.
- [ ] Days of Supply shows demand source/period.
- [ ] Stock swap is recommendation-first, never auto-transfer.

## Logistics
- [ ] Allocation cannot exceed available finished goods.
- [ ] Shipment uses approved allocation/reservation.
- [ ] Route and mode are clearly demo scenarios.
- [ ] Tracking is event-based, not live GPS.
- [ ] Event transitions are validated.
- [ ] POD validates shipped outstanding quantity.
- [ ] Delivery KPI uses complete timestamps.
- [ ] CO2e is not calculated without required inputs.

## Cross-module and governance
- [ ] Workflow events record entity, status transition, actor, timestamp, correlation ID.
- [ ] Audit records sensitive actions.
- [ ] Duplicate retries do not create duplicate receipt/movement/event.
- [ ] Detail pages link upstream and downstream records.
- [ ] Reports retain provenance and lineage.
- [ ] OICA remains an industry benchmark, separate from Toyota actual.
- [ ] Every critical action has success/error/disabled/permission states.

---

# 19. Implementation note

This artifact is a functional interaction map, not a replacement for the PRD's backend contracts, database schema, API definitions, or detailed validation rules. Where the PRD does not define a specific micro-interaction or button label, this document uses a conventional UX action to make the required workflow navigable. Such convenience controls should be treated as design recommendations and must not silently introduce new business capabilities.

**Core product principle:** one integrated application, one traceable transaction chain, role-specific actions, explicit approval gates, and transparent separation of public actual data, historical references, synthetic transactions, and industry benchmarks.
