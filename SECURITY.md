# Security Policy

## Built-In Protections

- **Password hashing**: `scrypt` with per-user random salt and timing-safe verification.
- **Sessions & API keys**: Only SHA-256 hashes are stored in the database; raw API keys are shown once on creation.
- **Auth rate limiting**: Built-in sliding-window rate limiter on `POST /api/cms/auth/login` and `POST /api/cms/auth/forgot-password` (`429 Too Many Requests` + `Retry-After`).
- **CSRF protection**: Cookie-authenticated state-changing requests verify `Sec-Fetch-Site`, `Origin`, and `Referer` headers.
- **Path containment**: Local storage and `/api/cms/media/file/*` block directory traversal segments (`..`, `\`, `\0`).
- **Signed webhooks**: Outgoing webhook requests include HMAC-SHA256 `X-RVCMS-Signature` headers verifiable with `verifyWebhookSignature`.
- **RBAC & lockout prevention**: Built-in `admin` role retains super-admin privileges and system roles cannot be deleted.

## Reporting a Vulnerability

Please **do not** disclose security vulnerabilities in public issues. Report them privately to the repository maintainers with:

- A description of the vulnerability and affected package(s).
- Steps to reproduce or a minimal proof of concept.
- Potential impact and any suggested remediation.

We aim to acknowledge reports promptly and release fixes as quickly as possible.
