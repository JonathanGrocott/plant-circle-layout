# Plant Circle Layouts

Web-first Next.js PWA for Plant Circle teams to annotate imported 3D floor plans and run recurring plant-care workflows.

## Product Flows

- Updated user stories and flow definitions: [docs/user-stories.md](docs/user-stories.md)

## What This MVP Includes

- GLB and glTF model intake (`.glb`, `.gltf`) with validation and bounds extraction.
- Site-aware intake: choose an existing site or type a new site name to auto-create it during import.
- Plan/revision model with immutable revision history.
- 3D marker placement on model surfaces (species + notes + status).
- Marker editing for `ADMIN`/`DESIGNER` (click marker in 3D or list to edit details).
- Marker photo uploads with in-scene image rendering for proposal realism.
- Automatic plant image lookup from Plant Circle catalog during marker creation (plus manual "Auto from Plant Circle" in marker editor).
- Proposal publishing with expiring read-only share links (`/s/:token`).
- Recurring care task generation endpoint (cron-ready).
- Daily task completion workflow, including deep-link from task to exact 3D marker and in-workspace task completion.
- Care task proof-photo uploads from both task board and workspace completion flow (with latest photo reflected on marker media).
- Care-aware marker overlays (due/open/clear) and per-marker care history in the workspace side panel.
- Offline mutation queue (IndexedDB) with sync endpoint (`/api/sync`).
- Role model: `ADMIN`, `DESIGNER`, `CARE`.
- Auth via NextAuth (Google + Email magic link when configured, dev credentials fallback in non-production).
- Plan deletion workflow for `ADMIN`/`DESIGNER` (removes plan, revisions, markers, tasks, shares, and local object files).

## Stack

- Next.js App Router + TypeScript + Tailwind v4
- React Three Fiber / Three.js / Drei
- Prisma + PostgreSQL (Neon on Vercel, local Postgres for offline testing)
- NextAuth + Prisma Adapter
- Vitest + Playwright

## Quick Start

1. Install dependencies

```bash
npm install
```

2. Create environment file

```bash
cp .env.example .env
```

3. Start local Postgres for offline testing

```bash
npm run db:up
```

4. Generate and sync database schema

```bash
npm run db:generate
npm run db:push
```

5. Seed demo org/users/sites

```bash
npm run db:seed
```

6. Start the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Useful local DB commands:

```bash
npm run db:logs   # tail Postgres logs
npm run db:down   # stop local Postgres
```

## Demo Login

In development, use `Development Login` on `/auth/signin` with any email (for example `admin@plantcircle.local`).

Seeded demo users:

- `admin@plantcircle.local`
- `designer@plantcircle.local`
- `care@plantcircle.local`

## Local QA Checklist

Run these checks before pushing:

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Then verify these key product flows manually:

1. Import GLB or embedded glTF and attach it to an existing site.
2. Import GLB or embedded glTF with a new site name and confirm new site appears on future imports.
3. Open a plan, place marker, click marker, edit details, and save.
4. Upload a marker image and confirm:
   - it appears in the marker side panel
   - it appears as a sprite in the 3D scene
5. Open `Care Tasks`, click `Open Plant in 3D`, confirm the matching marker is selected, then complete the task from the workspace panel.
6. Publish proposal and open share link in read-only mode.
7. Delete a plan and confirm it is removed from the plans index.

## Care Flow Smoke Test (Local)

When validating the “living document” workflow manually, verify these exact steps:

1. Create or open a plan and ensure at least one marker has `wateringCadenceDays` set.
2. Publish the active revision (`Publish + Share`), which marks that revision as `PUBLISHED`.
3. Trigger recurrence (local): call `POST /api/cron/recurrence` with `x-cron-secret` header.
4. Open `Care Tasks` and click `Open Plant in 3D` on the task card.
5. Complete the task in the workspace `Care Checklist` panel.
6. Confirm marker care state updates (due/open/clear, last completed timestamp).

If tasks do not appear, use:

- `GET /api/tasks?markerId=<markerId>&status=OPEN&dateWindow=all&planId=<planId>`

to confirm whether tasks exist for that marker independently of UI filters.

## Core API Contracts

Implemented route handlers:

- `POST /api/models/upload-url`
- `POST /api/models/finalize`
- `GET /api/plans/:id`
- `DELETE /api/plans/:id`
- `POST /api/plans/:id/revisions`
- `POST /api/plans/:id/markers`
- `PATCH /api/markers/:id`
- `DELETE /api/markers/:id`
- `POST /api/markers/:id/photos`
- `POST /api/markers/:id/auto-photo`
- `POST /api/plans/:id/shares`
- `GET /s/:token` (page)
- `GET /api/tasks?assignee=&date=&markerId=&planId=&status=&dateWindow=`
- `POST /api/tasks/:id/complete`
- `POST /api/sync`
- `GET|POST|PUT /api/cron/recurrence`

## Cron Setup (Vercel)

`vercel.json` includes a daily cron hitting:

- `/api/cron/recurrence`

Protect cron by setting `CRON_SECRET`. The endpoint accepts either:

- `Authorization: Bearer <CRON_SECRET>`
- `x-cron-secret: <CRON_SECRET>`

## Vercel + Neon Setup (V1)

1. In Vercel, add Neon from Marketplace and provision a Postgres database.
2. Set `DATABASE_URL` in Vercel project environment variables using the Neon connection string.
3. Set `BLOB_READ_WRITE_TOKEN` in Vercel project environment variables (from Vercel Blob) for durable model storage and large `.glb` uploads.
4. Deploy. On first deploy (or after schema changes), run:

```bash
npm run db:push
```

from your machine against that database URL.

## Tests

```bash
npm run test
npm run test:e2e
```

E2E now includes:

- `tests/e2e/smoke.spec.ts`: sign-in shell renders.
- `tests/e2e/care-flow.spec.ts`: uploads a valid GLB fixture, creates marker/cadence, publishes revision, runs recurrence, opens exact marker flow, completes care, and verifies status updates.

## Notes

- Local development stores uploads under `data/uploads`.
- On Vercel, set `BLOB_READ_WRITE_TOKEN` to enable direct client uploads to Blob (avoids 4.5MB function body limits) and durable file storage.
- `.glb` and embedded `.gltf` are supported in MVP. Multi-format conversion (FBX/OBJ/USDZ/STL/PLY/LAS) remains a Phase 2 extension.
- The UI theme aligns with Plant Circle visual direction (serif headings, warm-neutral backgrounds, botanical imagery).
