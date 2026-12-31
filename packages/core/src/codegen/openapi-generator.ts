import { normalizePluginRoutePath } from '../plugins/define-plugin.js';
import type { ResolvedSchema } from '../types/config.js';
import type { FieldDefinition } from '../types/fields.js';
import type { CollectionConfig, GlobalConfig } from '../types/schema.js';

export interface OpenApiGeneratorOptions {
  title?: string;
  version?: string;
  description?: string;
  serverUrl?: string;
  includeSystemCollections?: boolean;
}

function toPascalCase(slug: string): string {
  return slug
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function fieldToJsonSchema(field: FieldDefinition): Record<string, unknown> {
  const base: Record<string, unknown> = {};
  if (field.description) {
    base.description = field.description;
  }

  switch (field.type) {
    case 'text':
    case 'textarea':
    case 'slug':
      return {
        ...base,
        type: 'string',
        ...(field.type !== 'slug' && field.minLength !== undefined
          ? { minLength: field.minLength }
          : {}),
        ...(field.type !== 'slug' && field.maxLength !== undefined
          ? { maxLength: field.maxLength }
          : {}),
        ...(field.type === 'text' && field.pattern
          ? { pattern: field.pattern }
          : {}),
      };

    case 'richtext':
      if ((field.format ?? 'tiptap-json') === 'tiptap-json') {
        return {
          ...base,
          type: 'object',
          additionalProperties: true,
        };
      }
      return { ...base, type: 'string' };

    case 'number':
      return {
        ...base,
        type: field.integer ? 'integer' : 'number',
        ...(field.min !== undefined ? { minimum: field.min } : {}),
        ...(field.max !== undefined ? { maximum: field.max } : {}),
      };

    case 'boolean':
      return { ...base, type: 'boolean' };

    case 'date':
      return { ...base, type: 'string', format: 'date-time' };

    case 'select': {
      const values = field.options.map((o) => o.value);
      if (field.multiple) {
        return {
          ...base,
          type: 'array',
          items: { type: 'string', enum: values },
        };
      }
      return { ...base, type: 'string', enum: values };
    }

    case 'media':
    case 'relation':
      if (field.multiple) {
        return {
          ...base,
          type: 'array',
          items: {
            oneOf: [
              { type: 'string' },
              { type: 'object', additionalProperties: true },
            ],
          },
        };
      }
      return {
        ...base,
        oneOf: [
          { type: 'string' },
          { type: 'object', additionalProperties: true },
        ],
      };

    case 'json':
      return { ...base, type: 'object', additionalProperties: true };

    case 'array': {
      const itemProps: Record<string, unknown> = {};
      const itemRequired: string[] = [];
      for (const child of field.fields) {
        itemProps[child.name] = fieldToJsonSchema(child);
        if (child.required) itemRequired.push(child.name);
      }
      return {
        ...base,
        type: 'array',
        ...(field.minItems !== undefined ? { minItems: field.minItems } : {}),
        ...(field.maxItems !== undefined ? { maxItems: field.maxItems } : {}),
        items: {
          type: 'object',
          properties: itemProps,
          ...(itemRequired.length > 0 ? { required: itemRequired } : {}),
        },
      };
    }

    case 'blocks': {
      const blockSchemas = field.blocks.map((block) => {
        const props: Record<string, unknown> = {
          blockType: { type: 'string', const: block.type },
        };
        const req: string[] = ['blockType'];
        for (const child of block.fields) {
          props[child.name] = fieldToJsonSchema(child);
          if (child.required) req.push(child.name);
        }
        return {
          type: 'object',
          properties: props,
          required: req,
        };
      });
      return {
        ...base,
        type: 'array',
        ...(field.minBlocks !== undefined
          ? { minItems: field.minBlocks }
          : {}),
        ...(field.maxBlocks !== undefined
          ? { maxItems: field.maxBlocks }
          : {}),
        items: blockSchemas.length > 0 ? { oneOf: blockSchemas } : { type: 'object' },
      };
    }
  }
}

function buildFieldsObjectSchema(
  fields: FieldDefinition[],
  mode: 'doc' | 'create' | 'update',
): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const f of fields) {
    if (mode !== 'doc' && f.readOnly) continue;
    if (f.hidden) continue;
    properties[f.name] = fieldToJsonSchema(f);
    if (mode === 'create' && f.required && f.defaultValue === undefined) {
      required.push(f.name);
    }
  }

  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}

