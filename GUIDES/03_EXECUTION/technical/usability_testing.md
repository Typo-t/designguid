# Technical: Usability Testing & Post-Launch Review

This guide defines a lightweight, high-ROI process for validating real user behavior before and after launch using **5-user usability tests** (Steve Krug, *Rocket Surgery Made Easy*) and privacy-first conversion checks.

---

## 1. The 5-User Usability Test (Steve Krug)

Testing with **5 representative users** uncovers ~85% of major usability issues. One morning of testing beats weeks of internal debate.

### Preparation (30 Minutes)
* **Pick 3 core tasks** tied directly to your primary conversion goal and Category Entry Points (CEPs):
  1. *First-impression / Trunk Test (10 seconds):* "Look at this page without clicking. What is this site about, and what would you do first?"
  2. *Primary conversion task:* e.g. "Find pricing and request a quote" or "Create a font/logo and export it."
  3. *Secondary / recovery task:* e.g. "Find a specific detail or undo a mistake."
* **Recruit loosely:** 3–5 real people who roughly match your audience (never teammates who helped build it).

### Running Each Session (15–20 Minutes per Person)
* **Think-Aloud Protocol:** Ask the user to narrate what they expect *before* clicking and what confuses them.
* **Do Not Lead or Defend:** Stay silent when they hesitate — hesitation is the data. Only ask neutral prompts like *"What are you looking for right now?"*
* **Record the Top 3 Blockers:** Ignore tiny cosmetic opinions; log every moment a user pauses, misclicks, or misreads a label.

---

## 2. Triage & Fix Rule ("Least Effort, Highest Impact")

After 3–5 sessions, fix **only the top 3–5 most severe problems** immediately:
* **Tweak, don't redesign:** Often renaming one unclear label, making a button visibly clickable, or removing a redundant field fixes 80% of the drop-off.
* **Never add instructions to fix a broken UI:** If 2+ users miss a feature, redesign the affordance instead of writing a help paragraph (`GUIDES/03_EXECUTION/tone_of_voice.md` §5).
* **Re-test after fixing** on the next sprint.

---

## 3. Post-Launch Conversion & Health Check (First 14–30 Days)

Validate real-world performance using GDPR-compliant analytics (`GUIDES/03_EXECUTION/technical/dsgvo_best_practices.md`):

| Metric | Target | Action if Below Target |
|---|---|---|
| **LCP (Mobile)** | `< 2.5s` | Compress hero media, check font preload (`qa_testing.md`). |
| **CLS** | `< 0.1` | Set explicit `width`/`height` or `aspect-ratio` on media & embeds. |
| **Hero → CTA Click Rate** | Clear engagement | Sharpen headline around concrete CEP, remove competing CTAs (`customer.md`). |
| **Form Start → Submit** | Minimal drop-off | Cut non-essential fields to 3–4 (lead) or 6–8 (checkout), add inline validation & risk-reducers (`ux_laws.md` §E). |
| **Error / 404 Rate** | `~0%` | Fix broken links and ensure every error state offers a clear recovery path. |

---

## 4. Quick Pre-Launch & Post-Launch Checklist

- [ ] Tested with at least **3–5 real users** (not the builders).
- [ ] Passed the **10-second Trunk Test** without explanation.
- [ ] Top 3 observed friction points fixed *before* scaling ad spend.
- [ ] Mobile Core Web Vitals (`LCP < 2.5s`, `CLS < 0.1`) verified on real devices.
- [ ] Privacy-first conversion tracking verifies primary CTA & form submission cleanly.
