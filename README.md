# FusionAtlas

FusionAtlas is an interactive Entity-Relationship (ER) diagram explorer for Oracle Fusion Cloud tables and views.

## Why This Project Exists

Anyone who builds BI Publisher reports, OTBI analyses, integrations, or data extracts for Oracle Fusion Cloud runs into the same daily problem:

- Oracle Fusion Cloud has more than 23,000 documented tables and views spread across Financials, HCM, SCM, Procurement, Projects, Applications Common, and CX Sales & Service.
- Most Oracle Fusion tables do not enforce physical foreign keys at the database level, and many important joins (such as Subledger Accounting `XLA` to `AP`, `AR`, and `GL`) depend on composite keys or filter conditions like `APPLICATION_ID = 200` and `ENTITY_CODE = 'AP_INVOICES'`.
- Finding the right tables and verifying how they join usually means opening dozens of Oracle documentation tabs or relying on tribal knowledge.

FusionAtlas solves this by turning Oracle's public Tables and Views documentation into a fast, browser-based ER diagram tool with no runtime backend, no database server, and no Oracle login required.

## What Is Included

All metadata is extracted directly from Oracle's public Tables and Views documentation (`docs.oracle.com`) and stored as static JSON files loaded on demand:

- **23,063 objects** across 7 Oracle Fusion Cloud pillars (`18,142` tables and `4,921` views)
- **1,258,491 columns** (`130,536` distinct column names) with Oracle data types, nullability, and descriptions
- **150 on-demand module files** (`public/data/modules/{APP}.json`) so the browser only loads full column lists when you inspect a table
- **22,002 validated relationships**, grouped transparently by source so you always know how a join was found:
  1. **Official (`10,257`)** — Foreign keys documented directly in Oracle's official guides.
  2. **View-Mined (`1,223`)** — Joins extracted offline from Oracle's own published View SQL queries.
  3. **Bridges (`19`)** — Curated conditional/polymorphic joins (such as `XLA_AE_LINES` to `GL_IMPORT_REFERENCES`, `XLA_TRANSACTION_ENTITIES` to `AP_INVOICES_ALL`, `ZX_LINES` tax joins, and date-tracked HCM joins) defined in `scripts/bridges.json`.
  4. **Inferred (`10,503`)** — Strict same-module primary-key column matches. These are clearly marked and can be toggled on or off in the menu.

## Main Features

- **Interactive ER diagrams for every table and view:** Automatically builds a clean diagram around any selected table, defaulting to primary keys and active foreign-key columns so wide 200+ column tables stay readable.
- **Global search (`Ctrl+K` / `Cmd+K`):** Search by table/view name, column name, or description across the entire catalog.
- **Module explorer:** Browse all 7 pillars, 150 application modules, and all tables/views in A–Z order.
- **Clickable SQL join conditions:** Click any connector line to see the exact Oracle SQL `JOIN` (including composite keys and required `AND` filters) and copy it in one click. When two tables share multiple foreign keys, all join options are listed inside the popover.
- **Join Path Finder:** Pick any two tables (for example, `AP_INVOICES_ALL` and `GL_JE_LINES`) to find the shortest verified join paths, plot the chain on the canvas, and copy the complete multi-table SQL.
- **Slide-over table inspector:** Click any card to view full table descriptions, composite primary keys, indexes, View SQL definitions, searchable columns (with toggles to hide WHO audit and flexfield columns), and a direct link to the official Oracle documentation page.
- **Export & sharing:** Export diagrams as high-resolution PNG or vector SVG, switch between Dark and Light themes, toggle curved or orthogonal connectors, use fullscreen mode, and copy shareable table URLs.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, `@xyflow/react`, `@dagrejs/dagre`, `lucide-react`, `html-to-image`
- **Offline Metadata Extractor:** Node.js and `cheerio` (`scripts/extract-oracle-docs.mjs`)

## Running Locally

### Prerequisites

- **Node.js 20 or newer** (includes `npm`)
- **Git**

### Setup Steps

1. Clone the repository:

   ```bash
   git clone https://github.com/pvsairam/FusionAtlas.git
   cd FusionAtlas
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the local development server:

   ```bash
   npm run dev
   ```

4. Open `http://localhost:5173` in your browser.

### Building for Production Locally

```bash
npm run build
npm run preview
```

The static production files are generated in the `dist/` folder.

### Refreshing Metadata (Optional)

The repository already includes the full pre-built static JSON catalog in `public/data/`, so you do **not** need to run the extractor before deploying. If you want to refresh the data after a future Oracle quarterly release:

