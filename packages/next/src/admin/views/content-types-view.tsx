'use client';

import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  HolderOutlined,
  PlusOutlined,
  ReloadOutlined,
  RocketOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import type { BaseDocument, SchemaCollectionSummary } from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Drawer,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { AdminSchemaResponse, RVCMSApiClient } from '../lib/api-client.js';
import { slugify } from '../lib/slugify.js';

export interface ContentTypesViewProps {
  api: RVCMSApiClient;
  schema: AdminSchemaResponse;
  onSchemaChanged: () => Promise<void> | void;
  onNavigate: (path: string) => void;
}

type BuilderFieldType =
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

interface BuilderBlock {
  id: string;
  type: string;
  label: string;
  fields: BuilderField[];
}

interface BuilderField {
  id: string;
  name: string;
  label: string;
  type: BuilderFieldType;
  required?: boolean;
  unique?: boolean;
  localized?: boolean;
  sidebar?: boolean;
  optionsText?: string;
  from?: string;
  relationTo?: string;
  multiple?: boolean;
  subFields?: BuilderField[];
  blocks?: BuilderBlock[];
}

interface ContentTypeBlueprint {
  key: string;
  title: string;
  summary: string;
  slug: string;
  label: string;
  pluralLabel: string;
  description: string;
  drafts: boolean;
  softDelete: boolean;
  versions: boolean;
  publicRead: boolean;
  previewPath?: string;
  useAsTitle: string;
  fields: Omit<BuilderField, 'id'>[];
}

const FIELD_TYPE_OPTIONS: Array<{ label: string; value: BuilderFieldType }> = [
  { label: 'Text (Short)', value: 'text' },
  { label: 'Textarea (Long)', value: 'textarea' },
  { label: 'Rich Text (TipTap)', value: 'richtext' },
  { label: 'Number', value: 'number' },
  { label: 'Boolean (Toggle)', value: 'boolean' },
  { label: 'Date / Time', value: 'date' },
  { label: 'Select (Dropdown)', value: 'select' },
  { label: 'Slug (URL)', value: 'slug' },
  { label: 'Media (File/Image)', value: 'media' },
  { label: 'Relation (Link)', value: 'relation' },
  { label: 'JSON', value: 'json' },
  { label: 'Repeater (Array)', value: 'array' },
  { label: 'Page Blocks (Modular)', value: 'blocks' },
];

interface StandardBlockFieldSpec extends Omit<BuilderField, 'id' | 'subFields' | 'blocks'> {
  subFields?: StandardBlockFieldSpec[];
}

const STANDARD_PAGE_BLOCKS: Array<{
  type: string;
  label: string;
  fields: StandardBlockFieldSpec[];
}> = [
  {
    type: 'hero',
    label: 'Hero Section',
    fields: [
      { name: 'badge', label: 'Eyebrow Badge', type: 'text' },
      { name: 'headline', label: 'Headline', type: 'text', required: true },
      { name: 'subtitle', label: 'Subtitle', type: 'textarea' },
      { name: 'imageUrl', label: 'Hero Image URL', type: 'text' },
      { name: 'imageAlt', label: 'Hero Image Alt Text', type: 'text' },
      { name: 'ctaLabel', label: 'Button Label', type: 'text' },
      { name: 'ctaUrl', label: 'Button URL', type: 'text' },
    ],
  },
  {
    type: 'features',
    label: 'Features Grid',
    fields: [
      { name: 'heading', label: 'Section Heading', type: 'text' },
      {
        name: 'items',
        label: 'Feature Items',
        type: 'array',
        subFields: [
          { name: 'title', label: 'Title', type: 'text', required: true },
          { name: 'description', label: 'Description', type: 'textarea' },
          { name: 'imageUrl', label: 'Image URL', type: 'text' },
          { name: 'imageAlt', label: 'Image Alt Text', type: 'text' },
        ],
      },
    ],
  },
  {
    type: 'pricing',
    label: 'Pricing Plans',
    fields: [
      { name: 'heading', label: 'Section Heading', type: 'text' },
      {
        name: 'plans',
        label: 'Plans',
        type: 'array',
        subFields: [
          { name: 'name', label: 'Plan Name', type: 'text', required: true },
          { name: 'price', label: 'Price', type: 'text', required: true },
          { name: 'features', label: 'Features (one per line)', type: 'textarea' },
          { name: 'ctaLabel', label: 'Button Label', type: 'text' },
          { name: 'ctaUrl', label: 'Button URL', type: 'text' },
        ],
      },
    ],
  },
  {
    type: 'faq',
    label: 'FAQ Accordion',
    fields: [
      { name: 'heading', label: 'Section Heading', type: 'text' },
      {
        name: 'items',
        label: 'Questions',
        type: 'array',
        subFields: [
          { name: 'question', label: 'Question', type: 'text', required: true },
          { name: 'answer', label: 'Answer', type: 'textarea', required: true },
        ],
      },
    ],
  },
  {
    type: 'cta',
    label: 'CTA Banner',
    fields: [
      { name: 'heading', label: 'Heading', type: 'text', required: true },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'backgroundImageUrl', label: 'Background Image URL', type: 'text' },
      { name: 'buttonLabel', label: 'Button Label', type: 'text' },
      { name: 'buttonUrl', label: 'Button URL', type: 'text' },
    ],
  },
  {
    type: 'richtext',
    label: 'Rich Text Section',
    fields: [
      { name: 'content', label: 'Content', type: 'richtext', required: true },
    ],
  },
  {
    type: 'form',
    label: 'Embedded Form',
    fields: [
      { name: 'heading', label: 'Heading', type: 'text' },
      { name: 'formSlug', label: 'Form Slug (from /admin/forms)', type: 'text', required: true },
    ],
  },
  {
    type: 'posts',
    label: 'Latest Posts Grid',
    fields: [
      { name: 'heading', label: 'Section Heading', type: 'text' },
      { name: 'limit', label: 'Max Posts', type: 'number' },
    ],
  },
  {
    type: 'stats',
    label: 'Stats Strip',
    fields: [
      { name: 'heading', label: 'Section Heading', type: 'text' },
      {
        name: 'items',
        label: 'Metrics',
        type: 'array',
        subFields: [
          { name: 'value', label: 'Value', type: 'text', required: true },
          { name: 'label', label: 'Label', type: 'text', required: true },
          { name: 'note', label: 'Short Note', type: 'text' },
        ],
      },
    ],
  },
  {
    type: 'testimonials',
    label: 'Testimonials',
    fields: [
      { name: 'heading', label: 'Section Heading', type: 'text' },
      {
        name: 'items',
        label: 'Quotes',
        type: 'array',
        subFields: [
          { name: 'quote', label: 'Quote', type: 'textarea', required: true },
          { name: 'author', label: 'Author Name', type: 'text', required: true },
          { name: 'role', label: 'Role / Company', type: 'text' },
          { name: 'avatarUrl', label: 'Avatar URL', type: 'text' },
        ],
      },
    ],
  },
  {
    type: 'split',
    label: 'Image + Text Split',
    fields: [
      { name: 'eyebrow', label: 'Eyebrow', type: 'text' },
      { name: 'heading', label: 'Heading', type: 'text', required: true },
      { name: 'body', label: 'Body Copy', type: 'textarea' },
      { name: 'imageUrl', label: 'Image URL', type: 'text' },
      { name: 'imageAlt', label: 'Image Alt Text', type: 'text' },
      {
        name: 'imagePosition',
        label: 'Image Position',
        type: 'select',
        optionsText: 'right, left',
      },
      { name: 'ctaLabel', label: 'Button Label', type: 'text' },
      { name: 'ctaUrl', label: 'Button URL', type: 'text' },
    ],
  },
  {
    type: 'gallery',
    label: 'Media Gallery',
    fields: [
      { name: 'heading', label: 'Section Heading', type: 'text' },
      {
        name: 'columns',
        label: 'Columns',
        type: 'select',
        optionsText: '3, 2, 4',
      },
      {
        name: 'items',
        label: 'Gallery Images',
        type: 'array',
        subFields: [
          { name: 'imageUrl', label: 'Image URL', type: 'text', required: true },
          { name: 'caption', label: 'Caption', type: 'text' },
          { name: 'alt', label: 'Alt Text', type: 'text' },
        ],
      },
    ],
  },
];

