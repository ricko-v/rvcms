import { randomUUID } from 'node:crypto';
import type { OperationOptions, RVCMS } from '../engine/rvcms.js';
import {
  ForbiddenError,
  NotFoundError,
  RVCMSError,
  UnauthorizedError,
  ValidationError,
} from '../errors.js';
import type {
  PresignedUploadResult,
  StorageBody,
  StorageUrlOptions,
} from '../types/adapters.js';
import type { BaseDocument } from '../types/schema.js';
import { slugify } from '../utils/slugify.js';

const DEFAULT_MAX_FILE_SIZE = 25 * 1024 * 1024; // 25 MB

const DEFAULT_BLOCKED_MIME_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'text/javascript',
  'application/javascript',
  'application/x-javascript',
  'text/ecmascript',
  'application/ecmascript',
  'text/xml',
  'application/xml',
]);

const DEFAULT_BLOCKED_EXTENSIONS = new Set([
  'html',
  'htm',
  'xhtml',
  'shtml',
  'js',
  'mjs',
  'cjs',
  'php',
  'asp',
  'aspx',
  'jsp',
]);

function normalizeMimeType(mimeType: string): string {
  return mimeType.split(';')[0]?.trim().toLowerCase() || 'application/octet-stream';
}

function getFileExtension(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? '';
  const lastDot = base.lastIndexOf('.');
  if (lastDot < 0) return '';
  return base.slice(lastDot + 1).trim().toLowerCase();
}

function assertUploadMimeSafe(
  filename: string,
  contentType: string,
  options: { allowedMimeTypes?: string[]; allowDangerousMimeTypes?: boolean },
): string {
  const normalized = normalizeMimeType(contentType);
  if (!isMimeAllowed(normalized, options.allowedMimeTypes)) {
    throw new ValidationError([
      {
        path: 'contentType',
        message: `File type "${normalized}" is not allowed.`,
      },
    ]);
  }

  const explicitlyAllowed =
    options.allowedMimeTypes?.some((p) => normalizeMimeType(p) === normalized) ??
    false;
  if (!options.allowDangerousMimeTypes && !explicitlyAllowed) {
    if (DEFAULT_BLOCKED_MIME_TYPES.has(normalized)) {
      throw new ValidationError([
        {
          path: 'contentType',
          message: `Active content type "${normalized}" is blocked for security reasons.`,
        },
      ]);
    }
    const ext = getFileExtension(filename);
    if (ext && DEFAULT_BLOCKED_EXTENSIONS.has(ext)) {
      throw new ValidationError([
        {
          path: 'filename',
          message: `File extension ".${ext}" is blocked for security reasons.`,
        },
      ]);
    }
  }

  return normalized;
}

export interface MediaUploadInput {
  filename: string;
  body: StorageBody;
  contentType: string;
  size?: number;
  width?: number;
  height?: number;
  alt?: string;
  caption?: string;
  folder?: string;
  allowedMimeTypes?: string[];
  allowDangerousMimeTypes?: boolean;
  maxFileSize?: number;
}

export interface MediaPresignInput {
  filename: string;
  contentType: string;
  size?: number;
  folder?: string;
  expiresIn?: number;
  allowedMimeTypes?: string[];
  allowDangerousMimeTypes?: boolean;
  maxFileSize?: number;
}

export interface MediaConfirmInput {
  key: string;
  filename: string;
  contentType: string;
  size: number;
  width?: number;
  height?: number;
  alt?: string;
  caption?: string;
}

function sanitizeFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? 'file';
  const lastDot = base.lastIndexOf('.');
  if (lastDot <= 0) {
    return slugify(base) || 'file';
  }
  const stem = slugify(base.slice(0, lastDot)) || 'file';
  const ext = base
    .slice(lastDot + 1)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return ext ? `${stem}.${ext}` : stem;
}

export function generateStorageKey(filename: string, folder?: string): string {
  const now = new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const safeName = sanitizeFilename(filename);
  const safeFolder = folder
    ? folder
        .split('/')
        .map((part) => slugify(part))
        .filter(Boolean)
        .join('/')
    : '';
  const prefix = safeFolder ? `${safeFolder}/` : '';
  return `${prefix}${year}/${month}/${randomUUID()}-${safeName}`;
}

