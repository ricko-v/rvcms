import type { ResolvedSchema } from './config.js';
import type { NormalizedFindQuery, PaginatedResult, WhereClause } from './query.js';
import type { BaseDocument } from './schema.js';

export type DatabaseDialect =
  | 'sqlite'
  | 'postgres'
  | 'mysql'
  | 'mongodb'
  | 'memory'
  | (string & {});

export interface DatabaseAdapter {
  readonly name: string;
  readonly dialect: DatabaseDialect;
  init(schema: ResolvedSchema): Promise<void>;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  syncSchema(schema: ResolvedSchema): Promise<void>;
  find<T extends BaseDocument = BaseDocument>(
    collection: string,
    query: NormalizedFindQuery,
  ): Promise<PaginatedResult<T>>;
  findById<T extends BaseDocument = BaseDocument>(
    collection: string,
    id: string,
  ): Promise<T | null>;
  findOne<T extends BaseDocument = BaseDocument>(
    collection: string,
    where: WhereClause,
  ): Promise<T | null>;
  create<T extends BaseDocument = BaseDocument>(
    collection: string,
    data: Record<string, unknown>,
  ): Promise<T>;
  update<T extends BaseDocument = BaseDocument>(
    collection: string,
    id: string,
    data: Record<string, unknown>,
  ): Promise<T | null>;
  delete(collection: string, id: string): Promise<boolean>;
  count(collection: string, where?: WhereClause): Promise<number>;
  getGlobal<T extends Record<string, unknown> = Record<string, unknown>>(
    slug: string,
  ): Promise<T | null>;
  updateGlobal<T extends Record<string, unknown> = Record<string, unknown>>(
    slug: string,
    data: Record<string, unknown>,
  ): Promise<T>;
  transaction<T>(fn: (tx: DatabaseAdapter) => Promise<T>): Promise<T>;
}

export type StorageProvider = 'local' | 's3' | (string & {});

export type StorageBody = Uint8Array | Buffer | ArrayBuffer | ReadableStream<Uint8Array>;

export interface StorageUploadInput {
  key: string;
  body: StorageBody;
  contentType: string;
  metadata?: Record<string, string>;
}

export interface StorageUploadResult {
  key: string;
  url: string;
  size?: number;
  etag?: string;
}

export interface StorageUrlOptions {
  signed?: boolean;
  expiresIn?: number;
}

export interface PresignedUploadInput {
  key: string;
  contentType: string;
  maxSize?: number;
  expiresIn?: number;
}

export interface PresignedUploadResult {
  key: string;
  uploadUrl: string;
  publicUrl?: string;
  method: 'PUT' | 'POST';
  headers?: Record<string, string>;
  expiresAt: string;
}

export interface StorageAdapter {
  readonly name: string;
  readonly provider: StorageProvider;
  readonly supportsPresignedUpload: boolean;
  upload(input: StorageUploadInput): Promise<StorageUploadResult>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  getUrl(key: string, options?: StorageUrlOptions): Promise<string>;
  getPresignedUploadUrl?(
    input: PresignedUploadInput,
  ): Promise<PresignedUploadResult>;
  getStream?(key: string): Promise<ReadableStream<Uint8Array>>;
}

export type EmailProvider = 'smtp' | 'console' | (string & {});

export interface EmailAttachment {
  filename: string;
  content: string | Uint8Array | Buffer;
  contentType?: string;
}

export interface EmailMessage {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  cc?: string | string[];
  bcc?: string | string[];
  replyTo?: string;
  attachments?: EmailAttachment[];
}

export interface EmailSendResult {
  messageId: string;
  accepted?: string[];
  rejected?: string[];
}

export interface EmailAdapter {
  readonly name: string;
  readonly provider: EmailProvider;
  readonly defaultFrom?: string;
  send(message: EmailMessage): Promise<EmailSendResult>;
  verify?(): Promise<boolean>;
  close?(): Promise<void>;
}
