import {
  ForbiddenError,
  NotFoundError,
  RVCMSError,
  TooManyRequestsError,
  ValidationError,
} from '../errors.js';
import type { RequestContext, UserRole } from '../types/access.js';
import type { BlockDefinition, FieldDefinition } from '../types/fields.js';
import type { RVCMSPlugin } from '../types/plugin.js';
import type { SiteThemeCustomization } from '../types/site-theme.js';
import { sanitizeSiteThemeCustomization } from '../themes/define-theme.js';
import { definePlugin } from './define-plugin.js';
import { extractPlainTextForReadingTime } from './reading-time-plugin.js';
import {
  markdownToTipTapDoc,
  tipTapDocToMarkdown,
  type TipTapDoc,
} from './tiptap-markdown.js';

export type AiProviderKind = 'auto' | 'gemini' | 'openai' | 'custom';
export type AiContentMode = 'draft' | 'expand' | 'polish' | 'outline';
export type AiContentTone =
  | 'editorial'
  | 'professional'
  | 'casual'
  | 'technical';
export type AiContentLength = 'short' | 'medium' | 'long';

export interface AiCompletionRequest {
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  maxOutputTokens?: number;
}

export type AiQuotaAction =
  | 'generate-seo'
  | 'summarize'
  | 'translate'
  | 'generate-content'
  | 'generate-blocks'
  | 'edit-block'
  | 'generate-theme'
  | 'generate-schema';

export interface AiQuotaCheckContext {
  cms: import('../engine/rvcms.js').RVCMS;
  req: RequestContext;
  action: AiQuotaAction;
}

export interface AiQuotaCheckResult {
  allowed: boolean;
  reason?: string;
}

export interface AiUsageHookContext {
  cms: import('../engine/rvcms.js').RVCMS;
  req: RequestContext;
  action: AiQuotaAction;
  provider: string;
  model: string;
}

export interface AiAssistantPluginOptions {
  provider?: AiProviderKind;
  geminiApiKey?: string;
  openaiApiKey?: string;
  baseUrl?: string;
  model?: string;
  complete?: (req: AiCompletionRequest) => Promise<string>;
  fetch?: typeof fetch;
  maxRequestsPerMinute?: number;
  maxInputChars?: number;
  /**
   * Optional hard cap for output tokens sent to Gemini (`maxOutputTokens`) or
   * OpenAI-compatible APIs (`max_tokens`). Omitted by default so thinking/reasoning
   * models can use their full native output budget without hitting `MAX_TOKENS`.
   */
  maxOutputTokens?: number;
  /**
   * Roles permitted to invoke AI generation endpoints.
   * Defaults to `['admin', 'editor', 'author']` (denying `viewer` / read-only users).
   */
  allowedRoles?: UserRole[];
  /**
   * Optional async quota guard (e.g. enforce monthly per-tenant AI allowances in SaaS).
   * Return `{ allowed: false, reason }` to reject with HTTP 429 `TOO_MANY_REQUESTS`.
   */
  checkQuota?: (
    ctx: AiQuotaCheckContext,
  ) => Promise<AiQuotaCheckResult | void> | AiQuotaCheckResult | void;
  /**
   * Optional usage metering callback invoked after each successful AI generation.
   */
  onUsage?: (ctx: AiUsageHookContext) => Promise<void> | void;
}

export interface AiStatusResult {
  configured: boolean;
  provider: 'gemini' | 'openai' | 'custom' | null;
  model: string | null;
}

export interface AiGenerateSeoResult {
  metaTitle: string;
  metaDescription: string;
  provider: string;
  model: string;
}

export interface AiSummarizeResult {
  excerpt: string;
  provider: string;
  model: string;
}

export interface AiGenerateContentResult {
  content: TipTapDoc;
  markdown: string;
  suggestedTitle?: string;
  provider: string;
  model: string;
}

export interface AiGenerateBlocksResult {
  blocks: Array<Record<string, unknown>>;
  suggestedTitle?: string;
  suggestedExcerpt?: string;
  provider: string;
  model: string;
}

export interface AiEditBlockResult {
  block: Record<string, unknown>;
  summary?: string;
  provider: string;
  model: string;
}

export interface AiGenerateThemeResult {
  themeId: string;
  customization: SiteThemeCustomization;
  rationale?: string;
  provider: string;
  model: string;
}

export type AiSchemaFieldType =
  | 'text'
  | 'textarea'
  | 'richtext'
  | 'number'
  | 'boolean'
  | 'date'
  | 'select'
  | 'slug'
  | 'media'
  | 'relation'
  | 'json'
  | 'array'
  | 'blocks';

export interface AiGeneratedSchemaField {
  name: string;
  label: string;
  type: AiSchemaFieldType;
  required?: boolean;
  unique?: boolean;
  localized?: boolean;
  admin?: { position?: 'sidebar' };
  options?: Array<{ label: string; value: string }>;
  from?: string;
  relationTo?: string;
  multiple?: boolean;
  format?: 'tiptap-json';
  includeTime?: boolean;
  fields?: AiGeneratedSchemaField[];
  blocks?: Array<{
    type: string;
    label: string;
    fields: AiGeneratedSchemaField[];
  }>;
}

export interface AiGeneratedCollectionSchema {
  slug: string;
  label: string;
  pluralLabel: string;
  description: string;
  drafts: boolean;
  softDelete: boolean;
  versions: boolean;
  publicRead: boolean;
  useAsTitle?: string;
  previewPath?: string;
  fields: AiGeneratedSchemaField[];
}

export interface AiGenerateSchemaResult {
  mode: 'create' | 'extend';
  collection?: AiGeneratedCollectionSchema;
  fields: AiGeneratedSchemaField[];
  rationale?: string;
  provider: string;
  model: string;
}

const AI_SCHEMA_FIELD_TYPES: ReadonlySet<AiSchemaFieldType> = new Set([
  'text',
  'textarea',
  'richtext',
  'number',
  'boolean',
  'date',
  'select',
  'slug',
  'media',
  'relation',
  'json',
  'array',
  'blocks',
]);

const RESERVED_SCHEMA_FIELD_NAMES = new Set([
  'id',
  'status',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'scheduledPublishAt',
  '__proto__',
  'constructor',
  'prototype',
]);

const RESERVED_SCHEMA_COLLECTION_SLUGS = new Set([
  'users',
  'sessions',
  'media',
  'api_keys',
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
  'password_resets',
  'admin',
  'api',
  'sitemap',
  'rss',
  'robots',
]);

function normalizeSchemaSlug(raw: unknown): string {
  const base = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[^a-z]+/, '')
    .slice(0, 48);
  return base || 'custom_items';
}

function normalizeSchemaFieldName(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[^a-zA-Z]+/, '')
    .slice(0, 48);
  return cleaned;
}

function sanitizePreviewPath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 100);
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    /[<>"'\s]/.test(trimmed)
  ) {
    return undefined;
  }
  return trimmed;
}

