# Plant Circle User Stories And Flow Updates

Last updated: April 15, 2026

## Use Case 1: Admin Layout Authoring

### User Story
As a Plant Circle admin/designer, I can import a site scan, place plant markers, and define baseline care settings so the workspace is deployment-ready.

### Current Support
- Model import for `.glb` and embedded `.gltf`.
- Marker placement in 3D.
- Marker details: species, notes, light needs, pot size, watering cadence.
- Marker photos and auto-photo lookup from Plant Circle catalog.
- Revision lifecycle with draft/publish behavior.

### Acceptance Criteria
1. Admin can import a new model and attach it to a site.
2. Admin can place/edit/delete markers on the current revision.
3. Admin can publish a revision that downstream users can consume for care workflows.

## Use Case 2: Client Show-And-Tell

### User Story
As a Plant Circle admin/designer, I can share a read-only proposal link with clients to review the plan layout and plant intent.

### Current Support
- Publish-and-share flow with expiring tokenized links (`/s/:token`).
- Read-only 3D view with marker context.

### Acceptance Criteria
1. Admin can generate a share link from a published revision.
2. Client can open the link without edit permissions.
3. Link access can be time-limited and revoked.

## Use Case 3: Care Team Execution And Feedback Loop

### User Story
As a Plant Circle care employee, I can open assigned or due work, navigate to exact plants in 3D, complete care tasks, and feed updates back to the plan so admins can monitor plan health.

### Current Support
- Active care task list.
- Deep-link from task to exact marker in plan workspace.
- Marker-level task completion and care-state overlays.
- Completion events update marker/task state and are visible to admins.

### Gap: Task Definition Model Is Marker-Cadence-Only
Today, recurring tasks are generated from `wateringCadenceDays` with a default checklist template. There is no explicit per-plan (or per-site) care task template that admins can define.

### Gap: Care Completion Photo Capture Is Not First-Class
Task completion accepts `proofPhotos`, but the current UI completes with an empty array and does not provide a care-user photo upload flow.

## Recommended Product Updates

## 1) Plan Care Template (Admin-Managed)
- Add a plan-level care template that defines reusable checklist steps and optional cadence guidance.
- Allow marker-level override/inheritance:
  - Marker can inherit plan template.
  - Marker can add/remove custom steps.
- Use the resolved template when generating recurring tasks.

Suggested data model direction:
- `PlanCareTemplate` (per plan, versioned with revision or scoped to active plan).
- `PlantMarker` fields:
  - `careTemplateMode`: `INHERIT` | `CUSTOM`
  - `careChecklistOverride`: JSON array (optional)

## 2) Care Completion With Recent Photo
- Add a care-user-safe upload flow for task proof photos.
- Attach photos to task completion (`proofPhotos`) and optionally promote latest photo to marker preview.
- Keep audit trail:
  - Who uploaded
  - Timestamp
  - Task reference

Suggested UX behavior:
1. Care user taps `Complete Task`.
2. Optional `Add recent photo` step (camera/upload).
3. Submit completion with checklist confirmation + photo(s).
4. Marker card shows `Last cared` and latest proof image.

## 3) Admin Visibility Of Operational Health
- Add per-plan summary tiles:
  - Open tasks
  - Overdue tasks
  - Completed today
  - Markers missing recent photo
- Add marker freshness indicator based on latest completion photo timestamp.

## Delivery Phasing

### Phase A (Fastest Value)
1. Add task completion photo upload in workspace and task board.
2. Store/show latest proof photo on marker detail.

### Phase B
1. Add plan-level care template UI + API.
2. Generate tasks from template + marker overrides.

### Phase C
1. Add admin health dashboard metrics and SLA indicators.

## Definition Of Done For These Updates
1. Admin can define default checklist steps once per plan.
2. Care user can complete task with optional recent photo from both task board and workspace.
3. Completed care updates are visible on marker and task history without manual refresh side effects.
4. E2E test coverage includes:
   - Template creation and inheritance.
   - Task completion with photo.
   - Admin visibility of updated state.
