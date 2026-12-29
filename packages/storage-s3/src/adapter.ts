import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type ObjectCannedACL,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  NotFoundError,
  ValidationError,
  type PresignedUploadInput,
  type PresignedUploadResult,
  type StorageAdapter,
  type StorageBody,
  type StorageUploadInput,
  type StorageUploadResult,
  type StorageUrlOptions,
} from '@rvcms/core';

export interface S3Credentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

export interface S3StorageAdapterOptions {
  bucket: string;
  region?: string;
  endpoint?: string;
  credentials?: S3Credentials;
  forcePathStyle?: boolean;
  keyPrefix?: string;
  publicUrlBase?: string;
  defaultSignedUrlExpiresIn?: number;
  acl?: 'private' | 'public-read';
  client?: S3Client;
}

export interface R2StorageAdapterOptions {
  accountId: string;
  bucket: string;
  credentials: S3Credentials;
  keyPrefix?: string;
  publicUrlBase?: string;
  defaultSignedUrlExpiresIn?: number;
}

export interface MinioStorageAdapterOptions {
  endpoint: string;
  bucket: string;
  credentials: S3Credentials;
  region?: string;
  keyPrefix?: string;
  publicUrlBase?: string;
  defaultSignedUrlExpiresIn?: number;
}

function validateKey(key: string): void {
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
}

function normalizePrefix(prefix?: string): string {
  if (!prefix) return '';
  return prefix.replace(/^\/+|\/+$/g, '');
}

function encodeKeySegments(key: string): string {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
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

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    err.$metadata?.httpStatusCode === 404 ||
    err.name === 'NotFound' ||
    err.name === 'NoSuchKey' ||
    err.Code === 'NoSuchKey'
  );
}

export class S3StorageAdapter implements StorageAdapter {
  public readonly name = 's3';
  public readonly provider = 's3' as const;
  public readonly supportsPresignedUpload = true;

  public readonly bucket: string;
  public readonly region: string;
  public readonly endpoint?: string;
  public readonly forcePathStyle: boolean;

  private readonly client: S3Client;
  private readonly ownsClient: boolean;
  private readonly keyPrefix: string;
  private readonly publicUrlBase?: string;
  private readonly defaultSignedUrlExpiresIn: number;
  private readonly acl?: ObjectCannedACL;

  constructor(options: S3StorageAdapterOptions) {
    this.bucket = options.bucket;
    this.region = options.region ?? 'auto';
    this.endpoint = options.endpoint?.replace(/\/+$/, '');
    this.forcePathStyle =
      options.forcePathStyle ?? Boolean(this.endpoint);
    this.keyPrefix = normalizePrefix(options.keyPrefix);
    this.publicUrlBase = options.publicUrlBase?.replace(/\/+$/, '');
    this.defaultSignedUrlExpiresIn =
      options.defaultSignedUrlExpiresIn ?? 3600;
    this.acl = options.acl;
    this.ownsClient = !options.client;

    this.client =
      options.client ??
      new S3Client({
        region: this.region,
        endpoint: this.endpoint,
        credentials: options.credentials,
        forcePathStyle: this.forcePathStyle,
        // Prevent automatic CRC32 checksum headers from breaking browser presigned PUTs on R2/MinIO
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
      });
  }

  private toS3Key(key: string): string {
    validateKey(key);
    return this.keyPrefix ? `${this.keyPrefix}/${key}` : key;
  }

  private buildPublicUrl(s3Key: string): string {
    const encoded = encodeKeySegments(s3Key);
    if (this.publicUrlBase) {
      return `${this.publicUrlBase}/${encoded}`;
    }
    if (this.endpoint) {
      if (this.forcePathStyle) {
        return `${this.endpoint}/${this.bucket}/${encoded}`;
      }
      const url = new URL(this.endpoint);
      url.hostname = `${this.bucket}.${url.hostname}`;
      url.pathname = `/${encoded}`;
      return url.toString();
    }
    return `https://${this.bucket}.s3.${this.region}.amazonaws.com/${encoded}`;
  }