function getBodySize(body: StorageBody): number | undefined {
  if (body instanceof Uint8Array) return body.byteLength;
  if (body instanceof ArrayBuffer) return body.byteLength;
  return undefined;
}

function isMimeAllowed(mimeType: string, allowed?: string[]): boolean {
  if (!allowed || allowed.length === 0) return true;
  return allowed.some((pattern) => {
    if (pattern === '*/*') return true;
    if (pattern.endsWith('/*')) {
      return mimeType.startsWith(pattern.slice(0, -1));
    }
    return mimeType === pattern;
  });
}

function ensureSafeKey(key: string): void {
  if (!key || key.includes('..') || key.startsWith('/') || key.includes('\0')) {
    throw new ValidationError([
      { path: 'key', message: 'Invalid storage key' },
    ]);
  }
}

export class MediaService {
  private readonly cms: RVCMS;

  constructor(cms: RVCMS) {
    this.cms = cms;
  }

  private assertCanMutate(options?: OperationOptions): void {
    const req = options?.req ?? { user: null };
    if (req.overrideAccess) return;
    if (!req.user) {
      throw new UnauthorizedError('Authentication required to manage media');
    }
    if (req.user.role !== 'admin' && req.user.role !== 'editor') {
      throw new ForbiddenError('Only admins and editors can manage media');
    }
  }

  async getStorageUsage(): Promise<{ totalBytes: number; assetCount: number }> {
    let totalBytes = 0;
    let assetCount = 0;
    let page = 1;
    const limit = 500;
    while (true) {
      const res = await this.cms.db.find('media', {
        page,
        limit,
        sort: [],
      });
      assetCount = res.totalDocs;
      for (const doc of res.docs) {
        const size = Number(doc.size ?? 0);
        if (Number.isFinite(size) && size > 0) {
          totalBytes += size;
        }
      }
      if (!res.hasNextPage || res.docs.length === 0) break;
      page += 1;
    }
    return { totalBytes, assetCount };
  }

  private async assertStorageQuota(
    params: { filename: string; contentType: string; incomingBytes: number },
    options?: OperationOptions,
  ): Promise<void> {
    const mediaCfg = this.cms.config.media;
    if (!mediaCfg || (!mediaCfg.maxTotalBytes && !mediaCfg.checkQuota)) {
      return;
    }
    const { totalBytes, assetCount } = await this.getStorageUsage();
    const projectedBytes = totalBytes + Math.max(0, params.incomingBytes);

    if (
      typeof mediaCfg.maxTotalBytes === 'number' &&
      Number.isFinite(mediaCfg.maxTotalBytes) &&
      mediaCfg.maxTotalBytes > 0 &&
      projectedBytes > mediaCfg.maxTotalBytes
    ) {
      throw new RVCMSError(
        `Storage quota exceeded (${projectedBytes} / ${mediaCfg.maxTotalBytes} bytes).`,
        'STORAGE_QUOTA_EXCEEDED',
        413,
      );
    }

    if (mediaCfg.checkQuota) {
      const res = await mediaCfg.checkQuota({
        incomingBytes: params.incomingBytes,
        currentBytes: totalBytes,
        currentAssetCount: assetCount,
        filename: params.filename,
        contentType: params.contentType,
        req: options?.req ?? { user: null },
      });
      if (res && res.allowed === false) {
        throw new RVCMSError(
          res.reason || 'Storage quota exceeded.',
          'STORAGE_QUOTA_EXCEEDED',
          413,
        );
      }
    }
  }