function sanitizeSchemaFieldList(
  rawFields: unknown,
  options: {
    availableRelationSlugs: Set<string>;
    existingFieldNames?: Set<string>;
    maxFields: number;
    depth: number;
  },
): AiGeneratedSchemaField[] {
  if (!Array.isArray(rawFields) || options.depth > 2) return [];
  const seen = new Set<string>();
  const existingLower = new Set(
    Array.from(options.existingFieldNames ?? []).map((n) => n.toLowerCase()),
  );
  const result: AiGeneratedSchemaField[] = [];

  for (const raw of rawFields) {
    if (result.length >= options.maxFields) break;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const obj = raw as Record<string, unknown>;
    const rawTrimmed = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!rawTrimmed || RESERVED_SCHEMA_FIELD_NAMES.has(rawTrimmed)) continue;
    const rawName = normalizeSchemaFieldName(rawTrimmed);
    if (!rawName) continue;
    if (
      RESERVED_SCHEMA_FIELD_NAMES.has(rawName) ||
      existingLower.has(rawName.toLowerCase()) ||
      seen.has(rawName.toLowerCase())
    ) {
      continue;
    }

    const rawType = typeof obj.type === 'string' ? obj.type.trim().toLowerCase() : 'text';
    let fieldType: AiSchemaFieldType = AI_SCHEMA_FIELD_TYPES.has(
      rawType as AiSchemaFieldType,
    )
      ? (rawType as AiSchemaFieldType)
      : 'text';

    // Prevent deeply nested arrays/blocks beyond depth 2
    if (options.depth >= 2 && (fieldType === 'array' || fieldType === 'blocks')) {
      fieldType = 'json';
    }

    const label =
      typeof obj.label === 'string' && obj.label.trim()
        ? obj.label.trim().slice(0, 64)
        : rawName;

    const fieldOut: AiGeneratedSchemaField = {
      name: rawName,
      label,
      type: fieldType,
      ...(obj.required === true ? { required: true } : {}),
      ...(obj.unique === true ? { unique: true } : {}),
      ...(obj.localized === true ? { localized: true } : {}),
    };

    const isSidebar =
      obj.sidebar === true ||
      (obj.admin &&
        typeof obj.admin === 'object' &&
        !Array.isArray(obj.admin) &&
        (obj.admin as { position?: unknown }).position === 'sidebar');
    if (isSidebar && options.depth === 0) {
      fieldOut.admin = { position: 'sidebar' };
    }

    if (fieldType === 'select') {
      const rawOpts = Array.isArray(obj.options) ? obj.options : [];
      const seenOpts = new Set<string>();
      const cleanOpts: Array<{ label: string; value: string }> = [];
      for (const opt of rawOpts) {
        if (cleanOpts.length >= 30) break;
        let optLabel = '';
        let optValue = '';
        if (typeof opt === 'string') {
          optLabel = opt.trim().slice(0, 80);
          optValue = optLabel;
        } else if (opt && typeof opt === 'object' && !Array.isArray(opt)) {
          const o = opt as Record<string, unknown>;
          optLabel = String(o.label ?? o.value ?? '').trim().slice(0, 80);
          optValue = String(o.value ?? o.label ?? '').trim().slice(0, 80);
        }
        if (!optValue || seenOpts.has(optValue)) continue;
        seenOpts.add(optValue);
        cleanOpts.push({ label: optLabel || optValue, value: optValue });
      }
      if (cleanOpts.length === 0) {
        fieldOut.type = 'text';
      } else {
        fieldOut.options = cleanOpts;
      }
    } else if (fieldType === 'relation') {
      const target =
        typeof obj.relationTo === 'string' ? obj.relationTo.trim() : '';
      if (target && options.availableRelationSlugs.has(target)) {
        fieldOut.relationTo = target;
        if (obj.multiple === true) fieldOut.multiple = true;
      } else {
        fieldOut.type = 'text';
      }
    } else if (fieldType === 'media') {
      if (obj.multiple === true) fieldOut.multiple = true;
    } else if (fieldType === 'richtext') {
      fieldOut.format = 'tiptap-json';
    } else if (fieldType === 'date') {
      fieldOut.includeTime = true;
    } else if (fieldType === 'slug') {
      if (typeof obj.from === 'string' && obj.from.trim()) {
        const candidateFrom = normalizeSchemaFieldName(obj.from);
        if (candidateFrom) fieldOut.from = candidateFrom;
      }
    } else if (fieldType === 'array') {
      const subFields = sanitizeSchemaFieldList(obj.fields, {
        availableRelationSlugs: options.availableRelationSlugs,
        maxFields: 15,
        depth: options.depth + 1,
      });
      if (subFields.length === 0) continue;
      fieldOut.fields = subFields;
    } else if (fieldType === 'blocks') {
      const rawBlocks = Array.isArray(obj.blocks) ? obj.blocks : [];
      const seenBlockTypes = new Set<string>();
      const cleanBlocks: Array<{
        type: string;
        label: string;
        fields: AiGeneratedSchemaField[];
      }> = [];
      for (const blk of rawBlocks) {
        if (cleanBlocks.length >= 12) break;
        if (!blk || typeof blk !== 'object' || Array.isArray(blk)) continue;
        const b = blk as Record<string, unknown>;
        const bType = normalizeSchemaSlug(b.type ?? b.label);
        if (!bType || seenBlockTypes.has(bType)) continue;
        const bFields = sanitizeSchemaFieldList(b.fields, {
          availableRelationSlugs: options.availableRelationSlugs,
          maxFields: 12,
          depth: options.depth + 1,
        });
        if (bFields.length === 0) continue;
        seenBlockTypes.add(bType);
        cleanBlocks.push({
          type: bType,
          label:
            typeof b.label === 'string' && b.label.trim()
              ? b.label.trim().slice(0, 64)
              : bType,
          fields: bFields,
        });
      }
      if (cleanBlocks.length === 0) continue;
      fieldOut.blocks = cleanBlocks;
    }

    seen.add(rawName.toLowerCase());
    result.push(fieldOut);
  }

  // Post-pass: ensure slug `from` points to a valid sibling text field
  const textFieldNames = new Set(
    result.filter((f) => f.type === 'text').map((f) => f.name),
  );
  const firstTextName = result.find((f) => f.type === 'text')?.name;
  for (const f of result) {
    if (f.type === 'slug') {
      if (f.from && textFieldNames.has(f.from)) {
        continue;
      }
      if (firstTextName) {
        f.from = firstTextName;
      } else {
        delete f.from;
      }
    }
  }

  return result;
}

export function sanitizeGeneratedSchema(
  raw: Record<string, unknown>,
  options: {
    mode: 'create' | 'extend';
    existingSlugs?: string[];
    existingFieldNames?: string[];
    availableRelationSlugs?: string[];
  },
): {
  collection?: AiGeneratedCollectionSchema;
  fields: AiGeneratedSchemaField[];
  rationale?: string;
} {
  const relationSet = new Set(options.availableRelationSlugs ?? []);
  const rationale =
    typeof raw.rationale === 'string' && raw.rationale.trim()
      ? raw.rationale.trim().slice(0, 240)
      : undefined;

  if (options.mode === 'extend') {
    const fields = sanitizeSchemaFieldList(raw.fields, {
      availableRelationSlugs: relationSet,
      existingFieldNames: new Set(options.existingFieldNames ?? []),
      maxFields: 20,
      depth: 0,
    });
    return { fields, ...(rationale ? { rationale } : {}) };
  }

  const colObj =
    raw.collection &&
    typeof raw.collection === 'object' &&
    !Array.isArray(raw.collection)
      ? (raw.collection as Record<string, unknown>)
      : raw;

  const takenSlugs = new Set([
    ...RESERVED_SCHEMA_COLLECTION_SLUGS,
    ...(options.existingSlugs ?? []).map((s) => s.toLowerCase()),
  ]);
  const baseSlug = normalizeSchemaSlug(colObj.slug ?? colObj.pluralLabel ?? colObj.label);
  let slug = baseSlug;
  let counter = 2;
  while (takenSlugs.has(slug)) {
    slug = `${baseSlug}_${counter}`;
    counter += 1;
  }

  const label =
    typeof colObj.label === 'string' && colObj.label.trim()
      ? colObj.label.trim().slice(0, 48)
      : slug;
  const pluralLabel =
    typeof colObj.pluralLabel === 'string' && colObj.pluralLabel.trim()
      ? colObj.pluralLabel.trim().slice(0, 64)
      : `${label}s`;
  const description =
    typeof colObj.description === 'string'
      ? colObj.description.trim().slice(0, 200)
      : '';

  const fields = sanitizeSchemaFieldList(colObj.fields ?? raw.fields, {
    availableRelationSlugs: relationSet,
    maxFields: 25,
    depth: 0,
  });

  const fieldNames = new Set(fields.map((f) => f.name));
  const rawUseAsTitle =
    typeof colObj.useAsTitle === 'string' ? colObj.useAsTitle.trim() : '';
  const useAsTitle = fieldNames.has(rawUseAsTitle)
    ? rawUseAsTitle
    : fields.find((f) => f.type === 'text')?.name ?? fields[0]?.name;

  const previewPath = sanitizePreviewPath(colObj.previewPath);

  const collection: AiGeneratedCollectionSchema = {
    slug,
    label,
    pluralLabel,
    description,
    drafts: colObj.drafts !== false,
    softDelete: colObj.softDelete !== false,
    versions: colObj.versions === true,
    publicRead: colObj.publicRead !== false,
    ...(useAsTitle ? { useAsTitle } : {}),
    ...(previewPath ? { previewPath } : {}),
    fields,
  };

  return {
    collection,
    fields,
    ...(rationale ? { rationale } : {}),
  };
}

export interface AiTranslateResult {
  fields: Record<string, string>;
  richTextFields?: Record<string, TipTapDoc>;
  sourceLocale: string;
  targetLocale: string;
  provider: string;
  model: string;
}

const BLOCK_TEXT_KEYS = [
  'headline',
  'heading',
  'subtitle',
  'description',
  'title',
  'excerpt',
  'content',
  'body',
  'question',
  'answer',
  'quote',
  'name',
];

function collectTextParts(
  value: unknown,
  parts: string[],
  depth = 0,
): void {
  if (depth > 6 || value === null || value === undefined) return;
  if (typeof value === 'string') {
    const cleaned = value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned) parts.push(cleaned);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectTextParts(item, parts, depth + 1);
    }
    return;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (
      typeof obj.type === 'string' &&
      (obj.type === 'doc' || Array.isArray(obj.content) || typeof obj.text === 'string')
    ) {
      const text = extractPlainTextForReadingTime(obj).replace(/\s+/g, ' ').trim();
      if (text) parts.push(text);
      return;
    }

    let matchedKey = false;
    for (const key of BLOCK_TEXT_KEYS) {
      if (key in obj) {
        matchedKey = true;
        collectTextParts(obj[key], parts, depth + 1);
      }
    }
    if (Array.isArray(obj.items)) {
      matchedKey = true;
      collectTextParts(obj.items, parts, depth + 1);
    }
    if (!matchedKey) {
      // Fallback for localized maps or generic objects
      for (const v of Object.values(obj)) {
        if (typeof v === 'string' || (v && typeof v === 'object')) {
          collectTextParts(v, parts, depth + 1);
        }
      }
    }
  }
}

export function extractDocumentTextForAi(
  value: unknown,
  maxChars = 16000,
): string {
  const parts: string[] = [];
  collectTextParts(value, parts, 0);
  const combined = parts.join('\n').trim();
  if (combined.length <= maxChars) return combined;
  return combined.slice(0, maxChars);
}

export function parseAiJsonObject(raw: string): Record<string, unknown> {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new RVCMSError(
      'AI provider returned an empty response.',
      'AI_INVALID_RESPONSE',
      502,
    );
  }
  const trimmed = raw.trim();
  const tryParseObject = (input: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(input) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  // 1. Always try direct JSON.parse FIRST so embedded ``` code fences inside string values never break parsing
  const direct = tryParseObject(trimmed);
  if (direct) return direct;

  // 2. Outer anchored code fence wrapper
  const outerFenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (outerFenceMatch && outerFenceMatch[1]) {
    const unfenced = tryParseObject(outerFenceMatch[1].trim());
    if (unfenced) return unfenced;
  }

  // 3. Substring from first '{' to last '}' (handles prose-wrapped JSON)
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = tryParseObject(trimmed.slice(firstBrace, lastBrace + 1));
    if (sliced) return sliced;
  }

  // 4. Fallback: non-anchored fenced json block
  const innerJsonFence = trimmed.match(/```json\s*([\s\S]*?)\s*```/i);
  if (innerJsonFence && innerJsonFence[1]) {
    const inner = tryParseObject(innerJsonFence[1].trim());
    if (inner) return inner;
  }

  throw new RVCMSError(
    'AI provider did not return a valid JSON object.',
    'AI_INVALID_RESPONSE',
    502,
  );
}

