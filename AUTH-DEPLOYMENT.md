# Chittabilash Deployment Guide (GitHub Pages + Backend / AI Studio)

## Why GitHub Pages Alone Shows a Connection Error

GitHub Pages (`.github/workflows/deploy.yml`) only hosts static frontend files (`dist/`). It **does not** run the Node.js/Express server (`server.ts`), PostgreSQL database queries, or server-side Gemini AI routes (`/api/*`).

When `VITE_API_BASE_URL` is not configured in GitHub Actions Variables, the GitHub Pages frontend sends `/api/*` requests to GitHub Pages itself, which returns an HTML 404 page instead of JSON.

## Option 1: Publish Directly from AI Studio (Recommended)

AI Studio deploys the full-stack app (React frontend + Express backend + Cloud SQL PostgreSQL + `GEMINI_API_KEY`) to a single Cloud Run URL, so no separate Render setup or `VITE_API_BASE_URL` is needed.

## Option 2: GitHub Pages Frontend + External Render Backend

1. Deploy `render.yaml` as a Render Blueprint (creates the `chittabilash-api` web service and `chittabilash-db` PostgreSQL database, and pushes Drizzle schema automatically).
2. In the Render service environment variables, set:
   - `APP_ORIGIN`: Your GitHub Pages origin (for example `https://chittabilash.github.io`, without a trailing slash)
   - `GEMINI_API_KEY`: Your Gemini API key
3. Verify `https://YOUR-RENDER-SERVICE.onrender.com/api/health` returns `{"ok":true,"service":"chittabilash-api"}`.
4. In GitHub Repository **Settings → Secrets and variables → Actions → Variables**, add:
   - `VITE_API_BASE_URL` = `https://YOUR-RENDER-SERVICE.onrender.com` (no trailing slash)
5. In **Firebase Console → Authentication → Settings → Authorized domains**, add your GitHub Pages hostname (e.g. `chittabilash.github.io`) so Google Sign-In popup works on GitHub Pages.
6. Re-run the GitHub Pages workflow so `dist/` is rebuilt with `VITE_API_BASE_URL`.