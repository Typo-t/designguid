# Deliverables: Logo

This guide defines the design execution and optimization flow for logos.

---

## 1. Form Language (Formsprache)
Establish the geometric base of the logo:
- **Geometry & Alignment:** Align the logo's geometry with the brand's core concept (e.g., sharp brutalist geometry vs. organic rounded shapes).
- **Squircles & Radien:** Ensure the border-radius or clip-path matches the brand's token specifications if using rounded badge shapes (28% Squircle approximation).
- **Responsive Scales:** The logo must be legible and crisp at any width (from a favicon up to a large hero element).

---

## 2. Association
Ensure the visual shapes trigger the desired brand associations:
- **Immediate Concept:** What does the viewer see in the first 2 seconds? Does it represent the core brand?
- **Ambiguity Prevention:** Avoid shapes that could be misinterpreted or carry negative connotations.

---

## 3. Reduction (Minimalism)
Refine the logo down to its bare essentials:
- **Simplicity:** Remove unnecessary lines, shadows, or secondary marks.
- **Silhouette Test:** The logo must remain recognizable even as a solid black or solid white silhouette.
- **Technical Export:** SVG only, optimized, inlineable, with zero absolute pixel constraints inside the markup where possible.

---

## 4. Distinctive Brand Assets (DBA)
The logo is the primary Distinctive Brand Asset (DBA) of the company:
- **Visual Consistency:** Keep the logo mark unchanged across all touchpoints (header, footer, favicons, loading screens).
- **Embedded Representation:** When staging preloader animations or scroll indicators, use abstract components of the logo's geometry to reinforce memory anchors.

---

## 5. Construction from Circles (Konstruktionsmodus)
Many timeless marks are not drawn freehand but **constructed**: circles and lines define the proportions, the mark is the set of regions between them. The Logo Studio has a construction mode for this (guide circle `G`, guide line `H`, fill pen `F`).
- **Start with the system, not the shape:** a chain of circles with one ratio (the golden ratio 1 : 1.618, so 0.618 per step, gives the classic spiral), a baseline, and a few tangent lines. Decide the ratio before drawing anything.
- **Draw like in Figma / Illustrator:** drag a guide circle from one corner to the opposite corner (Alt = from the centre) and pull horizontal and vertical guide lines out of the rulers on any edge of the canvas; Ctrl+A selects layers, guides and fills together.
- **Free grid + trace mode:** the grid switch has a *Free* option (no grid, the pointer is used exactly; guides and centre lines still snap). *Adjust trace* puts a frame with corner handles around the reference image: drag to move, drag a corner to scale, Esc leaves the mode.
- **Zoom & pan:** scroll zooms at the cursor (up to 16x), Space + drag or the middle mouse button pans, Ctrl+0 fits. Handles and hit areas keep their screen size while zooming.
- **One layer stack:** shapes, guide circles, guide lines and fills are rows of the same list; each can be reordered and (guides) hidden. Fills are applied in stack order, so a Cut shape above a fill cuts it and a fill above a shape covers or cuts it.
- **Arrange selection:** a floating bar appears with any selection (shapes, guide circles/lines, fills together): align (to the selection, or to the canvas for one item), distribute, centre on canvas, flip, mirror copy across the canvas centre, group / ungroup (Ctrl+G). Groups can mix shapes, guides and fills; clicking or dragging one member moves them all. Drag rows in the layer list to restack them.
- **Scale a selection:** with two or more items selected (Ctrl+A, marquee, Shift-click) a frame with four corner handles appears; dragging a corner scales shapes, guides and fills proportionally around the opposite corner (Alt = around the centre).
- **Everything touches something:** circles are tangent to each other or pass through intersections; edges of the mark run along tangents. Free-floating curves break the logic (the studio snaps centres, quadrant points, intersections, tangents and equal radii, Alt = free).
- **Fill regions, do not trace outlines:** the fill pen colours the lenses, crescents and rings between guides. Filled regions follow the guides, so the proportions can still be tuned after filling.
- **Photos as reference only:** trace a reference (animal, object) on a locked background layer, find the circles that fit its curves, then remove the reference; the mark must stand on its own geometry.
- **Keep it reducible:** after construction run the silhouette and 16px tests (section 3); thin slivers between nearly coincident circles vanish at small sizes, so merge them or move a guide.
- **Document it:** export the construction sheet (logo with its circles and lines) for the brand manual: it explains the mark and makes later variants reproducible.

