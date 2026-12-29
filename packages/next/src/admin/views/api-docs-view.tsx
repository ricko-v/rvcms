'use client';

import {
  ApiOutlined,
  CopyOutlined,
  DownOutlined,
  KeyOutlined,
  ReloadOutlined,
  RightOutlined,
  SearchOutlined,
  SendOutlined,
} from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Input,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RVCMSApiClient } from '../lib/api-client.js';

export interface ApiDocsViewProps {
  api: RVCMSApiClient;
}

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface OpenApiParameter {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie';
  required?: boolean;
  description?: string;
  schema?: {
    type?: string | string[];
    enum?: unknown[];
    default?: unknown;
  };
}

interface OpenApiSchemaObject {
  $ref?: string;
  type?: string | string[];
  properties?: Record<string, OpenApiSchemaObject>;
  items?: OpenApiSchemaObject;
  enum?: unknown[];
  const?: unknown;
  default?: unknown;
  oneOf?: OpenApiSchemaObject[];
  format?: string;
}

interface OpenApiOperation {
  tags?: string[];
  summary?: string;
  description?: string;
  parameters?: OpenApiParameter[];
  requestBody?: {
    required?: boolean;
    content?: Record<string, { schema?: OpenApiSchemaObject }>;
  };
  responses?: Record<string, { description?: string }>;
}

interface OpenApiSpec {
  openapi?: string;
  info?: { title?: string; version?: string; description?: string };
  servers?: Array<{ url: string }>;
  paths?: Record<string, Record<string, unknown>>;
  components?: {
    schemas?: Record<string, OpenApiSchemaObject>;
  };
}

interface OperationEntry {
  key: string;
  method: HttpMethod;
  path: string;
  tag: string;
  summary: string;
  description?: string;
  parameters: OpenApiParameter[];
  requestSchema?: OpenApiSchemaObject;
  responses: Record<string, { description?: string }>;
}

interface LiveResponse {
  status: number;
  statusText: string;
  elapsedMs: number;
  contentType: string;
  body: string;
  url: string;
}

const HTTP_METHODS: readonly HttpMethod[] = [
  'GET',
  'POST',
  'PATCH',
  'PUT',
  'DELETE',
];

const METHOD_COLORS: Record<HttpMethod, string> = {
  GET: 'blue',
  POST: 'green',
  PATCH: 'orange',
  PUT: 'purple',
  DELETE: 'red',
};

function resolveRef(
  schema: OpenApiSchemaObject | undefined,
  components: Record<string, OpenApiSchemaObject>,
  seen = new Set<string>(),
): OpenApiSchemaObject | undefined {
  if (!schema) return undefined;
  if (!schema.$ref) return schema;
  const prefix = '#/components/schemas/';
  if (!schema.$ref.startsWith(prefix)) return schema;
  const name = schema.$ref.slice(prefix.length);
  if (seen.has(name)) return undefined;
  seen.add(name);
  return resolveRef(components[name], components, seen);
}

function buildExampleFromSchema(
  rawSchema: OpenApiSchemaObject | undefined,
  components: Record<string, OpenApiSchemaObject>,
  depth = 0,
): unknown {
  if (depth > 3) return {};
  const schema = resolveRef(rawSchema, components);
  if (!schema) return {};
  if (schema.default !== undefined) return schema.default;
  if (schema.const !== undefined) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum[0];
  }
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    return buildExampleFromSchema(schema.oneOf[0], components, depth + 1);
  }

  const primaryType = Array.isArray(schema.type)
    ? schema.type[0]
    : schema.type;

  if (primaryType === 'object' || schema.properties) {
    const out: Record<string, unknown> = {};
    for (const [k, prop] of Object.entries(schema.properties ?? {})) {
      out[k] = buildExampleFromSchema(prop, components, depth + 1);
    }
    return out;
  }
  if (primaryType === 'array') {
    return [];
  }
  if (primaryType === 'boolean') return false;
  if (primaryType === 'integer' || primaryType === 'number') return 0;
  if (schema.format === 'date-time') return new Date().toISOString();
  if (schema.format === 'email') return 'user@example.com';
  return '';
}