function addCollectionSchemasAndPaths(
  col: CollectionConfig,
  schemas: Record<string, unknown>,
  paths: Record<string, unknown>,
  hasLocalization: boolean,
): void {
  const name = toPascalCase(col.slug);
  const docName = `${name}Doc`;
  const createName = `${name}CreateInput`;
  const updateName = `${name}UpdateInput`;
  const paginatedName = `${name}PaginatedResponse`;
  const tag = col.pluralLabel ?? col.label ?? col.slug;

  const baseDocProps: Record<string, unknown> = {
    id: { type: 'string' },
  };
  if (col.drafts !== false) {
    baseDocProps.status = { type: 'string', enum: ['draft', 'published'] };
  }
  if (col.softDelete) {
    baseDocProps.deletedAt = { type: ['string', 'null'], format: 'date-time' };
  }
  if (col.timestamps !== false) {
    baseDocProps.createdAt = { type: 'string', format: 'date-time' };
    baseDocProps.updatedAt = { type: 'string', format: 'date-time' };
  }

  const docSchema = buildFieldsObjectSchema(col.fields, 'doc');
  schemas[docName] = {
    type: 'object',
    properties: {
      ...baseDocProps,
      ...(docSchema.properties as Record<string, unknown>),
    },
    required: ['id'],
  };

  const createSchema = buildFieldsObjectSchema(col.fields, 'create');
  if (col.drafts !== false) {
    (createSchema.properties as Record<string, unknown>).status = {
      type: 'string',
      enum: ['draft', 'published'],
    };
  }
  schemas[createName] = createSchema;

  const updateSchema = buildFieldsObjectSchema(col.fields, 'update');
  if (col.drafts !== false) {
    (updateSchema.properties as Record<string, unknown>).status = {
      type: 'string',
      enum: ['draft', 'published'],
    };
  }
  schemas[updateName] = updateSchema;

  schemas[paginatedName] = {
    type: 'object',
    properties: {
      docs: { type: 'array', items: { $ref: `#/components/schemas/${docName}` } },
      totalDocs: { type: 'integer' },
      limit: { type: 'integer' },
      page: { type: 'integer' },
      totalPages: { type: 'integer' },
      hasNextPage: { type: 'boolean' },
      hasPrevPage: { type: 'boolean' },
    },
  };

  paths[`/collections/${col.slug}`] = {
    get: {
      tags: [tag],
      summary: `List ${tag}`,
      parameters: [
        { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
        { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
        { name: 'sort', in: 'query', schema: { type: 'string' } },
        { name: 'search', in: 'query', schema: { type: 'string' } },
        { name: 'populate', in: 'query', schema: { type: 'string' } },
        ...(hasLocalization
          ? [
              {
                name: 'locale',
                in: 'query',
                description: 'Locale code or "all" for full locale maps.',
                schema: { type: 'string' },
              },
            ]
          : []),
        ...(col.drafts !== false
          ? [
              {
                name: 'status',
                in: 'query',
                schema: { type: 'string', enum: ['all', 'draft', 'published'] },
              },
            ]
          : []),
        ...(col.softDelete
          ? [
              {
                name: 'includeDeleted',
                in: 'query',
                schema: { type: 'boolean' },
              },
              {
                name: 'onlyDeleted',
                in: 'query',
                schema: { type: 'boolean' },
              },
            ]
          : []),
        {
          name: 'where',
          in: 'query',
          description: 'JSON-encoded WhereClause filter object.',
          schema: { type: 'string' },
        },
      ],
      responses: {
        '200': {
          description: `Paginated list of ${tag}`,
          content: {
            'application/json': {
              schema: { $ref: `#/components/schemas/${paginatedName}` },
            },
          },
        },
      },
    },
    post: {
      tags: [tag],
      summary: `Create ${col.label ?? col.slug}`,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: `#/components/schemas/${createName}` },
          },
        },
      },
      responses: {
        '201': {
          description: 'Created document',
          content: {
            'application/json': {
              schema: { $ref: `#/components/schemas/${docName}` },
            },
          },
        },
        '400': {
          description: 'Validation error',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
      },
    },
  };

  paths[`/collections/${col.slug}/{id}`] = {
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
    ],
    get: {
      tags: [tag],
      summary: `Get ${col.label ?? col.slug} by ID`,
      parameters: [
        { name: 'populate', in: 'query', schema: { type: 'string' } },
        ...(hasLocalization
          ? [{ name: 'locale', in: 'query', schema: { type: 'string' } }]
          : []),
      ],
      responses: {
        '200': {
          description: 'Document found',
          content: {
            'application/json': {
              schema: { $ref: `#/components/schemas/${docName}` },
            },
          },
        },
        '404': {
          description: 'Not found',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
      },
    },
    patch: {
      tags: [tag],
      summary: `Update ${col.label ?? col.slug}`,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: `#/components/schemas/${updateName}` },
          },
        },
      },
      responses: {
        '200': {
          description: 'Updated document',
          content: {
            'application/json': {
              schema: { $ref: `#/components/schemas/${docName}` },
            },
          },
        },
      },
    },
    delete: {
      tags: [tag],
      summary: col.softDelete
        ? `Delete ${col.label ?? col.slug} (soft delete by default)`
        : `Delete ${col.label ?? col.slug}`,
      parameters: col.softDelete
        ? [
            {
              name: 'force',
              in: 'query',
              description: 'Set to true to permanently delete from database.',
              schema: { type: 'boolean', default: false },
            },
          ]
        : [],
      responses: {
        '200': {
          description: 'Delete result',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { deleted: { type: 'boolean' } },
              },
            },
          },
        },
      },
    },
  };

  if (col.softDelete) {
    paths[`/collections/${col.slug}/{id}/restore`] = {
      post: {
        tags: [tag],
        summary: `Restore soft-deleted ${col.label ?? col.slug}`,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          '200': {
            description: 'Restored document',
            content: {
              'application/json': {
                schema: { $ref: `#/components/schemas/${docName}` },
              },
            },
          },
        },
      },
    };
  }

  paths[`/collections/${col.slug}/{id}/duplicate`] = {
    post: {
      tags: [tag],
      summary: `Duplicate ${col.label ?? col.slug}`,
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
      ],
      responses: {
        '201': {
          description: 'Duplicated document',
          content: {
            'application/json': {
              schema: { $ref: `#/components/schemas/${docName}` },
            },
          },
        },
      },
    },
  };

  paths[`/collections/${col.slug}/export`] = {
    get: {
      tags: [tag],
      summary: `Export ${tag} as JSON or CSV`,
      parameters: [
        {
          name: 'format',
          in: 'query',
          schema: { type: 'string', enum: ['json', 'csv'], default: 'json' },
        },
        { name: 'search', in: 'query', schema: { type: 'string' } },
        { name: 'status', in: 'query', schema: { type: 'string' } },
      ],
      responses: {
        '200': { description: 'Exported file download' },
      },
    },
  };

  paths[`/collections/${col.slug}/import`] = {
    post: {
      tags: [tag],
      summary: `Bulk import ${tag} from JSON or CSV`,
      parameters: [
        {
          name: 'mode',
          in: 'query',
          schema: { type: 'string', enum: ['create', 'upsert'], default: 'create' },
        },
      ],
      responses: {
        '200': { description: 'Import summary with created/updated/failed counts' },
      },
    },
  };

  if (col.versions) {
    paths[`/collections/${col.slug}/{id}/revisions`] = {
      get: {
        tags: [tag],
        summary: `List revision history for ${col.label ?? col.slug}`,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 25 } },
        ],
        responses: {
          '200': { description: 'Paginated revision snapshots' },
        },
      },
    };
    paths[`/collections/${col.slug}/{id}/revisions/{revisionId}/restore`] = {
      post: {
        tags: [tag],
        summary: `Restore ${col.label ?? col.slug} to a previous revision`,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          {
            name: 'revisionId',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          '200': {
            description: 'Restored document',
            content: {
              'application/json': {
                schema: { $ref: `#/components/schemas/${docName}` },
              },
            },
          },
        },
      },
    };
  }
}

