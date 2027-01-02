import { z } from 'zod';
import { ConfigError, ValidationError, type ValidationIssue } from '../errors.js';
import type { ResolvedLocalizationConfig } from '../types/config.js';
import type { FieldDefinition } from '../types/fields.js';
import type { CollectionConfig, GlobalConfig } from '../types/schema.js';

const SLUG_VALUE_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BLOCK_STYLE_HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const optionalHexColor = z
  .union([
    z.string().trim().regex(BLOCK_STYLE_HEX_RE, 'Expected a valid hex color'),
    z.literal(''),
    z.null(),
  ])
  .optional()
  .transform((val) =>
    typeof val === 'string' && val.trim() ? val.trim() : undefined,
  );

const blockStyleSchema = z
  .object({
    bgColor: optionalHexColor,
    textColor: optionalHexColor,
    accentColor: optionalHexColor,
    paddingY: z.enum(['compact', 'normal', 'spacious']).optional(),
    align: z.enum(['left', 'center']).optional(),
    hidden: z.boolean().optional(),
  })
  .optional()
  .nullable();

export interface BuildFieldsSchemaOptions {
  partial?: boolean;
  includeStatus?: boolean;
  mode?: 'create' | 'update';
  localization?: ResolvedLocalizationConfig;
}

function buildFieldSchema(
  field: FieldDefinition,
  mode: 'create' | 'update',
  localization?: ResolvedLocalizationConfig,
): z.ZodType {
  let schema: z.ZodType;

  switch (field.type) {
    case 'text':
    case 'textarea': {
      let s = z.string();
      if (field.minLength !== undefined) {
        s = s.min(field.minLength);
      }
      if (field.maxLength !== undefined) {
        s = s.max(field.maxLength);
      }
      if (field.type === 'text' && field.pattern !== undefined) {
        s = s.regex(new RegExp(field.pattern));
      }
      schema = s;
      break;
    }

    case 'richtext': {
      const format = field.format ?? 'tiptap-json';
      if (format === 'tiptap-json') {
        schema = z
          .record(z.string(), z.unknown())
          .refine((val) => val.type === 'doc', {
            message: 'TipTap JSON content must have type "doc"',
          });
      } else {
        schema = z.string();
      }
      break;
    }

    case 'number': {
      let n = z.number();
      if (field.integer) {
        n = n.int();
      }
      if (field.min !== undefined) {
        n = n.min(field.min);
      }
      if (field.max !== undefined) {
        n = n.max(field.max);
      }
      schema = n;
      break;
    }

    case 'boolean': {
      schema = z.boolean();
      break;
    }

    case 'date': {
      schema = z
        .union([
          z.date(),
          z.iso.datetime(),
          z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
            message: 'Invalid date string',
          }),
        ])
        .transform((val) =>
          val instanceof Date ? val.toISOString() : new Date(val).toISOString(),
        );
      break;
    }

    case 'select': {
      const values = field.options.map((opt) => opt.value);
      if (values.length === 0) {
        throw new ConfigError(
          `Select field "${field.name}" must define at least one option.`,
        );
      }
      const enumSchema = z.enum(values as [string, ...string[]]);
      schema = field.multiple ? z.array(enumSchema) : enumSchema;
      break;
    }

    case 'slug': {
      const slugString = z
        .string()
        .regex(
          SLUG_VALUE_REGEX,
          'Slug must contain only lowercase letters, numbers, and single hyphens',
        );
      schema = field.required
        ? slugString.min(1)
        : z.union([z.literal(''), slugString]);
      break;
    }

    case 'media':
    case 'relation': {
      const idSchema = z.string().min(1);
      schema = field.multiple ? z.array(idSchema) : idSchema;
      break;
    }

    case 'json': {
      schema = z.unknown();
      break;
    }

    case 'array': {
      const itemSchema = buildFieldsSchema(field.fields, {
        partial: false,
        includeStatus: false,
        mode,
      });
      let arr = z.array(itemSchema);
      if (field.minItems !== undefined) {
        arr = arr.min(field.minItems);
      }
      if (field.maxItems !== undefined) {
        arr = arr.max(field.maxItems);
      }
      schema = arr;
      break;
    }

    case 'blocks': {
      if (field.blocks.length === 0) {
        throw new ConfigError(
          `Blocks field "${field.name}" must define at least one block type.`,
        );
      }
      const blockSchemas = field.blocks.map((block) => {
        const inner = buildFieldsSchema(block.fields, {
          partial: false,
          includeStatus: false,
          mode,
        });
        const hasCustomStyleField = block.fields.some(
          (bf) => bf.name === '_style',
        );
        return inner.extend({
          blockType: z.literal(block.type),
          ...(hasCustomStyleField ? {} : { _style: blockStyleSchema }),
        });
      });

      const first = blockSchemas[0]!;
      const blockItemSchema =
        blockSchemas.length === 1
          ? first
          : z.discriminatedUnion(
              'blockType',
              blockSchemas as [typeof first, typeof first, ...(typeof first)[]],
            );

      let arr = z.array(blockItemSchema);
      if (field.minBlocks !== undefined) {
        arr = arr.min(field.minBlocks);
      }
      if (field.maxBlocks !== undefined) {
        arr = arr.max(field.maxBlocks);
      }
      schema = arr;
      break;
    }

    default: {
      const exhaustive: never = field;
      throw new ConfigError(
        `Unsupported field type: ${JSON.stringify(exhaustive)}`,
      );
    }
  }

  if (field.localized && localization) {
    const allowedLocales = new Set(localization.locales.map((l) => l.code));
    const requireDefault =
      mode === 'create' &&
      Boolean(field.required) &&
      field.defaultValue === undefined;
    const mapSchema = z
      .record(z.string(), schema.optional().nullable())
      .refine(
        (obj) => Object.keys(obj).every((k) => allowedLocales.has(k)),
        { message: 'Contains unsupported locale code' },
      )
      .refine(
        (obj) => {
          if (!requireDefault) return true;
          const val = obj[localization.defaultLocale];
          return val !== undefined && val !== null && val !== '';
        },
        {
          message: `Default locale "${localization.defaultLocale}" is required`,
        },
      );
    schema = z.union([mapSchema, schema]);
  }

  if (mode === 'create' && field.defaultValue !== undefined) {
    schema = schema.default(field.defaultValue);
  }

  if (!field.required && !(mode === 'create' && field.defaultValue !== undefined)) {
    schema = schema.optional().nullable();
  }

  return schema;
}

