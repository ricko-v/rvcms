# @rvcms/email-smtp

SMTP email adapter for **rvcms** powered by Nodemailer (invites, password resets, form notifications, and test emails).

## Installation

```bash
pnpm add @rvcms/email-smtp @rvcms/core
```

## Quick Start

```ts
import { smtpEmailAdapter, createSmtpFromEnv } from '@rvcms/email-smtp';

// Explicit config
const email = smtpEmailAdapter({
  host: 'smtp.example.com',
  port: 587,
  auth: { user: process.env.SMTP_USER!, pass: process.env.SMTP_PASS! },
  defaultFrom: 'rvcms <noreply@example.com>',
});

// Or load automatically from SMTP_* env vars (returns null if SMTP_HOST is unset)
const envEmail = createSmtpFromEnv();
```

## Documentation & License

- Full documentation: https://github.com/ricko-v/rvcms
- License: MIT