function addGlobalSchemaAndPath(
  g: GlobalConfig,
  schemas: Record<string, unknown>,
  paths: Record<string, unknown>,
  hasLocalization: boolean,
): void {
  const schemaName = `${toPascalCase(g.slug)}Global`;
  schemas[schemaName] = buildFieldsObjectSchema(g.fields, 'doc');
  const tag = g.label ?? g.slug;

  paths[`/globals/${g.slug}`] = {
    get: {
      tags: ['Globals'],
      summary: `Get ${tag}`,
      parameters: hasLocalization
        ? [{ name: 'locale', in: 'query', schema: { type: 'string' } }]
        : [],
      responses: {
        '200': {
          description: `${tag} global document`,
          content: {
            'application/json': {
              schema: { $ref: `#/components/schemas/${schemaName}` },
            },
          },
        },
      },
    },
    patch: {
      tags: ['Globals'],
      summary: `Update ${tag}`,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: `#/components/schemas/${schemaName}` },
          },
        },
      },
      responses: {
        '200': {
          description: `Updated ${tag} global document`,
          content: {
            'application/json': {
              schema: { $ref: `#/components/schemas/${schemaName}` },
            },
          },
        },
      },
    },
  };
}

/**
 * Generates an OpenAPI 3.1.0 specification from a resolved rvcms schema.
 * Pure and browser-safe (no Node.js imports).
 */
