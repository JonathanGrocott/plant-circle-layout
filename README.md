# Plant Circle Spatial

Web-first Next.js PWA for Plant Circle teams to annotate imported 3D floor plans and run recurring plant-care workflows.

## What This MVP Includes

- GLB-only model intake (`.glb`) with validation and bounds extraction.
- Site-aware intake: choose an existing site or type a new site name to auto-create it during import.
- Plan/revision model with immutable revision history.
- 3D marker placement on model surfaces (species + notes + status).
- Marker editing for `ADMIN`/`DESIGNER` (click marker in 3D or list to edit details).
- Marker photo uploads with in-scene image rendering for proposal realism.
- Proposal publishing with expiring read-only share links (`/s/:token`).
- Recurring care task generation endpoint (cron-ready).
- Daily task completion workflow.
- Offline mutation queue (IndexedDB) with sync endpoint (`/api/sync`).
- Role model: `ADMIN`, `DESIGNER`, `CARE`.
- Auth via NextAuth (Google + Email magic link when configured, dev credentials fallback in non-production).
- Plan deletion workflow for `ADMIN`/`DESIGNER` (removes plan, revisions, markers, tasks, shares, and local object files).

## Stack

- Next.js App Router + TypeScript + Tailwind v4
- React Three Fiber / Three.js / Drei
- Prisma + SQLite (local dev)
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

3. Generate and sync database schema

```bash
npm run db:generate
npm run db:push
```

4. Seed demo org/users/sites

```bash
npm run db:seed
```

5. Start the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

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

1. Import GLB and attach it to an existing site.
2. Import GLB with a new site name and confirm new site appears on future imports.
3. Open a plan, place marker, click marker, edit details, and save.
4. Upload a marker image and confirm:
   - it appears in the marker side panel
   - it appears as a sprite in the 3D scene
5. Publish proposal and open share link in read-only mode.
6. Delete a plan and confirm it is removed from the plans index.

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
- `POST /api/plans/:id/shares`
- `GET /s/:token` (page)
- `GET /api/tasks?assignee=&date=`
- `POST /api/tasks/:id/complete`
- `POST /api/sync`
- `GET|POST|PUT /api/cron/recurrence`

## Cron Setup (Vercel)

`vercel.json` includes a daily cron hitting:

- `/api/cron/recurrence`

Protect cron by setting `CRON_SECRET`. The endpoint accepts either:

- `Authorization: Bearer <CRON_SECRET>`
- `x-cron-secret: <CRON_SECRET>`

## Tests

```bash
npm run test
npm run test:e2e
```

## Notes

- Storage is file-based under `data/uploads` for local MVP development.
- Production should replace local storage with EU-region object storage and signed uploads.
- GLB-only import is intentional for MVP. Multi-format conversion (FBX/OBJ/USDZ/STL/PLY/LAS) is a Phase 2 extension.
- The UI theme aligns with Plant Circle visual direction (serif headings, warm-neutral backgrounds, botanical imagery).
