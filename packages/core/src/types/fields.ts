export interface FieldAdminConfig {
  position?: 'main' | 'sidebar';
  width?: 'full' | 'half';
  placeholder?: string;
  component?: string;
}

export interface BaseField {
  name: string;
  label?: string;
  description?: string;
  required?: boolean;
  unique?: boolean;
  indexed?: boolean;
  defaultValue?: unknown;
  hidden?: boolean;
  readOnly?: boolean;
  localized?: boolean;
  admin?: FieldAdminConfig;
}

export interface TextField extends BaseField {
  type: 'text';
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}

export interface TextareaField extends BaseField {
  type: 'textarea';
  minLength?: number;
  maxLength?: number;
  rows?: number;
}

export interface RichTextField extends BaseField {
  type: 'richtext';
  format?: 'tiptap-json' | 'html' | 'markdown';
}

export interface NumberField extends BaseField {
  type: 'number';
  min?: number;
  max?: number;
  integer?: boolean;
  step?: number;
}

export interface BooleanField extends BaseField {
  type: 'boolean';
}

export interface DateField extends BaseField {
  type: 'date';
  includeTime?: boolean;
}

export interface SelectOption {
  label: string;
  value: string;
}

export interface SelectField extends BaseField {
  type: 'select';
  options: ReadonlyArray<SelectOption>;
  multiple?: boolean;
}

export interface SlugField extends BaseField {
  type: 'slug';
  from?: string;
}

export interface MediaField extends BaseField {
  type: 'media';
  multiple?: boolean;
  mimeTypes?: string[];
  maxFileSize?: number;
}

export interface RelationField extends BaseField {
  type: 'relation';
  relationTo: string;
  multiple?: boolean;
}

export interface JsonField extends BaseField {
  type: 'json';
}

export interface ArrayField extends BaseField {
  type: 'array';
  fields: FieldDefinition[];
  minItems?: number;
  maxItems?: number;
}

export interface BlockDefinition {
  type: string;
  label?: string;
  fields: FieldDefinition[];
}

export interface BlocksField extends BaseField {
  type: 'blocks';
  blocks: BlockDefinition[];
  minBlocks?: number;
  maxBlocks?: number;
}

export type FieldDefinition =
  | TextField
  | TextareaField
  | RichTextField
  | NumberField
  | BooleanField
  | DateField
  | SelectField
  | SlugField
  | MediaField
  | RelationField
  | JsonField
  | ArrayField
  | BlocksField;

type FieldOptions<T extends FieldDefinition> = Omit<T, 'type' | 'name'>;

/**
 * Ergonomic builders for defining collection and global fields.
 */
export const field = {
  text: (name: string, options: FieldOptions<TextField> = {}): TextField => ({
    type: 'text',
    name,
    ...options,
  }),
  textarea: (
    name: string,
    options: FieldOptions<TextareaField> = {},
  ): TextareaField => ({
    type: 'textarea',
    name,
    ...options,
  }),
  richtext: (
    name: string,
    options: FieldOptions<RichTextField> = {},
  ): RichTextField => ({
    type: 'richtext',
    name,
    format: 'tiptap-json',
    ...options,
  }),
  number: (
    name: string,
    options: FieldOptions<NumberField> = {},
  ): NumberField => ({
    type: 'number',
    name,
    ...options,
  }),
  boolean: (
    name: string,
    options: FieldOptions<BooleanField> = {},
  ): BooleanField => ({
    type: 'boolean',
    name,
    ...options,
  }),
  date: (name: string, options: FieldOptions<DateField> = {}): DateField => ({
    type: 'date',
    name,
    ...options,
  }),
  select: (
    name: string,
    options: FieldOptions<SelectField>,
  ): SelectField => ({
    type: 'select',
    name,
    ...options,
  }),
  slug: (name: string, options: FieldOptions<SlugField> = {}): SlugField => ({
    type: 'slug',
    name,
    ...options,
  }),
  media: (
    name: string,
    options: FieldOptions<MediaField> = {},
  ): MediaField => ({
    type: 'media',
    name,
    ...options,
  }),
  relation: (
    name: string,
    options: FieldOptions<RelationField>,
  ): RelationField => ({
    type: 'relation',
    name,
    ...options,
  }),
  json: (name: string, options: FieldOptions<JsonField> = {}): JsonField => ({
    type: 'json',
    name,
    ...options,
  }),
  array: (
    name: string,
    options: FieldOptions<ArrayField>,
  ): ArrayField => ({
    type: 'array',
    name,
    ...options,
  }),
  blocks: (
    name: string,
    options: FieldOptions<BlocksField>,
  ): BlocksField => ({
    type: 'blocks',
    name,
    ...options,
  }),
};