function isSafeUrlValue(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return false;
  return true;
}

function sanitizeFieldValue(
  fieldDef: FieldDefinition,
  rawValue: unknown,
): { include: boolean; value?: unknown } {
  if (rawValue === undefined || rawValue === null) {
    return { include: false };
  }

  switch (fieldDef.type) {
    case 'text':
    case 'textarea':
    case 'slug': {
      if (typeof rawValue !== 'string') return { include: false };
      let val = rawValue.trim();
      if (/url|href|link/i.test(fieldDef.name) && !isSafeUrlValue(val)) {
        val = '';
      }
      if (
        fieldDef.type !== 'slug' &&
        typeof fieldDef.maxLength === 'number' &&
        fieldDef.maxLength > 0
      ) {
        val = val.slice(0, fieldDef.maxLength);
      }
      return { include: true, value: val };
    }

    case 'richtext': {
      const format = fieldDef.format ?? 'tiptap-json';
      if (format === 'html' || format === 'markdown') {
        return typeof rawValue === 'string'
          ? { include: true, value: rawValue.trim() }
          : { include: false };
      }
      if (typeof rawValue === 'string') {
        const trimmed = rawValue.trim();
        return trimmed
          ? { include: true, value: markdownToTipTapDoc(trimmed) }
          : { include: false };
      }
      if (
        typeof rawValue === 'object' &&
        !Array.isArray(rawValue) &&
        (rawValue as { type?: unknown }).type === 'doc' &&
        Array.isArray((rawValue as { content?: unknown }).content)
      ) {
        return { include: true, value: rawValue };
      }
      return { include: false };
    }

    case 'number': {
      const num =
        typeof rawValue === 'number'
          ? rawValue
          : typeof rawValue === 'string' && rawValue.trim()
            ? Number(rawValue)
            : Number.NaN;
      if (!Number.isFinite(num)) return { include: false };
      let next = fieldDef.integer ? Math.round(num) : num;
      if (typeof fieldDef.min === 'number') next = Math.max(fieldDef.min, next);
      if (typeof fieldDef.max === 'number') next = Math.min(fieldDef.max, next);
      return { include: true, value: next };
    }

    case 'boolean':
      return typeof rawValue === 'boolean'
        ? { include: true, value: rawValue }
        : { include: false };

    case 'select': {
      const allowed = new Set(fieldDef.options.map((o) => o.value));
      if (fieldDef.multiple) {
        if (!Array.isArray(rawValue)) return { include: false };
        const filtered = rawValue.filter(
          (v): v is string => typeof v === 'string' && allowed.has(v),
        );
        return { include: true, value: filtered };
      }
      return typeof rawValue === 'string' && allowed.has(rawValue)
        ? { include: true, value: rawValue }
        : { include: false };
    }

    case 'date': {
      if (typeof rawValue !== 'string' || !rawValue.trim()) {
        return { include: false };
      }
      const parsed = Date.parse(rawValue);
      return Number.isNaN(parsed)
        ? { include: false }
        : { include: true, value: new Date(parsed).toISOString() };
    }

    case 'array': {
      if (!Array.isArray(rawValue)) return { include: false };
      const limit =
        typeof fieldDef.maxItems === 'number' && fieldDef.maxItems > 0
          ? fieldDef.maxItems
          : 20;
      const items: Array<Record<string, unknown>> = [];
      for (const item of rawValue.slice(0, limit)) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const itemObj = item as Record<string, unknown>;
        const cleanItem: Record<string, unknown> = {};
        for (const child of fieldDef.fields) {
          const res = sanitizeFieldValue(child, itemObj[child.name]);
          if (res.include) {
            cleanItem[child.name] = res.value;
          }
        }
        if (Object.keys(cleanItem).length > 0) {
          items.push(cleanItem);
        }
      }
      return { include: true, value: items };
    }

    case 'media':
    case 'relation': {
      if (fieldDef.multiple) {
        if (!Array.isArray(rawValue)) return { include: false };
        const ids = rawValue.filter(
          (v): v is string => typeof v === 'string' && v.trim().length > 0,
        );
        return ids.length > 0 ? { include: true, value: ids } : { include: false };
      }
      return typeof rawValue === 'string' && rawValue.trim()
        ? { include: true, value: rawValue.trim() }
        : { include: false };
    }

    case 'json':
      return { include: true, value: rawValue };

    default:
      return { include: false };
  }
}

const AI_BLOCK_STYLE_HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const AI_REMOVE_IMAGE_PROMPT_RE =
  /\b(hapus|hilangkan|kosongkan|remove|delete|clear)\b.*\b(foto|gambar|image|photo|avatar|background)\b|\b(foto|gambar|image|photo|avatar|background)\b.*\b(hapus|hilangkan|kosongkan|remove|delete|clear)\b/i;

export function sanitizeAiBlockStyle(
  raw: unknown,
): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const key of ['bgColor', 'textColor', 'accentColor'] as const) {
    const val = src[key];
    if (typeof val === 'string' && AI_BLOCK_STYLE_HEX_RE.test(val.trim())) {
      out[key] = val.trim();
    }
  }
  if (
    src.paddingY === 'compact' ||
    src.paddingY === 'normal' ||
    src.paddingY === 'spacious'
  ) {
    out.paddingY = src.paddingY;
  }
  if (src.align === 'left' || src.align === 'center') {
    out.align = src.align;
  }
  if (typeof src.hidden === 'boolean') {
    out.hidden = src.hidden;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

function isImageLikeField(field: FieldDefinition): boolean {
  return (
    field.type === 'media' || /image|avatar|photo|logo/i.test(field.name)
  );
}

function preserveExistingBlockImages(
  original: Record<string, unknown>,
  edited: Record<string, unknown>,
  blockDef: BlockDefinition,
  prompt: string,
): Record<string, unknown> {
  if (AI_REMOVE_IMAGE_PROMPT_RE.test(prompt)) return edited;
  const result: Record<string, unknown> = { ...edited };

  for (const field of blockDef.fields) {
    if (isImageLikeField(field)) {
      const origVal = original[field.name];
      const nextVal = result[field.name];
      if (
        typeof origVal === 'string' &&
        origVal.trim().length > 0 &&
        (typeof nextVal !== 'string' || nextVal.trim().length === 0)
      ) {
        result[field.name] = origVal;
      }
      continue;
    }

    if (
      field.type === 'array' &&
      Array.isArray(original[field.name]) &&
      Array.isArray(result[field.name])
    ) {
      const origArr = original[field.name] as Array<unknown>;
      const nextArr = result[field.name] as Array<unknown>;
      const imageSubFields = field.fields.filter(isImageLikeField);
      if (imageSubFields.length === 0) continue;

      const updatedArr = nextArr.map((item, idx) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          return item;
        }
        const origItem = origArr[idx];
        if (
          !origItem ||
          typeof origItem !== 'object' ||
          Array.isArray(origItem)
        ) {
          return item;
        }
        const origRec = origItem as Record<string, unknown>;
        const nextRec = { ...(item as Record<string, unknown>) };
        for (const sub of imageSubFields) {
          const origSub = origRec[sub.name];
          const nextSub = nextRec[sub.name];
          if (
            typeof origSub === 'string' &&
            origSub.trim().length > 0 &&
            (typeof nextSub !== 'string' || nextSub.trim().length === 0)
          ) {
            nextRec[sub.name] = origSub;
          }
        }
        return nextRec;
      });
      result[field.name] = updatedArr;
    }
  }

  return result;
}

export function sanitizeGeneratedBlocks(
  rawBlocks: unknown,
  blockDefs: BlockDefinition[],
  maxBlocks = 12,
): Array<Record<string, unknown>> {
  if (!Array.isArray(rawBlocks)) return [];
  const defMap = new Map(blockDefs.map((b) => [b.type, b]));
  const result: Array<Record<string, unknown>> = [];

  for (const raw of rawBlocks) {
    if (result.length >= maxBlocks) break;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const obj = raw as Record<string, unknown>;
    const blockType =
      typeof obj.blockType === 'string' ? obj.blockType.trim() : '';
    const def = defMap.get(blockType);
    if (!def) continue;

    const cleanBlock: Record<string, unknown> = { blockType };
    for (const f of def.fields) {
      const sanitized = sanitizeFieldValue(f, obj[f.name]);
      if (sanitized.include) {
        cleanBlock[f.name] = sanitized.value;
      }
    }
    result.push(cleanBlock);
  }

  return result;
}

function describeFieldForPrompt(f: FieldDefinition): Record<string, unknown> {
  const base: Record<string, unknown> = {
    name: f.name,
    type: f.type === 'richtext' ? 'markdown-string' : f.type,
    ...(f.label ? { label: f.label } : {}),
    ...(f.required ? { required: true } : {}),
  };
  if (f.type === 'select') {
    base.options = f.options.map((o) => o.value);
    if (f.multiple) base.multiple = true;
  } else if (f.type === 'array') {
    base.items = f.fields.map(describeFieldForPrompt);
  }
  return base;
}

function describeBlocksSchemaForPrompt(
  blocks: BlockDefinition[],
): Array<Record<string, unknown>> {
  return blocks.map((b) => ({
    blockType: b.type,
    label: b.label ?? b.type,
    fields: b.fields.map(describeFieldForPrompt),
  }));
}

interface ResolvedAiProvider {
  kind: 'gemini' | 'openai' | 'custom';
  model: string;
  complete: (req: AiCompletionRequest) => Promise<string>;
}

function readEnv(key: string): string | undefined {
  if (typeof process === 'undefined' || !process.env) return undefined;
  const val = process.env[key];
  return typeof val === 'string' && val.trim() ? val.trim() : undefined;
}

async function readJsonPayload(
  request: Request,
): Promise<Record<string, unknown>> {
  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ValidationError([
        { path: '', message: 'Request body must be a JSON object.' },
      ]);
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError([
      { path: '', message: 'Invalid JSON request body.' },
    ]);
  }
}

