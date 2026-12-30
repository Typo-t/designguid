# Deliverables: Components & Assets

This guide defines coding standards for reusable components, performance limits for assets, licensing constraints, and state management (skeleton/empty states).

---

## 1. Component Rules & Reuse
* **Component-Zwang:** Code must never be redundant. Extract common patterns (buttons, cards, banners) into modular components.
* **No Magic Numbers:** All margins, paddings, border-radii, and colors must reference HSL/Space tokens.
* **BEM-Lite CSS Class Structure:** 
  - Block: `.card`
  - Element: `.card__title`
  - Modifier: `.card--featured`

---

## 2. Asset Performance Budgets
* **Images:** Must be WebP format. Desktop images < 200KB, mobile images < 100KB. No PNGs or JPGs allowed in production.
* **Videos:** Must be MP4 (H.264). Max 2MB on desktop, 1MB on mobile.
* **Lazy Loading:** Add `loading="lazy"` on all offscreen images (keep it off for LCP hero images).
* **Responsive Images:** Use `<picture>` with `srcset` to match device width.

---

## 3. Allowed Asset Sources
* **Icons:** Must be **Inline SVGs** under open-source licenses (MIT, Apache, ISC).
  - Allowed: Lucide, Heroicons, Phosphor Icons, Tabler Icons, Bootstrap Icons — copied in as inline SVG markup.
  - **Hard rule – no external icons, any host:** loading icons from *any* external source is strictly forbidden — icon CDNs (FontAwesome, Material Icons, Iconify, Boxicons, Remixicon …) and icon-fonts alike, due to GDPR IP-leaks. Enforced by `./check.sh` (blocks deploy).
* **Images:** Must have checked licensing.
  - Allowed: Unsplash, Pexels, Pixabay, Undraw.
  - Forbidden: Adobe Stock, Shutterstock, Getty without active licenses.

---

## 4. UI States (Empty & Loading)
Every dynamic or list component must implement 4 states:
1. **First-Use:** Onboarding guiding text + CTA.
2. **No Results:** Search/Filter empty screen + Reset CTA.
3. **Error:** Load errors + Try Again button.
4. **Cleared:** Content cleared by user + Next Step CTA.

### Skeleton Shimmer Pattern
Always show skeleton screens during loading rather than white flashes. Example skeleton implementation:

```css
.skeleton {
  background: var(--color-neutral-200);
  border-radius: var(--radius-md);
}
@media (prefers-reduced-motion: no-preference) {
  .skeleton {
    background: linear-gradient(
      90deg,
      var(--color-neutral-200) 25%,
      var(--color-neutral-100) 50%,
      var(--color-neutral-200) 75%
    );
    background-size: 200% 100%;
    animation: skeleton-shimmer 1.5s infinite;
  }
}
@keyframes skeleton-shimmer {
  0%   { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
```

---

