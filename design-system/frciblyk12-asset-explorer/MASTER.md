# FrciblyK12 Asset Explorer Design System

This file is the production source of truth for the FrciblyK12 frontend. Page-specific files under `pages/` may override it only when a workflow has a proven need.

## Product Direction

- Pattern: asset explorer and operations workbench, not a marketing dashboard.
- Audience: operators repeatedly scanning accounts, resources, tasks, and system state.
- Layout: top search/tool bar, left resource tree, dense central workspace, contextual inspector only when useful.
- Density: 9/10. Preserve scanability with alignment, separators, and restrained typography instead of oversized spacing.
- Motion: 2/10. Use 120-180ms state transitions; no decorative entrance animation.

## Tokens

| Role | Light | Dark |
| --- | --- | --- |
| Primary | `#1f6b4f` | `#2f8b68` |
| Background | `#f3f6f4` | `#111815` |
| Surface | `#ffffff` | `#18211d` |
| Pane | `#f7f9f8` | `#1e2924` |
| Border | `#d7dfda` | `#32443a` |
| Heading | `#10221a` | `#f4f8f6` |
| Body | `#1c3027` | `#e4ece8` |
| Muted | `#66796f` | `#8fa399` |
| Destructive | `#c93636` | `#f87171` |

- Radius: 3px, 4px, 6px, 8px. Do not introduce pill shapes except compact status indicators.
- Shadow: none on ordinary pages, toolbars, metrics, tables, or sections. Shadows are reserved for overlays and floating dialogs.
- Spacing: 4, 6, 8, 10, 12, 16, 20, 24px.
- Typeface: local system sans stack. Do not depend on remote fonts.
- Letter spacing: zero. Do not use viewport-scaled type.

## Module Rules

- `AppShell`: owns viewport height, navigation drawer, top bar, and workspace scroll.
- `PageScaffold`: owns route title, breadcrumb, description, and fixed-workspace behavior.
- `PageToolbar`: owns workflow actions and filters, not a second page title.
- `MetricGrid`: one shared surface with separators; KPI items are not independent floating cards.
- `SectionCard`: a framed operational section with flat surface and explicit header divider.
- `DataTableShell`: owns table overflow and scroll; mobile may scroll the table horizontally without making the document overflow.
- `StateNotice`: uses icon/text plus a colored edge. Never rely on color alone.

## Interaction And Accessibility

- All functionality must be keyboard reachable; visual tab order must match DOM order.
- Provide a skip link and a visible focus ring.
- Touch targets are at least 44px on coarse pointers; dense desktop controls may be 32-40px.
- Icon-only controls require an accessible name and tooltip/title where meaning is not obvious.
- Support `prefers-reduced-motion`.
- Maintain at least 4.5:1 text contrast.
- Validate at 375, 390, 768, 1024, and 1440px without document-level horizontal overflow.

## Performance

- Route pages remain lazy-loaded.
- Do not add animation libraries for shell transitions.
- Memoize only measured expensive list rows; do not memoize trivial controls.
- Paginate or virtualize large datasets and reserve fixed dimensions for table controls to prevent layout shift.

## Forbidden Patterns

- No gradients, decorative blobs, glass panels, oversized hero text, or nested cards.
- No fake search/help/notification controls.
- No global overrides of Tailwind utility classes.
- No remote font dependency.
- No permanent inspector on narrow viewports.