  async upload(input: StorageUploadInput): Promise<StorageUploadResult> {
    const s3Key = this.toS3Key(input.key);
    const buffer = await bodyToBuffer(input.body);

    const res = await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: s3Key,
        Body: buffer,
        ContentType: input.contentType,
        Metadata: input.metadata,
        ...(this.acl ? { ACL: this.acl } : {}),
      }),
    );

    return {
      key: input.key,
      url: this.buildPublicUrl(s3Key),
      size: buffer.byteLength,
      etag: res.ETag?.replaceAll('"', ''),
    };
  }

  async delete(key: string): Promise<void> {
    const s3Key = this.toS3Key(key);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: s3Key,
      }),
    );
  }

  async exists(key: string): Promise<boolean> {
    const s3Key = this.toS3Key(key);
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: s3Key,
        }),
      );
      return true;
    } catch (error) {
      if (isNotFoundError(error)) {
        return false;
      }
      throw error;
    }
  }

  async getUrl(key: string, options?: StorageUrlOptions): Promise<string> {
    const s3Key = this.toS3Key(key);
    if (options?.signed) {
      const expiresIn = options.expiresIn ?? this.defaultSignedUrlExpiresIn;
      return getSignedUrl(
        this.client,
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: s3Key,
        }),
        { expiresIn },
      );
    }
    return this.buildPublicUrl(s3Key);
  }

  async getPresignedUploadUrl(
    input: PresignedUploadInput,
  ): Promise<PresignedUploadResult> {
    const s3Key = this.toS3Key(input.key);
    const expiresIn = input.expiresIn ?? this.defaultSignedUrlExpiresIn;
    const uploadUrl = await getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: s3Key,
        ContentType: input.contentType,
        ...(this.acl ? { ACL: this.acl } : {}),
      }),
      { expiresIn },
    );

    return {
      key: input.key,
      uploadUrl,
      publicUrl: this.buildPublicUrl(s3Key),
      method: 'PUT',
      headers: {
        'Content-Type': input.contentType,
      },
      expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    };
  }

  async getStream(key: string): Promise<ReadableStream<Uint8Array>> {
    const s3Key = this.toS3Key(key);
    try {
      const res = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: s3Key,
        }),
      );
      if (!res.Body) {
        throw new NotFoundError(`Object "${key}" body is empty.`);
      }
      if (typeof res.Body.transformToWebStream === 'function') {
        return res.Body.transformToWebStream() as ReadableStream<Uint8Array>;
      }
      const bytes = await res.Body.transformToByteArray();
      return new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      });
    } catch (error) {
      if (isNotFoundError(error)) {
        throw new NotFoundError(`Object "${key}" not found in S3 storage.`);
      }
      throw error;
    }
  }

  destroy(): void {
    if (this.ownsClient) {
      this.client.destroy();
    }
  }
}

export function s3StorageAdapter(
  options: S3StorageAdapterOptions,
): S3StorageAdapter {
  return new S3StorageAdapter(options);
}

/**
 * Preset factory for Cloudflare R2 (S3-compatible).
 */
export function r2StorageAdapter(
  options: R2StorageAdapterOptions,
): S3StorageAdapter {
  return new S3StorageAdapter({
    bucket: options.bucket,
    region: 'auto',
    endpoint: `https://${options.accountId}.r2.cloudflarestorage.com`,
    credentials: options.credentials,
    forcePathStyle: true,
    keyPrefix: options.keyPrefix,
    publicUrlBase: options.publicUrlBase,
    defaultSignedUrlExpiresIn: options.defaultSignedUrlExpiresIn,
  });
}

/**
 * Preset factory for MinIO (self-hosted S3-compatible).
 */
export function minioStorageAdapter(
  options: MinioStorageAdapterOptions,
): S3StorageAdapter {
  return new S3StorageAdapter({
    bucket: options.bucket,
    region: options.region ?? 'us-east-1',
    endpoint: options.endpoint,
    credentials: options.credentials,
    forcePathStyle: true,
    keyPrefix: options.keyPrefix,
    publicUrlBase: options.publicUrlBase,
    defaultSignedUrlExpiresIn: options.defaultSignedUrlExpiresIn,
  });
}