function instantiateSpecField(
  spec: StandardBlockFieldSpec,
  makeKey: (fallback: string) => string,
): BuilderField {
  return {
    ...spec,
    id: makeKey(spec.name),
    subFields: spec.subFields
      ? spec.subFields.map((sf) => instantiateSpecField(sf, makeKey))
      : undefined,
  };
}

const BLUEPRINTS: ContentTypeBlueprint[] = [
  {
    key: 'products',
    title: 'Products Catalog',
    summary: 'E-commerce items with price, SKU, stock toggle, category, and media.',
    slug: 'products',
    label: 'Product',
    pluralLabel: 'Products',
    description: 'Product catalog for e-commerce or showcase sites.',
    drafts: true,
    softDelete: true,
    versions: false,
    publicRead: true,
    previewPath: '/products/:slug',
    useAsTitle: 'name',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'slug', label: 'Slug', type: 'slug', from: 'name', unique: true, required: true },
      { name: 'sku', label: 'SKU', type: 'text', sidebar: true },
      { name: 'price', label: 'Price', type: 'number', required: true, sidebar: true },
      { name: 'inStock', label: 'In Stock', type: 'boolean', sidebar: true },
      {
        name: 'category',
        label: 'Category',
        type: 'select',
        optionsText: 'Apparel, Electronics, Digital, Accessories',
        sidebar: true,
      },
      { name: 'coverImage', label: 'Cover Image', type: 'media', sidebar: true },
      { name: 'summary', label: 'Summary', type: 'textarea' },
      { name: 'description', label: 'Description', type: 'richtext' },
    ],
  },
  {
    key: 'projects',
    title: 'Portfolio Projects',
    summary: 'Case studies with client, workflow stage (Kanban-ready), and live URL.',
    slug: 'projects',
    label: 'Project',
    pluralLabel: 'Projects',
    description: 'Portfolio items and client case studies.',
    drafts: true,
    softDelete: true,
    versions: false,
    publicRead: true,
    previewPath: '/projects/:slug',
    useAsTitle: 'title',
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true },
      { name: 'slug', label: 'Slug', type: 'slug', from: 'title', unique: true, required: true },
      { name: 'client', label: 'Client', type: 'text', sidebar: true },
      {
        name: 'stage',
        label: 'Stage',
        type: 'select',
        optionsText: 'Discovery, In Progress, Review, Completed',
        sidebar: true,
      },
      { name: 'liveUrl', label: 'Live URL', type: 'text', sidebar: true },
      { name: 'featured', label: 'Featured', type: 'boolean', sidebar: true },
      { name: 'coverImage', label: 'Cover Image', type: 'media', sidebar: true },
      { name: 'summary', label: 'Summary', type: 'textarea' },
      { name: 'caseStudy', label: 'Case Study', type: 'richtext' },
    ],
  },
  {
    key: 'pages',
    title: 'Modular Landing Pages',
    summary: 'Visual Page Builder with Hero, Features, Pricing, FAQ, CTA, RichText, Form & Latest Posts live at /:slug (set slug "home" or Site Settings → homePageSlug for "/").',
    slug: 'pages',
    label: 'Page',
    pluralLabel: 'Pages',
    description: 'Modular landing & company profile pages rendered at /:slug.',
    drafts: true,
    softDelete: true,
    versions: true,
    publicRead: true,
    previewPath: '/:slug',
    useAsTitle: 'title',
    fields: [
      { name: 'title', label: 'Page Title', type: 'text', required: true, localized: true },
      { name: 'slug', label: 'Slug', type: 'slug', from: 'title', unique: true, required: true },
      { name: 'excerpt', label: 'SEO Description', type: 'textarea', localized: true, sidebar: true },
      {
        name: 'headerMode',
        label: 'Header Mode',
        type: 'select',
        optionsText: 'sticky, minimal, hidden',
        sidebar: true,
      },
      {
        name: 'showFooter',
        label: 'Show Footer',
        type: 'boolean',
        sidebar: true,
      },
      {
        name: 'themeOverride',
        label: 'Theme Override (optional)',
        type: 'select',
        optionsText:
          'editorial-paper, saas-obsidian, boutique-commerce, swiss-studio, clean-corporate, minimal-writer',
        sidebar: true,
      },
      {
        name: 'sections',
        label: 'Page Sections',
        type: 'blocks',
        localized: true,
        blocks: STANDARD_PAGE_BLOCKS.map((b) => ({
          id: `bp_${b.type}`,
          type: b.type,
          label: b.label,
          fields: b.fields.map((f, idx) =>
            instantiateSpecField(f, (name) => `bp_${b.type}_${idx}_${name}`),
          ),
        })),
      },
    ],
  },
  {
    key: 'faqs',
    title: 'FAQs',
    summary: 'Help-center questions grouped by topic with sort order.',
    slug: 'faqs',
    label: 'FAQ',
    pluralLabel: 'FAQs',
    description: 'Frequently asked questions for support & landing pages.',
    drafts: false,
    softDelete: true,
    versions: false,
    publicRead: true,
    useAsTitle: 'question',
    fields: [
      { name: 'question', label: 'Question', type: 'text', required: true },
      { name: 'answer', label: 'Answer', type: 'textarea', required: true },
      {
        name: 'topic',
        label: 'Topic',
        type: 'select',
        optionsText: 'General, Billing, Technical, Security',
        sidebar: true,
      },
      { name: 'sortOrder', label: 'Order', type: 'number', sidebar: true },
      { name: 'featured', label: 'Featured', type: 'boolean', sidebar: true },
    ],
  },
  {
    key: 'events',
    title: 'Events & Workshops',
    summary: 'Schedules with event date, venue, seat capacity, and registration link.',
    slug: 'events',
    label: 'Event',
    pluralLabel: 'Events',
    description: 'Conferences, webinars, and community meetups.',
    drafts: true,
    softDelete: true,
    versions: false,
    publicRead: true,
    previewPath: '/events/:slug',
    useAsTitle: 'title',
    fields: [
      { name: 'title', label: 'Event Title', type: 'text', required: true },
      { name: 'slug', label: 'Slug', type: 'slug', from: 'title', unique: true, required: true },
      { name: 'eventDate', label: 'Event Date', type: 'date', sidebar: true },
      { name: 'location', label: 'Location / URL', type: 'text', sidebar: true },
      { name: 'capacity', label: 'Capacity', type: 'number', sidebar: true },
      { name: 'registrationUrl', label: 'Registration URL', type: 'text', sidebar: true },
      { name: 'coverImage', label: 'Poster Image', type: 'media', sidebar: true },
      { name: 'details', label: 'Details', type: 'richtext' },
    ],
  },
  {
    key: 'team_members',
    title: 'Team Directory',
    summary: 'People profiles with role, department, email, avatar, and bio.',
    slug: 'team_members',
    label: 'Member',
    pluralLabel: 'Team Members',
    description: 'Company team directory and leadership profiles.',
    drafts: false,
    softDelete: true,
    versions: false,
    publicRead: true,
    useAsTitle: 'name',
    fields: [
      { name: 'name', label: 'Full Name', type: 'text', required: true },
      { name: 'role', label: 'Job Title', type: 'text', required: true },
      {
        name: 'department',
        label: 'Department',
        type: 'select',
        optionsText: 'Engineering, Design, Marketing, Operations',
        sidebar: true,
      },
      { name: 'email', label: 'Email', type: 'text', sidebar: true },
      { name: 'avatar', label: 'Avatar', type: 'media', sidebar: true },
      { name: 'bio', label: 'Short Bio', type: 'textarea' },
    ],
  },
];

