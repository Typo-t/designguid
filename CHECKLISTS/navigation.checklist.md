# ✅ Navigation Checklist (1 Seite)

**Neue Section hinzufügen**

---

## Agent fragt User

- [ ] ID? (z.B. `section-testimonials`)
- [ ] Nav-Label? (z.B. "Testimonials")
- [ ] Position? (z.B. 5)
- [ ] In Navigation zeigen? (default: ja)
- [ ] CLAUDE.md / COMPONENTS.md updaten?

---

## HTML Structure

```html
<section
  id="section-testimonials"
  data-nav-label="Testimonials"
  data-nav-order="5"
  data-nav-visible="true"
>
  <h2>Testimonials</h2>
  <!-- Content -->
</section>
```

- [ ] ID eindeutig? (keine Duplikate)
- [ ] data-nav-label gesetzt?
- [ ] data-nav-order gesetzt? (richtige Reihenfolge)
- [ ] data-nav-visible="true"?

---

## Navigation testen (Desktop + Mobile)

**Desktop:**
- [ ] Nav-Link erscheint in richtige Position?
- [ ] Hover-State funktioniert?
- [ ] Active State beim Scroll funktioniert?
- [ ] Sticky Position OK? (bleibt sichtbar beim Scroll)

**Mobile:**
- [ ] Hamburger-Button sichtbar (48x48px)?
- [ ] Menu öffnet/schließt?
- [ ] Alle Links in Menu?
- [ ] Menu schließt nach Link-Klick?
- [ ] Link ist klickbar (nicht überlappt)?

---

## Accessibility

- [ ] Aria-Labels vorhanden?
- [ ] Keyboard Navigation (Tab-Order)?
- [ ] Kontrast 4.5:1?
- [ ] Focus States sichtbar?

---

## Steve Krug Trunk-Test & Usability-Check

Auf jeder beliebigen Unterseite ohne Vorkenntnis sofort beantwortbar:

- [ ] **Site ID:** Ist sofort erkennbar, welche Website das ist? (Logo/Marke oben links, verlinkt zur Startseite)
- [ ] **Page Name:** Ist sofort klar, auf welcher Seite ich bin? (Eindeutige H1/Überschrift, passend zum geklickten Link)
- [ ] **Sections:** Sind die Hauptbereiche der Website in der persistenten globalen Navigation sichtbar?
- [ ] **Local Options:** Sind meine Optionen/Unterpunkte auf dieser Ebene klar erkennbar?
- [ ] **"You are here":** Zeigt ein aktiver Nav-State (und bei tiefer Hierarchie Breadcrumbs), wo ich mich befinde?
- [ ] **Search / Escape:** Ist die Suche (falls relevant) sofort auffindbar und der Weg zurück zur Startseite eindeutig?
- [ ] **Clickability:** Ist ohne Hover-Raten offensichtlich, was klickbar ist? (Klare Affordances, Hover-/Focus-/Active-States, kein Mystery-Meat UI)
- [ ] **Eindeutige Labels:** Sind alle Nav-Labels wörtlich und selbsterklärend statt Jargon oder Marketing-Wortspielen?
- [ ] **Zero Happy Talk:** Kein inhaltsleeres Einleitungs-Geplänkel (*"Herzlich willkommen…"*) und keine unnötigen Erklärungs-Anleitungen?

---

## CLAUDE.md / COMPONENTS.md

- [ ] Neue Section ins CLAUDE.md / COMPONENTS.md dokumentiert?
- [ ] Position/Reihenfolge aktuell?

---

**Detailinformationen:** [WORKFLOW_NAVIGATION.md](../GUIDES/WORKFLOW_NAVIGATION.md)
