# Synthesis: Design Concept

The Design Concept acts as the central synthesis bridge that translates the 5 Strategic Inputs (Customer, Shareholder, Stakeholder, Product, HR) into concrete visual assets.

---

## 1. Core Principle: Form Follows Function
Every visual decision must be justified by its functional purpose:
- **No Decoration without Function:** Do not add grids, lines, gradients, or animations unless they guide the user's attention, structure content, or enhance readability.
- **Cognitive Load Reduction:** Keep layouts clean, whitespace generous, and paths obvious.
- **Context-First Design:** Structure design hierarchies to match the primary conversion intent.

---

## 2. Synthesis Strategy
To create a unified Design Concept:
1. **Consolidate Inputs:** Read the brand strategy profiles. If the customer prioritizes "trust" and the product differentiation is "handcrafted quality", the design concept must project stability and precision.
2. **Translate to Mood & Style:** Match the consolidated inputs to a defined visual category (e.g., Monochrome Restraint, Warm Editorial, High-Contrast Brutalist, or Dark Premium).
3. **Set the Density:** Decide how much empty space the page gets (Airy, Standard or Dense, see §3) and record it in the concept.
4. **Establish Constraints:** Define the technical and physical limitations (accessibility targets, performance budgets, device responsiveness) before styling.

---

## 3. Density: how much empty space (the Japanese *Ma*: space is a decision, not a leftover)

Pick **one density level per page** (or per zone, e.g. airy hero, dense product list) from the brief. Density only selects existing tokens from `GUIDES/KERN/design-tokens-mini.md`; it never adds new values.

| | **Airy** (calm) | **Standard** | **Dense** |
|---|---|---|---|
| Section spacing | `--space-section-lg` | `--space-section` | `--space-section-sm` |
| Inner gap (largest, within a group) | `--space-600` (48px) | `--space-500` (32px) | `--space-300` (16px) |
| Content per view | 1 message, 1 primary CTA per section, 3 items per group | 3-4 items per group | 6+ items, lists, tables, filters |
| Body text | `--text-md`/`--text-lg`, `--measure` 65ch | `--text-md` | `--text-sm` minimum for reading text, `--text-xs` only for labels |
| Motion pace | scroll-reveal allowed, stagger in 80ms steps (max 3, see `motion_interaction.md`) | same, one reveal per section | no reveal on repeated content (rows, cards), only `--dur-fast` feedback |
| Fits | brand, premium, portfolio, editorial, hero sections | corporate sites, shop start pages, most landing pages | tools, dashboards, docs, catalogues, comparison tables |

**Choose by:** the visitor's task (feel and browse → airy; scan and compare → dense), the content volume, the device (one-handed mobile use pushes towards airy), and the mood from step 2.

**Always true, whatever the density**
- Section spacing stays **≈ 2×** the largest inner gap (the values above already satisfy it, e.g. dense: 16px inner against at least 40px section spacing).
- Touch targets ≥ 48×48px, contrast ≥ 4.5:1, text column ≤ `--measure`.
- Dense is not cramped: group with space and containers (Proximity, Common region in `ux_laws.md`), do not shrink the touch targets.
- Airy is not empty: every section still has one clear job and a visible next step.
