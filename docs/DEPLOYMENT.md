# Deployment Guide — CIOB GMAO Nexus v5.1.2

## 1. Prerequisites
- **Node.js 22+** and **npm** (`npm ci` for reproducible lockfile installs).
- Environment variables configured from `.env.example` (never commit `.env` or production secrets).

## 2. Quality Gates Before Deployment
```bash
npm ci
npm run typecheck
npm run typecheck:server
npm run typecheck:strict
npm run lint
npm test
npm run build
```

## 3. Running the Production LAN Host (`server.ts`)
CIOB GMAO Nexus runs as a full-stack Express + Vite application on **port 3000** with atomic disk persistence (`JSON` or single-file `SQLite` via `GMAO_STORAGE_BACKEND=sqlite`), fail-closed RBAC (`serverRbacPolicy.ts`), and HMAC-signed sessions:

```bash
NODE_ENV=production npm start
```

For Windows local/LAN single-file SQLite deployment, see [`docs/WINDOWS_DESKTOP_AND_SQLITE.md`](./WINDOWS_DESKTOP_AND_SQLITE.md) and `scripts/windows/`.

## 4. Security & Shared-Device Checklist
- Set strong `GMAO_API_TOKEN` and `GMAO_SESSION_SECRET` values in production `.env`.
- Restrict `GMAO_CORS_ORIGINS` to trusted LAN/reverse-proxy origins.
- Serve behind an HTTPS reverse proxy when exposing outside a closed factory LAN.
- Review [`docs/OPERATIONAL_SECURITY_GUIDE.md`](./OPERATIONAL_SECURITY_GUIDE.md) and [`docs/SECURITY_LICENSE_GATE.md`](./SECURITY_LICENSE_GATE.md).