function makeId(): string {
  return `cf_${Math.random().toString(36).slice(2, 9)}`;
}

function toFieldName(raw: string): string {
  return slugify(raw).replace(/-/g, '_');
}

function docFieldsToBuilder(rawFields: unknown): BuilderField[] {
  if (!Array.isArray(rawFields)) return [];
  return rawFields.map((f) => {
    const obj = f as Record<string, unknown>;
    const rawOpts = Array.isArray(obj.options) ? obj.options : [];
    const optionsText = rawOpts
      .map((o) => {
        if (typeof o === 'string') return o;
        if (o && typeof o === 'object') {
          return String(
            (o as { label?: unknown; value?: unknown }).label ??
              (o as { value?: unknown }).value ??
              '',
          );
        }
        return '';
      })
      .filter(Boolean)
      .join(', ');
    const admin = obj.admin as { position?: string } | undefined;
    return {
      id: makeId(),
      name: String(obj.name ?? ''),
      label: String(obj.label ?? obj.name ?? ''),
      type: (obj.type as BuilderFieldType) ?? 'text',
      required: Boolean(obj.required),
      unique: Boolean(obj.unique),
      localized: Boolean(obj.localized),
      sidebar: admin?.position === 'sidebar',
      optionsText: optionsText || undefined,
      from: typeof obj.from === 'string' ? obj.from : undefined,
      relationTo: typeof obj.relationTo === 'string' ? obj.relationTo : undefined,
      multiple: Boolean(obj.multiple),
      ...(obj.type === 'array' && Array.isArray(obj.fields)
        ? { subFields: docFieldsToBuilder(obj.fields) }
        : {}),
      ...(obj.type === 'blocks' && Array.isArray(obj.blocks)
        ? {
            blocks: (obj.blocks as Array<Record<string, unknown>>).map((b) => ({
              id: makeId(),
              type: String(b.type ?? ''),
              label: String(b.label ?? b.type ?? ''),
              fields: docFieldsToBuilder(b.fields),
            })),
          }
        : {}),
    };
  });
}

