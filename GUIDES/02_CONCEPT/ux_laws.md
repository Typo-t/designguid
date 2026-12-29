# UX Laws → Design Decisions

Concept-phase guide. It turns well-known UX laws into **testable rules** that are written into the Design Concept before any code.
They are **heuristics, not natural laws**: use them to decide and to justify, not to win arguments. When two laws conflict, apply the
**Decision Order** at the bottom. Related: `design_concept.md` §3 (density), `layouting.md` §3 and §7 (hierarchy, Krug), `motion_interaction.md` (timing), `technical/forms.md`.

**How to use**
1. From the brief and `customer.md`, pick the **3-5 laws that matter most** (table below). Do not apply all of them to everything.
2. Write them into the Design Concept as "UX priorities", each with its **measurable target** (the "Rule" column).
3. Before deploy, walk through `CHECKLISTS/ux-laws.checklist.md`.

| Project type | Laws that usually matter most |
|---|---|
| Landing page / campaign | Von Restorff, Goal-gradient, Serial position, Fitts, Peak-end |
| Shop / conversion | Hick, Von Restorff, Postel, Feedback loops, Peak-end |
| Portfolio / brand site | Visual hierarchy, Aesthetic-usability, Serial position, Proximity |
| Web app / tool | Doherty, Feedback loops, Progressive disclosure, Tesler, Jakob, Recognition over recall |
| Content / docs | Visual hierarchy, Miller (chunking), Proximity, Occam |

---

## A. Perception and grouping: what belongs together, what matters most

| Law | Rule (testable) |
|---|---|
| **Proximity** | Space between groups is **≥ 2×** the space within a group (`layouting.md` §4c). Related things sit together; unrelated things are separated by space, not by lines. |
| **Similarity** | Same function, same look: all links, all primary buttons, all cards share one style. Different function, visibly different. Never style non-interactive text like a link or button. |
| **Common region** | A shared container (card, background, border) binds items into one group. One level of containment is usually enough; boxing everything removes the effect. |
| **Visual hierarchy** | At most **3 emphasis levels** per view (size, weight, colour, space). Squint test: blurred, the most important element is still the first thing you see. |
| **Von Restorff (isolation)** | The one element that must stand out is the **only** one that stands out: one accent CTA per view. If everything is highlighted, nothing is. |

## B. Effort and choice: how much the user has to think

| Law | Rule (testable) |
|---|---|
| **Hick** | Decision time grows with the number of options. One **primary CTA** per view; group long choice lists; offer a sensible default and presets. Top-level navigation: keep it to about 5-7 items. |
| **Miller (chunking)** | Working memory is small, so **chunk**: group long numbers, forms and lists into 3-5 item blocks. (Not a rule that menus may have 7 items; it is about what people must hold in mind.) |
| **Occam's razor** | Of two equal solutions take the one with fewer elements. Remove before adding; every element must earn its place (same spirit as Form Follows Function). |
| **Tesler (conservation of complexity)** | Complexity cannot be removed, only moved. Move it **into the system**: defaults, auto-detection, remembered choices, so the user does less. |
| **Progressive disclosure** | Show the essentials; put rare or advanced things behind an explicit control ("More controls"). Max **2 levels** deep; the label must say what is inside. |
| **Postel (robustness)** | Be liberal in what you accept, strict in what you produce: trim spaces, accept spaces/dashes in phone numbers and IBANs, several date formats. Reject only what is truly unusable, with a message that says how to fix it (`technical/forms.md`). |

## C. Interaction: acting and getting a response

| Law | Rule (testable) |
|---|---|
| **Fitts** | Target time depends on size and distance. Touch targets **≥ 48 × 48 CSS px** (framework rule in `design-tokens-mini.md`; WCAG minimum 44, never below 24), generous spacing between targets, primary actions in thumb reach on mobile (bottom third, or a fixed bottom bar). |
| **Jakob** | Users expect your site to work like the others they know. Use standard patterns: logo links home, cart/search/menu where expected, Esc closes dialogs, Ctrl/Cmd+Z undoes, standard form controls. Innovate only where the product itself is the point. |
| **Recognition over recall** | Show options instead of asking people to remember them: visible labels (not icon-only), presets and examples, breadcrumbs, visible state, recent items. |
| **Feedback loops** | Every action gets a **visible answer** (state change, confirmation, error with the next step). Let people undo instead of asking "Are you sure?". Show the effect of a change where the change is made. |
| **Doherty threshold** | Feel instant: direct manipulation answers in **< 100 ms**, other actions give feedback in **< 400 ms**. Longer waits get a skeleton or progress indicator (> 1 s) and, above about 10 s, an estimate and a way to cancel. |

## D. Flow and memory: how the experience is judged afterwards