  async upload(
    input: MediaUploadInput,
    options?: OperationOptions,
  ): Promise<BaseDocument> {
    this.assertCanMutate(options);
    const storage = this.cms.storage;

    const contentType = assertUploadMimeSafe(input.filename, input.contentType, {
      allowedMimeTypes: input.allowedMimeTypes,
      allowDangerousMimeTypes: input.allowDangerousMimeTypes,
    });

    const computedSize = input.size ?? getBodySize(input.body) ?? 0;
    const maxSize =
      input.maxFileSize ??
      this.cms.config.media?.maxFileSize ??
      DEFAULT_MAX_FILE_SIZE;
    if (computedSize > maxSize) {
      throw new ValidationError([
        {
          path: 'size',
          message: `File size (${computedSize} bytes) exceeds limit (${maxSize} bytes).`,
        },
      ]);
    }

    await this.assertStorageQuota(
      {
        filename: input.filename,
        contentType,
        incomingBytes: computedSize,
      },
      options,
    );

    const key = generateStorageKey(input.filename, input.folder);
    const stored = await storage.upload({
      key,
      body: input.body,
      contentType,
      metadata: {
        filename: input.filename,
      },
    });

    try {
      return await this.cms.create(
        'media',
        {
          filename: input.filename,
          key: stored.key,
          url: stored.url,
          mimeType: contentType,
          size: stored.size ?? computedSize,
          width: input.width,
          height: input.height,
          alt: input.alt,
          caption: input.caption,
          storageProvider:
            storage.provider === 's3' ? 's3' : 'local',
        },
        options,
      );
    } catch (error) {
      // Best-effort cleanup so orphaned objects don't remain in storage
      try {
        await storage.delete(stored.key);
      } catch {
        // Ignore cleanup failures
      }
      throw error;
    }
  }

  async requestPresignedUpload(
    input: MediaPresignInput,
    options?: OperationOptions,
  ): Promise<PresignedUploadResult> {
    this.assertCanMutate(options);
    const storage = this.cms.storage;

    if (!storage.supportsPresignedUpload || !storage.getPresignedUploadUrl) {
      throw new RVCMSError(
        `Storage adapter "${storage.name}" does not support presigned uploads.`,
        'PRESIGN_NOT_SUPPORTED',
        400,
      );
    }

    const contentType = assertUploadMimeSafe(input.filename, input.contentType, {
      allowedMimeTypes: input.allowedMimeTypes,
      allowDangerousMimeTypes: input.allowDangerousMimeTypes,
    });

    const maxSize =
      input.maxFileSize ??
      this.cms.config.media?.maxFileSize ??
      DEFAULT_MAX_FILE_SIZE;
    if (input.size !== undefined && input.size > maxSize) {
      throw new ValidationError([
        {
          path: 'size',
          message: `File size (${input.size} bytes) exceeds limit (${maxSize} bytes).`,
        },
      ]);
    }

    await this.assertStorageQuota(
      {
        filename: input.filename,
        contentType,
        incomingBytes: input.size ?? 0,
      },
      options,
    );

    const key = generateStorageKey(input.filename, input.folder);
    return storage.getPresignedUploadUrl({
      key,
      contentType,
      maxSize,
      expiresIn: input.expiresIn,
    });
  }

  async confirmPresignedUpload(
    input: MediaConfirmInput,
    options?: OperationOptions,
  ): Promise<BaseDocument> {
    this.assertCanMutate(options);
    ensureSafeKey(input.key);

    const storage = this.cms.storage;
    await this.assertStorageQuota(
      {
        filename: input.filename,
        contentType: input.contentType,
        incomingBytes: input.size,
      },
      options,
    );
    const exists = await storage.exists(input.key);
    if (!exists) {
      throw new NotFoundError(
        `Uploaded object "${input.key}" was not found in storage.`,
      );
    }

    const url = await storage.getUrl(input.key);
    return this.cms.create(
      'media',
      {
        filename: input.filename,
        key: input.key,
        url,
        mimeType: input.contentType,
        size: input.size,
        width: input.width,
        height: input.height,
        alt: input.alt,
        caption: input.caption,
        storageProvider: storage.provider === 's3' ? 's3' : 'local',
      },
      options,
    );
  }

  async deleteMedia(id: string, options?: OperationOptions): Promise<boolean> {
    const doc = await this.cms.findById('media', id, options);
    if (!doc) {
      throw new NotFoundError(`Media "${id}" not found.`);
    }

    const deleted = await this.cms.delete('media', id, options);
    if (deleted && typeof doc.key === 'string') {
      await this.cms.storage.delete(doc.key);
    }
    return deleted;
  }

  async getMediaUrl(
    id: string,
    urlOptions?: StorageUrlOptions,
    options?: OperationOptions,
  ): Promise<string> {
    const doc = await this.cms.findById('media', id, options);
    if (!doc || typeof doc.key !== 'string') {
      throw new NotFoundError(`Media "${id}" not found.`);
    }
    return this.cms.storage.getUrl(doc.key, urlOptions);
  }
}
