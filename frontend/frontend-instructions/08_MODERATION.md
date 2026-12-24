# 08 — Suspicious-report moderation

Add a separate moderator workspace for the backend's existing flag queue.

## Implementation

- Use `GET /moderation/queue` to render reviewable signals. Show only backend-authorized fields with enough context to decide. Keep this queue independent of dispatch and of duplicate linking.
- Submit `DISMISS`, `INVESTIGATE` or `REVIEWED` with a reason to `POST /moderation/flags/:id/review`. Refresh the queue after success and handle denied access and conflicts with clear feedback.
- Keep empty, loading and unavailable states distinct. Treat flags as signals for review.

## Acceptance criteria

- [ ] A moderator can open a fictional flag, submit a reason and see the resulting review state.
- [ ] An unrelated user cannot load the queue. An open flag leaves dispatch and tracking usable.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
