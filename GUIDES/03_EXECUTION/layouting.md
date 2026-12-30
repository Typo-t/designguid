# Deliverables: Layouting & Grids

This guide defines layout patterns, full-width design principles, responsive mobile-first setups, and Bento ratios.

---

## 1. Grid Systems (3-Column & Bento-Grid)
* **3-Column Grid:** Standard desktop layout utilizes a flexible 3-column layout (ideal for grid/card layouts).
* **Full-Width Layout:** Always design edge-to-edge. Avoid rigid, narrow fixed-width content containers.
* **Bento Ratios:** Elements inside a Bento Grid must use standard aspect ratios:
  - **Square (`1:1`):** Ideal for icons, avatars, profile photos, or small detail metrics.
  - **Widescreen (`16:9`):** Ideal for videos, hero backdrops, or wide features.
  - **Portrait (`4:5`):** Ideal for mobile-hero cards or vertical social/content.
  - **Landscape (`3:2`):** Ideal for blog post cards or project thumbnails.

```css
/* Bento aspect-ratios */
.bento-square   { aspect-ratio: 1 / 1; }
.bento-wide     { aspect-ratio: 16 / 9; }
.bento-portrait { aspect-ratio: 4 / 5; }
.bento-card     { aspect-ratio: 3 / 2; }
```

---

## 2. Mobile-First Approach
* Design layouts starting at **375px viewport width** (single column vertical stack).
* Use responsive properties (like flexbox, grid, and CSS variables) to scale smoothly into tablet and desktop formats (3-column layout) without abrupt layout jumps.

```css
/* Mobile-first base */
.grid-3col {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-400);
}

/* Desktop expansion */
@media (min-width: 768px) {
  .grid-3col {
    grid-template-columns: repeat(3, 1fr);
  }
}
```

---

## 3. Lesefluss & Visuelle Hierarchie (Reading Flow)
Structure content using proven cognitive and mathematical patterns to guide the eye naturally:
- **Z- & F-Lesemuster:** 
  - **Z-Muster:** Use for visual landing pages. The eye travels: Left-to-Right (Header/Nav) $\rightarrow$ Diagonal Down-Left $\rightarrow$ Right (CTA/Hero Action). Place the primary CTA at the terminals of the Z.
  - **F-Muster:** Use for text-heavy pages (documentation, blogs). Place the most critical information in the first two paragraphs and along the left margin.
- **Der Goldene Schnitt (Golden Ratio):**
  - **Spalten-Proportionen (Asymmetrie):** For split-screen layouts or content-sidebar grids, use the golden ratio approximation of **$62\% \mathbin{/} 38\%$** (CSS `grid-template-columns: 1.618fr 1fr;`) instead of symmetric $50\% \mathbin{/} 50\%$ splits. This creates organic balance and tension.
  - **Text- & Raum-Proportionen:** Apply the golden multiplier ($1.618$) to determine font size steps or spatial relationships to guarantee mathematical harmony.
- **Weißraum (Negative Space):** White space is a functional layout element, not empty space. Use large section padding (e.g., `padding: var(--space-section) 0;`) to prevent cognitive overload and clearly isolate distinct thoughts.
- **Visual Anchor Points:** Guide the eye from large display titles (`h1`/`h2`) down to small details. Never place two adjacent elements of the same visual weight unless they are peers in a grid.

---

## 4. Episodische Touchpoints & Retention-Elemente
To support recurring customer engagement (the episodic lifecycle), structure layout modules that highlight dynamic, timed, or routine content:
- **Seasonal Touchpoint Slots:** Dedicated visual blocks for annual reports, seasonal trade fair/event calendars, or dynamic campaigns.
- **Actionable Routines:** Layout structures for recurring seminar schedules, advisory workshops, or customer newsletter signups.
- **Dynamic Content Modules:** Use flexible grid modules (e.g., Bento boxes) that can be easily updated to show current notices or regulatory changes without breaking the page's structural hierarchy.

---

## 5. State of the Art 2026 (Intrinsic & Fluid Layout)
Move beyond fixed viewport breakpoints toward context-aware, fluid layouts:
- **Container Queries (`@container`):** components respond to *their own container's* width, not the global viewport — true, reusable components that work in any slot.
- **Subgrid:** nested grids align cleanly to the parent track lines (`grid-template-columns: subgrid`) for consistent rhythm across cards/rows.
- **Fluid sizing:** `min()` / `max()` / `clamp()` for widths, gaps and type; `aspect-ratio` instead of padding hacks.
- **Logical properties by default** (`margin-inline`, `padding-block`, `inset`) for i18n/RTL robustness.
- **`:has()`** enables content-driven layout decisions (e.g. a card with a media child lays out differently) without JS.

```css
.card-host { container-type: inline-size; }
@container (min-width: 30rem) {
  .card { grid-template-columns: 1fr 2fr; }
}
```

---

## 6. Spacing System & Whitespace Rhythm
Spacing is a system on three levels — never guessed:

**a) Scale (the allowed values).** The 8pt grid tokens `--space-100 … --space-800` for component-level padding/gaps. Use tokens only, no magic numbers.

