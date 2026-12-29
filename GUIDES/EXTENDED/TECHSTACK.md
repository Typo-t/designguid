# Tech Stack & Skalierbarkeit

Verbindliche Stack-Entscheidungen fuer Webprojekte. Basiert auf Performance, DSGVO, Wartbarkeit und Agentur-Skalierung.

---

## Stack-Entscheidung: Schnell-Referenz

```
SaaS / PWA / Web-App:        React / Vite / Next.js / SvelteKit + Tailwind oder CSS Tokens
Content / Marketing-Sites:   Astro / Next.js / Plain HTML + CSS Tokens
Mit Kundenredaktion:         Headless CMS (z. B. Sanity)
```

**Regel:** Nimm das Tool, das zum Projekttyp passt (z. B. React + Tailwind für SaaS/PWAs, Astro/HTML für schlanke Marketing-Sites). Entscheidend sind Token-Disziplin, Performance und DSGVO – nicht das Framework.

---

## Layer 1: Plain HTML/CSS/JS

### Wann verwenden
- 1–2 Seiten, einmalig gebaut
- Kein wiederverwendbarer Komponenten-Bedarf
- Maximale Robustheit gewuenscht

### Vorteile
- Kein Build-Step, kein Framework, kein "funktioniert auf meinem Rechner"
- Fehler tauchen sofort auf, nicht beim Build
- Jeder Entwickler kann es anfassen
- Deploy: einfach Dateien auf FTP

### Nachteile
- Layouts und Komponenten werden copy-paste
- Kein automatisches Asset-Handling

---

## Layer 2: Astro

### Wann verwenden
- 3+ Seiten mit wiederverwendbaren Layouts
- Blog, Case Studies, mehrseitige Projekte
- Performance ist kritisch (Google-Ranking)

### Das Kern-Prinzip: Zero JS by default

Astro rendert alles zu statischem HTML. Im Browser landet kein JavaScript – ausser du willst es explizit.

```
Next.js Landing Page:    ~150–300 KB JS (React Runtime + Hydration)
Astro Landing Page:        0 KB JS (reines HTML/CSS)
```

### Vorteile
- Lighthouse Score 95–100 fast automatisch
- LCP unter 2s ohne Optimierungsarbeit
- Komponenten-Struktur ohne Framework-Overhead im Browser
- Partial Hydration: nur interaktive Teile laden JS
- Markdown + Content Collections fuer Blog/Case Studies
- Deploy als statische Dateien – kein Server noetig

### Bekannte Schwaechen
- Hydration-Fehler (client:load / client:visible) sind subtil und schwer zu debuggen
- Build-Fehler statt Runtime-Fehler – tauchen erst beim Build auf
- Oekosystem kleiner als Next.js (weniger Plugins, weniger Community-Antworten)
- TypeScript + Drittanbieter-Pakete hakt gelegentlich
- Config-Aenderungen erfordern manuellen Neustart

### Wann Astro NICHT nehmen
- Web-App mit Login, Datenbank, komplexem State → SvelteKit
- Wenn der Kunde explizit React fordert → Next.js
- Wenn plain HTML reicht → plain HTML

---

## Layer 3: SvelteKit

### Wann verwenden
- Web-App-Features (Login, Datenbank, API-Routen)
- Server-Side-Rendering noetig
- Projekt waechst ueber statische Site hinaus

### Warum SvelteKit statt Next.js
- Deutlich kleineres JS-Bundle
- Weniger "Magie", klarerer Code
- Bessere Performance fuer SSR ohne React-Overhead
- Kein Virtual DOM

### Wann Next.js
- Einziger Grund: Kunde fordert explizit React
- Grosses Team das React bereits kennt

---

## Animations-Stack: CSS Transitions, Motion-Tokens & Framework-Tools

Nutze für UI-Motion primär CSS-Transitions über das zentrale Token-System (`GUIDES/03_EXECUTION/motion_interaction.md`, `transitions.dev` Free Tier) sowie bei Bedarf das passende Animations-Tool deines Stacks (z. B. Framer Motion in React-Apps oder Web Animations API).

### Dauer-Referenz

