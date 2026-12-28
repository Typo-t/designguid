# Deliverables: Motion & Interaction

This guide defines motion principles, scroll-reveal mechanics, interactive hover states, and performance constraints.

---

## 1. Motion Principles
* **Purpose-Driven:** Movement must guide the eye or provide visual feedback. Never animate purely for decoration.
* **Centralized Tokens:** Never hardcode ad-hoc durations or easing curves. Always reference `:root` motion tokens from `GUIDES/KERN/design-tokens-mini.md`.
* **Organic Easing:** Standard transitions use custom cubic-bezier curves mimicking physical momentum rather than linear mechanical speed:
  - Default curve (`--ease-smooth-out`): `cubic-bezier(0.22, 1, 0.36, 1)` (organisch / out-quint)
  - Spring curve (`--ease-spring`): `cubic-bezier(0.34, 1.56, 0.64, 1)` (for button clicks, badge pops, interactive hover springs)
* **Asymmetric Open/Close Timing:** Enter/open animations are slightly longer (`200–300ms`) with `--ease-smooth-out` so changes feel deliberate; exit/close animations are snappier (`150ms`) so the UI stays responsive.
* **Namespaced & Framework-Agnostic:** Prefix reusable transition classes with `t-*` (e.g., `.t-modal`, `.t-dropdown`, `.t-card-resize`, `.t-icon-swap`, `.t-shake`) to avoid style collisions across vanilla HTML/CSS, React, Tailwind, etc.
* **Reduced Motion First:** Every transition primitive must include a `@media (prefers-reduced-motion: reduce)` guard so reduced-motion users get instant, layout-safe state changes.

---

## 2. Scroll-Reveal Pattern
All major content elements (headings, cards, grids) should slide or scale smoothly into view as the user scrolls.

### CSS Reveal States
```css
/* Base hidden state */
[data-reveal] {
  opacity: 0;
  transform: translateY(24px);
  transition: opacity 0.6s cubic-bezier(0.22, 1, 0.36, 1),
              transform 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}

/* Revealed state */
[data-reveal].is-visible {
  opacity: 1;
  transform: translateY(0);
}

/* Staggered load delays for lists */
[data-reveal]:nth-child(1) { transition-delay: 0ms; }
[data-reveal]:nth-child(2) { transition-delay: 80ms; }
[data-reveal]:nth-child(3) { transition-delay: 160ms; }
```

### JavaScript Observer (High Performance)
Do not use standard scroll listeners for animations. Use `IntersectionObserver`:

```js
const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target); // Animates once
      }
    });
  },
  {
    threshold: 0.12,
    rootMargin: '0px 0px -40px 0px',
  }
);

document.querySelectorAll('[data-reveal]').forEach((el) => {
  revealObserver.observe(el);
});
```

---

## 3. Parallax Hero Background
* Backgrounds move at a slower speed than the page content.
* Always enforce GPU-rendering using `will-change: transform`.
* Ensure a dark/gradient overlay is placed on top of the image to ensure clear contrast for hero text.

---

## 4. Standardized Motion Tokens & transitions.dev (Free Tier)

