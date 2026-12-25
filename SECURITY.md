# Security Policy & Production Hardening

This repository is a **100% local ML ERP** with **zero external AI API calls**, so no third-party AI API keys are required or stored.

## Before Deploying to Production

1. **Authentication & Authorization**: This MVP does not yet enforce user login/RBAC. Before exposing the ERP to the public internet, place it behind an identity-aware proxy (e.g., Cloudflare Access, Google IAP, Tailscale) or add JWT/session authentication to FastAPI routes.
2. **Strict CORS**: Set `CORS_ORIGINS` in `backend/.env` to your exact frontend domain (e.g., `https://erp.yourdomain.com`). Wildcard `*` origins are rejected by default.
3. **Database Credentials**: Never commit `.env` files or SQLite `.db` files. Inject `DATABASE_URL` via your host's secret manager (Google Secret Manager, Railway/Render env vars, or Docker secrets).
4. **HTTPS / TLS**: Always serve both frontend and backend over HTTPS in production.
5. **Dependencies**: Keep `next`, `fastapi`, and `scikit-learn` updated (`npm audit` / `pip-audit`).

## Reporting a Vulnerability

Please open a private security advisory in this GitHub repository rather than posting exploit details in a public issue.