| Element | Dauer | Easing |
|---|---|---|
| Button Hover | 120–150ms | `var(--ease-smooth-out)` |
| Modal oeffnen | 250ms | `var(--ease-smooth-out)` |
| Modal schliessen | 150ms | `var(--ease-smooth-out)` |
| Scroll-Reveal | 400–600ms | `var(--ease-smooth-out)` |
| Seitenwechsel | 300–500ms | `var(--ease-smooth-out)` |

### Niemals
- `transition: all` – immer spezifische Properties
- Animationen laenger als 1s fuer UI-Feedback
- Lineare Bewegung fuer Objekte
- Animationen ohne `prefers-reduced-motion` Fallback

---

## Warum nicht...

| Tool | Problem |
|---|---|
| **AOS / Animate.css** | Zu generisch, kaum Kontrolle, KI-Slop-Feeling |
| **Lottie (unkomprimiert)** | Grosse Dateien, Performance-Problem auf Mobile |
| **WordPress (Template-Fabrik)** | Sicherheitsrisiko, Plugin-Bloat, Performance-Probleme |
| **jQuery** | Ueberholt, unnoetig, Bloat |
| **Bootstrap** | Generisches Aussehen, schwer zu ueberschreiben |

---

## Skalierbarkeit

### 3 verschiedene Skalierbarkeitsprobleme

**1. Agentur-Skalierung** – Mehr Projekte pro Jahr bauen
**2. Projekt-Skalierung** – Kunde will aus 1-Pager eine 10-Seiten-Site
**3. Traffic-Skalierung** – Kunde wird viral

### Agentur-Skalierung

```
Astro + eigenes Component-System + Sanity CMS
```

- Einmal sauberes Astro-Komponenten-Set bauen (Hero, CTA, Cards, Nav, Footer)
- Fuer jeden Kunden nur Tokens + Inhalte austauschen
- Sanity als headless CMS → Kunde pflegt selbst, die Agentur baut schneller

**Die echten Skalierungs-Hebel:**

| Hebel | Warum |
|---|---|
| Token-System | Jedes Projekt nutzt dieselbe Struktur, nur andere Werte |
| Komponenten-Bibliothek | Hero, Nav, CTA einmal gebaut – 20x wiederverwendet |
| Klarer Brief-Prozess | Weniger Nacharbeit, schnellere Abnahme |
| CMS-Strategie | Kunde pflegt selbst → die Agentur spart Support-Zeit |

Nicht das Framework skaliert. Das System skaliert.

### Projekt-Skalierung

```
1–50 Seiten:   Astro + Content Collections
50+ Seiten:    Astro + Sanity CMS (strukturierte Inhalte)
Web-App:       SvelteKit
```

### Traffic-Skalierung

Kein Problem bei statischen Sites.

```
Statisches HTML auf CDN → skaliert auf 10 Millionen Besucher
Kein Server noetig. Vercel/Netlify Edge-CDN reicht.
```

---

## Roadmap Stack

```
Kurzfristig (0–2 Jahre):
  Plain HTML-Blueprint + Token-System
  → Schnell ausrollbar, kein Overhead

Mittelfristig (2–4 Jahre):
  Astro-Component-Library + Sanity CMS
  → Kunde kann selbst editieren
  → die Agentur baut schneller weil Komponenten fertig sind

Langfristig (4+ Jahre):
  SvelteKit wenn Web-App-Features gefragt sind
  → Next.js nur wenn Kunde explizit React fordert
```

---

## Vollstaendiger Default-Stack

```
Framework:    Projektabhaengig (React/Vite/Next.js/SvelteKit fuer Apps/PWAs; Astro/HTML fuer Content-Sites)
CSS:          Custom Properties (Tokens) – pur oder gemappt in Tailwind
JS / TS:      TypeScript / ES6+
Animationen:  CSS Transitions + Motion-Tokens (transitions.dev Free Tier) / stack-passende Motion-Lib
Icons:        Inline SVG (Lucide / Phosphor – MIT-Lizenz)
Fonts:        Self-hosted WOFF2 (kein Google Fonts CDN)
Bilder:       WebP, <200KB Desktop, <picture> fuer Responsive
CMS:          Headless CMS (z. B. Sanity) wenn Kundenredaktion gewuenscht
Build:        Vite
Hosting:      Vercel / Netlify / GitHub Pages / Hetzner VPS
```

---

*TechStack Guide – Stand Mai 2026*
