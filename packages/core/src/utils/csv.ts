import type { FieldDefinition } from '../types/fields.js';
import type { BaseDocument, CollectionConfig } from '../types/schema.js';

const SYSTEM_MANAGED_CSV_COLUMNS = new Set([
  'createdAt',
  'updatedAt',
  'deletedAt',
]);

export function escapeCsvCell(value: unknown): string {
  if (value === undefined || value === null) return '';
  let str: string;
  if (typeof value === 'object') {
    str = JSON.stringify(value);
  } else {
    str = String(value);
  }
  // Neutralize spreadsheet formula injection (Excel / Google Sheets / LibreOffice)
  const firstChar = str.charAt(0);
  if (
    firstChar === '=' ||
    firstChar === '+' ||
    firstChar === '@' ||
    firstChar === '\t' ||
    firstChar === '\r' ||
    (firstChar === '-' && !/^-\d+(?:\.\d+)?$/.test(str))
  ) {
    str = `'${str}`;
  }
  if (
    str.includes(',') ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function serializeDocumentsToCsv(
  collection: CollectionConfig,
  docs: BaseDocument[],
): string {
  const columns: string[] = [
    'id',
    ...(collection.drafts !== false ? ['status'] : []),
    ...collection.fields.filter((f) => !f.hidden).map((f) => f.name),
    ...(collection.timestamps !== false ? ['createdAt', 'updatedAt'] : []),
  ];

  const header = columns.map(escapeCsvCell).join(',');
  const rows = docs.map((doc) =>
    columns.map((col) => escapeCsvCell(doc[col])).join(','),
  );

  return [header, ...rows].join('\n');
}

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, escaped quotes (""),
 * embedded newlines, CRLF/LF line endings, and UTF-8 BOM stripping.
 */
export function parseCsvMatrix(csvText: string): string[][] {
  const input = csvText.startsWith('\uFEFF') ? csvText.slice(1) : csvText;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') {
        i++;
      }
      row.push(cell);
      cell = '';
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else if (ch === '\n') {
      row.push(cell);
      cell = '';
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }

  return rows;
}

function coerceCsvFieldValue(raw: string, fieldDef?: FieldDefinition): unknown {
  if (raw === '') return undefined;
  if (!fieldDef) return raw;

  switch (fieldDef.type) {
    case 'number': {
      const n = Number(raw);
      return Number.isFinite(n) ? n : raw;
    }
    case 'boolean': {
      const lower = raw.trim().toLowerCase();
      if (lower === 'true' || lower === '1' || lower === 'yes') return true;
      if (lower === 'false' || lower === '0' || lower === 'no') return false;
      return raw;
    }
    case 'json':
    case 'array':
    case 'blocks': {
      try {
        return JSON.parse(raw);
      } catch {
        return raw;
      }
    }
    case 'richtext': {
      if ((fieldDef.format ?? 'tiptap-json') === 'tiptap-json') {
        try {
          return JSON.parse(raw);
        } catch {
          return raw;
        }
      }
      return raw;
    }
    case 'select':
    case 'media':
    case 'relation': {
      if (fieldDef.multiple) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        } catch {
          // Fallback to comma-separated tokens
        }
        return raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      return raw;
    }
    default:
      return raw;
  }
}

export function parseCsvToRecords(
  csvText: string,
  collection: CollectionConfig,
): Record<string, unknown>[] {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length === 0) return [];

  const headers = matrix[0]!.map((h) => h.trim());
  const fieldMap = new Map<string, FieldDefinition>(
    collection.fields.map((f) => [f.name, f]),
  );

  const records: Record<string, unknown>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r]!;
    const record: Record<string, unknown> = {};

    for (let c = 0; c < headers.length; c++) {
      const colName = headers[c];
      if (!colName || SYSTEM_MANAGED_CSV_COLUMNS.has(colName)) continue;
      const raw = cells[c] ?? '';
      if (raw === '') continue;

      if (colName === 'id' || colName === 'status') {
        record[colName] = raw.trim();
        continue;
      }

      const coerced = coerceCsvFieldValue(raw, fieldMap.get(colName));
      if (coerced !== undefined) {
        record[colName] = coerced;
      }
    }

    if (Object.keys(record).length > 0) {
      records.push(record);
    }
  }

  return records;
}
