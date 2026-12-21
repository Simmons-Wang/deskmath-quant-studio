# Design System — DeskMath Quant Studio

## Visual World (Operate Mode)
Institutional Quant Desk: calm, crisp, quiet precision. Neutrals carry ~90% of the canvas; cobalt blue serves selection, active states, and the single primary action per view. Semantic green/amber/red appear only for state and P&L, always paired with text or icons.

## Typography
- **UI Sans**: `IBM Plex Sans` (`--font-sans`, weights 400, 500, 600, 700)
- **Data / Equations / Tabular Mono**: `IBM Plex Mono` (`--font-mono`, weights 400, 500, 600, 700; `font-variant-numeric: tabular-nums`) — reserved strictly for equations, numeric readouts, timers, P&L, scores, and code/API keys.
- **Scale** (clear `>= 1.25×` step between title and body; all functional UI text `>= 12px`):
  - Display equation: `clamp(2.25rem, 1.45rem + 3.4vw, 4.4rem)`
  - View title (`.view-title`): `clamp(1.375rem, 1.2rem + 0.55vw, 1.625rem)` (22–26px, weight 600, tracking `-0.02em`)
  - Section title (`.section-title`): `1.0625rem` (17px, weight 600, tracking `-0.01em`)
  - Body: `0.9375rem`–`1rem` (15–16px, line-height 1.5)
  - Meta / labels / pills / nav: `0.75rem`–`0.875rem` (12–14px, never below 12px)

## Color Palette (Light & Dark via `light-dark()`)
### Light
- Canvas: `#f7f8fa` · Surface: `#ffffff` · Subtle: `#f0f3f7` · Hover: `#e6ebf2`
- Borders: hairline `#e2e7ef` · control `#c5cedb` · strong `#8b97aa`
- Text: primary `#101828` · secondary `#475467` · muted `#667085`
- Accent: `#1858a8` · hover `#134688` · soft `#eaf2fc` · fg `#ffffff`
- Status: ok `#0e7a4b` / `#e8f5ee` · warn `#9a5800` / `#fdf3e2` · err `#c22d33` / `#fdeced`

### Dark
- Canvas: `#0c1017` · Surface: `#131923` · Subtle: `#1a2230` · Hover: `#222c3e`
- Borders: hairline `#232c3b` · control `#334057` · strong `#566580`
- Text: primary `#eef2f7` · secondary `#a6b3c7` · muted `#8594ac`
- Accent: `#5b9bff` · hover `#78adff` · soft `#152742` · fg `#08111f`
- Status: ok `#3cd08b` / `#112b20` · warn `#f2b149` / `#2f2310` · err `#ff7070` / `#33181b`

## Spacing & Rhythm (4px Base)
- Tokens: `--space-1` (4px), `--space-2` (8px), `--space-3` (12px), `--space-4` (16px), `--space-5` (20px), `--space-6` (24px), `--space-8` (32px).
- Tight groupings (`8px–12px`), generous section separation (`20px–28px`), always more space above a heading than below it.

## Elevation & Surface Rules
- **Single elevation declaration**: cards and panels use crisp `1px solid var(--border)` without paired soft drop shadows. Only modal dialogs and the active drill stage use `--shadow-md`.
- **Zero nested cards**: inside any bordered `.panel`, separate groups with hairline dividers (`.flat-list` / `.flat-row`, `.divider-top`) or whitespace rather than bordered `.panel-subtle` boxes.
- **Zero side-tab borders**: indicate active/semantic states with soft full background tint, crisp full 1px border, weight, or icon/label—never a thick left/right bar.
- **Radii**: `--radius-sm` (6px) controls, `--radius-md` (12px) surfaces/cards, `--radius-lg` (16px) active stage/dialogs, pills `999px` for small badges.

## Interaction Primitives
- `.view-header`: title + live concise summary + one primary CTA directly on the canvas.
- `.segmented-control`: quiet tinted container for mutually exclusive options.
- `.disclosure-panel`: native `<details>` progressive disclosure with live muted summary and chevron.
- `.kpi-strip`: unified flat horizontal metric band with hairline dividers (no individual metric boxes).
- `.flat-list` / `.flat-row`: hairline-separated rows for histories, breakdowns, and rules.
- `.btn-ghost`: quiet tertiary action button for secondary utilities.

## Invariants
- Single semantic `<nav className="app-nav">` (5 tabs; fixed bottom `< 860px`, sticky `232px` left rail `>= 860px`).
- Focus Mode hides bottom nav during active drills and games on `< 860px`.
- Touch keypad keeps `inputMode="none"`, `readOnly`, and blurred on coarse pointers.
- Deferred `:user-invalid` validation on all numeric and quote forms.
- Zero horizontal overflow at `390×844` and `1280×800`.
