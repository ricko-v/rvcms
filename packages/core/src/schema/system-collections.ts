import { field } from '../types/fields.js';
import type { CollectionConfig } from '../types/schema.js';

export const SYSTEM_COLLECTION_SLUGS = new Set([
  'users',
  'sessions',
  'media',
  'api_keys',
  'password_resets',
  'audit_logs',
  'revisions',
  'webhooks',
  'roles',
  'menus',
  'forms',
  'form_submissions',
  'redirects',
  'content_types',
  'document_comments',
  'analytics_events',
]);

export const SYSTEM_COLLECTIONS: CollectionConfig[] = [
  {
    slug: 'users',
    label: 'User',
    pluralLabel: 'Users',
    description: 'CMS user accounts and roles.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      listColumns: ['email', 'name', 'role', 'updatedAt'],
      useAsTitle: 'email',
      group: 'System',
      defaultSort: '-createdAt',
    },
    access: {
      read: ({ req }) => {
        if (!req.user) return false;
        if (req.user.role === 'admin') return true;
        return { id: { equals: req.user.id } };
      },
      create: ({ req }) => req.user?.role === 'admin',
      update: ({ req }) => req.user?.role === 'admin',
      delete: ({ req }) => req.user?.role === 'admin',
    },
    hooks: {
      afterRead: [
        ({ data, req }) => {
          if (req.overrideAccess) return data;
          const sanitized = { ...data };
          delete sanitized.passwordHash;
          delete sanitized.twoFactorSecret;
          return sanitized;
        },
      ],
    },
    fields: [
      field.text('email', { required: true, unique: true, indexed: true }),
      field.text('name'),
      field.text('passwordHash', { required: true, hidden: true }),
      field.text('role', { required: true, defaultValue: 'editor', indexed: true }),
      field.boolean('twoFactorEnabled', { defaultValue: false }),
      field.text('twoFactorSecret', { hidden: true }),
    ],
  },
  {
    slug: 'sessions',
    label: 'Session',
    pluralLabel: 'Sessions',
    description: 'Active authenticated sessions.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      hidden: true,
    },
    access: {
      read: () => false,
      create: () => false,
      update: () => false,
      delete: () => false,
    },
    fields: [
      field.text('tokenHash', { required: true, unique: true, indexed: true }),
      field.relation('user', { relationTo: 'users', required: true, indexed: true }),
      field.date('expiresAt', { required: true, includeTime: true, indexed: true }),
      field.text('userAgent'),
      field.text('ipAddress'),
    ],
  },
  {
    slug: 'media',
    label: 'Media',
    pluralLabel: 'Media',
    description: 'Uploaded assets stored in Local or S3-compatible storage.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      listColumns: ['filename', 'mimeType', 'size', 'storageProvider', 'updatedAt'],
      useAsTitle: 'filename',
      group: 'System',
      defaultSort: '-createdAt',
    },
    access: {
      read: () => true,
      create: ({ req }) =>
        req.user?.role === 'admin' || req.user?.role === 'editor',
      update: ({ req }) =>
        req.user?.role === 'admin' || req.user?.role === 'editor',
      delete: ({ req }) =>
        req.user?.role === 'admin' || req.user?.role === 'editor',
    },
    fields: [
      field.text('filename', { required: true }),
      field.text('key', { required: true, unique: true, indexed: true }),
      field.text('url', { required: true }),
      field.text('mimeType', { required: true, indexed: true }),
      field.number('size', { required: true, integer: true, min: 0 }),
      field.number('width', { integer: true, min: 0 }),
      field.number('height', { integer: true, min: 0 }),
      field.text('alt'),
      field.textarea('caption'),
      field.select('storageProvider', {
        required: true,
        defaultValue: 'local',
        options: [
          { label: 'Local', value: 'local' },
          { label: 'S3', value: 's3' },
        ],
      }),
    ],
  },
  {
    slug: 'api_keys',
    label: 'API Key',
    pluralLabel: 'API Keys',
    description: 'Headless API keys for programmatic access.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      listColumns: ['name', 'prefix', 'role', 'lastUsedAt', 'revokedAt'],
      useAsTitle: 'name',
      group: 'System',
      defaultSort: '-createdAt',
    },
    access: {
      read: ({ req }) => req.user?.role === 'admin',
      create: ({ req }) => req.user?.role === 'admin',
      update: ({ req }) => req.user?.role === 'admin',
      delete: ({ req }) => req.user?.role === 'admin',
    },
    hooks: {
      afterRead: [
        ({ data, req }) => {
          if (req.overrideAccess) return data;
          const sanitized = { ...data };
          delete sanitized.keyHash;
          return sanitized;
        },
      ],
    },
    fields: [
      field.text('name', { required: true }),
      field.text('prefix', { required: true, indexed: true }),
      field.text('keyHash', { required: true, unique: true, hidden: true }),
      field.text('role', { required: true, defaultValue: 'viewer', indexed: true }),
      field.date('lastUsedAt', { includeTime: true }),
      field.date('expiresAt', { includeTime: true }),
      field.date('revokedAt', { includeTime: true }),
    ],
  },
  {
    slug: 'password_resets',
    label: 'Password Reset',
    pluralLabel: 'Password Resets',
    description: 'One-time password reset tokens.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      hidden: true,
    },
    access: {
      read: () => false,
      create: () => false,
      update: () => false,
      delete: () => false,
    },
    fields: [
      field.text('tokenHash', { required: true, unique: true, indexed: true }),
      field.relation('user', { relationTo: 'users', required: true, indexed: true }),
      field.date('expiresAt', { required: true, includeTime: true, indexed: true }),
      field.date('usedAt', { includeTime: true }),
    ],
  },
  {
    slug: 'audit_logs',
    label: 'Audit Log',
    pluralLabel: 'Audit Logs',
    description: 'Immutable trail of content and authentication activity.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      listColumns: ['action', 'resource', 'resourceId', 'actorEmail', 'createdAt'],
      useAsTitle: 'action',
      group: 'System',
      defaultSort: '-createdAt',
    },
    access: {
      read: ({ req }) => req.user?.role === 'admin',
      create: () => false,
      update: () => false,
      delete: () => false,
    },
    fields: [
      field.text('action', { required: true, indexed: true }),
      field.text('resource', { required: true, indexed: true }),
      field.text('resourceId', { indexed: true }),
      field.text('actorId', { indexed: true }),
      field.text('actorEmail', { indexed: true }),
      field.text('actorRole'),
      field.json('details'),
    ],
  },
  {
    slug: 'revisions',
    label: 'Revision',
    pluralLabel: 'Revisions',
    description: 'Historical document snapshots for version history and rollback.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      hidden: true,
      defaultSort: '-version',
    },
    access: {
      read: ({ req }) => Boolean(req.user),
      create: () => false,
      update: () => false,
      delete: () => false,
    },
    fields: [
      field.text('collection', { required: true, indexed: true }),
      field.text('documentId', { required: true, indexed: true }),
      field.number('version', {
        required: true,
        integer: true,
        min: 1,
        indexed: true,
      }),
      field.text('status'),
      field.text('reason', { required: true }),
      field.text('actorId'),
      field.text('actorEmail'),
      field.json('snapshot', { required: true }),
    ],
  },
  {
    slug: 'webhooks',
    label: 'Webhook',
    pluralLabel: 'Webhooks',
    description: 'Dynamic HTTP webhooks signed with HMAC-SHA256.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      listColumns: ['name', 'url', 'active', 'lastStatus', 'lastTriggeredAt'],
      useAsTitle: 'name',
      group: 'System',
      defaultSort: '-createdAt',
    },
    access: {
      read: ({ req }) => req.user?.role === 'admin',
      create: ({ req }) => req.user?.role === 'admin',
      update: ({ req }) => req.user?.role === 'admin',
      delete: ({ req }) => req.user?.role === 'admin',
    },
    fields: [
      field.text('name', { required: true }),
      field.text('url', { required: true }),
      field.text('secret'),
      field.boolean('active', { defaultValue: true, indexed: true }),
      field.select('events', {
        multiple: true,
        options: [
          { label: 'Create', value: 'create' },
          { label: 'Update', value: 'update' },
          { label: 'Publish', value: 'publish' },
          { label: 'Delete', value: 'delete' },
          { label: 'Restore', value: 'restore' },
          { label: 'Global Update', value: 'global_update' },
        ],
      }),
      field.json('collections'),
      field.date('lastTriggeredAt', { includeTime: true }),
      field.number('lastStatus', { integer: true }),
      field.text('lastError'),
    ],
  },
  {
    slug: 'roles',
    label: 'Role',
    pluralLabel: 'Roles',
    description: 'Dynamic roles and granular CRUD/system permission matrices.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      listColumns: ['name', 'slug', 'isSystem', 'updatedAt'],
      useAsTitle: 'name',
      group: 'System',
      defaultSort: 'name',
    },
    access: {
      read: ({ req }) => Boolean(req.user),
      create: ({ req }) => req.user?.role === 'admin',
      update: ({ req }) => req.user?.role === 'admin',
      delete: ({ req }) => req.user?.role === 'admin',
    },
    fields: [
      field.text('name', { required: true }),
      field.slug('slug', { from: 'name', required: true, unique: true }),
      field.textarea('description'),
      field.boolean('isSystem', { defaultValue: false }),
      field.json('permissions'),
    ],
  },
  {
    slug: 'menus',
    label: 'Menu',
    pluralLabel: 'Menus',
    description: 'Dynamic navigation menus for Admin Sidebar and public frontend.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      listColumns: ['name', 'slug', 'location', 'active', 'updatedAt'],
      useAsTitle: 'name',
      group: 'System',
      defaultSort: 'name',
    },
    access: {
      read: ({ req }) => req.user?.role === 'admin',
      create: ({ req }) => req.user?.role === 'admin',
      update: ({ req }) => req.user?.role === 'admin',
      delete: ({ req }) => req.user?.role === 'admin',
    },
    fields: [
      field.text('name', { required: true }),
      field.slug('slug', { from: 'name', required: true, unique: true }),
      field.select('location', {
        required: true,
        defaultValue: 'frontend',
        options: [
          { label: 'Admin Sidebar', value: 'admin' },
          { label: 'Frontend / Public', value: 'frontend' },
        ],
      }),
      field.textarea('description'),
      field.boolean('active', { defaultValue: true, indexed: true }),
      field.json('items'),
    ],
  },
  {
    slug: 'forms',
    label: 'Form',
    pluralLabel: 'Forms',
    description: 'Dynamic website forms (Contact, Newsletter, Feedback, Surveys).',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      listColumns: ['name', 'slug', 'active', 'updatedAt'],
      useAsTitle: 'name',
      group: 'System',
      defaultSort: '-createdAt',
    },
    access: {
      read: ({ req }) => req.user?.role === 'admin',
      create: ({ req }) => req.user?.role === 'admin',
      update: ({ req }) => req.user?.role === 'admin',
      delete: ({ req }) => req.user?.role === 'admin',
    },
    fields: [
      field.text('name', { required: true }),
      field.slug('slug', { from: 'name', required: true, unique: true }),
      field.textarea('description'),
      field.boolean('active', { defaultValue: true, indexed: true }),
      field.json('fields'),
      field.text('submitLabel', { defaultValue: 'Submit' }),
      field.textarea('successMessage', {
        defaultValue: 'Thank you! Your submission has been received.',
      }),
      field.text('notifyEmail'),
      field.text('honeypotField', { defaultValue: '_hp' }),
    ],
  },
  {
    slug: 'form_submissions',
    label: 'Form Submission',
    pluralLabel: 'Form Submissions',
    description: 'Entries submitted through dynamic website forms.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      hidden: true,
      defaultSort: '-createdAt',
    },
    access: {
      read: ({ req }) => req.user?.role === 'admin',
      create: () => false,
      update: ({ req }) => req.user?.role === 'admin',
      delete: ({ req }) => req.user?.role === 'admin',
    },
    fields: [
      field.text('formId', { required: true, indexed: true }),
      field.text('formSlug', { required: true, indexed: true }),
      field.select('status', {
        required: true,
        defaultValue: 'unread',
        indexed: true,
        options: [
          { label: 'Unread', value: 'unread' },
          { label: 'Read', value: 'read' },
          { label: 'Archived', value: 'archived' },
        ],
      }),
      field.json('data', { required: true }),
      field.text('ipAddress'),
      field.text('userAgent'),
    ],
  },
  {
    slug: 'redirects',
    label: 'Redirect',
    pluralLabel: 'Redirects',
    description: 'SEO URL redirects (301/302) with hit tracking.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      listColumns: ['fromPath', 'toUrl', 'statusCode', 'hitCount', 'active'],
      useAsTitle: 'fromPath',
      group: 'System',
      defaultSort: '-createdAt',
    },
    access: {
      read: ({ req }) => req.user?.role === 'admin',
      create: ({ req }) => req.user?.role === 'admin',
      update: ({ req }) => req.user?.role === 'admin',
      delete: ({ req }) => req.user?.role === 'admin',
    },
    fields: [
      field.text('fromPath', { required: true, unique: true, indexed: true }),
      field.text('toUrl', { required: true }),
      field.select('statusCode', {
        required: true,
        defaultValue: '301',
        options: [
          { label: '301 Permanent', value: '301' },
          { label: '302 Temporary', value: '302' },
        ],
      }),
      field.boolean('active', { defaultValue: true, indexed: true }),
      field.number('hitCount', { integer: true, min: 0, defaultValue: 0 }),
      field.text('note'),
    ],
  },
  {
    slug: 'content_types',
    label: 'Content Type',
    pluralLabel: 'Content Types',
    description: 'Dynamic collections created from the Schema Studio.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      listColumns: ['label', 'slug', 'drafts', 'updatedAt'],
      useAsTitle: 'label',
      group: 'System',
      defaultSort: 'label',
    },
    access: {
      read: ({ req }) => req.user?.role === 'admin',
      create: ({ req }) => req.user?.role === 'admin',
      update: ({ req }) => req.user?.role === 'admin',
      delete: ({ req }) => req.user?.role === 'admin',
    },
    fields: [
      field.text('slug', { required: true, unique: true, indexed: true }),
      field.text('label', { required: true }),
      field.text('pluralLabel'),
      field.textarea('description'),
      field.boolean('drafts', { defaultValue: true }),
      field.boolean('softDelete', { defaultValue: true }),
      field.boolean('versions', { defaultValue: false }),
      field.boolean('publicRead', { defaultValue: true }),
      field.json('fields', { required: true }),
      field.json('admin'),
    ],
  },
  {
    slug: 'document_comments',
    label: 'Document Comment',
    pluralLabel: 'Document Comments',
    description: 'Internal editorial review notes and discussions per document.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      hidden: true,
      defaultSort: '-createdAt',
    },
    access: {
      read: ({ req }) => Boolean(req.user),
      create: ({ req }) => Boolean(req.user),
      update: ({ req }) => {
        if (!req.user) return false;
        if (req.user.role === 'admin') return true;
        return { authorId: { equals: req.user.id } };
      },
      delete: ({ req }) => {
        if (!req.user) return false;
        if (req.user.role === 'admin') return true;
        return { authorId: { equals: req.user.id } };
      },
    },
    fields: [
      field.text('collection', { required: true, indexed: true }),
      field.text('documentId', { required: true, indexed: true }),
      field.textarea('body', { required: true }),
      field.boolean('resolved', { defaultValue: false, indexed: true }),
      field.text('authorId', { indexed: true }),
      field.text('authorEmail'),
      field.text('authorName'),
    ],
  },
  {
    slug: 'analytics_events',
    label: 'Analytics Event',
    pluralLabel: 'Analytics Events',
    description: 'Privacy-first cookieless pageview and conversion events.',
    drafts: false,
    timestamps: true,
    system: true,
    admin: {
      hidden: true,
      defaultSort: '-createdAt',
    },
    access: {
      read: ({ req }) => Boolean(req.user),
      create: () => false,
      update: () => false,
      delete: ({ req }) => req.user?.role === 'admin',
    },
    fields: [
      field.text('path', { required: true, indexed: true }),
      field.text('locale', { indexed: true }),
      field.text('referrer', { indexed: true }),
      field.text('device', { indexed: true }),
      field.text('eventType', { defaultValue: 'pageview', indexed: true }),
      field.text('day', { required: true, indexed: true }),
    ],
  },
];
