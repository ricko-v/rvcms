export const VISUAL_EDITING_QUERY_PARAM = 'rvcms_visual';

export type RVCMSVisualEditingMessage =
  | { type: 'rvcms:preview-ready' }
  | { type: 'rvcms:select-block'; field: string; index: number }
  | {
      type: 'rvcms:highlight-block';
      field: string;
      index: number;
      scroll?: boolean;
    }
  | { type: 'rvcms:clear-highlight' }
  | { type: 'rvcms:set-mode'; interactive: boolean };

function isNonNegativeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0
  );
}

export function isVisualEditingMessage(
  data: unknown,
): data is RVCMSVisualEditingMessage {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }
  const msg = data as Record<string, unknown>;
  switch (msg.type) {
    case 'rvcms:preview-ready':
    case 'rvcms:clear-highlight':
      return true;
    case 'rvcms:select-block':
      return (
        typeof msg.field === 'string' &&
        msg.field.length > 0 &&
        isNonNegativeInt(msg.index)
      );
    case 'rvcms:highlight-block':
      return (
        typeof msg.field === 'string' &&
        msg.field.length > 0 &&
        isNonNegativeInt(msg.index) &&
        (msg.scroll === undefined || typeof msg.scroll === 'boolean')
      );
    case 'rvcms:set-mode':
      return typeof msg.interactive === 'boolean';
    default:
      return false;
  }
}

export function appendVisualEditingParam(path: string): string {
  const hashIdx = path.indexOf('#');
  const hash = hashIdx >= 0 ? path.slice(hashIdx) : '';
  const beforeHash = hashIdx >= 0 ? path.slice(0, hashIdx) : path;
  const queryIdx = beforeHash.indexOf('?');
  const basePath = queryIdx >= 0 ? beforeHash.slice(0, queryIdx) : beforeHash;
  const rawQuery = queryIdx >= 0 ? beforeHash.slice(queryIdx + 1) : '';

  const params = new URLSearchParams(rawQuery);
  params.set(VISUAL_EDITING_QUERY_PARAM, '1');
  const qs = params.toString();
  return `${basePath}${qs ? `?${qs}` : ''}${hash}`;
}

export interface RVCMSBlockDataAttributes {
  'data-rvcms-block-field': string;
  'data-rvcms-block-index': string;
  'data-rvcms-block-type'?: string;
  'data-rvcms-block-label'?: string;
}

export function rvcmsBlockProps(
  field: string,
  index: number,
  blockType?: string,
  label?: string,
): RVCMSBlockDataAttributes {
  return {
    'data-rvcms-block-field': field,
    'data-rvcms-block-index': String(index),
    ...(blockType ? { 'data-rvcms-block-type': blockType } : {}),
    ...(label ? { 'data-rvcms-block-label': label } : {}),
  };
}
