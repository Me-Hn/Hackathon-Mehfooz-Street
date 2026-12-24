# 11 — Optional 3D ambulance showcase

Start after the core demo is approved and the owner selects this visual follow-up.

## Implementation

- Add an ambulance showcase to an entry view or an on-demand detail panel, using an original or authorized asset. Keep the MapLibre dispatch canvas and operational controls independent of the scene.
- Lazy-load Three.js, React Three Fiber and the model with the optional scene. Provide a static fallback during loading and when the model or WebGL is unavailable. Respect reduced motion.
- Use restrained lighting and motion consistent with the existing white and indigo interface.

## Acceptance criteria

- [ ] A dispatch page load does not request Three.js, the R3F scene or the model. Opening the showcase loads them separately.
- [ ] Slow loading, a failed model request or a disabled showcase leaves the dispatch flow usable. The showcase has a working static fallback when its WebGL context cannot start.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
