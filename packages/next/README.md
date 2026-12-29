# @rvcms/next

Next.js App Router integration for **rvcms**: hardened REST route handlers, Local API, redirect proxy, SEO feeds (sitemap/robots/RSS), and multi-theme Ant Design Admin UI.

## Installation

```bash
pnpm add @rvcms/next @rvcms/core
```

For the built-in Admin UI (`/admin`), also install the peer dependencies:

```bash
pnpm add antd @ant-design/icons @ant-design/cssinjs @tiptap/react @tiptap/starter-kit @tiptap/extension-image
```

## Quick Start

```ts
// src/app/api/cms/[...slug]/route.ts
import { createRVCMSRouteHandlers } from '@rvcms/next/api';
import { getCMS } from '@/cms/rvcms.config';

export const { GET, POST, PATCH, PUT, DELETE } = createRVCMSRouteHandlers(getCMS);
```

```tsx
// src/app/(rvcms)/admin/layout.tsx
import '@rvcms/next/admin.css';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import type { ReactNode } from 'react';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AntdRegistry>{children}</AntdRegistry>;
}
```

```tsx
// src/app/(rvcms)/admin/[[...segments]]/page.tsx
import { RVCMSAdminApp } from '@rvcms/next/admin';

export default function AdminPage() {
  return <RVCMSAdminApp basePath="/admin" apiBasePath="/api/cms" />;
}
```

## Documentation & License

- Full documentation: https://github.com/ricko-v/rvcms
- License: MIT