export function buildFieldsSchema(
  fields: FieldDefinition[],
  options: BuildFieldsSchemaOptions = {},
): z.ZodObject<Record<string, z.ZodType>> {
  const mode = options.mode ?? (options.partial ? 'update' : 'create');
  const shape: Record<string, z.ZodType> = {};

  for (const field of fields) {
    let fieldSchema = buildFieldSchema(field, mode, options.localization);
    if (options.partial) {
      fieldSchema = fieldSchema.optional();
    }
    shape[field.name] = fieldSchema;
  }

  if (options.includeStatus) {
    const statusSchema = z.enum(['draft', 'published']);
    shape.status = options.partial
      ? statusSchema.optional()
      : statusSchema.default('draft');
    shape.scheduledPublishAt = z
      .union([
        z.null(),
        z.date(),
        z.iso.datetime(),
        z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
          message: 'Invalid scheduledPublishAt date string',
        }),
      ])
      .transform((val) => {
        if (val === null) return null;
        return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
      })
      .optional()
      .nullable();
  }

  return z.object(shape);
}

export function buildCollectionSchema(
  collection: CollectionConfig,
  mode: 'create' | 'update',
  localization?: ResolvedLocalizationConfig,
): z.ZodObject<Record<string, z.ZodType>> {
  return buildFieldsSchema(collection.fields, {
    partial: mode === 'update',
    includeStatus: collection.drafts !== false,
    mode,
    localization,
  });
}

export function buildGlobalSchema(
  globalConfig: GlobalConfig,
  localization?: ResolvedLocalizationConfig,
): z.ZodObject<Record<string, z.ZodType>> {
  return buildFieldsSchema(globalConfig.fields, {
    partial: true,
    includeStatus: false,
    mode: 'update',
    localization,
  });
}

export function validateWithSchema<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issues: ValidationIssue[] = result.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      message: issue.message,
      code: issue.code,
    }));
    throw new ValidationError(issues);
  }
  return result.data;
}
