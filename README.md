# Zirr POS · زِرّ كاشير

**Zirr by [Arandas Tech](https://arandas.tech)**, a software company in Amman, Jordan.

A point-of-sale system for a shop or a small restaurant.
It runs in a browser and ships as a standalone Windows desktop application.

**[Open it in your browser](https://pos-sage-one.vercel.app)**, no install. It starts like a new terminal:
first-run setup asks for your business, then you create the first administrator and their PIN.
Everything stays in that browser until you link it to your own Supabase project.

> **Want it running in your shop or café in Amman?** We install it on your PC, set up your menu in
> Arabic and English, connect your receipt printer and train your staff. 14-day free trial, then
> 299 JOD one-off with no monthly fee and 3 months of WhatsApp support.
> [Message us on WhatsApp](https://wa.me/962791568798?text=Hi%20Arandas%20Tech%20team%2C%20I%20saw%20Zirr%20POS%20on%20GitHub%20and%20would%20like%20a%20free%20trial.)

Built with React 19, Vite, Tailwind CSS v4, Zustand and Electron. It works **offline first** —
every sale is committed locally before anything touches the network — with optional Supabase
sync when you want several terminals to agree.

## Screenshots

Taken from the demo store (Zirr Café) on 26 Dec 2026.

| Register                                                    | The same till in Arabic                                     |
| ----------------------------------------------------------- | ----------------------------------------------------------- |
| ![Register with three items](docs/screenshots/register.jpg) | ![Register in Arabic](docs/screenshots/register-arabic.jpg) |

| A finished sale                                                   | Tables                                                              |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- |
| ![Change due and the receipt](docs/screenshots/sale-complete.jpg) | ![Two halls and the bill of one table](docs/screenshots/tables.jpg) |

| Dashboard                                                             | Inventory                                                         |
| --------------------------------------------------------------------- | ----------------------------------------------------------------- |
| ![Today's sales and the week's trend](docs/screenshots/dashboard.jpg) | ![A product open beside the list](docs/screenshots/inventory.jpg) |

---

## Contents

- [Screenshots](#screenshots)
- [What it does](#what-it-does)
- [Getting started](#getting-started)
- [Building](#building)
- [Staff accounts and PINs](#staff-accounts-and-pins)
- [Cloud sync (optional)](#cloud-sync-optional)
- [Open tabs](#open-tabs)
- [Multi-store fleets](#multi-store-fleets)
- [Printing](#printing)
- [How the code is arranged](#how-the-code-is-arranged)
- [Invariants to keep](#invariants-to-keep)
- [Scripts](#scripts)
- [License](#license)

---

## What it does

**Selling**

- Register with cart, per-line and whole-sale discounts (percentage, fixed, loyalty points)
- Barcode scanning through a keyboard-wedge scanner, straight to a product or a variant
- Product variants — Size × Colour, Size × Flavour — where each combination is its own SKU,
  price and stock, and the product's stock is the sum of its variants'
- Item modifiers with required / multi-select rules and price deltas; two of the same product
  with different modifiers stay two cart lines
- Cash in three taps — Checkout, Exact, Complete Order — with the likely notes and a number pad for
  anything else, and split payments across cash, card, mobile and gift, with live change
- Parked orders — hold a cart with its customer and discount, resume it later
- Open tabs — a table or a regular orders across several rounds and settles once at the end.
  Each round is kept separately (the kitchen has already been given it), and the bill merges
  them for display and settlement
- Partial and line-item refunds, with tax and loyalty points prorated, behind a manager override

**Running the shop**

- A short number for every sale, starting at 1001 and never given out twice, on the screen and on the receipt
- Shifts with an opening float and a reconciled Z-report (expected vs. counted cash), and a drawer
  that can be counted by note and coin
- Petty cash pay-ins and pay-outs, carried into the Z-report
- Inventory edited beside the list, with suppliers, a receive-stock purchase-order flow, a stock-adjustment
  audit log, and a colour for each category that its products carry on the register
- Customer book with what each customer spent and when they last came, and loyalty points awarded and
  redeemed at checkout
- Analytics: date-range KPIs, revenue and profit trend, best-sellers, category and payment
  breakdowns, per-operator sales — all exportable to CSV

**Restaurant** — optional modules. A terminal is set up as _General retail_ or _Restaurant &
café_ on first run, and the three modules below (Tables, Kitchen display, QR menu) are on only
for a restaurant. Change the business type, or switch a single module, in **Settings**; turning a
module off hides its screens and deletes nothing.

- Kitchen display — sales and table orders raise live tickets routed to the station their category
  belongs to, with elapsed timers, item ticking, a bump ladder and a recall buffer. A ticket changes
  colour after five minutes and again after ten. Tickets are only raised
  when the kitchen module is on and kitchen stations are configured, so a retail counter raises
  none.
- Table management — each hall with its tables, how long they have been taken and what they owe. A tap
  opens the table's bill at the side, to add to it on the register or to pay it. Paying releases the table.
- QR menu — generates and prints a QR code that serves the menu to a customer's phone over the LAN

**Terminal**

- English and Arabic throughout, including full RTL layout mirroring
- Customer-facing display — a second window mirroring the sale on the counter's other screen,
  driven over a `BroadcastChannel`, so it needs no network and no second install.
  Open it from **Settings → Profile → Customer-facing display**.
- Real ESC/POS receipt printing over Web Serial, a network TCP printer, or the Windows spooler;
  plus on-screen receipts and digital delivery by share or email
- Optional live sync across terminals with realtime subscriptions

---

## Getting started

**Prerequisites:** [Node.js](https://nodejs.org/) v22.22.2 or newer, and `npm`.

```bash
npm install
npm run dev
```

The app is then at `http://localhost:3000`.

To run it in a native Electron window instead — this starts Vite in the background and attaches
to it:

```bash
npm run electron:dev
```

> **Windows:** if `npm install` fails on local execution-policy restrictions, run
> `powershell -ExecutionPolicy Bypass -Command "npm install"`.

Every build starts empty: no catalogue, no customers, no accounts. A fresh install opens on
**first-run setup**, which asks for the language first and then the business name, what kind of business
it is, country, time zone, currency and tax. Country and currency start from the computer's time zone, so
a till in Amman starts in dinars. Only then does it hand over to the lock screen to create the first
administrator. Installs that predate setup are never sent through it — they keep their settings
and the restaurant modules they already had.

---

## Building

### Web

```bash
npm run build     # static files in dist/
npm run perf:check   # asserts the bundle budget
```

`npm run portable` produces a single self-contained `portable/index.html` instead.

> **Serve over HTTPS, or over localhost.** The app prefers the browser's WebCrypto APIs, which
> only exist in a secure context. Pure-JS fallbacks keep login and checkout working on a plain
> `http://` LAN deployment, but HTTPS is the right setup for anything beyond a trusted local
> network.

### Windows desktop

```bash
npm run electron:build
```

- **Installer:** `release/Zirr-POS-Setup-<version>.exe`, versioned from `package.json`
- **Unpacked:** `release/win-unpacked/Zirr POS.exe`, runs without installing

The till was called EA POS until November 2026. It keeps that name's app id and data folder
(`%APPDATA%\EA POS`), so an update installs over the old copy and every sale, product and staff
account carries on.

It installs for the Windows user who runs the till (`%LOCALAPPDATA%\Programs`), because Windows asks
for an administrator at every change to Program Files. Versions before 1.2.0 were in Program Files;
the installer takes that copy away first (`buildResources/installer.nsh`), and Windows asks for an
administrator that one time.

If the build fails with `EPERM`, close any Explorer window or terminal sitting inside `release/` —
Windows locks files while they are being viewed.

#### How a till updates itself

Each time it opens, before its window is there, an installed till looks at the newest release on
GitHub, fetches it, checks who built it, copies its data aside and installs it. Nobody is asked. The
steps and their limits are in `electron/updateFlow.cjs`.

- **The till always opens.** With no internet it opens at once. A download that takes more than two
  minutes goes on behind the open till and is installed at the next opening; "Open now" does the same
  sooner. A version whose copy or installer fails twice is left alone
  for a week.
- **Never in the middle of the day.** A till reopened within four hours with a shift, bill or order
  open, or within an hour of a sale, opens at once and updates at a later opening, after a week at the
  latest.
- **Its data is copied first** to `%APPDATA%\EA POS\before-update\<version>`. The newest two copies are
  kept. To go back to one, close the till and copy its contents over the folder above.
- **Only what this repository built.** The release workflow has GitHub write a proof of the file, the
  repository, the workflow and the branch (`electron/updateProof.cjs`). A till refuses anything else.
  The proof doesn't protect against somebody who can merge into `main` or use this GitHub account:
  whoever can do that can change every till. Keep two-factor sign-in on.

Tills on 1.1.1 or older don't have this, and need 1.2.0 or newer installed by hand once.

#### Code signing

Without a certificate the installer is not signed for Windows: browsers flag the download, and
SmartScreen warns when it is run by hand. Updates that a till fetches itself don't depend on it.

A `.pfx` file is no longer something a public CA will issue; since June 2023 the CA/Browser
Forum requires code-signing keys to live on certified hardware. Two paths work, and the build
picks whichever the environment configures:

- **Azure Trusted Signing** — set `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`,
  `AZURE_CODE_SIGNING_ENDPOINT`, `AZURE_CODE_SIGNING_ACCOUNT_NAME`, `AZURE_CERT_PROFILE_NAME`
  and `WINDOWS_PUBLISHER_NAME`. No certificate file to hold.
- **An existing exportable certificate** — set `CSC_LINK` and `CSC_KEY_PASSWORD`.
  `WINDOWS_PUBLISHER_NAME` is optional here, because signtool reads the publisher off the
  certificate subject, which Azure cannot do.

Setting only part of either group **fails the build** rather than quietly producing an unsigned
installer. That logic is in `electron/windowsSigning.cjs`, and the Windows workflow resolves the
signing mode through the same module the build uses, so CI can never disagree with
electron-builder about whether a build is signed.

#### Error reports

A build made with `VITE_SENTRY_DSN` set to a [Sentry](https://sentry.io) project's DSN (project
Settings, Client Keys) sends every error the till did not catch to that project, filed under
`zirr-pos@<version>`: `VITE_SENTRY_DSN=https://...ingest.sentry.io/... npm run electron:build`. The
Windows workflow takes it from the repository variable `SENTRY_DSN` (Settings, Secrets and
variables, Actions, Variables). Without it nothing is sent, and Sentry's code is never loaded.

A report carries the error, its stack and the device; never who is signed in, cookies, headers or
what was typed (`src/lib/errorReports.ts`). Sentry also sees the till's IP address: turn on
"Prevent Storing of IP Addresses" in the project's Security & Privacy settings so it keeps none.

#### Publishing a release

**Publishing updates every till at its next opening.** A release is cut by bumping `version` in
`package.json` and adding `release-notes/<version>.md`; the tag is `v<version>`. A push to `main` that
leaves the version alone still builds and verifies, then **skips publishing with a notice**. A manual
dispatch of the workflow is a request to publish, so on an already-released version it _does_ fail.

Before anything is published, the workflow updates an older till to the new installer on Windows and
puts it through what can go wrong (`scripts/check_windows_update.mjs`).

To stop a version that has gone wrong, open its release on GitHub and tick "Set as a pre-release":
tills no longer see it. Tills that have it need a higher version, because a till never goes back to a
lower one. Don't rename `build-windows.yml`: installed tills expect that name in the proof.

---

## Staff accounts and PINs

On a new terminal, once first-run setup is done, the lock screen requires the operator to create
the first administrator account and choose a four-digit PIN before the app will open. Further accounts are created in
**Settings → Users**. No build ships an account.

PINs are stored as a versioned PBKDF2-SHA-256 record: 600,000 iterations, account-bound salt.
Legacy hashes are accepted once and upgraded after a successful local sign-in. A four-digit PIN
is a convenience credential, not a password — keep RLS on, protect the device account, and never
reuse a terminal PIN elsewhere.

### Brute-force protection

Four digits is 10,000 combinations, so both PIN surfaces are throttled: five wrong attempts, then
an escalating cool-off (30s → 1m → 2m → 5m → 15m). A streak is forgotten after 30 minutes of
quiet, so an honest typo today does not count against tomorrow.

- **On the terminal** — the lock screen and the manager-override prompt in the refund flow
  (`src/lib/pinThrottle.ts`). Counters persist to IndexedDB, so reloading does not clear a lockout.
- **In the cloud** — the `verify_login` RPC is callable by anyone holding the public anon key, so
  it applies the same ladder server-side and refuses to check the PIN at all while an account is
  locked out. Failures are counted per **caller and account**, not per account alone: staff names
  are visible on the lock screen, so a caller hammering one locks out only themselves while the
  shop's own terminal keeps signing in. A second, far more tolerant per-account counter
  (50 failures, 15-minute cool-off, cleared by any success) backstops guessing spread across
  many callers.

  The caller is derived from the headers PostgREST forwards, which is the only caller identity
  Postgres gets behind Supabase's pooler. It never authorizes anything — it only decides whose
  failures count against whose throttle — so spoofing it merely moves an attacker to a different
  bucket. A store under sustained abuse wants a real rate limit in front of Postgres (Supabase
  gateway limits, or an Edge Function around this RPC). Cloud login is a fallback in any case:
  PIN login keeps working offline against the locally persisted staff list.

---

## Cloud sync (optional)

There are two ways to sync: **Zirr Cloud**, the Supabase project Arandas Tech runs for every Zirr product, or
**your own Supabase project**. Either way the app works offline first, and sync is off until you turn it on.

### Zirr Cloud

Every Zirr product shares one Supabase project and one sign-in. POS keeps its tables there in the `pos` schema
(`supabase/migrations/20261129200000_pos.sql`), and it is store-scoped from the first row: every row belongs to a
store, every store belongs to a company in `zirr.companies`, and a company reaches its stores only while its Zirr
POS subscription is open. One company's terminals never see another's catalogue, staff or sales.

1. The owner signs in to Zirr and calls `pos.start(company, store_id, store_name)` once. That makes the company
   with a Zirr POS trial, opens the first store and makes the owner its super-admin, so the app shows the fleet
   board.
2. Each till gets a device account (a Supabase Auth user). The owner adds it to a store from the fleet board, which
   calls `pos.set_membership` and makes the device a member of the company.
3. In the app, open **Settings → Supabase Sync**, press **Use Zirr Cloud**, enter the device account and the
   **Store ID**, then **Test Connection**. On Zirr Cloud a terminal always needs both: staff PIN login runs only
   for a signed-in device of that store.

The app picks the `pos` schema from the project URL (`src/lib/supabase/zirrCloud.ts`); a self-hosted project keeps
`public`. The migration is generated from the `src/db` scripts by `npm run build:cloud-schema`, so the two never
drift; `npm run check:cloud-schema` fails when it is stale, and `npm run check:cloud-sql` builds it on a local
Postgres and runs `supabase/tests` (the isolation tests in `pos_cloud_test.sql` and the policy contract in
`verify_policies_test.sql`).

### Your own Supabase project

The app runs fully offline by default on IndexedDB, with sync **off and unconfigured** — no URL,
no key and no device credentials ship in a build.

To sync terminals through [Supabase](https://supabase.com):

1. Create a project and run `src/db/schema.sql` in the SQL Editor. The schema is secure by
   default: Row Level Security is on, so the public anon key alone can neither read nor write.
2. Create a Supabase Auth "device" user for the terminal to sign in as.
3. In the app, open **Settings → Supabase Sync**, enter the project URL, anon key and the device
   account's email and password, then **Test Connection**.
4. To bring a catalogue over from the shop's previous till (a JSON export with `categories` and
   `products`), copy `.env.example` to `.env`, fill in the project and device account, then run
   `node scripts/upload_to_supabase.mjs ./your-backup.json`.

### What linking does to local data

A terminal trades offline, so it always has a local database — a catalogue, a customer book,
sales rung up before the cloud existed. The first time it is linked to a Supabase project, that
database is **merged into the cloud and then replaced by the result**: anything queued is drained,
the whole local dataset is uploaded, and the merged copy is read back and adopted. From then on the
terminal holds what the cloud holds rather than a second database beside it.

The order is the point. The upload happens first, so the copy that replaces local data already
contains it — an offline sale, a product priced this morning, a customer signed up at the counter.
If the upload is refused, nothing local is touched and the merge is retried on the next link.

It runs **once per project**, recorded against the project URL (`cloudAdoptedFor`). Re-running it
on every boot would push this terminal's copy of a row back over a deletion made on another one.
Changing the Store ID does not re-run it either: that points the terminal at a different store
inside the same project, and re-uploading there would stamp this store's catalogue with the other
store's id. Ongoing convergence is realtime sync's job and the outbox's; **Push All to Cloud** and
**Pull From Cloud** remain available for doing either half by hand, and _Reset to defaults_ clears
the marker so the next link merges afresh.

Upgrading an existing database? Re-run `src/db/schema.sql`. The whole script is idempotent —
policies are dropped before being recreated, and each table joins the `supabase_realtime`
publication independently.

**Then run `src/db/verify-policies.sql`.** It changes nothing and asserts that the server actually
enforces what the scripts intend: that staff PIN hashes are unreadable by any client role, that
the anon key reaches no application data, that RLS is on everywhere, and — on a fleet — that no
blanket policy survived to `OR` its way past the store-scoped ones. Reading the scripts is not the
same as checking the database; grants and policies accumulate across versions, hand-run statements
and half-applied migrations.

> **Never commit credentials.** `DEFAULT_SUPABASE` in `src/stores/settingsStore.ts` is blank and
> sync is off by default, and it must stay that way. A build that carries a device password ships
> it to everyone holding the installer — the value lands in the renderer bundle — and keeping it
> out of IndexedDB via `partialize()` buys nothing if the bundle carries it. The upload script
> reads `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_DEVICE_EMAIL` and
> `SUPABASE_DEVICE_PASSWORD` from the environment for the same reason.

### Offline writes and the outbox

Sales commit locally first and push afterwards, so the register keeps trading with the internet
down. Every cloud write is recorded in a durable IndexedDB outbox **before** it is attempted and
removed only once the server accepts it, then replayed in submission order — on reconnect, and on
a slow timer for the outages a browser never reports. Every queued operation is an upsert by
primary key or a delete by id, so replaying one twice is the same as replaying it once.

That is what offline-first has to mean for money: a failed push is a delay, not a lost sale.

Switching sync off on a linked terminal pauses it. What is sold meanwhile is written to the same outbox and goes
up when sync is switched on again.

### When a terminal is signed out or loses its access

The terminal's cloud login is kept on its own computer, encrypted with a key Windows holds for that Windows user
(`electron/deviceLogin.cjs`), and never in IndexedDB. After a restart it signs in by itself. A plain browser has no
such place, so the web version asks for the login again after a reload. Saving the form with both boxes empty, or
_Reset to defaults_, removes it.

Row Level Security does not refuse a read, it answers with no rows. A subscription that ended, an account taken off
its store and a mistyped Store ID all look like an empty shop. So before a pull removes anything from the terminal,
the cloud has to show at least one row of its store (`src/lib/supabase/access.ts`). If it cannot, nothing local
changes.

The badge at the foot of the menu says which it is, and the terminal keeps selling either way:

| Badge           | What it means                                  | What to do                                     |
| --------------- | ---------------------------------------------- | ---------------------------------------------- |
| Sign-in needed  | No login here, or the cloud refused it         | Settings → Supabase Sync, then Test Connection |
| No cloud access | Signed in, but the cloud does not show a store | Check the Store ID, account and subscription   |

It tries again by itself every few minutes (`src/lib/cloudLink.ts`), so nobody has to press anything once access is
back.

**"Pull From Cloud" replaces local data with the server's copy.** So it drains the outbox first
and, if anything is still owed, says how many changes would be discarded before asking you to
confirm. It also means any field a mapper forgets is that field _deleted_ on every terminal —
adding a column to a synced type means touching the SQL, the row mapper, the pull mapper and the
catalog-push RPC in the same change.

---

## The sale in progress

The cart survives anything short of payment or **Clear**: opening another screen, locking the till, and closing
the app. It is saved on the terminal with every change and rebuilt from the current catalogue when the register
opens again, so a price or stock level that moved in between is applied, and the operator is told which items
changed.

Removing a line, taking its quantity below one, or clearing the cart shows **Undo** in the cart for eight seconds.

If a different operator unlocks the till, the register asks whether to continue the open sale or put it on hold.
On hold it joins the parked orders under the name of whoever left it. Like them, it is not cloud-synced.

## Paying

The payment window opens on whatever the last sale on that terminal was paid with. For cash it offers **Exact**
and the notes a customer is likely to hand over, a number pad for any other amount, and the change in the largest
figures on the screen.

The finished sale then takes the cart's place, with its change and its receipt, until the next item is tapped or
scanned. There is nothing to close first. The customer display goes back to its welcome after twenty seconds.

A receipt or kitchen ticket that does not print says so beside the sale, with **Print again**. If the next sale has
begun by then the message waits in the cart, and it is still there after a visit to another screen.

## Open tabs

A tab is an account that stays open across several rounds and is settled once. Open one from the
cart (**Open tabs → Open a tab with N items**), add later rounds to it the same way, and settle it
when the table asks for the bill. A table's bill is a tab too: **Tables → Add items** puts the register on that
table, and **Add to bill** adds the order.

Three decisions are worth knowing about, because each has a consequence:

**Rounds are stored separately.** Merging them on arrival would be simpler and would destroy the
only record of what has already gone to the kitchen. Each round goes there when it is ordered, on its own ticket,
and paying the bill later does not cook it again. The bill merges them for display, and
a line whose price changed between rounds deliberately stays separate rather than being averaged.

**Stock moves at settlement, not as rounds are added.** An open tab reserves nothing, which is the
same rule parked orders already follow. For a café that is right — the coffee is made and gone. For
a shop holding goods back it is a real limitation rather than an oversight: reserving stock across
an open tab needs a reservation that survives a crash and is released when a tab is discarded.

**A tab lives on the terminal it was opened on.** Like held orders and shifts, tabs are not
cloud-synced: nothing has been sold, no stock has moved and no money has changed hands, so
replicating one would put an in-progress bar tab on every till in the fleet and let a realtime pull
replace a round taken thirty seconds ago. The committed record is the _sale_ the tab settles into,
and that syncs like any other. Opening a tab at the bar and settling it at the till would need tabs
to be a synced entity with a merge story — two terminals adding a round at once is a merge, not a
last-write-wins upsert.

Settlement goes through `commitSale` unchanged, so stock validation, loyalty points, the KDS
ticket, the transaction record and the cloud push behave exactly as they do for a walk-in sale. The
tab is marked settled only _after_ the sale commits — a refused sale leaves the tab open, with the
bill intact.

---

## Multi-store fleets

Run `src/db/multi-store-schema.sql` after `schema.sql`. It adds `stores` and `memberships`, stamps
a `store_id` on every synced row (backfilled to a single `store-default`), and creates the fleet
RPCs. Single-store terminals are unaffected — the store dimension stays advisory until you opt in.

To make it **enforced**, so the database rather than the client decides which store a terminal can
touch, run `src/db/multi-store-rls-enforce.sql`. Read its header first: every row needs a non-null
`store_id`, every terminal needs its Store ID set in Settings, and every device account needs a
membership row — otherwise you will lock terminals out of their own data.

That script also drops the permissive "staff full access" policies from `schema.sql`; without that
they would `OR` with the store-scoped policies and leave cross-store access wide open. Re-running
`schema.sql` afterwards is safe: the enforcement script records the mode in a `pos_schema_state`
row that `schema.sql` reads, so it knows not to recreate those blanket policies.

---

## Printing

Receipts are built once as a backend-neutral `DocRow[]` model (`src/lib/printing/receiptDoc.ts`)
and then rendered three ways — ESC/POS text, a canvas raster, and HTML for the on-screen and
browser-print paths. The renderers may differ in _how_ they draw a block; they must not differ in
_whether_ they draw it.

Non-ASCII text forces the raster path, because the text path emits codepage bytes and cannot
render Arabic. A logo also forces it, since the text path has no image command at all.

Receipts print on 58mm or 80mm rolls in the store's receipt language (**Settings → Printer →
Receipt language**): Arabic, English, or the same as the app. It is separate from the till's own
language, so a cashier working in English can still hand customers Arabic receipts, and kitchen
tickets follow the same choice. The renderers read it through `receiptT()` and `receiptIsRtl()`
in `src/lib/printing/receiptLanguage.ts`, never `i18n.t()` or `i18n.language`. **Print a test
receipt** in the same panel sends a sample sale through the unsaved settings, with names in the
chosen language, so a store can check its printer draws Arabic before it saves.

Transports: Web Serial, a network TCP printer on port 9100, and the Windows spooler. The Windows
raw path is a small C# shim compiled at runtime by PowerShell, handed over as `-EncodedCommand`
rather than written to disk.

---

## How the code is arranged

```
src/
├── components/     screens, plus register/ inventory/ settings/ history/ shared/
├── stores/         Zustand stores, persisted to IndexedDB
├── services/       cross-store operations (sales, refunds)
├── lib/            pure logic — no DOM, no side effects
│   ├── printing/   receipt model, renderers, transports
│   ├── supabase/   per-table push and pull mappers
│   └── utils/      ids, dates, formatting, validation, DOM helpers
├── locales/{en,ar} 24 translation namespaces each
├── db/             SQL schema, RLS, fleet migration, verifier
└── build/          bundle-budget guard
electron/           main, preload, and four pure decision modules
```

The shape of it is one rule: **pure logic in `src/lib`, side effects at the edges.** Anything in
`lib/` is DOM-free and deterministic, which is what makes the money arithmetic — pricing, refund
proration, shift reconciliation — readable in isolation. Services own writes that span more than
one store; a service never raises a toast and never prints. Components decide presentation, and
nothing else.

State persists to IndexedDB through `src/lib/idbStorage.ts`, not localStorage, because a
terminal's catalogue and history outgrow the 5 MB localStorage quota.

---

## Invariants to keep

These were enforced by an automated suite that has since been removed. They still hold, and
nothing will now tell you when one breaks — so they are listed here rather than lost.

1. **Every `t('a.b')` resolves in English, has an Arabic counterpart, and is reachable.** A
   missing key does not fail loudly; i18next renders the key itself, so the UI shows
   `lockscreen.selectUser` where a sentence belongs. Never paper over this with an inline
   `t('key', 'Default')` fallback — that makes English look right while Arabic silently renders
   English.
2. **Every CSS class `index.css` defines is named somewhere reachable.** Dead classes accumulate
   fast, and a reader cannot tell which of two similar-looking classes the app actually uses.
3. **Adding a screen means four files.** The type system checks one of them. A screen missing from
   `NAV_ITEMS` is simply unreachable on desktop; one missing a switch case falls through to a
   routing error. Both are well-typed. A screen that only some businesses want also needs an
   entry in `MODULES` (`src/lib/businessProfile.ts`); otherwise it is core and every profile
   shows it.
4. **A persisted Zustand store must name its storage.** Omit it and Zustand silently falls back to
   localStorage — a different, smaller, origin-shared quota. Use `idbStorage` and a `pos-*-storage`
   key.
5. **The SQL grants must never expose a PIN hash.** `pin` belongs in INSERT/UPDATE grants, because
   a PIN set on one terminal has to reach the others, but never in a SELECT grant.
6. **Adding a field to a synced type means touching every mapper.** A pull replaces local data, so
   a field the mapper drops is that field deleted everywhere.
7. **A calendar day is a local day.** `new Date().toISOString().slice(0, 10)` names the _UTC_ day:
   at UTC+3 it files the first hours of every night under yesterday. Use `localDateKey()` from
   `src/lib/utils/dates.ts`.
8. **Production code under `src/` carries zero `any`.**
9. **Money rounds to the currency's own digits, never a literal `toFixed(2)`.** The dinar has
   three, the yen none. Use `roundMoney`, `formatMoney` and `currencyDigits` from
   `src/lib/money.ts` — in components, `useMoney()` — and pass `digits` into any pure function that
   rounds. A figure rounded at two digits next to one rounded at three is a till that disagrees
   with its own receipt.
10. **A Zustand selector returns one primitive.** `useStore((s) => ({ a: s.a, b: s.b }))` builds
    a new object on every read, and under Zustand 5 that is an infinite render loop — the whole
    shell falls to the error boundary. Select each value separately, or wrap the selector in
    `useShallow`.

Before opening a pull request:

```bash
npm run lint && npm run format:check && npm run check:locales && npm run check:money && npm run check:sync && npm run check:updates && npm run check:design && npm run build && npm run perf:check
npm run check:touch
```

CI runs exactly that on every pull request (the `verify` job), and a release
will not publish unless it passes.

### Translations

`npm run check:locales` fails when a key is in one language and not the other, or when a
`t('…')` call names a key the English catalogue does not have. i18next does not throw on a
missing key, it shows the key itself, so this is the only thing that catches one before a
cashier does. It also fails when a message is shown without something it names, such as the
amount in "Recorded deposit of {{amount}}".

Messages about money are plain: what happened and what to do, with no exclamation marks, jokes or
emoji.

### Money

`npm run check:money` runs the app's own sale, refund, table-bill and shift code: random sales
returned piece by piece, one product returned with and without its add-on, points spent twice, a refund made in a
later shift, a table's order on its way to the bill and the kitchen, sale numbers and a counted
drawer. It needs nothing installed beyond the project.

### Syncing

`npm run check:sync` runs the app's own sync code against a pretend cloud: sales made while sync is off, a till whose
access ended, a missing or refused login, and a restart. Nothing leaves the computer.

### Sizes, colours and corners

A till is worked with a finger, often without looking, so everything that can be pressed is at least
44 × 44 pixels, no text is under 12, and text stands out from its background by at least 4.5 to 1.

Every screen looks like the others because each of these has one name, in `src/index.css`, and Tailwind's own
colours and corners are switched off:

- **Colours:** `primary`, `good`, `warn` and `bad`, each with its `-foreground` for words on a solid fill, and the
  neutrals (`background`, `card`, `secondary`, `muted`, `border`). `dark` on an element gives that part of the page
  the dark theme, and `paper` the light one.
- **Corners:** `rounded-control` (8) for buttons, fields and boxes inside a card, `rounded-card` (12) and
  `rounded-window` (16).
- **Heights:** `h-touch` (44), which every button and field has without asking, `h-main` (56) for the action a
  screen exists for, `h-key` (64) for the keys cash is counted on, and `size-pin` (80) for the lock screen's.
- **Text:** `page-title`, `section-title` and `label`. Figures take `num`, whose digits are all as wide.
- **Parts:** `btn-primary`, `btn-secondary`, `btn-destructive`, `btn-main`, `icon-btn`, `field`, `badge` (with
  `badge-good`, `-warn`, `-bad` or `-primary`), `dot`, and `chosen` for the one picked out of several. `tinted`
  beside one of those badge colours, or a category's, colours a whole box, such as a product or a table.

### Movement and empty screens

Something moves only to show what changed: an item joining the cart, a new total, a window opening. Its speed comes
from `src/lib/motion.ts` (150 ms, and 240 for the button that presses in when a sale completes), so nothing on a
screen sets its own. Screens, product tiles and charts are simply there. `MotionRules` in `src/main.tsx` switches all
of it off on a computer set to reduce motion.

A screen with nothing to show is an `EmptyState`: one line on what goes there, and one button to start or to clear the
search.

### What checks the look

`npm run check:design` reads the source for anything that breaks these rules. `npm run check:touch` opens the app on a
sample shop at 1024 × 768 and measures every screen, in Arabic and English, light and dark. On Linux without a
screen, run it as `xvfb-run -a npm run check:touch`.

---

## Scripts

| Script                    | Does                                                      |
| ------------------------- | --------------------------------------------------------- |
| `dev`                     | Vite dev server on port 3000                              |
| `build`                   | Production build to `dist/`                               |
| `preview`                 | Serve the built output                                    |
| `portable`                | Single-file build to `portable/index.html`                |
| `lint`                    | `tsc --noEmit && eslint .`                                |
| `check:locales`           | English and Arabic match, and no message lacks a value    |
| `check:money`             | Sales, refunds, table bills and shifts always add up      |
| `check:sync`              | Syncing never loses a sale or empties a till              |
| `check:updates`           | The till always opens, and updates only to real versions  |
| `check:design`            | Colours, corners, heights and movement are the named ones |
| `check:touch`             | Sizes and contrast, measured on every running screen      |
| `format` / `format:check` | Prettier                                                  |
| `perf:check`              | Assert the initial JS and CSS gzip budgets                |
| `electron:dev`            | Vite + Electron together                                  |
| `electron:build`          | Build the renderer and package the Windows installer      |
| `clean`                   | Remove `dist/`                                            |

Bundle budgets: 200,000 gzip bytes of initial JavaScript, 50,000 of initial CSS. A failure should
prompt a fresh look at what entered the entry chunk, not a raised limit.

---

## Tech stack

React 19 · Vite 6 · TypeScript 5.8 (strict) · Tailwind CSS v4 · Zustand 5 · i18next ·
Motion · Recharts · @dnd-kit · Lucide · Supabase JS · Electron 43 · electron-builder

---

## License

Copyright © 2026 Arandas Tech (Ehab Arandas). All rights reserved.

The source is published so you can read it and try it in your browser. Using it in a business, selling it, or
shipping it to a client needs a licence from Arandas Tech:
[ask on WhatsApp](https://wa.me/962791568798?text=Hi%20Arandas%20Tech%20team%2C%20I%20would%20like%20a%20Zirr%20POS%20licence.).
