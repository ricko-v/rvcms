import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, mkdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import {
  NotFoundError,
  ValidationError,
  type StorageAdapter,
  type StorageBody,
  type StorageUploadInput,
  type StorageUploadResult,
} from '@rvcms/core';

export interface LocalStorageAdapterOptions {
  directory: string;
  publicUrlBase?: string;
}

function validateAndResolvePath(rootDir: string, key: string): string {
  if (
    !key ||
    key.startsWith('/') ||
    key.includes('\\') ||
    key.includes('\0')
  ) {
    throw new ValidationError([{ path: 'key', message: 'Invalid storage key' }]);
  }

  const segments = key.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    throw new ValidationError([{ path: 'key', message: 'Invalid storage key' }]);
  }

  const normalizedRoot = resolve(rootDir);
  const fullPath = resolve(normalizedRoot, key);
  if (!fullPath.startsWith(normalizedRoot + sep)) {
    throw new ValidationError([{ path: 'key', message: 'Storage key escapes root directory' }]);
  }

  return fullPath;
}

async function bodyToBuffer(body: StorageBody): Promise<Buffer> {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (body instanceof ArrayBuffer) return Buffer.from(new Uint8Array(body));

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

function encodeKeySegments(key: string): string {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

export class LocalStorageAdapter implements StorageAdapter {
  public readonly name = 'local';
  public readonly provider = 'local' as const;
  public readonly supportsPresignedUpload = false;

  private readonly rootDir: string;
  private readonly publicUrlBase: string;

  constructor(options: LocalStorageAdapterOptions) {
    this.rootDir = resolve(options.directory);
    this.publicUrlBase = (options.publicUrlBase ?? '/api/cms/media/file').replace(
      /\/+$/,
      '',
    );
  }

  async upload(input: StorageUploadInput): Promise<StorageUploadResult> {
    const filePath = validateAndResolvePath(this.rootDir, input.key);
    const buffer = await bodyToBuffer(input.body);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, buffer);

    const etag = createHash('sha256').update(buffer).digest('hex');
    return {
      key: input.key,
      url: await this.getUrl(input.key),
      size: buffer.byteLength,
      etag,
    };
  }

  async delete(key: string): Promise<void> {
    const filePath = validateAndResolvePath(this.rootDir, key);
    try {
      await unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return;
      }
      throw error;
    }
  }

  async exists(key: string): Promise<boolean> {
    const filePath = validateAndResolvePath(this.rootDir, key);
    try {
      await access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async getUrl(key: string): Promise<string> {
    validateAndResolvePath(this.rootDir, key);
    return `${this.publicUrlBase}/${encodeKeySegments(key)}`;
  }

  async getStream(key: string): Promise<ReadableStream<Uint8Array>> {
    const filePath = validateAndResolvePath(this.rootDir, key);
    try {
      await access(filePath);
    } catch {
      throw new NotFoundError(`File "${key}" not found in local storage.`);
    }
    return Readable.toWeb(createReadStream(filePath)) as ReadableStream<Uint8Array>;
  }
}

export function localStorageAdapter(
  options: LocalStorageAdapterOptions,
): LocalStorageAdapter {
  return new LocalStorageAdapter(options);
}
