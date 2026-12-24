# 01 — Repository audit and frontend foundation

Inspect the existing frontend path and local tooling. As of the instruction setup, `frontend/` contains the instruction packet. Preserve those files when initializing the app.

## Implementation

- Set up one React + Vite + TypeScript app in `frontend/`. Follow the repository's npm convention. Add Tailwind CSS, shadcn/ui, Lucide React and Motion. Add MapLibre, Zustand and the API clients when their tasks need them.
- Set up shared design tokens from the frontend design skill. Use white surfaces, crisp borders and indigo `#312782` for primary actions. Reserve red `#E20613` for active alerts. Apply the tabular numerals pattern to operational figures. Prefer useful labels and restrained transitions.
- Add a small responsive app shell, a visible simulation label for the demo and the scripts needed to develop, typecheck and build. Keep the first shell focused on the next map task.

## Acceptance criteria

- [ ] The app shell opens on phone and desktop widths. A themed shadcn/ui control has visible keyboard focus and an accessible label.
- [ ] Typecheck and production build pass. Record the actual Node and package manager versions, scripts and browser check.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