**b) Section spacing (fluid).** Vertical rhythm *between* sections uses dedicated fluid tokens (defined in `design-tokens-mini.md`), so sections breathe more on desktop and tighten on mobile — one value, no breakpoint jumps:
```css
section { padding-block: var(--space-section); }        /* 64 → 120px */
.section--hero  { padding-block: var(--space-section-lg); } /* 96 → 176px */
.section--tight { padding-block: var(--space-section-sm); } /* 40 → 64px  */
```

**c) Relational rule (Gestalt — the pro lever).** Space communicates grouping. Space *between* independent groups must be clearly larger than *within* one — target **≈ 2×**. Element→label tight, card→card medium, section→section large. This creates structure **without** divider lines.

**Mechanics:**
- **`gap` for rhythm** (flex *and* grid) — no margin-collapsing, no "last child" special cases. Margins only as an exception, and then one-directional (`margin-block-start`).
- **The Stack primitive** for consistent vertical spacing:
  ```css
  .stack { display: flex; flex-direction: column; gap: var(--space-500); }
  ```
- **Content frame** for side whitespace: cap width, center, fluid gutters; keep body text at a readable measure.
  ```css
  .wrap { max-inline-size: var(--content-max); margin-inline: auto;
          padding-inline: var(--gutter-inline); }
  .prose { max-inline-size: var(--measure); }   /* 45–75 chars */
  ```
- **Logical properties** (`padding-block`, `margin-inline`) for i18n/RTL by default.

**Optics over math:** the grid is the base, not the law — large headlines need more space above than below; the last section before the footer needs extra breathing room. Optical adjustment is the final 10 % that separates senior from mid.

---

## 7. Web Usability: "Don't Make Me Think" (Steve Krug)
Every layout and navigation decision must minimize cognitive load. Follow Steve Krug's core usability principles:

### Krug's First Law of Usability
* **Self-evident over self-explanatory:** A page should be *self-evident* — obvious at a glance without mental effort (or at minimum *self-explanatory*, requiring only a fraction of a second of thought).
* **Eliminate question marks:** Every question mark in a user's head (*"Is this clickable?"*, *"Where do I start?"*, *"Why is this called X?"*, *"Is that a button or a badge?"*) adds friction and erodes trust.

### How Users Really Use the Web
* **Users scan, they don't read:** Visitors glance at pages looking for keywords, headings, and links that match their current goal.
* **Users satisfice:** They do not evaluate every option to find the optimal choice — they click the first reasonable option that looks close enough.
* **Users muddle through:** They rarely stop to figure out how an interface works; they try controls until something works and repeat whatever worked once.

### Design Pages for Scanning (Billboard Design 101)
* **Clear visual hierarchy:** More important elements must be more prominent; logically related elements must be visually grouped; nested elements must be visually contained.
* **Take advantage of conventions:** Use established web patterns (logo top-left links to home, familiar header/footer navigation, recognizable search/cart/menu icons and standard form controls). Only innovate when the new pattern is demonstrably clearer than the convention.
* **Clearly defined areas:** Break every page into distinct, scannable zones so users can immediately decide which areas to focus on and which to ignore.
* **Make it obvious what is clickable:** Interactive elements need unmistakable affordances (distinct button/link styling, clear hover/focus/active states, pointer cursor). Avoid "mystery-meat UI" where users have to hover to discover what is clickable.
* **Minimize visual noise:** Avoid busy backgrounds, competing focal points, and multiple equal-weight calls to action fighting for attention.
* **Format content for scanning:** Use plenty of descriptive headings, short paragraphs, bulleted lists, and **bold key terms** so the page can be understood in seconds.

### Navigation & The Trunk Test
* **Persistent global navigation:** Keep primary navigation consistent across pages, provide unambiguous **"You are here"** indicators (active nav states), and add **breadcrumbs** for deeper hierarchies.
* **Dropdowns and menus stay inside the frame on mobile:** bottom sheet or native `<select>` at ≤ 768px, max width `100vw − 2×--overlay-gutter`, never a fixed width (`components.md` §9).
* **Primary navigation on phones:** up to 5 items as an **equal-width grid** (icon above a short label, 48px high), never a sideways-scrolling tab row (items off-screen without any cue). More than 5 items: a menu as bottom sheet. Keep the sticky header compact (two rows at most, about 130px).
* **Fixed bottom action bars:** the primary action is `flex: 1; min-width: 0`, secondary actions are `flex-shrink: 0` with **short labels** on phones (e.g. "4 styles", "Save"). Test the bar at 320px: no button may leave the screen.
* **The Trunk Test:** Imagine being dropped onto any arbitrary subpage with no prior context. Within seconds, the layout must answer six questions:
  1. **What site is this?** (Site ID — logo/brand mark top-left)
  2. **What page am I on?** (Page Name — prominent heading matching the link clicked)
  3. **What are the major sections of this site?** (Sections — persistent global nav)
  4. **What are my options at this level?** (Local Nav — clear sub-navigation or section actions)
  5. **Where am I in the scheme of things?** ("You are here" — active state, breadcrumbs)
  6. **How can I search?** (Search — if applicable to the site's scope)

### Mindless, Unambiguous Choices
* **Clarity beats click count:** The number of clicks to reach a goal matters far less than whether each click is a **mindless, unambiguous choice**. Three effortless clicks always outperform one confusing click that forces the user to stop and think.