export function aiAssistantPlugin(
  options: AiAssistantPluginOptions = {},
): RVCMSPlugin {
  const maxRequestsPerMinute = Math.max(
    1,
    Math.floor(options.maxRequestsPerMinute ?? 20),
  );
  const maxInputChars = Math.max(500, Math.floor(options.maxInputChars ?? 16000));
  const allowedRoleSet = new Set<string>(
    options.allowedRoles && options.allowedRoles.length > 0
      ? options.allowedRoles
      : ['admin', 'editor', 'author'],
  );
  const assertAllowedRole = (req: RequestContext): void => {
    if (!req.user || !allowedRoleSet.has(req.user.role)) {
      throw new ForbiddenError(
        'Your role is not permitted to invoke AI generation.',
      );
    }
  };
  const enforceQuota = async (
    cms: import('../engine/rvcms.js').RVCMS,
    req: RequestContext,
    action: AiQuotaAction,
  ): Promise<void> => {
    if (!options.checkQuota) return;
    const res = await options.checkQuota({ cms, req, action });
    if (res && res.allowed === false) {
      throw new TooManyRequestsError(
        res.reason || 'AI usage quota exceeded. Please upgrade your plan.',
      );
    }
  };
  const recordUsage = async (
    cms: import('../engine/rvcms.js').RVCMS,
    req: RequestContext,
    action: AiQuotaAction,
    provider: { kind: string; model: string },
  ): Promise<void> => {
    if (!options.onUsage) return;
    try {
      await options.onUsage({
        cms,
        req,
        action,
        provider: provider.kind,
        model: provider.model,
      });
    } catch {
      // Usage metering errors must never break the user-facing response
    }
  };
  const sanitizeUpstreamError = (raw: string): string =>
    raw
      .replace(/AIza[0-9A-Za-z_-]+/g, '[REDACTED]')
      .replace(/sk-[0-9A-Za-z_-]+/g, '[REDACTED]')
      .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
      .slice(0, 240);
  const defaultMaxOutputTokens =
    typeof options.maxOutputTokens === 'number' &&
    Number.isFinite(options.maxOutputTokens) &&
    options.maxOutputTokens > 0
      ? Math.floor(options.maxOutputTokens)
      : undefined;
  const resolveMaxOutputTokens = (reqMax?: number): number | undefined => {
    const candidate = reqMax ?? defaultMaxOutputTokens;
    return typeof candidate === 'number' &&
      Number.isFinite(candidate) &&
      candidate > 0
      ? Math.floor(candidate)
      : undefined;
  };
  const rateBuckets = new Map<string, number[]>();

  const checkRateLimit = (userId?: string): void => {
    const key = userId || 'anonymous';
    const now = Date.now();
    const windowMs = 60_000;
    if (rateBuckets.size > 5000) {
      for (const [k, timestamps] of rateBuckets.entries()) {
        const alive = timestamps.filter((ts) => now - ts < windowMs);
        if (alive.length === 0) {
          rateBuckets.delete(k);
        } else {
          rateBuckets.set(k, alive);
        }
      }
    }
    const recent = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequestsPerMinute) {
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((windowMs - (now - oldest)) / 1000),
      );
      throw new TooManyRequestsError(
        'AI request rate limit exceeded. Please wait a moment and try again.',
        retryAfterSeconds,
      );
    }
    recent.push(now);
    rateBuckets.set(key, recent);
  };

  const resolveProvider = (): ResolvedAiProvider | null => {
    const requested = options.provider ?? 'auto';
    const geminiKey = options.geminiApiKey?.trim() || readEnv('GEMINI_API_KEY');
    const openaiKey = options.openaiApiKey?.trim() || readEnv('OPENAI_API_KEY');
    const customModel = options.model?.trim() || readEnv('RVCMS_AI_MODEL');
    const baseUrl = (
      options.baseUrl?.trim() ||
      readEnv('RVCMS_AI_BASE_URL') ||
      'https://api.openai.com/v1'
    ).replace(/\/+$/, '');
    const fetchFn = options.fetch ?? globalThis.fetch;

    if (
      (requested === 'custom' || requested === 'auto') &&
      typeof options.complete === 'function'
    ) {
      const model = customModel || 'custom';
      return {
        kind: 'custom',
        model,
        complete: options.complete,
      };
    }

    if ((requested === 'gemini' || requested === 'auto') && geminiKey) {
      const model = customModel || 'gemini-2.5-flash';
      const disableThinking = /^gemini-2\.5-flash/i.test(model);
      return {
        kind: 'gemini',
        model,
        async complete(req) {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
          const res = await fetchFn(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': geminiKey,
            },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: req.systemPrompt }],
              },
              contents: [
                {
                  role: 'user',
                  parts: [{ text: req.userPrompt }],
                },
              ],
              generationConfig: {
                ...(req.jsonMode !== false
                  ? { responseMimeType: 'application/json' }
                  : {}),
                ...(disableThinking
                  ? { thinkingConfig: { thinkingBudget: 0 } }
                  : {}),
                ...(resolveMaxOutputTokens(req.maxOutputTokens) !== undefined
                  ? {
                      maxOutputTokens: resolveMaxOutputTokens(
                        req.maxOutputTokens,
                      ),
                    }
                  : {}),
              },
            }),
          });
          if (!res.ok) {
            const errText = await res.text().catch(() => '');
            throw new RVCMSError(
              `Gemini API request failed (${res.status}): ${sanitizeUpstreamError(errText)}`,
              'AI_PROVIDER_ERROR',
              502,
            );
          }
          const json = (await res.json()) as {
            promptFeedback?: { blockReason?: string };
            candidates?: Array<{
              finishReason?: string;
              content?: {
                parts?: Array<{ text?: string; thought?: boolean }>;
              };
            }>;
          };
          const candidate = json.candidates?.[0];
          const text =
            candidate?.content?.parts
              ?.filter((p) => !p.thought && typeof p.text === 'string')
              .map((p) => p.text ?? '')
              .join('') ?? '';
          if (!text.trim()) {
            const reason =
              candidate?.finishReason ||
              json.promptFeedback?.blockReason ||
              'unknown';
            throw new RVCMSError(
              `Gemini returned an empty response (finishReason: ${reason}).`,
              'AI_INVALID_RESPONSE',
              502,
            );
          }
          return text;
        },
      };
    }

    if ((requested === 'openai' || requested === 'auto') && openaiKey) {
      if (!/^https?:\/\//i.test(baseUrl)) {
        throw new RVCMSError(
          'AI baseUrl must start with http:// or https://.',
          'AI_INVALID_CONFIG',
          500,
        );
      }
      const model = customModel || 'gpt-4o-mini';
      const isOfficialOpenAi = /^https:\/\/api\.openai\.com(\/|$)/i.test(
        baseUrl,
      );
      return {
        kind: 'openai',
        model,
        async complete(req) {
          const res = await fetchFn(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${openaiKey}`,
            },
            body: JSON.stringify({
              model,
              ...(req.jsonMode !== false && isOfficialOpenAi
                ? { response_format: { type: 'json_object' } }
                : {}),
              ...(resolveMaxOutputTokens(req.maxOutputTokens) !== undefined
                ? { max_tokens: resolveMaxOutputTokens(req.maxOutputTokens) }
                : {}),
              messages: [
                { role: 'system', content: req.systemPrompt },
                { role: 'user', content: req.userPrompt },
              ],
            }),
          });
          if (!res.ok) {
            const errText = await res.text().catch(() => '');
            throw new RVCMSError(
              `OpenAI-compatible API request failed (${res.status}): ${sanitizeUpstreamError(errText)}`,
              'AI_PROVIDER_ERROR',
              502,
            );
          }
          const json = (await res.json()) as {
            error?: { message?: string };
            choices?: Array<{
              finish_reason?: string;
              message?: {
                content?: string | Array<{ type?: string; text?: string }>;
              };
            }>;
          };
          if (json.error?.message) {
            throw new RVCMSError(
              `OpenAI-compatible API error: ${sanitizeUpstreamError(json.error.message)}`,
              'AI_PROVIDER_ERROR',
              502,
            );
          }
          const choice = json.choices?.[0];
          const rawContent = choice?.message?.content;
          const text =
            typeof rawContent === 'string'
              ? rawContent
              : Array.isArray(rawContent)
                ? rawContent
                    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
                    .join('')
                : '';
          if (!text.trim()) {
            const reason = choice?.finish_reason || 'unknown';
            throw new RVCMSError(
              `OpenAI-compatible provider returned an empty response (finish_reason: ${reason}).`,
              'AI_INVALID_RESPONSE',
              502,
            );
          }
          return text;
        },
      };
    }

    return null;
  };

  const requireProvider = (): ResolvedAiProvider => {
    const provider = resolveProvider();
    if (!provider) {
      throw new RVCMSError(
        'AI provider is not configured. Set GEMINI_API_KEY or OPENAI_API_KEY, or provide a custom complete handler in aiAssistantPlugin().',
        'AI_NOT_CONFIGURED',
        503,
      );
    }
    return provider;
  };

  return definePlugin({
    name: 'ai-assistant',
    version: '1.0.0',
    description:
      'AI content assistant for SEO metadata, excerpt summarization, and EN/ID translation (Gemini, OpenAI-compatible, or custom).',
    routes: [
      {
        method: 'GET',
        path: '/status',
        summary: 'Check whether an AI provider is configured',
        requireAuth: true,
        handler: () => {
          const provider = resolveProvider();
          const status: AiStatusResult = provider
            ? {
                configured: true,
                provider: provider.kind,
                model: provider.model,
              }
            : {
                configured: false,
                provider: null,
                model: null,
              };
          return Response.json(status);
        },
      },
      {
        method: 'POST',
        path: '/generate-seo',
        summary: 'Generate metaTitle and metaDescription from document content',
        requireAuth: true,
        handler: async ({ cms, request, req }) => {
          assertAllowedRole(req);
          checkRateLimit(req.user?.id);
          await enforceQuota(cms, req, 'generate-seo');
          const provider = requireProvider();
          const body = await readJsonPayload(request);

          const title = typeof body.title === 'string' ? body.title.trim() : '';
          const excerpt =
            typeof body.excerpt === 'string' ? body.excerpt.trim() : '';
          const contentText = extractDocumentTextForAi(
            body.content,
            maxInputChars,
          );
          const locale =
            typeof body.locale === 'string' && body.locale.trim()
              ? body.locale.trim()
              : 'en';
          const siteName =
            typeof body.siteName === 'string' ? body.siteName.trim() : '';

          if (!title && !excerpt && !contentText) {
            throw new ValidationError([
              {
                path: 'content',
                message:
                  'Provide a title, excerpt, or content before generating SEO metadata.',
              },
            ]);
          }

          const userPrompt = [
            `Language/locale: ${locale}`,
            siteName ? `Site name: ${siteName}` : '',
            title ? `Title: ${title}` : '',
            excerpt ? `Excerpt: ${excerpt}` : '',
            contentText ? `Content:\n${contentText}` : '',
          ]
            .filter(Boolean)
            .join('\n\n')
            .slice(0, maxInputChars);

          const raw = await provider.complete({
            systemPrompt:
              'You are an SEO copywriting assistant for a headless CMS. Return ONLY a valid JSON object with two string keys: "metaTitle" (compelling, max 60 characters when possible, strictly <= 160 chars) and "metaDescription" (clear summary, ideally 120-160 characters, strictly <= 320 chars). Write in the requested language/locale.',
            userPrompt,
            jsonMode: true,
          });
          const parsed = parseAiJsonObject(raw);
          const metaTitle =
            typeof parsed.metaTitle === 'string'
              ? parsed.metaTitle.trim().slice(0, 160)
              : title.slice(0, 160);
          const metaDescription =
            typeof parsed.metaDescription === 'string'
              ? parsed.metaDescription.trim().slice(0, 320)
              : excerpt.slice(0, 320);

          const result: AiGenerateSeoResult = {
            metaTitle,
            metaDescription,
            provider: provider.kind,
            model: provider.model,
          };
          await recordUsage(cms, req, 'generate-seo', provider);
          return Response.json(result);
        },
      },
      {
        method: 'POST',
        path: '/summarize',
        summary: 'Summarize document content into a concise excerpt',
        requireAuth: true,
        handler: async ({ cms, request, req }) => {
          assertAllowedRole(req);
          checkRateLimit(req.user?.id);
          await enforceQuota(cms, req, 'summarize');
          const provider = requireProvider();
          const body = await readJsonPayload(request);

          const title = typeof body.title === 'string' ? body.title.trim() : '';
          const contentText = extractDocumentTextForAi(
            body.content,
            maxInputChars,
          );
          const locale =
            typeof body.locale === 'string' && body.locale.trim()
              ? body.locale.trim()
              : 'en';
          const requestedMax = Number(body.maxLength ?? 280);
          const maxLength = Number.isFinite(requestedMax)
            ? Math.max(60, Math.min(500, Math.round(requestedMax)))
            : 280;

          if (!title && !contentText) {
            throw new ValidationError([
              {
                path: 'content',
                message:
                  'Provide content or a title before generating an excerpt.',
              },
            ]);
          }

          const userPrompt = [
            `Language/locale: ${locale}`,
            `Maximum length: ${maxLength} characters`,
            title ? `Title: ${title}` : '',
            contentText ? `Content:\n${contentText}` : '',
          ]
            .filter(Boolean)
            .join('\n\n')
            .slice(0, maxInputChars);

          const raw = await provider.complete({
            systemPrompt:
              'You are an editorial assistant. Write a concise, engaging article excerpt in the requested language/locale. Return ONLY a valid JSON object with a single string key: "excerpt".',
            userPrompt,
            jsonMode: true,
          });
          const parsed = parseAiJsonObject(raw);
          const excerpt =
            typeof parsed.excerpt === 'string'
              ? parsed.excerpt.trim().slice(0, maxLength)
              : '';
          if (!excerpt) {
            throw new RVCMSError(
              'AI provider did not return an "excerpt" string.',
              'AI_INVALID_RESPONSE',
              502,
            );
          }

          const result: AiSummarizeResult = {
            excerpt,
            provider: provider.kind,
            model: provider.model,
          };
          await recordUsage(cms, req, 'summarize', provider);
          return Response.json(result);
        },
      },
      {
        method: 'POST',
        path: '/generate-content',
        summary: 'Generate, outline, expand, or polish rich-text content as TipTap JSON',
        requireAuth: true,
        handler: async ({ cms, request, req }) => {
          assertAllowedRole(req);
          checkRateLimit(req.user?.id);
          await enforceQuota(cms, req, 'generate-content');
          const provider = requireProvider();
          const body = await readJsonPayload(request);

          const rawMode =
            typeof body.mode === 'string' ? body.mode.trim() : 'draft';
          const mode: AiContentMode =
            rawMode === 'expand' ||
            rawMode === 'polish' ||
            rawMode === 'outline' ||
            rawMode === 'draft'
              ? rawMode
              : 'draft';

          const rawTone =
            typeof body.tone === 'string' ? body.tone.trim() : 'editorial';
          const tone: AiContentTone =
            rawTone === 'professional' ||
            rawTone === 'casual' ||
            rawTone === 'technical' ||
            rawTone === 'editorial'
              ? rawTone
              : 'editorial';

          const rawLength =
            typeof body.length === 'string' ? body.length.trim() : 'medium';
          const length: AiContentLength =
            rawLength === 'short' ||
            rawLength === 'long' ||
            rawLength === 'medium'
              ? rawLength
              : 'medium';

          const prompt =
            typeof body.prompt === 'string' ? body.prompt.trim() : '';
          const title =
            typeof body.title === 'string' ? body.title.trim().slice(0, 300) : '';
          const locale =
            typeof body.locale === 'string' && body.locale.trim()
              ? body.locale.trim()
              : 'en';
          const existingMarkdown = tipTapDocToMarkdown(body.existingContent).slice(
            0,
            maxInputChars,
          );

          if ((mode === 'draft' || mode === 'outline') && !prompt && !title) {
            throw new ValidationError([
              {
                path: 'prompt',
                message:
                  'Provide a topic prompt or document title to generate content.',
              },
            ]);
          }
          if ((mode === 'expand' || mode === 'polish') && !existingMarkdown) {
            throw new ValidationError([
              {
                path: 'existingContent',
                message:
                  'Add some content in the editor first before expanding or polishing.',
              },
            ]);
          }

          const lengthGuide =
            length === 'short'
              ? 'roughly 200-350 words'
              : length === 'long'
                ? 'roughly 700-1000 words'
                : 'roughly 400-600 words';

          const modeInstruction =
            mode === 'outline'
              ? 'Create a well-structured article outline using ## headings and concise bullet points under each section.'
              : mode === 'expand'
                ? 'Expand and enrich the existing content with deeper detail, concrete examples, and clear subheadings while keeping its core meaning.'
                : mode === 'polish'
                  ? 'Rewrite and polish the existing content for clarity, flow, grammar, and strong editorial rhythm while preserving meaning and structure.'
                  : `Write a complete, publish-ready article draft (${lengthGuide}) with an engaging opening, ## section headings, concise paragraphs, and helpful bullet lists or blockquotes where natural.`;

          const userPrompt = [
            `Language/locale: ${locale}`,
            `Mode: ${mode}`,
            `Tone: ${tone}`,
            `Target length: ${length} (${lengthGuide})`,
            title ? `Current title: ${title}` : '',
            prompt ? `Topic / instructions: ${prompt}` : '',
            existingMarkdown ? `Existing content (Markdown):\n${existingMarkdown}` : '',
          ]
            .filter(Boolean)
            .join('\n\n')
            .slice(0, maxInputChars);

          const raw = await provider.complete({
            systemPrompt: `You are a senior editorial writer for a headless CMS. ${modeInstruction} Return clean Markdown directly (no JSON wrapper). Use ## and ### headings, paragraphs, **bold**, *italic*, \`inline code\`, bullet lists, ordered lists, blockquotes, and fenced code blocks if relevant. Do NOT include an H1 (# ) title inside the body. If helpful when no title is provided, start the very first line with "TITLE: <concise title>" followed by a blank line. Write strictly in the requested language/locale.`,
            userPrompt,
            jsonMode: false,
          });

          const trimmedRaw = raw.trim();
          let markdown = '';
          let suggestedTitle: string | undefined;

          if (!trimmedRaw) {
            throw new RVCMSError(
              'AI provider returned an empty response.',
              'AI_INVALID_RESPONSE',
              502,
            );
          }

          // Backwards compatibility if a custom handler or model returns JSON {"markdown": "...", "suggestedTitle": "..."}
          if (trimmedRaw.startsWith('{')) {
            try {
              const parsed = parseAiJsonObject(trimmedRaw);
              if (typeof parsed.markdown === 'string' && parsed.markdown.trim()) {
                markdown = parsed.markdown.trim();
                if (
                  typeof parsed.suggestedTitle === 'string' &&
                  parsed.suggestedTitle.trim()
                ) {
                  suggestedTitle = parsed.suggestedTitle.trim().slice(0, 160);
                }
              }
            } catch {
              // Fall through to raw Markdown parsing
            }
          }

          if (!markdown) {
            let cleanedMd = trimmedRaw;
            const outerMdFence = cleanedMd.match(
              /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i,
            );
            if (outerMdFence && outerMdFence[1]) {
              cleanedMd = outerMdFence[1].trim();
            }
            const titleLineMatch = cleanedMd.match(/^TITLE:\s*(.+)\n+/i);
            if (titleLineMatch && titleLineMatch[1]) {
              suggestedTitle = titleLineMatch[1].trim().slice(0, 160);
              cleanedMd = cleanedMd.slice(titleLineMatch[0].length).trim();
            }
            markdown = cleanedMd;
          }

          if (!markdown) {
            throw new RVCMSError(
              'AI provider did not return any Markdown content.',
              'AI_INVALID_RESPONSE',
              502,
            );
          }

          const result: AiGenerateContentResult = {
            content: markdownToTipTapDoc(markdown),
            markdown,
            ...(suggestedTitle ? { suggestedTitle } : {}),
            provider: provider.kind,
            model: provider.model,
          };
          await recordUsage(cms, req, 'generate-content', provider);
          return Response.json(result);
        },
      },
      {
        method: 'POST',
        path: '/translate',
        summary: 'Translate localized text and rich-text fields between languages',
        requireAuth: true,
        handler: async ({ cms, request, req }) => {
          assertAllowedRole(req);
          checkRateLimit(req.user?.id);
          await enforceQuota(cms, req, 'translate');
          const provider = requireProvider();
          const body = await readJsonPayload(request);

          const sourceLocale =
            typeof body.sourceLocale === 'string'
              ? body.sourceLocale.trim()
              : '';
          const targetLocale =
            typeof body.targetLocale === 'string'
              ? body.targetLocale.trim()
              : '';
          const targetLocaleLabel =
            typeof body.targetLocaleLabel === 'string' &&
            body.targetLocaleLabel.trim()
              ? body.targetLocaleLabel.trim()
              : targetLocale;

          if (!sourceLocale || !targetLocale) {
            throw new ValidationError([
              {
                path: 'targetLocale',
                message: 'sourceLocale and targetLocale are required.',
              },
            ]);
          }

          const rawFieldsInput =
            body.fields &&
            typeof body.fields === 'object' &&
            !Array.isArray(body.fields)
              ? (body.fields as Record<string, unknown>)
              : {};
          if (
            body.fields !== undefined &&
            (!body.fields ||
              typeof body.fields !== 'object' ||
              Array.isArray(body.fields))
          ) {
            throw new ValidationError([
              {
                path: 'fields',
                message: 'fields must be a key-value map of strings.',
              },
            ]);
          }

          const inputEntries = Object.entries(rawFieldsInput).filter(
            (entry): entry is [string, string] =>
              typeof entry[1] === 'string' && entry[1].trim().length > 0,
          );

          const rawRichInput =
            body.richTextFields &&
            typeof body.richTextFields === 'object' &&
            !Array.isArray(body.richTextFields)
              ? (body.richTextFields as Record<string, unknown>)
              : {};
          if (
            body.richTextFields !== undefined &&
            (!body.richTextFields ||
              typeof body.richTextFields !== 'object' ||
              Array.isArray(body.richTextFields))
          ) {
            throw new ValidationError([
              {
                path: 'richTextFields',
                message: 'richTextFields must be a key-value map.',
              },
            ]);
          }

          const richEntries = Object.entries(rawRichInput)
            .map(([k, v]) => [k, tipTapDocToMarkdown(v)] as [string, string])
            .filter(([, md]) => md.trim().length > 0);

          if (inputEntries.length === 0 && richEntries.length === 0) {
            throw new ValidationError([
              {
                path: 'fields',
                message:
                  'Provide at least one non-empty field or richTextField to translate.',
              },
            ]);
          }
          if (inputEntries.length > 20) {
            throw new ValidationError([
              {
                path: 'fields',
                message: 'At most 20 fields can be translated per request.',
              },
            ]);
          }
          if (richEntries.length > 5) {
            throw new ValidationError([
              {
                path: 'richTextFields',
                message:
                  'At most 5 rich-text fields can be translated per request.',
              },
            ]);
          }

          const cleanFields = Object.fromEntries(inputEntries);
          const cleanRichFields = Object.fromEntries(richEntries);
          const hasRichText = richEntries.length > 0;
          const totalChars =
            JSON.stringify(cleanFields).length +
            JSON.stringify(cleanRichFields).length;
          if (totalChars > maxInputChars) {
            throw new ValidationError([
              {
                path: 'fields',
                message: `Combined translation payload exceeds ${maxInputChars} characters.`,
              },
            ]);
          }

          const promptSections = [
            `Source locale: ${sourceLocale}`,
            `Target locale: ${targetLocale} (${targetLocaleLabel})`,
            inputEntries.length > 0
              ? `Fields JSON:\n${JSON.stringify(cleanFields)}`
              : '',
            hasRichText
              ? `RichText Markdown JSON (preserve Markdown headings, lists, links, bold/italic, code blocks):\n${JSON.stringify(cleanRichFields)}`
              : '',
          ]
            .filter(Boolean)
            .join('\n\n');

          const raw = await provider.complete({
            systemPrompt: hasRichText
              ? 'You are a professional localization translator for a CMS. Translate every string accurately and naturally, preserving Markdown syntax, formatting, brand names, and placeholders. Return ONLY a valid JSON object with keys "fields" (mapping requested plain-text keys to translated strings) and "richTextFields" (mapping requested rich-text keys to translated Markdown strings).'
              : 'You are a professional localization translator for a CMS. Translate every string value accurately and naturally, preserving formatting, brand names, and placeholders. Return ONLY a valid JSON object with a single key "fields" mapping the exact same keys to translated strings.',
            userPrompt: promptSections,
            jsonMode: true,
          });
          const parsed = parseAiJsonObject(raw);
          const rawTranslated =
            parsed.fields &&
            typeof parsed.fields === 'object' &&
            !Array.isArray(parsed.fields)
              ? (parsed.fields as Record<string, unknown>)
              : parsed;

          const translatedFields: Record<string, string> = {};
          for (const key of Object.keys(cleanFields)) {
            const val = rawTranslated[key];
            if (typeof val === 'string') {
              translatedFields[key] = val.trim();
            }
          }

          const translatedRichFields: Record<string, TipTapDoc> = {};
          if (
            hasRichText &&
            parsed.richTextFields &&
            typeof parsed.richTextFields === 'object' &&
            !Array.isArray(parsed.richTextFields)
          ) {
            const rawRichOut = parsed.richTextFields as Record<string, unknown>;
            for (const key of Object.keys(cleanRichFields)) {
              const val = rawRichOut[key];
              if (typeof val === 'string' && val.trim()) {
                translatedRichFields[key] = markdownToTipTapDoc(val.trim());
              }
            }
          }

          const result: AiTranslateResult = {
            fields: translatedFields,
            ...(hasRichText ? { richTextFields: translatedRichFields } : {}),
            sourceLocale,
            targetLocale,
            provider: provider.kind,
            model: provider.model,
          };
          await recordUsage(cms, req, 'translate', provider);
          return Response.json(result);
        },
      },
      {
        method: 'POST',
        path: '/generate-blocks',
        summary: 'Generate schema-validated Page Builder section blocks from a brief',
        requireAuth: true,
        handler: async ({ cms, request, req }) => {
          assertAllowedRole(req);
          checkRateLimit(req.user?.id);
          await enforceQuota(cms, req, 'generate-blocks');
          const provider = requireProvider();
          const body = await readJsonPayload(request);

          const collectionSlug =
            typeof body.collection === 'string' ? body.collection.trim() : '';
          const fieldName =
            typeof body.field === 'string' ? body.field.trim() : '';
          const prompt =
            typeof body.prompt === 'string' ? body.prompt.trim() : '';
          const title =
            typeof body.title === 'string' ? body.title.trim().slice(0, 300) : '';
          const locale =
            typeof body.locale === 'string' && body.locale.trim()
              ? body.locale.trim()
              : 'en';
          const rawTone =
            typeof body.tone === 'string' ? body.tone.trim() : 'editorial';
          const tone: AiContentTone =
            rawTone === 'professional' ||
            rawTone === 'casual' ||
            rawTone === 'technical' ||
            rawTone === 'editorial'
              ? rawTone
              : 'editorial';
          const requestedMax = Number(body.maxBlocks ?? 6);
          const maxBlocks = Number.isFinite(requestedMax)
            ? Math.max(1, Math.min(12, Math.round(requestedMax)))
            : 6;

          if (!collectionSlug || !fieldName || !prompt) {
            throw new ValidationError([
              {
                path: !prompt ? 'prompt' : 'collection',
                message: 'collection, field, and prompt are required.',
              },
            ]);
          }
          if (prompt.length > maxInputChars) {
            throw new ValidationError([
              {
                path: 'prompt',
                message: `Prompt exceeds maximum allowed length of ${maxInputChars} characters.`,
              },
            ]);
          }

          const col = cms.config.collectionMap.get(collectionSlug);
          if (!col) {
            throw new NotFoundError(
              `Collection "${collectionSlug}" not found.`,
            );
          }

          const blocksField = col.fields.find(
            (f) => f.name === fieldName && f.type === 'blocks',
          );
          if (
            !blocksField ||
            blocksField.type !== 'blocks' ||
            blocksField.blocks.length === 0
          ) {
            throw new ValidationError([
              {
                path: 'field',
                message: `Field "${fieldName}" on collection "${collectionSlug}" is not a configured blocks field.`,
              },
            ]);
          }

          let availableBlocks = blocksField.blocks;
          if (
            Array.isArray(body.selectedBlockTypes) &&
            body.selectedBlockTypes.length > 0
          ) {
            const allowSet = new Set(
              body.selectedBlockTypes
                .filter((t): t is string => typeof t === 'string')
                .map((t) => t.trim())
                .filter(Boolean),
            );
            const filtered = blocksField.blocks.filter((b) =>
              allowSet.has(b.type),
            );
            if (filtered.length === 0) {
              throw new ValidationError([
                {
                  path: 'selectedBlockTypes',
                  message:
                    'None of the requested selectedBlockTypes exist on this blocks field.',
                },
              ]);
            }
            availableBlocks = filtered;
          }

          const schemaDesc = describeBlocksSchemaForPrompt(availableBlocks);
          const userPrompt = [
            `Language/locale: ${locale}`,
            `Tone: ${tone}`,
            `Target section count: up to ${maxBlocks} sections`,
            title ? `Current page title: ${title}` : '',
            `Page brief:\n${prompt}`,
            `Allowed block schemas (use ONLY these blockType values and field names):\n${JSON.stringify(schemaDesc, null, 2)}`,
          ]
            .filter(Boolean)
            .join('\n\n');

          const raw = await provider.complete({
            systemPrompt:
              'You are a senior product designer and copywriter building modular landing pages for a headless CMS. Return ONLY a valid JSON object with shape: { "suggestedTitle": string, "suggestedExcerpt": string, "blocks": [ { "blockType": "...", ...fields } ] }. Rules: (1) Only use allowed blockType values and listed field names. (2) Write compelling, domain-authentic copy strictly in the requested language/locale and tone. (3) For fields with type "markdown-string", return a clean Markdown string. (4) Leave imageUrl / image / media / relation fields empty or omitted (never invent broken URLs or fake IDs). (5) For CTA/button URL fields, use safe relative paths/anchors like "/#contact", "/#pricing", "/posts", or "/admin". (6) Do not wrap the response in prose.',
            userPrompt,
            jsonMode: true,
          });

          const parsed = parseAiJsonObject(raw);
          const sanitized = sanitizeGeneratedBlocks(
            parsed.blocks,
            availableBlocks,
            maxBlocks,
          );
          if (sanitized.length === 0) {
            throw new RVCMSError(
              'AI provider did not return any valid page section blocks.',
              'AI_INVALID_RESPONSE',
              502,
            );
          }

          const suggestedTitle =
            typeof parsed.suggestedTitle === 'string' &&
            parsed.suggestedTitle.trim()
              ? parsed.suggestedTitle.trim().slice(0, 160)
              : undefined;
          const suggestedExcerpt =
            typeof parsed.suggestedExcerpt === 'string' &&
            parsed.suggestedExcerpt.trim()
              ? parsed.suggestedExcerpt.trim().slice(0, 320)
              : undefined;

          const result: AiGenerateBlocksResult = {
            blocks: sanitized,
            ...(suggestedTitle ? { suggestedTitle } : {}),
            ...(suggestedExcerpt ? { suggestedExcerpt } : {}),
            provider: provider.kind,
            model: provider.model,
          };
          await recordUsage(cms, req, 'generate-blocks', provider);
          return Response.json(result);
        },
      },
      {
        method: 'POST',
        path: '/edit-block',
        summary: 'Edit a single Page Builder section block and optional _style from a brief',
        requireAuth: true,
        handler: async ({ cms, request, req }) => {
          assertAllowedRole(req);
          checkRateLimit(req.user?.id);
          await enforceQuota(cms, req, 'edit-block');
          const provider = requireProvider();
          const body = await readJsonPayload(request);

          const collectionSlug =
            typeof body.collection === 'string' ? body.collection.trim() : '';
          const fieldName =
            typeof body.field === 'string' ? body.field.trim() : '';
          const prompt =
            typeof body.prompt === 'string' ? body.prompt.trim() : '';
          const rawBlock = body.block;
          const locale =
            typeof body.locale === 'string' && body.locale.trim()
              ? body.locale.trim()
              : 'en';
          const rawTone =
            typeof body.tone === 'string' ? body.tone.trim() : 'editorial';
          const tone: AiContentTone =
            rawTone === 'professional' ||
            rawTone === 'casual' ||
            rawTone === 'technical' ||
            rawTone === 'editorial'
              ? rawTone
              : 'editorial';

          if (!collectionSlug || !fieldName || !prompt) {
            throw new ValidationError([
              {
                path: !prompt ? 'prompt' : 'collection',
                message: 'collection, field, block, and prompt are required.',
              },
            ]);
          }
          if (prompt.length > maxInputChars) {
            throw new ValidationError([
              {
                path: 'prompt',
                message: `Prompt exceeds maximum allowed length of ${maxInputChars} characters.`,
              },
            ]);
          }
          if (
            !rawBlock ||
            typeof rawBlock !== 'object' ||
            Array.isArray(rawBlock)
          ) {
            throw new ValidationError([
              {
                path: 'block',
                message: 'block must be a JSON object with a valid blockType.',
              },
            ]);
          }
          const originalBlock = rawBlock as Record<string, unknown>;
          const blockType =
            typeof originalBlock.blockType === 'string'
              ? originalBlock.blockType.trim()
              : '';
          if (!blockType) {
            throw new ValidationError([
              {
                path: 'block.blockType',
                message: 'block.blockType is required.',
              },
            ]);
          }
          if (JSON.stringify(originalBlock).length > maxInputChars * 2) {
            throw new ValidationError([
              {
                path: 'block',
                message: 'Current section payload is too large to edit in one request.',
              },
            ]);
          }

          const col = cms.config.collectionMap.get(collectionSlug);
          if (!col) {
            throw new NotFoundError(
              `Collection "${collectionSlug}" not found.`,
            );
          }

          const blocksField = col.fields.find(
            (f) => f.name === fieldName && f.type === 'blocks',
          );
          if (
            !blocksField ||
            blocksField.type !== 'blocks' ||
            blocksField.blocks.length === 0
          ) {
            throw new ValidationError([
              {
                path: 'field',
                message: `Field "${fieldName}" on collection "${collectionSlug}" is not a configured blocks field.`,
              },
            ]);
          }

          const targetBlockDef = blocksField.blocks.find(
            (b) => b.type === blockType,
          );
          if (!targetBlockDef) {
            throw new ValidationError([
              {
                path: 'block.blockType',
                message: `Unknown blockType "${blockType}" for field "${fieldName}".`,
              },
            ]);
          }

          const schemaDesc = describeBlocksSchemaForPrompt([targetBlockDef]);
          const userPrompt = [
            `Language/locale: ${locale}`,
            `Tone: ${tone}`,
            `Instruction:\n${prompt}`,
            `Allowed block schema:\n${JSON.stringify(schemaDesc[0], null, 2)}`,
            `Optional _style schema:\n${JSON.stringify(
              {
                bgColor: 'hex string (e.g. "#0f172a")',
                textColor: 'hex string (e.g. "#f8fafc")',
                accentColor: 'hex string (e.g. "#38bdf8")',
                paddingY: '"compact" | "normal" | "spacious"',
                align: '"left" | "center"',
                hidden: 'boolean',
              },
              null,
              2,
            )}`,
            `Current section block JSON:\n${JSON.stringify(originalBlock, null, 2)}`,
          ].join('\n\n');

          const raw = await provider.complete({
            systemPrompt:
              'You are a senior product designer and copywriter editing ONE existing section block for a visual website builder. Return ONLY a valid JSON object with shape: { "block": { "blockType": "<same blockType>", ...fields, "_style"?: { "bgColor"?: "#...", "textColor"?: "#...", "accentColor"?: "#...", "paddingY"?: "compact"|"normal"|"spacious", "align"?: "left"|"center", "hidden"?: boolean } }, "summary": "<short 1-sentence change summary in the requested language>" }. Rules: (1) Keep blockType identical. (2) Keep existing image/avatar/background/media URLs verbatim unless the instruction explicitly asks to remove or clear them; never invent fake URLs. (3) Only add/modify _style when the instruction asks for visual, color, contrast, spacing, alignment, or visibility changes (ensure readable text contrast). Set "_style": null only if the instruction explicitly asks to reset section style. (4) For "markdown-string" fields, return clean Markdown strings. (5) Do not wrap the response in prose.',
            userPrompt,
            jsonMode: true,
          });

          const parsed = parseAiJsonObject(raw);
          const candidateObj =
            parsed.block &&
            typeof parsed.block === 'object' &&
            !Array.isArray(parsed.block)
              ? (parsed.block as Record<string, unknown>)
              : parsed.blockType === targetBlockDef.type
                ? parsed
                : null;

          if (!candidateObj) {
            throw new RVCMSError(
              'AI provider did not return a valid edited section block.',
              'AI_INVALID_RESPONSE',
              502,
            );
          }

          const sanitizedList = sanitizeGeneratedBlocks(
            [{ ...candidateObj, blockType: targetBlockDef.type }],
            [targetBlockDef],
            1,
          );
          if (sanitizedList.length === 0) {
            throw new RVCMSError(
              'AI provider did not return a valid edited section block.',
              'AI_INVALID_RESPONSE',
              502,
            );
          }

          const edited = preserveExistingBlockImages(
            originalBlock,
            sanitizedList[0]!,
            targetBlockDef,
            prompt,
          );

          if (candidateObj._style === null) {
            delete edited._style;
          } else if (
            candidateObj._style &&
            typeof candidateObj._style === 'object' &&
            !Array.isArray(candidateObj._style)
          ) {
            const cleanStyle = sanitizeAiBlockStyle(candidateObj._style);
            if (cleanStyle) {
              edited._style = cleanStyle;
            }
          } else {
            const existingStyle = sanitizeAiBlockStyle(originalBlock._style);
            if (existingStyle) {
              edited._style = existingStyle;
            }
          }

          const summary =
            typeof parsed.summary === 'string' && parsed.summary.trim()
              ? parsed.summary.trim().slice(0, 240)
              : undefined;

          const result: AiEditBlockResult = {
            block: edited,
            ...(summary ? { summary } : {}),
            provider: provider.kind,
            model: provider.model,
          };
          await recordUsage(cms, req, 'edit-block', provider);
          return Response.json(result);
        },
      },
      {
        method: 'POST',
        path: '/generate-theme',
        summary: 'Design a public site theme customization from a natural-language brief',
        requireAuth: true,
        handler: async ({ cms, request, req }) => {
          assertAllowedRole(req);
          checkRateLimit(req.user?.id);
          await enforceQuota(cms, req, 'generate-theme');
          const provider = requireProvider();
          const body = await readJsonPayload(request);

          const rawPrompt =
            typeof body.prompt === 'string' ? body.prompt.trim() : '';
          if (!rawPrompt) {
            throw new ValidationError([
              {
                path: 'prompt',
                message: 'Describe the brand or aesthetic style you want to generate.',
              },
            ]);
          }
          if (rawPrompt.length > maxInputChars) {
            throw new ValidationError([
              {
                path: 'prompt',
                message: `Prompt exceeds maximum length (${maxInputChars} characters).`,
              },
            ]);
          }

          const themes = cms.listSiteThemes();
          const themeCatalog = themes.map((t) => ({
            id: t.id,
            name: t.name,
            category: t.category,
            description: t.description,
          }));
          const siteName =
            typeof body.siteName === 'string'
              ? body.siteName.trim().slice(0, 120)
              : '';
          const rawCurrentThemeId =
            typeof body.currentThemeId === 'string'
              ? body.currentThemeId.trim()
              : '';
          const safeCurrentThemeId = cms.config.siteThemeMap.has(
            rawCurrentThemeId,
          )
            ? rawCurrentThemeId
            : '';

          const userPrompt = [
            siteName ? `Site name: ${siteName}` : '',
            safeCurrentThemeId ? `Current active theme: ${safeCurrentThemeId}` : '',
            `Brand / style brief:\n${rawPrompt}`,
            `Available base themes:\n${JSON.stringify(themeCatalog, null, 2)}`,
          ]
            .filter(Boolean)
            .join('\n\n');

          const raw = await provider.complete({
            systemPrompt: [
              'You are a principal brand and UI systems designer for a headless CMS theme engine.',
              'Return ONLY a valid JSON object matching this exact shape:',
              '{ "themeId": "<id from available base themes>", "rationale": "<1 short sentence>", "customization": { "accent": "#hex", "canvas": "#hex", "surface": "#hex", "radius": 0-32, "fontPairing": "editorial|modern|technical|classic", "colorMode": "auto|light|dark", "headerStyle": "sticky|floating|centered|minimal|swiss-bar", "heroStyle": "editorial-grid|spotlight-dark|split-showcase|bold-brutalist|clean-centered|minimal-prose", "cardStyle": "elevated|glass|sharp|bordered|minimal", "sectionLayout": "classic-grid|bento|editorial-rows|swiss-grid|corporate-split|single-column" } }',
              'Rules: (1) Ensure strong accessible contrast between canvas/surface and accent. (2) Choose the best matching base themeId and layout structure for the brand brief. (3) Return only JSON, no markdown prose.',
            ].join(' '),
            userPrompt,
            jsonMode: true,
          });

          const parsed = parseAiJsonObject(raw);
          const requestedId =
            typeof parsed.themeId === 'string' ? parsed.themeId.trim() : '';
          const resolvedThemeId = cms.config.siteThemeMap.has(requestedId)
            ? requestedId
            : safeCurrentThemeId
              ? safeCurrentThemeId
              : cms.config.defaultSiteTheme;
          const targetTheme =
            cms.config.siteThemeMap.get(resolvedThemeId) ?? themes[0]!;

          const rawCustomization =
            parsed.customization &&
            typeof parsed.customization === 'object' &&
            !Array.isArray(parsed.customization)
              ? parsed.customization
              : parsed;
          const customization = sanitizeSiteThemeCustomization(
            rawCustomization,
            targetTheme,
            false,
          );
          const rationale =
            typeof parsed.rationale === 'string' && parsed.rationale.trim()
              ? parsed.rationale.trim().slice(0, 240)
              : undefined;

          const result: AiGenerateThemeResult = {
            themeId: targetTheme.id,
            customization,
            ...(rationale ? { rationale } : {}),
            provider: provider.kind,
            model: provider.model,
          };
          await recordUsage(cms, req, 'generate-theme', provider);
          return Response.json(result);
        },
      },
      {
        method: 'POST',
        path: '/generate-schema',
        summary: 'Generate a new dynamic content type schema or suggest additive fields',
        requireAuth: true,
        handler: async ({ cms, request, req }) => {
          assertAllowedRole(req);
          checkRateLimit(req.user?.id);
          await enforceQuota(cms, req, 'generate-schema');
          const provider = requireProvider();
          const body = await readJsonPayload(request);

          const rawPrompt =
            typeof body.prompt === 'string' ? body.prompt.trim() : '';
          if (!rawPrompt) {
            throw new ValidationError([
              {
                path: 'prompt',
                message: 'Describe the content type or fields you want to generate.',
              },
            ]);
          }
          if (rawPrompt.length > maxInputChars) {
            throw new ValidationError([
              {
                path: 'prompt',
                message: `Prompt exceeds maximum length (${maxInputChars} characters).`,
              },
            ]);
          }

          const mode: 'create' | 'extend' =
            body.mode === 'extend' ? 'extend' : 'create';
          const locale =
            typeof body.locale === 'string'
              ? body.locale.trim().slice(0, 16)
              : '';

          const existingSlugs = cms.config.collections.map((c) => c.slug);
          const relationTargets = cms.config.collections
            .filter((c) => !c.admin?.hidden)
            .map((c) => ({
              slug: c.slug,
              label: c.pluralLabel ?? c.label ?? c.slug,
            }));
          const availableRelationSlugs = relationTargets.map((r) => r.slug);

          const existingColObj =
            body.existingCollection &&
            typeof body.existingCollection === 'object' &&
            !Array.isArray(body.existingCollection)
              ? (body.existingCollection as Record<string, unknown>)
              : null;
          const existingFieldNames = Array.isArray(existingColObj?.fields)
            ? existingColObj.fields
                .slice(0, 60)
                .map((f) => {
                  if (typeof f === 'string') return f.trim();
                  if (f && typeof f === 'object' && !Array.isArray(f)) {
                    return String((f as { name?: unknown }).name ?? '').trim();
                  }
                  return '';
                })
                .filter(Boolean)
            : [];
          const existingColLabel =
            typeof existingColObj?.label === 'string'
              ? existingColObj.label.trim().slice(0, 64)
              : '';
          const existingColSlug =
            typeof existingColObj?.slug === 'string'
              ? existingColObj.slug.trim().slice(0, 64)
              : '';

          const systemPrompt =
            mode === 'extend'
              ? [
                  'You are a principal headless CMS schema architect.',
                  'Return ONLY a valid JSON object matching:',
                  '{ "rationale": "<1 short sentence>", "fields": [ { "name": "camelCase", "label": "Human Label", "type": "text|textarea|richtext|number|boolean|date|select|slug|media|relation|json|array|blocks", "required": false, "unique": false, "localized": false, "sidebar": false, "options": ["opt1"], "from": "title", "relationTo": "<slug>", "multiple": false, "fields": [], "blocks": [] } ] }',
                  'Rules: (1) Suggest only NEW additive fields that do not duplicate existingFieldNames. (2) Never use reserved names (id, status, createdAt, updatedAt, deletedAt, scheduledPublishAt). (3) Use select options as strings. (4) Use relationTo ONLY from availableRelationTargets. (5) Return ONLY JSON.',
                ].join(' ')
              : [
                  'You are a principal headless CMS schema architect.',
                  'Return ONLY a valid JSON object matching:',
                  '{ "rationale": "<1 short sentence>", "collection": { "slug": "lowercase_snake", "label": "Singular", "pluralLabel": "Plural", "description": "<short summary>", "drafts": true, "softDelete": true, "versions": false, "publicRead": true, "useAsTitle": "title", "previewPath": "/items/:slug", "fields": [ { "name": "camelCase", "label": "Human Label", "type": "text|textarea|richtext|number|boolean|date|select|slug|media|relation|json|array|blocks", "required": false, "unique": false, "localized": false, "sidebar": false, "options": ["opt1"], "from": "title", "relationTo": "<slug>", "multiple": false, "fields": [], "blocks": [] } ] } }',
                  'Rules: (1) Always include a primary text title/name field and a unique slug field pointing "from" to it. (2) Put metadata fields (price, category, date, featured, media, toggles) on sidebar: true. (3) Never use reserved names (id, status, createdAt, updatedAt, deletedAt, scheduledPublishAt) or existingSlugs. (4) Use relationTo ONLY from availableRelationTargets. (5) Return ONLY JSON.',
                ].join(' ');

          const userPrompt = [
            `Mode: ${mode}`,
            locale ? `Preferred label language/locale: ${locale}` : '',
            mode === 'extend' && (existingColLabel || existingColSlug)
              ? `Existing collection: ${existingColLabel || existingColSlug} (${existingColSlug || 'custom'})\nExisting field names (do NOT duplicate): ${JSON.stringify(existingFieldNames)}`
              : `Existing collection slugs (do NOT collide): ${JSON.stringify(existingSlugs)}`,
            `Available relation targets: ${JSON.stringify(relationTargets)}`,
            `Request:\n${rawPrompt}`,
          ]
            .filter(Boolean)
            .join('\n\n');

          const raw = await provider.complete({
            systemPrompt,
            userPrompt,
            jsonMode: true,
          });

          const parsed = parseAiJsonObject(raw);
          const sanitized = sanitizeGeneratedSchema(parsed, {
            mode,
            existingSlugs,
            existingFieldNames,
            availableRelationSlugs,
          });

          if (sanitized.fields.length === 0) {
            throw new RVCMSError(
              'AI provider did not return any valid schema fields.',
              'AI_INVALID_RESPONSE',
              502,
            );
          }

          const result: AiGenerateSchemaResult = {
            mode,
            ...(sanitized.collection ? { collection: sanitized.collection } : {}),
            fields: sanitized.fields,
            ...(sanitized.rationale ? { rationale: sanitized.rationale } : {}),
            provider: provider.kind,
            model: provider.model,
          };
          await recordUsage(cms, req, 'generate-schema', provider);
          return Response.json(result);
        },
      },
    ],
  });
}