function OperationCard({
  op,
  apiBasePath,
  bearerKey,
  components,
}: {
  op: OperationEntry;
  apiBasePath: string;
  bearerKey: string;
  components: Record<string, OpenApiSchemaObject>;
}) {
  const { message } = App.useApp();
  const [expanded, setExpanded] = useState(false);
  const [paramValues, setParamValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const p of op.parameters) {
      if (p.schema?.default !== undefined) {
        initial[p.name] = String(p.schema.default);
      }
    }
    return initial;
  });
  const [bodyText, setBodyText] = useState<string>(() => {
    if (!op.requestSchema) return '';
    return JSON.stringify(
      buildExampleFromSchema(op.requestSchema, components),
      null,
      2,
    );
  });
  const [sending, setSending] = useState(false);
  const [response, setResponse] = useState<LiveResponse | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const hasBody =
    op.method === 'POST' || op.method === 'PATCH' || op.method === 'PUT';
  const pathParams = op.parameters.filter((p) => p.in === 'path');
  const queryParams = op.parameters.filter((p) => p.in === 'query');

  const buildRequestUrl = (): { url: string; missingPath: string[] } => {
    const missingPath: string[] = [];
    const resolvedPath = op.path.replace(/\{([^}]+)\}/g, (_match, name) => {
      const val = paramValues[name]?.trim() ?? '';
      if (!val) {
        missingPath.push(name);
        return `{${name}}`;
      }
      return encodeURIComponent(val);
    });

    const base = apiBasePath.replace(/\/+$/, '');
    const qs = new URLSearchParams();
    for (const qp of queryParams) {
      const val = paramValues[qp.name]?.trim() ?? '';
      if (val) {
        qs.set(qp.name, val);
      }
    }
    const queryStr = qs.toString();
    return {
      url: `${base}${resolvedPath}${queryStr ? `?${queryStr}` : ''}`,
      missingPath,
    };
  };

  const buildCurlCommand = (): string => {
    const { url } = buildRequestUrl();
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const fullUrl = url.startsWith('http') ? url : `${origin}${url}`;
    const parts = [`curl -X ${op.method} "${fullUrl}"`];
    if (bearerKey.trim()) {
      parts.push(`-H "Authorization: Bearer ${bearerKey.trim()}"`);
    }
    if (hasBody && bodyText.trim()) {
      parts.push(`-H "Content-Type: application/json"`);
      const escaped = bodyText.trim().replace(/'/g, "'\\''");
      parts.push(`-d '${escaped}'`);
    }
    return parts.join(' \\\n  ');
  };

  const handleSend = async () => {
    const { url, missingPath } = buildRequestUrl();
    if (missingPath.length > 0) {
      message.warning(`Fill path param(s): ${missingPath.join(', ')}`);
      return;
    }

    const headers: Record<string, string> = {};
    if (bearerKey.trim()) {
      headers.Authorization = `Bearer ${bearerKey.trim()}`;
    }

    let body: string | undefined;
    if (hasBody && bodyText.trim()) {
      try {
        JSON.parse(bodyText);
      } catch {
        setSendError('Request body must be valid JSON.');
        return;
      }
      headers['Content-Type'] = 'application/json';
      body = bodyText;
    }

    setSending(true);
    setSendError(null);
    const started = performance.now();
    try {
      const res = await fetch(url, {
        method: op.method,
        headers,
        body,
        credentials: bearerKey.trim() ? 'omit' : 'include',
      });
      const elapsedMs = Math.round(performance.now() - started);
      const contentType = res.headers.get('content-type') ?? '';
      const rawText = await res.text();
      let formatted = rawText;
      if (contentType.includes('application/json') && rawText) {
        try {
          formatted = JSON.stringify(JSON.parse(rawText), null, 2);
        } catch {
          formatted = rawText;
        }
      }
      setResponse({
        status: res.status,
        statusText: res.statusText,
        elapsedMs,
        contentType,
        body: formatted,
        url,
      });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSending(false);
    }
  };

  const statusColor = (status: number) =>
    status >= 200 && status < 300
      ? 'success'
      : status >= 400 && status < 500
        ? 'warning'
        : 'error';

  return (
    <Card
      size="small"
      className="border-border overflow-hidden"
      styles={{ body: { padding: 0 } }}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-canvas/60"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-xs opacity-50">
            {expanded ? <DownOutlined /> : <RightOutlined />}
          </span>
          <Tag
            color={METHOD_COLORS[op.method]}
            className="m-0 w-16 shrink-0 text-center font-mono text-[11px] font-semibold"
          >
            {op.method}
          </Tag>
          <span className="truncate font-mono text-xs font-medium text-foreground">
            {op.path}
          </span>
          <span className="hidden truncate text-xs text-foreground/60 sm:inline">
            {op.summary}
          </span>
        </div>
        <Tag className="m-0 shrink-0 text-[10px]">{op.tag}</Tag>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-border bg-canvas/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-sm font-medium">{op.summary}</div>
              {op.description && (
                <div className="text-xs opacity-70">{op.description}</div>
              )}
            </div>
            <Space size={6}>
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={() => {
                  void navigator.clipboard.writeText(buildCurlCommand());
                  message.success('Copied curl command');
                }}
              >
                Copy curl
              </Button>
              <Button
                size="small"
                type="primary"
                icon={<SendOutlined />}
                loading={sending}
                onClick={() => void handleSend()}
              >
                Send Request
              </Button>
            </Space>
          </div>

          {pathParams.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
                Path Parameters
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {pathParams.map((p) => (
                  <div key={p.name} className="space-y-1">
                    <label className="font-mono text-xs font-medium">
                      {p.name}
                      <span className="ml-1 text-red-500">*</span>
                    </label>
                    <Input
                      size="small"
                      placeholder={p.description ?? `Enter ${p.name}`}
                      value={paramValues[p.name] ?? ''}
                      onChange={(e) =>
                        setParamValues((prev) => ({
                          ...prev,
                          [p.name]: e.target.value,
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {queryParams.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
                Query Parameters
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {queryParams.map((p) => (
                  <div key={p.name} className="space-y-1">
                    <label className="font-mono text-xs font-medium">
                      {p.name}
                      {p.required && (
                        <span className="ml-1 text-red-500">*</span>
                      )}
                    </label>
                    <Input
                      size="small"
                      placeholder={
                        p.description ??
                        (Array.isArray(p.schema?.enum)
                          ? p.schema.enum.join(' | ')
                          : String(p.schema?.type ?? 'string'))
                      }
                      value={paramValues[p.name] ?? ''}
                      onChange={(e) =>
                        setParamValues((prev) => ({
                          ...prev,
                          [p.name]: e.target.value,
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {hasBody && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
                  Request Body (JSON)
                </span>
                {op.requestSchema && (
                  <Button
                    size="small"
                    type="link"
                    className="h-auto p-0 text-xs"
                    onClick={() =>
                      setBodyText(
                        JSON.stringify(
                          buildExampleFromSchema(op.requestSchema, components),
                          null,
                          2,
                        ),
                      )
                    }
                  >
                    Reset skeleton
                  </Button>
                )}
              </div>
              <Input.TextArea
                rows={6}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="font-mono text-xs"
                placeholder="{}"
              />
            </div>
          )}

          {sendError && (
            <Alert type="error" showIcon title={sendError} />
          )}

          {response && (
            <div className="space-y-2 rounded-lg border border-border bg-surface p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Space size={8} wrap>
                  <Tag color={statusColor(response.status)} className="m-0 font-mono">
                    {response.status} {response.statusText}
                  </Tag>
                  <span className="font-mono text-[11px] opacity-60">
                    {response.elapsedMs} ms
                  </span>
                  <span className="truncate font-mono text-[11px] opacity-50">
                    {response.url}
                  </span>
                </Space>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() => {
                    void navigator.clipboard.writeText(response.body);
                    message.success('Copied response');
                  }}
                >
                  Copy
                </Button>
              </div>
              <pre className="max-h-96 overflow-auto rounded-md border border-border bg-canvas p-3 font-mono text-[11px] leading-relaxed">
                {response.body || '(empty response)'}
              </pre>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export function ApiDocsView({ api }: ApiDocsViewProps) {
  const { message } = App.useApp();
  const [spec, setSpec] = useState<OpenApiSpec | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bearerKey, setBearerKey] = useState('');
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('All');

  const loadSpec = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${api.basePath}/openapi.json`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`Failed to fetch OpenAPI spec (${res.status})`);
      }
      const data = (await res.json()) as OpenApiSpec;
      setSpec(data);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to load OpenAPI spec';
      setError(msg);
      message.error(msg);
    } finally {
      setLoading(false);
    }
  }, [api.basePath, message]);

  useEffect(() => {
    void loadSpec();
  }, [loadSpec]);

  const components = useMemo(
    () => spec?.components?.schemas ?? {},
    [spec],
  );

  const operations = useMemo<OperationEntry[]>(() => {
    const entries: OperationEntry[] = [];
    for (const [path, rawPathItem] of Object.entries(spec?.paths ?? {})) {
      if (!rawPathItem || typeof rawPathItem !== 'object') continue;
      const sharedParams = Array.isArray(rawPathItem.parameters)
        ? (rawPathItem.parameters as OpenApiParameter[])
        : [];
      for (const method of HTTP_METHODS) {
        const op = rawPathItem[method.toLowerCase()] as
          | OpenApiOperation
          | undefined;
        if (!op || typeof op !== 'object') continue;
        const opParams = Array.isArray(op.parameters) ? op.parameters : [];
        const mergedMap = new Map<string, OpenApiParameter>();
        for (const p of [...sharedParams, ...opParams]) {
          mergedMap.set(`${p.in}:${p.name}`, p);
        }
        entries.push({
          key: `${method} ${path}`,
          method,
          path,
          tag: op.tags?.[0] ?? 'General',
          summary: op.summary ?? `${method} ${path}`,
          description: op.description,
          parameters: [...mergedMap.values()],
          requestSchema: op.requestBody?.content?.['application/json']?.schema,
          responses: op.responses ?? {},
        });
      }
    }
    return entries;
  }, [spec]);

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const op of operations) set.add(op.tag);
    return ['All', ...Array.from(set).sort()];
  }, [operations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return operations.filter((op) => {
      if (selectedTag !== 'All' && op.tag !== selectedTag) return false;
      if (!q) return true;
      return (
        op.path.toLowerCase().includes(q) ||
        op.summary.toLowerCase().includes(q) ||
        op.method.toLowerCase().includes(q) ||
        op.tag.toLowerCase().includes(q)
      );
    });
  }, [operations, search, selectedTag]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Typography.Title level={3} className="!mb-0 !tracking-tight">
              {spec?.info?.title ?? 'API Explorer'}
            </Typography.Title>
            {spec?.info?.version && (
              <Tag color="blue" className="m-0 font-mono">
                v{spec.info.version}
              </Tag>
            )}
            {spec?.openapi && (
              <Tag className="m-0 font-mono text-[11px]">
                OpenAPI {spec.openapi}
              </Tag>
            )}
          </div>
          <Typography.Text type="secondary">
            Explore endpoints, copy ready-to-run curl snippets, and test live requests against {api.basePath}.
          </Typography.Text>
        </div>

        <Space wrap>
          <Input.Password
            placeholder="Bearer API Key (optional)"
            prefix={<KeyOutlined className="opacity-50" />}
            value={bearerKey}
            onChange={(e) => setBearerKey(e.target.value)}
            className="w-60 font-mono text-xs"
            allowClear
          />
          <Button
            icon={<ApiOutlined />}
            href={`${api.basePath}/openapi.json`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Raw JSON
          </Button>
          <Button
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => void loadSpec()}
          >
            Reload
          </Button>
        </Space>
      </div>

      <Alert
        type="info"
        showIcon
        title={
          bearerKey.trim()
            ? 'Requests will authenticate using the Bearer API Key above (session cookie omitted).'
            : 'Requests will use your current admin session cookie. Paste an API key above to test scoped headless access.'
        }
      />

      <div className="space-y-3">
        <Input
          allowClear
          prefix={<SearchOutlined className="opacity-50" />}
          placeholder="Filter by path, method, tag, or summary..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => {
            const active = selectedTag === tag;
            return (
              <Button
                key={tag}
                size="small"
                type={active ? 'primary' : 'default'}
                onClick={() => setSelectedTag(tag)}
              >
                {tag}
              </Button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Spin size="large" />
        </div>
      ) : error ? (
        <Alert type="error" showIcon title={error} />
      ) : filtered.length === 0 ? (
        <Card className="border-border">
          <Empty description="No API operations match your filter" />
        </Card>
      ) : (
        <div className="space-y-2.5">
          <Typography.Text type="secondary" className="text-xs">
            Showing {filtered.length} of {operations.length} operations
          </Typography.Text>
          {filtered.map((op) => (
            <OperationCard
              key={op.key}
              op={op}
              apiBasePath={api.basePath}
              bearerKey={bearerKey}
              components={components}
            />
          ))}
        </div>
      )}
    </div>
  );
}