## 5. Squircles & Continuous Curvature (G2 Continuity)
Traditional CSS `border-radius` creates a G1-continuous curve (a circular arc meeting a straight line). This causes a sudden jump in curvature, which looks visually sharp and cheap. To match premium aesthetics (Apple's hardware/software design language), implement **G2-continuous curvature (Squircles or Superellipses)**, where the transition is completely organic and smooth.

### Implementation Methods:
1. **Figma Export (Recommended for Icons & Custom Badges):**
   - Design components in Figma using **Corner Smoothing** (set to 60%–100% for iOS-like squircle curves).
   - Export the shapes directly as SVGs to preserve the exact bezier curvature.
2. **CSS Percentage Approximation (For Standard Containers & Cards):**
   - For fluid containers, use percentage-based radii instead of absolute pixels to approximate the superellipse curve:
     ```css
     .card {
       border-radius: var(--radius-squircle); /* 28% */
     }
     .badge {
       border-radius: var(--radius-squircle-sm); /* 20% */
     }
     ```
3. **SVG Clip-Path (For Exact Lamé/Superellipse Curves):**
   - Use inline SVG clip-paths to mask HTML containers mathematically:
     ```css
     .premium-wrapper {
       clip-path: url(#squircle-mask);
     }
     ```

---

## 6. Interaction State Matrix
Every interactive element must design its **full** state set — never leave states to the browser default:
`default` · `hover` · `focus-visible` · `active` · `disabled` · `loading` · `error` · (`selected`).
- **`:focus-visible`** for keyboard focus (visible ring, ≥ 2px, contrast ≥ 3:1); never `outline: none` without a replacement.
- **`@media (hover: hover)`** — only apply hover effects on devices that actually hover (don't confuse touch).
- **`:has()`** enables parent-level state without JS.
- Drive states via data attributes/tokens (`[data-state="loading"]`) for consistency across buttons, inputs, cards.

## 7. Depth & Elevation System
- **One consistent light source** (usually top) — all shadows follow it.
- **Elevation tokens** (`--elevation-1…5`): higher = closer, defined by a **layered, slightly tinted** shadow (not a single neutral drop-shadow) *and* surface contrast.
- **Dark-mode elevation via surface lightness** (higher layers get lighter), not heavier shadows.
- **Glass/blur** (`backdrop-filter`) only as a deliberate layer, sparingly, with a fallback. `z-index` is a documented system, not random `9999`.

---

## 8. Concentric Border Radius (Concentricity)
Nested rounded elements (e.g., an image, button, input, or nested card inside a rounded parent container) must never reuse the exact same `border-radius` as their parent — doing so causes uneven, pinched corners. Keep inner and outer curves **concentric** (sharing the same center point):

* **Formula:** `R_inner = R_outer - Padding` (subtract `Border` width as well if the parent has a visible border).
* **Reverse Formula (from inner to outer):** `R_outer = R_inner + Padding`.
* **Fallback when `Padding >= R_outer`:** Clamp cleanly to `0px` (or a small optical minimum such as `var(--radius-sm)`) — never allow negative radii.

```css
.card {
  --card-radius: var(--radius-lg);   /* e.g. 16px */
  --card-pad: var(--space-200);      /* e.g. 8px  */
  --card-border: 1px;

  padding: var(--card-pad);
  border: var(--card-border) solid var(--color-neutral-200);
  border-radius: var(--card-radius);
}

.card__inner {
  /* Concentric inner radius: R_outer - Padding - Border */
  border-radius: max(0px, calc(var(--card-radius) - var(--card-pad) - var(--card-border)));
}
```

---

## 9. Dropdowns, Menus & Popovers: Stay Inside the Frame (Mobile)

**Rule:** No overlay (dropdown, menu, select list, popover, tooltip, date picker) may extend beyond the visible viewport or cause horizontal scroll, at any width from **320px** up. It keeps at least `--overlay-gutter` from every screen edge, and if it is taller than the space available it scrolls **inside itself**. Tokens: `--overlay-gutter`, `--menu-max-inline`, `--sheet-max-block` in `GUIDES/KERN/design-tokens-mini.md`.

### Which pattern per situation
| Situation | Pattern |
|---|---|
| Simple choice (up to ~7 plain options) | Native `<select>`: the OS places and sizes it, best accessibility |
| Menu, actions or rich options at **≤ 768px** (`--bp-mobile`) | **Bottom sheet** (full width, pinned to the bottom), not a small popover under the trigger |
| Menu at **> 768px** | Anchored popover with collision handling (flip/shift), see below |
| Tooltip | Never the only way to read content on touch; short, wrapping, inside the viewport |

### Size: never a fixed width
```css
.menu {
  inline-size: max-content;
  min-inline-size: 0;                       /* flex/grid children may shrink */
  max-inline-size: min(var(--menu-max-inline), calc(100vw - 2 * var(--overlay-gutter)));
  max-block-size: min(var(--sheet-max-block), calc(100svh - 2 * var(--overlay-gutter)));
  overflow-y: auto;                         /* long lists scroll inside the menu */
  overscroll-behavior: contain;             /* no scroll chaining to the page */
  overflow-wrap: anywhere;                  /* long labels wrap instead of widening */
}
```

### Place: from the trigger, toward the free side
- Align to the trigger edge **nearest the screen edge**: trigger in the right half → grow leftwards (`inset-inline-end: 0`), in the left half → grow rightwards (`inset-inline-start: 0`).
- Never `left: 0; width: 300px`, never a centered `translateX(-50%)` menu next to an edge.
- Preferred: **Popover API** (`popover` attribute, renders in the top layer, so no clipping and no z-index fights, light dismiss and Esc included) plus **CSS anchor positioning** with fallbacks:
```css
.trigger { anchor-name: --menu-trigger; }
.menu[popover] {
  position: fixed;
  position-anchor: --menu-trigger;
  position-area: block-end span-inline-end;          /* below the trigger */
  position-try-fallbacks: flip-inline, flip-block;   /* flip when it would leave the viewport */
  margin-block: var(--space-200);
}
```
- Each menu needs its **own** `anchor-name` (two triggers sharing one name anchor to the last one in the DOM). Name it per menu, e.g. via an inline custom property.
- Browser support is recent: check the current Baseline status before relying on anchor positioning, and **always keep a fallback**: wrap it in `@supports (position-anchor: --a)` and use the bottom sheet (below) or a small JS clamp (measure `getBoundingClientRect()`, shift into `[gutter, innerWidth - gutter - width]`, flip upward when the bottom would overflow) everywhere else.

### Bottom sheet (≤ 768px)
```css
@media (max-width: 768px) { /* --bp-mobile */
  .menu[popover] {
    position-area: none;
    position-try-fallbacks: none;
    inset: auto 0 0 0;                       /* full width, pinned to the bottom */
    margin: 0;                               /* drop the anchored menu's offset */
    inline-size: auto;                       /* reset max-content: the insets set the width */
    max-inline-size: none;
    padding-block-end: max(var(--space-300), env(safe-area-inset-bottom));
    border-start-start-radius: var(--radius-lg);
    border-start-end-radius: var(--radius-lg);
  }
}
```

### Do not clip it
- No `overflow: hidden`, `transform`, `filter` or `contain: paint` on ancestors of an absolutely positioned menu: they clip it or become its containing block. Use `popover` (top layer) or render it at the end of `<body>`.
- Edge-to-edge layouts: `viewport-fit=cover` plus `padding-inline: max(var(--overlay-gutter), env(safe-area-inset-left))` and the right equivalent.

### Keyboard, viewport and zoom
- `svh`/`dvh`, never `100vh`. When the on-screen keyboard opens (filter field in a menu) iOS may not shrink the layout viewport: keep `max-block-size` within `visualViewport.height` and scroll the active item into view (`scrollIntoView({ block: 'nearest' })`).
- WCAG 1.4.10 Reflow: at 320 CSS px (or 400% zoom) there is **no two-dimensional scrolling**; menus wrap, they do not widen.

### Behaviour
- Items are at least **48px** tall (touch targets), full-width rows; outside tap and Esc close; focus moves into the menu and returns to the trigger; `aria-expanded` and `aria-controls` on the trigger.
- `.t-dropdown` (`motion_interaction.md`): set `--dropdown-origin` to the real anchor corner (it flips with the placement), keep the `prefers-reduced-motion` guard.

### Anti-patterns
| Do not | Why | Instead |
|---|---|---|
| `position: absolute; left: 0; width: 300px` | breaks out on narrow screens | `max-inline-size: min(var(--menu-max-inline), calc(100vw - 2 * var(--overlay-gutter)))` |
| Menu inside a card with `overflow: hidden` | clipped | `popover` / top layer or portal |
| Same popover on phone and desktop | too small, off-screen, hard to tap | bottom sheet ≤ 768px |
| Hover-only open | no hover on touch | click/tap + keyboard |
| `max-height` in `px` | wrong on short or landscape screens | `svh` plus `overflow-y: auto` |
| Custom `<select>` without keyboard and ARIA | inaccessible | native `<select>` or a full listbox pattern |

### Test (automatable, at 320 / 360 / 390 / 768)
```js
for (const w of [320, 360, 390, 768]) {
  await page.setViewportSize({ width: w, height: 700 });
  for (const trigger of await page.locator('[aria-haspopup], [popovertarget]').all()) {
    await trigger.click();
    const box = await page.locator('[popover]:popover-open, [role="menu"]:visible').first().boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(w);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Escape');
  }
}
```
Also check triggers at the far left and far right of the screen, in landscape, and at 200% browser zoom. Checklist: `CHECKLISTS/navigation.checklist.md`.

