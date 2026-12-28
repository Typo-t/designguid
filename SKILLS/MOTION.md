# design-motion-principles – Kurzreferenz

Skill von kylezantos/kz-motion. Emil Kowalski / Jhey Tompkins Stil.

**Installation:**
```bash
git clone https://github.com/kylezantos/kz-motion /tmp/kz-motion
cp -r /tmp/kz-motion/skills/design-motion-principles ~/.agents/skills/
```

---

## Modi

### Create-Mode
Neue Animationen implementieren. Trigger:
```
Verwende design-motion-principles im Create-Mode
Baue eine Animation für [Element]
```

### Audit-Mode
Bestehende Animationen prüfen. Gibt HTML-Report aus. Trigger:
```
Verwende design-motion-principles im Audit-Mode
Prüfe alle Animationen auf dieser Seite
```

---

## Kern-Prinzipien

### Physikalische Korrektheit
- Bewegungen folgen Naturgesetzen (Trägheit, Reibung, Schwere)
- Easing: `cubic-bezier` statt `ease-in-out`
- Overshoot und Settle für lebendige Effekte

### Subtilität
- Dauer: 150–400ms für UI-Feedback
- Dauer: 400–800ms für Seitenübergänge
- Nie länger als nötig

### Zweck vor Dekoration
- Jede Animation kommuniziert etwas (Zustand, Hierarchie, Kausalität)
- Keine Animation nur um der Animation willen

### prefers-reduced-motion
```css
@media (prefers-reduced-motion: reduce) {
  /* Alle Animationen deaktivieren oder vereinfachen */
}
```

---

## Empfohlene Easing-Werte

Abgestimmt auf die zentralen `:root`-Tokens in `GUIDES/KERN/design-tokens-mini.md`:

```css
/* Standard / Organisch (transitions.dev & Framework-Default) */
--ease-smooth-out: cubic-bezier(0.22, 1, 0.36, 1);

/* Overshoot / Spring (Clicks, Badges, Hover-Stacks) */
--ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);

/* Ergänzende Kurven für Spezialfälle */
--ease-out: cubic-bezier(0.16, 1, 0.3, 1);
--ease-in: cubic-bezier(0.7, 0, 0.84, 0);
--ease-in-out: cubic-bezier(0.87, 0, 0.13, 1);
```

---

## transitions.dev (Free Tier)

Standardisierte, framework-agnostische CSS-Transition-Primitives aus `github.com/Jakubantalik/transitions.dev` (**nur Free Tier** im Framework standardisiert; Pro/Paid-Assets nicht erforderlich).

**Free CLI (kein Account, kein API-Key):**
```bash
npx transitions-dev list          # Verfügbare Transitions auflisten
npx transitions-dev add <name>    # Einzelnes Free-Primitive hinzufügen
npx transitions-dev add --free    # Alle Free-Primitives installieren
```

**Konventionen & Token-Alignment:**
- **Zentrale `:root`-Tokens:** Keine Ad-hoc-Werte — immer `--ease-smooth-out`, `--ease-spring`, `--dur-fast` (`150ms`), `--dur-base` (`250ms`), `--dur-slow` (`400ms`) und Komponenten-Tokens (`--modal-open-dur`, `--dropdown-open-dur`, `--resize-dur`, `--shake-dur` etc.) aus `GUIDES/KERN/design-tokens-mini.md` nutzen.
- **Asymmetrisches Timing:** Open/Enter (`200–300ms`, `--ease-smooth-out`) länger als Close/Exit (`150ms`).
- **Namespace `t-*`:** Kollisionsfreie Klassen (`.t-modal`, `.t-dropdown`, `.t-card-resize`, `.t-icon-swap`, `.t-shake` etc.), direkt nutzbar in Vanilla CSS, React und Tailwind.
- **Barrierefreiheit:** Jedes `t-*`-Primitive erfordert einen `@media (prefers-reduced-motion: reduce)`-Guard für sofortige, layout-stabile Zustandswechsel.
- **Lizenz:** Frei für unbegrenzte persönliche und kommerzielle Endprodukte; die Bibliothek selbst darf nicht als konkurrierendes Animations-Kit weiterverkauft/repackaged werden.

→ Vollständiger Katalog der 12 Free-Kern-Primitives + Copy-Ready CSS-Patterns: `GUIDES/03_EXECUTION/motion_interaction.md`.

---

## Typische Anwendungsfälle

| Element | Dauer | Easing |
|---|---|---|
| Button Hover | 120ms | `--ease-smooth-out` |
| Dropdown öffnen / schließen | `200ms` / `150ms` | `--ease-smooth-out` |
| Modal öffnen / schließen | `250ms` / `150ms` | `--ease-smooth-out` |
| Tooltip | `150ms` (`--dur-fast`) | `--ease-smooth-out` |
| Seitenübergang | `400–500ms` | `--ease-smooth-out` |
| Skeleton → Content | `400ms` (`--dur-slow`) | `--ease-smooth-out` |
| Scroll-Animation | `600ms` | `--ease-smooth-out` |

---

## Anti-Patterns (niemals)

- `transition: all` – immer spezifische Properties
- `animation-duration: 1s` für UI-Feedback – viel zu lang
- Lineare Bewegung (`linear`) für Objekte – nur für Rotation/Progress
- Bounce-Effekte auf Navigations-Links
- Animationen ohne `prefers-reduced-motion` Fallback