| Law | Rule (testable) |
|---|---|
| **Serial position** | First and last items are remembered best. Put the most important items at the **start and end** of navigations and lists (for example the CTA as the last nav item); least important in the middle. |
| **Goal-gradient** | Effort rises as the goal comes closer. Show **progress** (numbered steps, progress bar), and start it partly filled. Keep multi-step flows to the steps that are really needed. |
| **Peak-end rule** | People judge an experience by its most intense moment and its end. Design both on purpose: the moment the result appears, and a clear closing state with the next step. After an error, end on a recovery path, not a dead end. |
| **Aesthetic-usability** | Polished interfaces are perceived as easier to use and are forgiven more. Polish **after** function: beauty never covers a broken flow or hides an error. |

---

## E. Friction Reduction & Interaction Cost (NN/g, Baymard, Fogg, Dooley)

Grounded in **Nielsen Norman Group** (*Interaction Cost*), **BJ Fogg** (*Fogg Behavior Model: `B = MAP`*), **Baymard Institute** (empirical form/checkout benchmarks), and **Roger Dooley** (*Friction*):

* **Core Equation (`B = MAP`):** Behavior happens when Motivation, Ability, and a Prompt align. Rather than trying to artificially inflate Motivation with hype, **maximize Ability by systematically removing friction**.
* **Interaction Cost (NN/g):** Every extra click, tap, field, page reload, or mental question mark adds to the cumulative cost. Cut every step that does not directly serve the user's goal.

### Eliminate the 4 Types of Bad Friction
| Friction Type | Concrete Testable Rule |
|---|---|
| **Cognitive Friction** | Clear visual hierarchy, familiar conventions, recognition over recall, zero "Happy Talk" or unexplained jargon (`layouting.md` §7, `tone_of_voice.md` §5). |
| **Interaction Friction** | **Baymard 6–8 Field Baseline** for checkouts and **3–4 fields** for lead forms; never force account creation upfront (*Guest-first*, offer account save *after* completion); use **Smart Defaults**, HTML `autocomplete`, auto-detection (postal code → city, billing = shipping), and `48×48px` touch targets. |
| **Technical Friction** | Instant feedback (`< 100ms` direct manipulation, `< 400ms` actions), `LCP < 2.5s`, zero layout shift (CLS), inline validation (`:user-invalid`) that tells the user *how* to fix errors without clearing entered data (`technical/forms.md`). |
| **Emotional / Trust Friction** | Place **risk-reducers** right next to primary CTAs (transparent pricing, "Free & non-binding", "Reply within 24h", GDPR/privacy clarity, no surprise costs at the final step). |

### Strategic Exception: "Good Friction" (Intentional)
Not all friction is bad. Deliberately add a brief pause **only** for **irreversible or high-stakes actions** (deleting an account/data, publishing permanently, transferring funds) via an explicit confirmation prompt — for all reversible actions, prefer **instant execution + Undo** instead of `"Are you sure?"` modals.

---

## Decision Order (when laws conflict)

1. **Function and clarity first** (Krug, Occam, Recognition): the user must understand what to do.
2. **Frequent things visible, rare things hidden** (Hick / Progressive disclosure vs. Recognition): the main task is always visible, rare options are one step away.
3. **One thing wins attention** (Von Restorff vs. Hierarchy): emphasis goes to the primary action; secondary actions are quiet.
4. **Speed over polish** (Doherty vs. Aesthetic-usability): a decorative effect never delays feedback.
5. **Accessibility is not negotiable**: no law justifies low contrast, small targets, or removing focus states (`technical/qa_testing.md`).

## Applied in FontGen (`Projekt/fontgen-ai/frontend`)

The font studio is the reference implementation of these rules:

- **Goal-gradient, Hick:** the studio is a short sequence of numbered steps (pick a start, refine, fine-tune), with presets as the default way in.
- **Progressive disclosure:** advanced sliders sit under "More controls", the letter shape editor in a collapsed section.
- **Doherty, Feedback loops:** the font rebuilds locally about 80 ms after each change; the AI chat shows a "thinking" state, lists what it changed and offers Undo.
- **Jakob:** Ctrl/Cmd+Z undoes in the editor, Shift constrains to 45°, double-click aligns a point.
- **Tesler:** the provider is detected from the pasted API key; the alias is remembered; the engine absorbs the typographic complexity (the AI only chooses parameters).
- **Fitts:** 44 px targets (WCAG level; the framework rule is 48 px, so the studio sits slightly below it) and a bottom action bar on phones.
- **Recognition over recall:** visual preset cards instead of parameter names, examples in the empty chat.
- **Postel:** keys are trimmed, the alias and name accept free text within sane limits.