export function generateOpenApiSpec(
  schema: ResolvedSchema,
  options: OpenApiGeneratorOptions = {},
): Record<string, unknown> {
  const schemas: Record<string, unknown> = {
    ErrorResponse: {
      type: 'object',
      properties: {
        error: {
          type: 'object',
          properties: {
            code: { type: 'string' },
            message: { type: 'string' },
            details: { type: 'object', additionalProperties: true },
          },
          required: ['code', 'message'],
        },
      },
      required: ['error'],
    },
  };

  const paths: Record<string, unknown> = {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        responses: {
          '200': { description: 'CMS health and active adapters' },
        },
      },
    },
    '/schema': {
      get: {
        tags: ['System'],
        summary: 'Get public CMS schema summary',
        responses: {
          '200': { description: 'Schema summary' },
        },
      },
    },
    '/openapi.json': {
      get: {
        tags: ['System'],
        summary: 'Get OpenAPI 3.1.0 specification',
        responses: {
          '200': { description: 'OpenAPI document' },
        },
      },
    },
    '/activity': {
      get: {
        tags: ['System'],
        summary: 'List audit log activity (admin only)',
        responses: {
          '200': { description: 'Paginated audit log entries' },
        },
      },
    },
    '/search': {
      get: {
        tags: ['System'],
        summary: 'Global live search across readable collections and media',
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 5 } },
        ],
        responses: {
          '200': { description: 'Matching documents and media hits' },
        },
      },
    },
    '/publish-scheduled': {
      post: {
        tags: ['System'],
        summary: 'Publish all draft documents whose scheduledPublishAt is due',
        responses: {
          '200': { description: 'List of published documents' },
        },
      },
    },
    '/webhooks': {
      get: {
        tags: ['Webhooks'],
        summary: 'List dynamic webhooks (admin only)',
        responses: { '200': { description: 'Paginated webhooks' } },
      },
      post: {
        tags: ['Webhooks'],
        summary: 'Create a dynamic webhook (admin only)',
        responses: { '201': { description: 'Created webhook' } },
      },
    },
    '/webhooks/{id}/test': {
      post: {
        tags: ['Webhooks'],
        summary: 'Send a signed test ping to a webhook (admin only)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Ping delivery result' } },
      },
    },
    '/roles': {
      get: {
        tags: ['RBAC & Menus'],
        summary: 'List dynamic roles and permission matrices',
        responses: { '200': { description: 'Paginated roles' } },
      },
      post: {
        tags: ['RBAC & Menus'],
        summary: 'Create a custom role',
        responses: { '201': { description: 'Created role' } },
      },
    },
    '/roles/{id}': {
      patch: {
        tags: ['RBAC & Menus'],
        summary: 'Update a role and its permissions',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Updated role' } },
      },
      delete: {
        tags: ['RBAC & Menus'],
        summary: 'Delete a non-system role',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/menus': {
      get: {
        tags: ['RBAC & Menus'],
        summary: 'List dynamic menu definitions',
        responses: { '200': { description: 'Paginated menus' } },
      },
      post: {
        tags: ['RBAC & Menus'],
        summary: 'Create a dynamic menu',
        responses: { '201': { description: 'Created menu' } },
      },
    },
    '/menus/resolve': {
      get: {
        tags: ['RBAC & Menus'],
        summary: 'Resolve role-filtered menus for admin sidebar or frontend navigation',
        parameters: [
          {
            name: 'location',
            in: 'query',
            schema: { type: 'string', enum: ['admin', 'frontend'] },
          },
          { name: 'slug', in: 'query', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Resolved accessible menus' } },
      },
    },
    '/menus/seed-defaults': {
      post: {
        tags: ['RBAC & Menus'],
        summary: 'Seed default Admin Sidebar and Main Navbar menus',
        responses: { '200': { description: 'Seeded menu slugs' } },
      },
    },
    '/menus/{id}/sync': {
      post: {
        tags: ['RBAC & Menus'],
        summary: 'Sync an admin menu with newly registered schema items',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Updated menu and added labels' } },
      },
    },
    '/forms': {
      get: {
        tags: ['Forms'],
        summary: 'List dynamic forms',
        responses: { '200': { description: 'Paginated forms' } },
      },
      post: {
        tags: ['Forms'],
        summary: 'Create a dynamic form',
        responses: { '201': { description: 'Created form' } },
      },
    },
    '/forms/{id}': {
      patch: {
        tags: ['Forms'],
        summary: 'Update a dynamic form',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Updated form' } },
      },
      delete: {
        tags: ['Forms'],
        summary: 'Delete a dynamic form',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/forms/{slug}/public': {
      get: {
        tags: ['Forms'],
        summary: 'Fetch public definition of an active form',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Public form schema' } },
      },
    },
    '/forms/{slug}/submit': {
      post: {
        tags: ['Forms'],
        summary: 'Submit an entry to a public form (rate-limited + honeypot)',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object', additionalProperties: true },
            },
          },
        },
        responses: {
          '201': { description: 'Submission accepted' },
          '400': { description: 'Validation error' },
          '429': { description: 'Rate limit exceeded' },
        },
      },
    },
    '/forms/{id}/submissions': {
      get: {
        tags: ['Forms'],
        summary: 'List or export CSV submissions for a form',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['unread', 'read', 'archived'] },
          },
          {
            name: 'format',
            in: 'query',
            schema: { type: 'string', enum: ['json', 'csv'] },
          },
        ],
        responses: { '200': { description: 'Paginated submissions or CSV download' } },
      },
    },
    '/forms/{id}/submissions/{submissionId}': {
      patch: {
        tags: ['Forms'],
        summary: 'Update submission status',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          {
            name: 'submissionId',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: { '200': { description: 'Updated submission' } },
      },
      delete: {
        tags: ['Forms'],
        summary: 'Delete a submission',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          {
            name: 'submissionId',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/redirects': {
      get: {
        tags: ['Redirects'],
        summary: 'List URL redirects',
        responses: { '200': { description: 'Paginated redirects' } },
      },
      post: {
        tags: ['Redirects'],
        summary: 'Create a URL redirect (301/302)',
        responses: { '201': { description: 'Created redirect' } },
      },
    },
    '/redirects/resolve': {
      get: {
        tags: ['Redirects'],
        summary: 'Resolve an incoming path against active redirects',
        parameters: [
          { name: 'path', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'track', in: 'query', schema: { type: 'boolean', default: true } },
        ],
        responses: { '200': { description: 'Redirect resolution result' } },
      },
    },
    '/redirects/{id}': {
      patch: {
        tags: ['Redirects'],
        summary: 'Update a URL redirect',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Updated redirect' } },
      },
      delete: {
        tags: ['Redirects'],
        summary: 'Delete a URL redirect',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/content-types': {
      get: {
        tags: ['Content Types'],
        summary: 'List dynamic content types created in Schema Studio',
        responses: { '200': { description: 'Paginated dynamic content types' } },
      },
      post: {
        tags: ['Content Types'],
        summary: 'Create a dynamic content type and sync database table',
        responses: { '201': { description: 'Created content type' } },
      },
    },
    '/content-types/{id}': {
      patch: {
        tags: ['Content Types'],
        summary: 'Update a dynamic content type and sync added fields',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Updated content type' } },
      },
      delete: {
        tags: ['Content Types'],
        summary: 'Delete a dynamic content type registration',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/collections/{slug}/{id}/comments': {
      get: {
        tags: ['Editorial Notes'],
        summary: 'List internal editorial notes for a document',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Paginated notes' } },
      },
      post: {
        tags: ['Editorial Notes'],
        summary: 'Add an internal editorial note to a document',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '201': { description: 'Created note' } },
      },
    },
    '/collections/{slug}/{id}/comments/{commentId}': {
      patch: {
        tags: ['Editorial Notes'],
        summary: 'Resolve or reopen an editorial note',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'commentId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Updated note' } },
      },
      delete: {
        tags: ['Editorial Notes'],
        summary: 'Delete an editorial note (author or admin)',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'commentId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/system/diagnostics': {
      get: {
        tags: ['System & Backup'],
        summary: 'Get live system diagnostics, module counts, and media storage usage',
        responses: { '200': { description: 'Diagnostics summary' } },
      },
    },
    '/system/backup': {
      get: {
        tags: ['System & Backup'],
        summary: 'Download a full JSON backup snapshot (excludes credentials & sessions)',
        responses: { '200': { description: 'Full JSON backup file' } },
      },
    },
    '/system/restore': {
      post: {
        tags: ['System & Backup'],
        summary: 'Preview (dryRun) or restore a full JSON backup snapshot',
        responses: { '200': { description: 'Restore summary' } },
      },
    },
    '/menus/{id}': {
      patch: {
        tags: ['RBAC & Menus'],
        summary: 'Update a dynamic menu',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Updated menu' } },
      },
      delete: {
        tags: ['RBAC & Menus'],
        summary: 'Delete a dynamic menu',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Sign in with email and password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string' },
                },
                required: ['email', 'password'],
              },
            },
          },
        },
        responses: {
          '200': { description: 'Authenticated session' },
          '401': { description: 'Invalid credentials' },
          '429': { description: 'Rate limit exceeded' },
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Sign out current session',
        responses: { '200': { description: 'Signed out' } },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get current user and permissions',
        responses: { '200': { description: 'Session info' } },
      },
    },
    '/media/upload': {
      post: {
        tags: ['Media'],
        summary: 'Upload a media file via multipart/form-data',
        responses: { '201': { description: 'Uploaded media document' } },
      },
    },
    '/media/presign': {
      post: {
        tags: ['Media'],
        summary: 'Request a presigned upload URL for S3-compatible storage',
        responses: { '200': { description: 'Presigned upload metadata' } },
      },
    },
    '/media/confirm': {
      post: {
        tags: ['Media'],
        summary: 'Confirm a direct presigned upload and create media record',
        responses: { '201': { description: 'Confirmed media document' } },
      },
    },
    '/media/{id}': {
      delete: {
        tags: ['Media'],
        summary: 'Delete a media item and underlying storage object',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Deleted' } },
      },
    },
  };

  const hasLocalization = Boolean(schema.localization);

  for (const col of schema.collections) {
    if (col.system && !options.includeSystemCollections) continue;
    addCollectionSchemasAndPaths(col, schemas, paths, hasLocalization);
  }

  for (const g of schema.globals) {
    addGlobalSchemaAndPath(g, schemas, paths, hasLocalization);
  }

  for (const plugin of schema.plugins ?? []) {
    for (const route of plugin.routes ?? []) {
      const normalized = normalizePluginRoutePath(route.path);
      const paramNames: string[] = [];
      const openApiSegments =
        normalized === '/'
          ? []
          : normalized
              .slice(1)
              .split('/')
              .map((seg) => {
                if (seg.startsWith(':') && seg.length > 1) {
                  const p = seg.slice(1);
                  paramNames.push(p);
                  return `{${p}}`;
                }
                return seg;
              });
      const subPath =
        openApiSegments.length === 0 ? '' : `/${openApiSegments.join('/')}`;
      const fullPath = `/plugins/${plugin.name}${subPath}`;

      const pathEntry =
        (paths[fullPath] as Record<string, unknown> | undefined) ?? {};
      const parameters = paramNames.map((name) => ({
        name,
        in: 'path',
        required: true,
        schema: { type: 'string' },
      }));
      const operation: Record<string, unknown> = {
        tags: ['Plugins'],
        summary: route.summary ?? `${plugin.name}: ${route.method} ${normalized}`,
        ...(route.description ? { description: route.description } : {}),
        ...(parameters.length > 0 ? { parameters } : {}),
        responses: {
          '200': { description: 'Plugin response' },
          ...(route.requireAuth || route.requireAdmin
            ? { '401': { description: 'Authentication required' } }
            : {}),
          ...(route.requireAdmin
            ? { '403': { description: 'Admin access required' } }
            : {}),
        },
      };

      const methods =
        route.method === '*' ? ['get', 'post'] : [route.method.toLowerCase()];
      for (const m of methods) {
        pathEntry[m] = operation;
      }
      paths[fullPath] = pathEntry;
    }
  }

  paths['/site-themes'] = {
    get: {
      tags: ['Site Themes'],
      summary: 'List registered public site themes and active theme state',
      parameters: [
        {
          name: 'theme',
          in: 'query',
          description: 'Optional preview theme ID (admin/editor only).',
          schema: { type: 'string' },
        },
      ],
      responses: {
        '200': {
          description: 'Registered site themes, activeThemeId, customizationsByTheme, and resolved theme',
        },
      },
    },
    patch: {
      tags: ['Site Themes'],
      summary: 'Activate a public site theme or update per-theme customization',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                activeThemeId: { type: 'string' },
                themeId: { type: 'string' },
                customization: { type: 'object' },
                resetCustomization: { type: 'boolean' },
                resetAll: { type: 'boolean' },
              },
            },
          },
        },
      },
      responses: {
        '200': { description: 'Updated site theme state and resolved theme' },
        '401': { description: 'Authentication required' },
        '403': { description: 'Theme permission required' },
      },
    },
  };

  paths['/site-themes/import'] = {
    post: {
      tags: ['Site Themes'],
      summary: 'Import a site theme preset JSON',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['themeId'],
              properties: {
                version: { type: 'number', example: 1 },
                themeId: { type: 'string' },
                customization: { type: 'object' },
                activate: { type: 'boolean', default: true },
              },
            },
          },
        },
      },
      responses: {
        '200': { description: 'Updated site theme state and resolved theme' },
        '400': { description: 'Invalid preset payload' },
        '401': { description: 'Authentication required' },
        '403': { description: 'Theme permission required' },
      },
    },
  };

  return {
    openapi: '3.1.0',
    info: {
      title: options.title ?? 'rvcms API',
      version: options.version ?? '1.0.0',
      description:
        options.description ??
        'Auto-generated REST API specification for rvcms.',
    },
    ...(options.serverUrl ? { servers: [{ url: options.serverUrl }] } : {}),
    security: [{ bearerAuth: [] }, { cookieAuth: [] }],
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Headless API key passed as Authorization: Bearer <key>.',
        },
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'rvcms_session',
        },
      },
      schemas,
    },
  };
}