function builderFieldsToPayload(fields: BuilderField[]): Record<string, unknown>[] {
  return fields
    .map((f) => {
      const name = f.name.trim() || toFieldName(f.label);
      const out: Record<string, unknown> = {
        name,
        label: f.label.trim() || name,
        type: f.type,
        ...(f.required ? { required: true } : {}),
        ...(f.unique ? { unique: true } : {}),
        ...(f.localized ? { localized: true } : {}),
        ...(f.sidebar ? { admin: { position: 'sidebar' } } : {}),
      };
      if (f.type === 'select') {
        out.options = (f.optionsText ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((v) => ({ label: v, value: v }));
      } else if (f.type === 'slug' && f.from) {
        out.from = f.from;
      } else if (f.type === 'relation' && f.relationTo) {
        out.relationTo = f.relationTo;
        if (f.multiple) out.multiple = true;
      } else if (f.type === 'media' && f.multiple) {
        out.multiple = true;
      } else if (f.type === 'richtext') {
        out.format = 'tiptap-json';
      } else if (f.type === 'date') {
        out.includeTime = true;
      } else if (f.type === 'array') {
        out.fields = builderFieldsToPayload(f.subFields ?? []);
      } else if (f.type === 'blocks') {
        out.blocks = (f.blocks ?? []).map((b) => ({
          type: b.type.trim() || slugify(b.label),
          label: b.label.trim() || b.type.trim(),
          fields: builderFieldsToPayload(b.fields),
        }));
      }
      return out;
    })
    .filter((f) => Boolean(f.name));
}

export function ContentTypesView({
  api,
  schema,
  onSchemaChanged,
  onNavigate,
}: ContentTypesViewProps) {
  const { message } = App.useApp();
  const [dynamicDocs, setDynamicDocs] = useState<BaseDocument[]>([]);
  const [loading, setLoading] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [inspectCol, setInspectCol] = useState<SchemaCollectionSummary | null>(
    null,
  );
  const [editing, setEditing] = useState<BaseDocument | null>(null);
  const [saving, setSaving] = useState(false);

  const [label, setLabel] = useState('');
  const [pluralLabel, setPluralLabel] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [drafts, setDrafts] = useState(true);
  const [softDelete, setSoftDelete] = useState(true);
  const [versions, setVersions] = useState(false);
  const [publicRead, setPublicRead] = useState(true);
  const [useAsTitle, setUseAsTitle] = useState<string | undefined>(undefined);
  const [previewPath, setPreviewPath] = useState('');
  const [fields, setFields] = useState<BuilderField[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // AI Schema Architect state
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiModel, setAiModel] = useState<string | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiMode, setAiMode] = useState<'create' | 'extend'>('create');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);

  const loadContentTypes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listContentTypes();
      setDynamicDocs(res.docs);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load content types',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message]);

  useEffect(() => {
    api
      .getAiStatus()
      .then((status) => {
        setAiConfigured(Boolean(status.configured));
        setAiModel(status.model ?? null);
      })
      .catch(() => {
        setAiConfigured(false);
      });
  }, [api]);

  const openAiModal = (mode: 'create' | 'extend') => {
    if (!aiConfigured) {
      message.info(
        'Configure GEMINI_API_KEY or OPENAI_API_KEY to enable AI Schema Architect.',
      );
      return;
    }
    setAiMode(mode);
    setAiPrompt('');
    setAiModalOpen(true);
  };

  const handleAiSchemaSubmit = async () => {
    const trimmed = aiPrompt.trim();
    if (!trimmed) {
      message.warning(
        aiMode === 'create'
          ? 'Describe the content type you want to create.'
          : 'Describe the fields you want to add.',
      );
      return;
    }
    setAiGenerating(true);
    try {
      const res = await api.aiGenerateSchema({
        prompt: trimmed,
        mode: aiMode,
        ...(aiMode === 'extend'
          ? {
              existingCollection: {
                slug: slug.trim() || undefined,
                label: label.trim() || undefined,
                fields: fields
                  .filter((f) => f.name.trim())
                  .map((f) => ({ name: f.name.trim(), type: f.type })),
              },
            }
          : {}),
      });

      if (aiMode === 'create' && res.collection) {
        const col = res.collection;
        setEditing(null);
        setLabel(col.label);
        setPluralLabel(col.pluralLabel);
        setSlug(col.slug);
        setSlugTouched(true);
        setDescription(col.description);
        setDrafts(col.drafts);
        setSoftDelete(col.softDelete);
        setVersions(col.versions);
        setPublicRead(col.publicRead);
        setUseAsTitle(col.useAsTitle);
        setPreviewPath(col.previewPath ?? '');
        setFields(docFieldsToBuilder(col.fields));
        setAiModalOpen(false);
        setDrawerOpen(true);
        message.success(
          res.rationale
            ? `AI drafted "${col.label}": ${res.rationale}`
            : `AI drafted "${col.label}" — review fields and click Create & Sync DB.`,
        );
      } else {
        const existingNames = new Set(
          fields.map((f) => f.name.trim().toLowerCase()).filter(Boolean),
        );
        const suggested = docFieldsToBuilder(res.fields).filter(
          (f) => f.name && !existingNames.has(f.name.toLowerCase()),
        );
        if (suggested.length === 0) {
          message.info('AI did not return any new fields to add.');
        } else {
          setFields((prev) => [...prev, ...suggested]);
          setAiModalOpen(false);
          message.success(
            res.rationale
              ? `Added ${suggested.length} field(s): ${res.rationale}`
              : `Added ${suggested.length} suggested field(s) — review and save.`,
          );
        }
      }
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'AI schema generation failed',
      );
    } finally {
      setAiGenerating(false);
    }
  };

  useEffect(() => {
    void loadContentTypes();
  }, [loadContentTypes]);

  const openCreate = () => {
    setEditing(null);
    setLabel('');
    setPluralLabel('');
    setSlug('');
    setSlugTouched(false);
    setDescription('');
    setDrafts(true);
    setSoftDelete(true);
    setVersions(false);
    setPublicRead(true);
    setUseAsTitle('title');
    setPreviewPath('');
    setFields([
      { id: makeId(), name: 'title', label: 'Title', type: 'text', required: true },
      { id: makeId(), name: 'slug', label: 'Slug', type: 'slug', from: 'title', unique: true },
    ]);
    setDrawerOpen(true);
  };

  const openBlueprint = (bp: ContentTypeBlueprint) => {
    setEditing(null);
    setLabel(bp.label);
    setPluralLabel(bp.pluralLabel);
    setSlug(bp.slug);
    setSlugTouched(true);
    setDescription(bp.description);
    setDrafts(bp.drafts);
    setSoftDelete(bp.softDelete);
    setVersions(bp.versions);
    setPublicRead(bp.publicRead);
    setUseAsTitle(bp.useAsTitle);
    setPreviewPath(bp.previewPath ?? '');
    setFields(bp.fields.map((f) => ({ ...f, id: makeId() })));
    setDrawerOpen(true);
  };

  const openEditDynamic = (colSlug: string) => {
    const doc = dynamicDocs.find((d) => String(d.slug) === colSlug);
    if (!doc) return;
    setEditing(doc);
    setLabel(String(doc.label ?? ''));
    setPluralLabel(String(doc.pluralLabel ?? ''));
    setSlug(String(doc.slug ?? ''));
    setSlugTouched(true);
    setDescription(typeof doc.description === 'string' ? doc.description : '');
    setDrafts(doc.drafts !== false);
    setSoftDelete(Boolean(doc.softDelete));
    setVersions(Boolean(doc.versions));
    setPublicRead(doc.publicRead !== false);
    const admin =
      doc.admin && typeof doc.admin === 'object'
        ? (doc.admin as { useAsTitle?: string; previewPath?: string })
        : {};
    setUseAsTitle(admin.useAsTitle);
    setPreviewPath(admin.previewPath ?? '');
    setFields(docFieldsToBuilder(doc.fields));
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!label.trim() || !slug.trim()) {
      message.warning('Label and slug are required');
      return;
    }
    const payloadFields = builderFieldsToPayload(fields);
    if (payloadFields.length === 0) {
      message.warning('Add at least one field');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        slug: slug.trim().replace(/-/g, '_'),
        label: label.trim(),
        pluralLabel: pluralLabel.trim() || `${label.trim()}s`,
        description: description.trim() || null,
        drafts,
        softDelete,
        versions,
        publicRead,
        fields: payloadFields,
        admin: {
          ...(useAsTitle ? { useAsTitle } : {}),
          ...(previewPath.trim() ? { previewPath: previewPath.trim() } : {}),
        },
      };

      if (editing) {
        await api.updateContentType(editing.id, payload);
        message.success(`Updated "${payload.label}" & synced database schema`);
      } else {
        await api.createContentType(payload);
        message.success(`Created "${payload.label}" & synced database table`);
      }
      setDrawerOpen(false);
      await Promise.all([loadContentTypes(), Promise.resolve(onSchemaChanged())]);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to save content type',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (colSlug: string) => {
    const doc = dynamicDocs.find((d) => String(d.slug) === colSlug);
    if (!doc) return;
    try {
      await api.deleteContentType(doc.id);
      message.success(`Removed content type "${colSlug}"`);
      await Promise.all([loadContentTypes(), Promise.resolve(onSchemaChanged())]);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to delete content type',
      );
    }
  };

  const updateFieldAt = (idx: number, patch: Partial<BuilderField>) => {
    setFields((prev) =>
      prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
    );
  };

  const moveField = (from: number, to: number) => {
    if (to < 0 || to >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved!);
      return copy;
    });
  };

  const userCollections = schema.collections.filter((c) => !c.system);
  const existingSlugs = new Set(userCollections.map((c) => c.slug));
  const relationTargets = schema.collections
    .filter((c) => !c.admin?.hidden)
    .map((c) => ({
      label: c.pluralLabel ?? c.label ?? c.slug,
      value: c.slug,
    }));

  const siblingNameOptions = fields
    .filter((f) => f.name.trim())
    .map((f) => ({ label: f.label || f.name, value: f.name.trim() }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            Content Types
          </Typography.Title>
          <Typography.Text type="secondary">
            Build custom collections for any use case (Products, Projects, Pages, FAQs, Events) with instant DB sync, REST API &amp; OpenAPI.
          </Typography.Text>
        </div>
        <Space wrap>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => {
              void loadContentTypes();
              void onSchemaChanged();
            }}
          >
            Refresh
          </Button>
          <Button
            icon={<ThunderboltOutlined />}
            onClick={() => openAiModal('create')}
          >
            AI Schema Architect
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            New Content Type
          </Button>
        </Space>
      </div>

      {/* Starter Blueprints */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground/60">
          <RocketOutlined />
          <span>Starter Blueprints (1-click setup)</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {BLUEPRINTS.map((bp) => {
            const exists = existingSlugs.has(bp.slug);
            return (
              <Card
                key={bp.key}
                size="small"
                className="border-border transition hover:border-primary"
                title={
                  <Space size={6}>
                    <span className="text-sm font-semibold">{bp.title}</span>
                    {exists && (
                      <Tag color="green" className="m-0 text-[10px]">
                        Active
                      </Tag>
                    )}
                  </Space>
                }
                extra={
                  <Button
                    size="small"
                    type={exists ? 'default' : 'link'}
                    onClick={() =>
                      exists
                        ? onNavigate(`/collections/${bp.slug}`)
                        : openBlueprint(bp)
                    }
                  >
                    {exists ? 'Open' : 'Use'}
                  </Button>
                }
              >
                <p className="mb-2 text-xs opacity-70">{bp.summary}</p>
                <div className="flex flex-wrap gap-1">
                  <Tag className="m-0 font-mono text-[10px]">/{bp.slug}</Tag>
                  <Tag className="m-0 text-[10px]">
                    {bp.fields.length} fields
                  </Tag>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Registered Collections Table */}
      <Table<SchemaCollectionSummary>
        rowKey="slug"
        loading={loading}
        dataSource={userCollections}
        pagination={false}
        scroll={{ x: 'max-content' }}
        columns={[
          {
            title: 'Collection',
            key: 'name',
            render: (_: unknown, col: SchemaCollectionSummary) => (
              <Space size={8}>
                <DatabaseOutlined className="text-primary" />
                <div>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/collections/${col.slug}`)}
                    className="font-medium text-primary hover:underline"
                  >
                    {col.pluralLabel ?? col.label ?? col.slug}
                  </button>
                  {col.description && (
                    <div className="text-[11px] opacity-60">
                      {col.description}
                    </div>
                  )}
                </div>
              </Space>
            ),
          },
          {
            title: 'Slug',
            dataIndex: 'slug',
            key: 'slug',
            render: (v: unknown) => (
              <span className="font-mono text-xs">{String(v ?? '')}</span>
            ),
          },
          {
            title: 'Source',
            key: 'source',
            width: 110,
            render: (_: unknown, col: SchemaCollectionSummary) =>
              col.dynamic ? (
                <Tag color="purple">Dynamic</Tag>
              ) : (
                <Tag>Code</Tag>
              ),
          },
          {
            title: 'Fields',
            key: 'fields',
            width: 90,
            render: (_: unknown, col: SchemaCollectionSummary) => (
              <Tag>{col.fields.length}</Tag>
            ),
          },
          {
            title: 'Features',
            key: 'features',
            render: (_: unknown, col: SchemaCollectionSummary) => (
              <Space size={4} wrap>
                {col.drafts && <Tag color="blue">Drafts</Tag>}
                {col.softDelete && <Tag color="orange">Trash</Tag>}
                {col.versions && <Tag color="cyan">Versions</Tag>}
              </Space>
            ),
          },
          {
            title: 'Actions',
            key: 'actions',
            width: 150,
            fixed: 'right',
            render: (_: unknown, col: SchemaCollectionSummary) => (
              <Space size={4}>
                <Button
                  size="small"
                  type="text"
                  icon={<EyeOutlined />}
                  title={col.dynamic ? 'Open records' : 'Inspect schema'}
                  onClick={() =>
                    col.dynamic
                      ? onNavigate(`/collections/${col.slug}`)
                      : setInspectCol(col)
                  }
                />
                {col.dynamic && (
                  <>
                    <Button
                      size="small"
                      type="text"
                      icon={<EditOutlined />}
                      title="Edit schema"
                      onClick={() => openEditDynamic(col.slug)}
                    />
                    <Popconfirm
                      title={`Remove "${col.slug}" content type?`}
                      description="Existing database rows remain untouched for safety."
                      okText="Remove"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => void handleDelete(col.slug)}
                    >
                      <Button
                        size="small"
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                      />
                    </Popconfirm>
                  </>
                )}
              </Space>
            ),
          },
        ]}
      />

      {/* Code Collection Read-Only Inspector */}
      <Drawer
        open={Boolean(inspectCol)}
        size="default"
        title={
          inspectCol
            ? `Schema: ${inspectCol.pluralLabel ?? inspectCol.slug} (Code)`
            : 'Schema'
        }
        onClose={() => setInspectCol(null)}
      >
        {inspectCol && (
          <div className="space-y-4">
            <Alert
              type="info"
              showIcon
              title="This collection is defined in rvcms.config.ts and managed via code."
            />
            <div className="space-y-2">
              {inspectCol.fields.map((f) => (
                <Card key={f.name} size="small" className="border-border">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold">
                        {f.label ?? f.name}
                      </div>
                      <div className="font-mono text-[11px] opacity-60">
                        {f.name}
                      </div>
                    </div>
                    <Space size={4}>
                      <Tag className="m-0 font-mono text-[10px]">{f.type}</Tag>
                      {f.required && (
                        <Tag color="red" className="m-0 text-[10px]">
                          required
                        </Tag>
                      )}
                      {f.localized && (
                        <Tag color="cyan" className="m-0 text-[10px]">
                          i18n
                        </Tag>
                      )}
                    </Space>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}
      </Drawer>

      {/* Builder Drawer */}
      <Drawer
        open={drawerOpen}
        size="large"
        title={
          editing
            ? `Edit Content Type: ${String(editing.label ?? editing.slug)}`
            : 'New Content Type'
        }
        onClose={() => setDrawerOpen(false)}
        extra={
          <Button
            type="primary"
            loading={saving}
            onClick={() => void handleSave()}
          >
            {editing ? 'Save & Sync DB' : 'Create & Sync DB'}
          </Button>
        }
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Singular Label</label>
              <Input
                value={label}
                placeholder="Product"
                onChange={(e) => {
                  const val = e.target.value;
                  setLabel(val);
                  if (!editing && !slugTouched) {
                    const nextPlural = val.trim() ? `${val.trim()}s` : '';
                    setPluralLabel(nextPlural);
                    setSlug(slugify(nextPlural || val).replace(/-/g, '_'));
                  }
                }}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Plural Label</label>
              <Input
                value={pluralLabel}
                placeholder="Products"
                onChange={(e) => setPluralLabel(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Slug (Table Key)</label>
              <Input
                disabled={Boolean(editing)}
                value={slug}
                placeholder="products"
                className="font-mono text-xs"
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Description</label>
            <Input
              value={description}
              placeholder="Optional description shown in collection list"
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Title Field</label>
              <Select
                allowClear
                className="w-full"
                placeholder="Pick display field"
                value={useAsTitle}
                options={siblingNameOptions}
                onChange={setUseAsTitle}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">
                Preview URL Template (optional)
              </label>
              <Input
                className="font-mono text-xs"
                placeholder="/products/:slug"
                value={previewPath}
                onChange={(e) => setPreviewPath(e.target.value)}
              />
            </div>
          </div>

          <Card size="small" title="Capabilities" className="border-border">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <label className="flex items-center gap-2">
                <Switch size="small" checked={drafts} onChange={setDrafts} />
                <span>Drafts</span>
              </label>
              <label className="flex items-center gap-2">
                <Switch
                  size="small"
                  checked={softDelete}
                  onChange={setSoftDelete}
                />
                <span>Trash</span>
              </label>
              <label className="flex items-center gap-2">
                <Switch
                  size="small"
                  checked={versions}
                  onChange={setVersions}
                />
                <span>Versions</span>
              </label>
              <label className="flex items-center gap-2">
                <Switch
                  size="small"
                  checked={publicRead}
                  onChange={setPublicRead}
                />
                <span>Public Read</span>
              </label>
            </div>
          </Card>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Typography.Title level={5} className="!mb-0">
                Fields ({fields.length})
              </Typography.Title>
              <Space size={6} wrap>
                <Button
                  size="small"
                  icon={<ThunderboltOutlined />}
                  onClick={() => openAiModal('extend')}
                >
                  AI Suggest Fields
                </Button>
                <Button
                  size="small"
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() =>
                    setFields((prev) => [
                      ...prev,
                      { id: makeId(), name: '', label: 'New Field', type: 'text' },
                    ])
                  }
                >
                  Add Field
                </Button>
              </Space>
            </div>

            <div className="space-y-2.5">
              {fields.map((f, idx) => {
                const isDragging = dragIdx === idx;
                const isDragOver =
                  dragOverIdx === idx && dragIdx !== null && dragIdx !== idx;
                return (
                  <div
                    key={f.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => {
                      if (dragIdx === null) return;
                      e.preventDefault();
                      setDragOverIdx(idx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null && dragIdx !== idx) {
                        moveField(dragIdx, idx);
                      }
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    className={`rounded-lg transition ${isDragOver ? 'ring-2 ring-primary/40' : ''} ${isDragging ? 'opacity-60' : ''}`}
                  >
                    <Card
                      size="small"
                      className="border-border"
                      title={
                        <Space size={6}>
                          <HolderOutlined className="cursor-grab opacity-50 active:cursor-grabbing" />
                          <Tag className="m-0 font-mono text-[10px] uppercase">
                            {f.type}
                          </Tag>
                          <span className="text-xs font-medium">
                            {f.label || f.name || 'Untitled'}
                          </span>
                          {f.required && (
                            <Tag color="red" className="m-0 text-[10px]">
                              req
                            </Tag>
                          )}
                          {f.sidebar && (
                            <Tag color="blue" className="m-0 text-[10px]">
                              sidebar
                            </Tag>
                          )}
                        </Space>
                      }
                      extra={
                        <Space size={2}>
                          <Button
                            size="small"
                            type="text"
                            icon={<ArrowUpOutlined />}
                            disabled={idx === 0}
                            onClick={() => moveField(idx, idx - 1)}
                          />
                          <Button
                            size="small"
                            type="text"
                            icon={<ArrowDownOutlined />}
                            disabled={idx === fields.length - 1}
                            onClick={() => moveField(idx, idx + 1)}
                          />
                          <Button
                            size="small"
                            type="text"
                            danger
                            icon={<DeleteOutlined />}
                            onClick={() =>
                              setFields((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                          />
                        </Space>
                      }
                    >
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <Input
                            size="small"
                            placeholder="Label"
                            value={f.label}
                            onChange={(e) => {
                              const nextLabel = e.target.value;
                              updateFieldAt(idx, {
                                label: nextLabel,
                                ...(!f.name
                                  ? { name: toFieldName(nextLabel) }
                                  : {}),
                              });
                            }}
                          />
                          <Input
                            size="small"
                            placeholder="field_name"
                            className="font-mono text-xs"
                            value={f.name}
                            onChange={(e) =>
                              updateFieldAt(idx, { name: e.target.value })
                            }
                          />
                          <Select
                            size="small"
                            value={f.type}
                            options={FIELD_TYPE_OPTIONS}
                            onChange={(nextType) =>
                              updateFieldAt(idx, { type: nextType })
                            }
                          />
                        </div>

                        {f.type === 'select' && (
                          <Input
                            size="small"
                            placeholder="Options (comma-separated, e.g. Todo, In Progress, Done)"
                            value={f.optionsText ?? ''}
                            onChange={(e) =>
                              updateFieldAt(idx, { optionsText: e.target.value })
                            }
                          />
                        )}

                        {f.type === 'slug' && (
                          <Select
                            size="small"
                            allowClear
                            className="w-full"
                            placeholder="Generate slug from field..."
                            value={f.from}
                            options={siblingNameOptions.filter(
                              (o) => o.value !== f.name,
                            )}
                            onChange={(from) => updateFieldAt(idx, { from })}
                          />
                        )}

                        {f.type === 'relation' && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] items-center">
                            <Select
                              size="small"
                              placeholder="Target collection..."
                              value={f.relationTo}
                              options={relationTargets}
                              onChange={(relationTo) =>
                                updateFieldAt(idx, { relationTo })
                              }
                            />
                            <Checkbox
                              checked={Boolean(f.multiple)}
                              onChange={(e) =>
                                updateFieldAt(idx, {
                                  multiple: e.target.checked,
                                })
                              }
                            >
                              Multiple
                            </Checkbox>
                          </div>
                        )}

                        {f.type === 'media' && (
                          <Checkbox
                            checked={Boolean(f.multiple)}
                            onChange={(e) =>
                              updateFieldAt(idx, { multiple: e.target.checked })
                            }
                          >
                            Allow multiple files
                          </Checkbox>
                        )}

                        {f.type === 'array' && (
                          <div className="space-y-2 rounded-lg border border-border bg-canvas/40 p-2.5">
                            <div className="flex items-center justify-between text-[11px] font-medium opacity-75">
                              <span>Repeater Sub-Fields ({(f.subFields ?? []).length})</span>
                              <Button
                                size="small"
                                type="dashed"
                                icon={<PlusOutlined />}
                                onClick={() =>
                                  updateFieldAt(idx, {
                                    subFields: [
                                      ...(f.subFields ?? []),
                                      {
                                        id: makeId(),
                                        name: '',
                                        label: 'Item Field',
                                        type: 'text',
                                      },
                                    ],
                                  })
                                }
                              >
                                Add Sub-Field
                              </Button>
                            </div>
                            {(f.subFields ?? []).map((sf, sIdx) => (
                              <div
                                key={sf.id}
                                className="grid grid-cols-[1fr_1fr_120px_auto] gap-1.5"
                              >
                                <Input
                                  size="small"
                                  placeholder="Label"
                                  value={sf.label}
                                  onChange={(e) => {
                                    const next = [...(f.subFields ?? [])];
                                    const nextLabel = e.target.value;
                                    next[sIdx] = {
                                      ...sf,
                                      label: nextLabel,
                                      ...(!sf.name
                                        ? { name: toFieldName(nextLabel) }
                                        : {}),
                                    };
                                    updateFieldAt(idx, { subFields: next });
                                  }}
                                />
                                <Input
                                  size="small"
                                  placeholder="field_name"
                                  className="font-mono text-[11px]"
                                  value={sf.name}
                                  onChange={(e) => {
                                    const next = [...(f.subFields ?? [])];
                                    next[sIdx] = { ...sf, name: e.target.value };
                                    updateFieldAt(idx, { subFields: next });
                                  }}
                                />
                                <Select
                                  size="small"
                                  value={sf.type}
                                  options={FIELD_TYPE_OPTIONS.filter(
                                    (o) =>
                                      o.value !== 'array' &&
                                      o.value !== 'blocks' &&
                                      o.value !== 'slug',
                                  )}
                                  onChange={(nextType) => {
                                    const next = [...(f.subFields ?? [])];
                                    next[sIdx] = { ...sf, type: nextType };
                                    updateFieldAt(idx, { subFields: next });
                                  }}
                                />
                                <Button
                                  size="small"
                                  type="text"
                                  danger
                                  icon={<DeleteOutlined />}
                                  onClick={() =>
                                    updateFieldAt(idx, {
                                      subFields: (f.subFields ?? []).filter(
                                        (_, i) => i !== sIdx,
                                      ),
                                    })
                                  }
                                />
                              </div>
                            ))}
                          </div>
                        )}

                        {f.type === 'blocks' && (
                          <div className="space-y-2 rounded-lg border border-border bg-canvas/40 p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="font-medium opacity-75">
                                Page Builder Blocks ({(f.blocks ?? []).length})
                              </span>
                              <Space size={6}>
                                <Button
                                  size="small"
                                  onClick={() =>
                                    updateFieldAt(idx, {
                                      blocks: STANDARD_PAGE_BLOCKS.map((b) => ({
                                        id: makeId(),
                                        type: b.type,
                                        label: b.label,
                                        fields: b.fields.map((bf) =>
                                          instantiateSpecField(bf, () => makeId()),
                                        ),
                                      })),
                                    })
                                  }
                                >
                                  Load Standard Blocks
                                </Button>
                                <Button
                                  size="small"
                                  type="dashed"
                                  icon={<PlusOutlined />}
                                  onClick={() =>
                                    updateFieldAt(idx, {
                                      blocks: [
                                        ...(f.blocks ?? []),
                                        {
                                          id: makeId(),
                                          type: `block_${(f.blocks ?? []).length + 1}`,
                                          label: 'Custom Block',
                                          fields: [
                                            {
                                              id: makeId(),
                                              name: 'heading',
                                              label: 'Heading',
                                              type: 'text',
                                            },
                                          ],
                                        },
                                      ],
                                    })
                                  }
                                >
                                  Add Block
                                </Button>
                              </Space>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {(f.blocks ?? []).map((blk, bIdx) => (
                                <Tag
                                  key={blk.id}
                                  closable
                                  onClose={() =>
                                    updateFieldAt(idx, {
                                      blocks: (f.blocks ?? []).filter(
                                        (_, i) => i !== bIdx,
                                      ),
                                    })
                                  }
                                  className="m-0 text-[11px]"
                                >
                                  {blk.label}{' '}
                                  <span className="font-mono opacity-60">
                                    ({blk.type}, {blk.fields.length}f)
                                  </span>
                                </Tag>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap gap-4 text-xs">
                          <Checkbox
                            checked={Boolean(f.required)}
                            onChange={(e) =>
                              updateFieldAt(idx, { required: e.target.checked })
                            }
                          >
                            Required
                          </Checkbox>
                          <Checkbox
                            checked={Boolean(f.unique)}
                            onChange={(e) =>
                              updateFieldAt(idx, { unique: e.target.checked })
                            }
                          >
                            Unique
                          </Checkbox>
                          {schema.localization && (
                            <Checkbox
                              checked={Boolean(f.localized)}
                              onChange={(e) =>
                                updateFieldAt(idx, {
                                  localized: e.target.checked,
                                })
                              }
                            >
                              Localized
                            </Checkbox>
                          )}
                          <Checkbox
                            checked={Boolean(f.sidebar)}
                            onChange={(e) =>
                              updateFieldAt(idx, { sidebar: e.target.checked })
                            }
                          >
                            Sidebar
                          </Checkbox>
                        </div>
                      </div>
                    </Card>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Drawer>

      {/* AI Schema Architect Modal */}
      <Modal
        open={aiModalOpen}
        onCancel={() => setAiModalOpen(false)}
        title={
          <Space>
            <ThunderboltOutlined />
            <span>
              {aiMode === 'create' ? 'AI Schema Architect' : 'AI Suggest Fields'}
            </span>
            {aiModel ? (
              <Tag className="m-0 font-mono text-[10px]">{aiModel}</Tag>
            ) : null}
          </Space>
        }
        okText={aiMode === 'create' ? 'Generate Schema' : 'Suggest Fields'}
        confirmLoading={aiGenerating}
        onOk={() => void handleAiSchemaSubmit()}
        destroyOnHidden
      >
        <div className="space-y-3">
          <Alert
            type="info"
            showIcon
            title={
              aiMode === 'create'
                ? 'Describe your content type and AI will draft the slug, fields, options, and sidebar metadata inside the Builder Drawer for review before syncing the DB.'
                : 'Describe additional fields to add to this collection. AI will avoid duplicating existing fields and append suggestions for your review.'
            }
          />
          <div className="flex flex-wrap gap-1.5">
            {(aiMode === 'create'
              ? [
                  'Real estate property listings with price, location, bedrooms, gallery, and agent contact',
                  'Job board postings with department, salary range, remote toggle, requirements, and apply URL',
                  'Online courses with instructor, difficulty level, price, syllabus modules repeater, and cover image',
                  'Restaurant menu items with category, price, spicy/vegan toggles, allergens, and photo',
                ]
              : [
                  'Add pricing, discount price, currency, and stock quantity',
                  'Add ratings, review count, and featured testimonial quotes',
                  'Add media gallery repeater and technical specifications',
                  'Add author name, publish date, reading time, and source URL',
                ]
            ).map((preset) => (
              <Button
                key={preset}
                size="small"
                onClick={() => setAiPrompt(preset)}
              >
                {preset.length > 36 ? `${preset.slice(0, 36)}…` : preset}
              </Button>
            ))}
          </div>
          <Input.TextArea
            rows={4}
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder={
              aiMode === 'create'
                ? 'e.g. Car rental catalog with brand, model, year, daily rate, transmission select, availability toggle, and photo...'
                : 'e.g. Add SEO tags, event location coordinates, and registration deadline...'
            }
          />
        </div>
      </Modal>
    </div>
  );
}