```bash
# Fast subset (~419 core cross-pillar tables & views, ~30 seconds)
npm run extract:poc

# Single pillar (Financials only, ~4,100 objects)
npm run extract:financials

# Full catalog (all 7 pillars, 23,063 objects, ~15 minutes on first run; cached in .cache/)
npm run extract:all
```

---

## Step-by-Step Deployment Instructions

FusionAtlas is a 100% static website (`dist/`). No server, database, or environment variables are required.

The largest file in `public/data/` is `15.3 MB` (`catalog.json`), which fits comfortably within the free-tier static hosting limits of Cloudflare Pages (25 MB/file), Vercel, Netlify, and GitHub Pages.

### Option 1: Deploy to Cloudflare Pages (Recommended — Fast Global CDN, Free)

1. Push your repository to GitHub (`https://github.com/pvsairam/FusionAtlas`).
2. Sign in to the [Cloudflare Dashboard](https://dash.cloudflare.com/) and go to **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Authorize GitHub and select the **FusionAtlas** repository.
4. Enter these build settings:
   - **Production branch:** `main`
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
5. Click **Save and Deploy**.
6. Wait 1–2 minutes for the build to finish. Cloudflare will give you a live HTTPS URL (for example, `https://fusionatlas.pages.dev`), and every future push to `main` will redeploy automatically.

### Option 2: Deploy to Vercel

1. Sign in to [Vercel](https://vercel.com/) with your GitHub account.
2. Click **Add New…** → **Project** and import **pvsairam/FusionAtlas**.
3. Verify the detected settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Install Command:** `npm install`
4. Click **Deploy**.
5. Once the build finishes, Vercel publishes your live site automatically on `https://<project>.vercel.app`.

### Option 3: Deploy to Netlify

1. Sign in to [Netlify](https://app.netlify.com/) with GitHub.
2. Click **Add new site** → **Import an existing project** → **GitHub** and pick **FusionAtlas**.
3. Set the build configuration:
   - **Branch to deploy:** `main`
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
4. Click **Deploy site**.

### Option 4: Deploy to GitHub Pages (Subpath Hosting)

Because GitHub Pages serves project repositories at `https://pvsairam.github.io/FusionAtlas/`, pass the `--base` flag when building so asset and data paths resolve under `/FusionAtlas/`:

1. In your repository on GitHub, open **Settings** → **Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Add `.github/workflows/deploy.yml` with the following workflow:

   ```yaml
   name: Deploy to GitHub Pages

   on:
     push:
       branches: [main]
     workflow_dispatch:

   permissions:
     contents: read
     pages: write
     id-token: write

   jobs:
     build-and-deploy:
       environment:
         name: github-pages
         url: ${{ steps.deployment.outputs.page_url }}
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v4
         - uses: actions/setup-node@v4
           with:
             node-version: 20
             cache: npm
         - run: npm ci
         - run: npx tsc -b && npx vite build --base=/FusionAtlas/
         - uses: actions/configure-pages@v5
         - uses: actions/upload-pages-artifact@v3
           with:
             path: dist
         - id: deployment
           uses: actions/deploy-pages@v4
   ```

4. Push to `main`. After the workflow finishes, the site will be live at `https://pvsairam.github.io/FusionAtlas/`.

---

## Project Structure

```text
FusionAtlas/
├── index.html                        # App entry HTML & SVG favicon
├── scripts/
│   ├── extract-oracle-docs.mjs       # Offline Oracle Help Center extractor & join builder
│   └── bridges.json                  # Curated conditional/polymorphic Oracle Fusion joins
├── public/data/
│   ├── manifest.json                 # Catalog summary & pillar counts
│   ├── catalog.json                  # Compact table catalog & 22,002 relationships
│   ├── columns-index.json            # Lazy-loaded global column search index
│   └── modules/*.json                # 150 on-demand module files (columns, indexes, view SQL)
└── src/
    ├── data/loader.ts                # Static JSON loader & module cache
    ├── engine/                       # Subgraph builder, layout, SQL generator, PNG/SVG export
    ├── components/                   # Search modal, Join Path Finder, Sidebar, Inspector, JoinPopover
    └── variants/liam/                # Main canvas workspace, table cards, connectors, theme tokens
```

## Notes & Limitations

- Oracle Fusion Cloud documentation does not publish foreign keys for every table (for example, `XLA_AE_LINES` lists no foreign keys in Oracle's official page). When a table has no documented foreign keys, FusionAtlas tells you clearly in the inspector and shows any verified bridges, view-mined joins, or same-module inferred matches instead of making up relationships.
- Same-module inferred joins are heuristic matches based on primary key column names; always double-check cardinality and business filters before running production queries.