This framework standardizes the **Free Tier** of [`transitions.dev`](https://github.com/Jakubantalik/transitions.dev) (by Jakub Antalik) for reusable UI state transitions.

> **Tier & License Note:** Only the **Free tier** is standardized here (Paid/Pro assets are intentionally excluded). Free-tier transitions are licensed for unlimited personal and commercial end-products, provided the library itself is not repackaged or resold as a competing animation kit.

### Free CLI (No Account / No API Key Required)
```bash
npx transitions-dev list          # List available transition primitives
npx transitions-dev add <name>    # Copy a single free transition into your project
npx transitions-dev add --free    # Copy all free transitions at once
```

### Architecture Conventions
- **Centralized `:root` Tokens:** All durations, easings, scales, and blur offsets live on `:root` (mirrored in `GUIDES/KERN/design-tokens-mini.md`). Never hardcode ad-hoc values.
- **Namespaced Classes (`t-*`):** Every primitive uses a `t-` prefix (`.t-modal`, `.t-dropdown`, `.t-card-resize`, `.t-icon-swap`, `.t-shake`, etc.) to prevent CSS collisions.
- **Framework-Agnostic CSS:** Works identically in vanilla HTML/CSS, React, Tailwind, or any component framework.
- **Built-in Reduced Motion:** Every primitive pairs its animation with `@media (prefers-reduced-motion: reduce)` for instant, layout-safe state changes.

### `:root` Motion Tokens
```css
:root {
  /* Shared organic easings */
  --ease-smooth-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);

  /* Asymmetric duration scale (open > close) */
  --dur-fast: 150ms;  /* close/exit states, quick micro-feedback */
  --dur-base: 250ms;  /* open states, modals, panels */
  --dur-slow: 400ms;  /* complex transitions, digit flips, error shakes */

  /* Component-specific tokens */
  --resize-dur: 300ms;
  --dropdown-open-dur: 200ms;
  --dropdown-close-dur: 150ms;
  --modal-open-dur: 250ms;
  --modal-close-dur: 150ms;
  --modal-scale: 0.96;
  --digit-dur: 500ms;
  --digit-stagger: 40ms;
  --digit-blur: 4px;
  --shake-dur: 400ms;
}
```

---

## 5. Core Free Transition Primitives Catalog

| # | Primitive (`transitions.dev`) | Class Prefix | Behavior & Use Case |
|---|---|---|---|
| 1 | `card-resize` | `.t-card-resize` | Smooth width/height container resizing on state or layout change |
| 2 | `number-pop-in` | `.t-number-pop` | Digit flip with vertical blur & per-digit stagger (`--digit-dur`, `--digit-stagger`, `--digit-blur`) |
| 3 | `notification-badge` | `.t-badge` | Diagonal slide-in with spring dot pop (`--ease-spring`) |
| 4 | `text-states-swap` | `.t-text-swap` | Vertical in-place text state swap (e.g., Copy → Copied) with subtle blur |
| 5 | `menu-dropdown` | `.t-dropdown` | Origin-aware scaling open/close (`transform-origin` anchored to trigger) |
| 6 | `modal` | `.t-modal` | Centered scale-up (`0.96 → 1`) on open (`250ms`), faster scale-down on close (`150ms`) |
| 7 | `panel-reveal` | `.t-panel` | Off-canvas / side panel slide with subtle cross-blur |
| 8 | `page-side-by-side` | `.t-page-slide` | Directional forward/backward slide for multi-step flows or list-to-detail views |
| 9 | `icon-swap` | `.t-icon-swap` | In-place icon cross-fade with scale & subtle blur |
| 10 | `success-check` | `.t-success-check` | Confirmation checkmark with fade, subtle rotate, blur, and SVG stroke draw |
| 11 | `avatar-group-hover` | `.t-avatar-group` | Interactive stack where hovered item springs up and neighbors yield |
| 12 | `error-state-shake` | `.t-shake` | Horizontal input shake for validation errors with auto-revert |

Additional free UI patterns available via the same `t-*` convention and `:root` tokens: **tooltips**, **sliding tabs**, **skeleton loaders**, **shimmer**, **accordions**, **toasts**, and **toggles**.

### Copy-Ready CSS Patterns (Essential UI States)

```css
/* 1. Modal — asymmetric open (250ms) / close (150ms), scale 0.96 -> 1 */
.t-modal {
  opacity: 0;
  transform: scale(var(--modal-scale));
  pointer-events: none;
  transition: opacity var(--modal-close-dur) var(--ease-smooth-out),
              transform var(--modal-close-dur) var(--ease-smooth-out);
}
.t-modal[data-state="open"] {
  opacity: 1;
  transform: scale(1);
  pointer-events: auto;
  transition: opacity var(--modal-open-dur) var(--ease-smooth-out),
              transform var(--modal-open-dur) var(--ease-smooth-out);
}

/* 2. Menu Dropdown — origin-aware scaling open/close */
.t-dropdown {
  opacity: 0;
  transform: scale(0.94);
  transform-origin: var(--dropdown-origin, top right);
  pointer-events: none;
  transition: opacity var(--dropdown-close-dur) var(--ease-smooth-out),
              transform var(--dropdown-close-dur) var(--ease-smooth-out);
}
.t-dropdown[data-state="open"] {
  opacity: 1;
  transform: scale(1);
  pointer-events: auto;
  transition: opacity var(--dropdown-open-dur) var(--ease-smooth-out),
              transform var(--dropdown-open-dur) var(--ease-smooth-out);
}

/* 3. Card Resize — smooth container dimension change */
.t-card-resize {
  overflow: hidden;
  transition: width var(--resize-dur) var(--ease-smooth-out),
              height var(--resize-dur) var(--ease-smooth-out);
}

/* 4. Panel Reveal — off-canvas slide with subtle cross-blur */
.t-panel {
  opacity: 0;
  filter: blur(4px);
  transform: translateX(100%);
  pointer-events: none;
  transition: transform var(--dur-fast) var(--ease-smooth-out),
              opacity var(--dur-fast) var(--ease-smooth-out),
              filter var(--dur-fast) var(--ease-smooth-out);
}
.t-panel[data-state="open"] {
  opacity: 1;
  filter: blur(0);
  transform: translateX(0);
  pointer-events: auto;
  transition: transform var(--dur-base) var(--ease-smooth-out),
              opacity var(--dur-base) var(--ease-smooth-out),
              filter var(--dur-base) var(--ease-smooth-out);
}

/* 5. Icon Swap & Text State Swap — in-place cross-fade with scale/blur */
.t-icon-swap,
.t-text-swap {
  transition: opacity var(--dur-fast) var(--ease-smooth-out),
              transform var(--dur-fast) var(--ease-smooth-out),
              filter var(--dur-fast) var(--ease-smooth-out);
}
.t-icon-swap[data-state="exiting"] {
  opacity: 0;
  transform: scale(0.8);
  filter: blur(2px);
}
.t-text-swap[data-state="exiting"] {
  opacity: 0;
  transform: translateY(-6px);
  filter: blur(2px);
}

/* 6. Success Check — fade, subtle rotate, blur + SVG stroke draw */
.t-success-check {
  animation: t-check-in var(--dur-base) var(--ease-smooth-out) both;
}
.t-success-check path {
  stroke-dasharray: 24;
  stroke-dashoffset: 24;
  animation: t-check-draw var(--dur-base) var(--ease-smooth-out) 60ms forwards;
}
@keyframes t-check-in {
  from { opacity: 0; transform: scale(0.85) rotate(-8deg); filter: blur(2px); }
  to   { opacity: 1; transform: scale(1) rotate(0); filter: blur(0); }
}
@keyframes t-check-draw {
  to { stroke-dashoffset: 0; }
}

/* 7. Avatar Group Hover — hovered item springs up, neighbors yield */
.t-avatar-group > * {
  transition: transform var(--dur-base) var(--ease-spring);
}
.t-avatar-group > *:hover {
  transform: translateY(-4px) scale(1.08);
  z-index: 2;
}
.t-avatar-group > *:hover + * {
  transform: translateX(6px);
}

/* 8. Error State Shake — horizontal validation feedback with auto-revert */
.t-shake[data-state="error"] {
  animation: t-shake var(--shake-dur) var(--ease-smooth-out);
}
@keyframes t-shake {
  0%, 100% { transform: translateX(0); }
  20%      { transform: translateX(-6px); }
  40%      { transform: translateX(6px); }
  60%      { transform: translateX(-4px); }
  80%      { transform: translateX(4px); }
}

/* Mandatory Reduced-Motion Guard for all t-* primitives */
@media (prefers-reduced-motion: reduce) {
  [class*="t-"],
  [class*="t-"] * {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    filter: none !important;
  }
}
```

---

## 6. UX Verification Checklist
- [ ] Motion is completely disabled or instant/layout-safe if the user prefers reduced motion.
  ```css
  @media (prefers-reduced-motion: reduce) {
    [data-reveal] {
      opacity: 1;
      transform: none;
      transition: none;
    }
  }
  ```
- [ ] All durations and easings come from `:root` motion tokens (no ad-hoc magic numbers) and follow asymmetric open (`200–300ms`) vs. close (`150ms`) timing.
- [ ] Reusable transitions use the `t-*` namespace and only Free-tier `transitions.dev` primitives.
- [ ] No animations trigger layout shifts (CLS) that hurt performance scores.
- [ ] Interactive elements (buttons, links) have active press-scaling states (`transform: scale(0.96)`) for immediate physical feedback.

---

## 7. State of the Art 2026 (View Transitions & Scroll-driven)
Modern, GPU-friendly motion without heavy JS:
- **View Transitions API:** animate state/route changes so shared elements move *through* the transition instead of hard-cutting (`document.startViewTransition(...)`; cross-document transitions via `@view-transition`). This is the primary tool for premium page-level continuity.
- **Scroll-driven animations (CSS):** use `animation-timeline: view()` / `scroll()` for reveal and parallax instead of `IntersectionObserver`/scroll listeners where supported — runs off the main thread.
- **Spring / physics easing** as a brand signature curve, shared as a token.
- **Always** guard everything behind `prefers-reduced-motion: reduce` — the signature must still work reduced.

```css
@media (prefers-reduced-motion: no-preference) {
  [data-reveal] {
    animation: reveal linear both;
    animation-timeline: view();
    animation-range: entry 0% cover 30%;
  }
}
```
