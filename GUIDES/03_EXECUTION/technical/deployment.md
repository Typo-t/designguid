# Technical: Deployment & Git Workflow

This guide defines the Git branching strategy and deployment procedures.

---

## 1. Git Workflow
Maintain a clean repository history:
* **Branching:** Major changes should be developed on feature branches and merged into `main` via Pull Requests.
* **Commit Conventions:** Follow structured commit types:
  - `feat: [Description]` for new features.
  - `fix: [Description]` for bug fixes.
  - `style: [Description]` for design/styling adjustments.
  - `perf: [Description]` for performance optimizations.
  - `docs: [Description]` for documentation updates.
* **Exclusions:** Never commit environment configuration files (`.env`, `.env.local`) or large uncompressed raw assets.

---

## 2. Pre-Deploy Validation
* **Validation Script:** Run the `./check.sh` validation suite locally before pushing or triggering a deployment.
* **Verify Assets:** Double-check that no PNG/JPG formats exist in production assets and that SVGs are embedded inline.

---

## 3. Server Configuration
* **HTTPS Redirect:** Configure the web server (Nginx, Apache, or hosting platform) to redirect all HTTP traffic to HTTPS.
* **Security Headers:** Set security response headers (CSP, HSTS, X-Content-Type-Options) in the server configuration.

---

## 4. Automated GitHub Pages Knowledge Hub & FontGen Deploy
Pushes to `main` trigger the automated GitHub Pages deployment pipeline defined in `.github/workflows/deploy.yml`:
* **Prebuild Indexing (`prebuild`):** Automatically runs `build-library-index.mjs` (font library index) and `build-knowledge-index.mjs` (scans `GUIDES/`, `CHECKLISTS/`, `SKILLS/`, and `TEMPLATES/` to generate the interactive Knowledge Mindmap and Copy Repo Context bundle while excluding `Projekt/`).
* **Frontend Build (`vite build`):** Compiles the Knowledge Hub and FontGen AI frontend into static production assets.
* **Publish:** Deploys the built output directly to GitHub Pages.
