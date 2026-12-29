import { randomUUID } from 'node:crypto';
import { matchesWhere } from '../query/normalize.js';
import type { DatabaseAdapter } from '../types/adapters.js';
import type { ResolvedSchema } from '../types/config.js';
import type {
  NormalizedFindQuery,
  PaginatedResult,
  SortField,
  WhereClause,
} from '../types/query.js';
import type { BaseDocument } from '../types/schema.js';

function clone<T>(value: T): T {
  return structuredClone(value);
}

function compareSortValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return 1;
  if (b === undefined || b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  const strA = String(a);
  const strB = String(b);
  return strA < strB ? -1 : strA > strB ? 1 : 0;
}

function sortDocs(docs: BaseDocument[], sort: SortField[]): BaseDocument[] {
  if (sort.length === 0) return docs;
  return [...docs].sort((a, b) => {
    for (const s of sort) {
      const cmp = compareSortValues(a[s.field], b[s.field]);
      if (cmp !== 0) {
        return s.direction === 'desc' ? -cmp : cmp;
      }
    }
    return 0;
  });
}

function matchesSearch(doc: BaseDocument, search: string): boolean {
  const needle = search.toLowerCase();
  for (const value of Object.values(doc)) {
    if (typeof value === 'string' && value.toLowerCase().includes(needle)) {
      return true;
    }
  }
  return false;
}

/**
 * In-memory reference implementation of DatabaseAdapter for unit tests and local prototyping.
 */
export class MemoryDatabaseAdapter implements DatabaseAdapter {
  public readonly name = 'memory';
  public readonly dialect = 'memory' as const;

  private collections = new Map<string, Map<string, BaseDocument>>();
  private globals = new Map<string, Record<string, unknown>>();

  async init(schema: ResolvedSchema): Promise<void> {
    await this.syncSchema(schema);
  }

  async connect(): Promise<void> {
    // No-op for in-memory adapter
  }

  async disconnect(): Promise<void> {
    // No-op for in-memory adapter
  }

  async syncSchema(schema: ResolvedSchema): Promise<void> {
    for (const col of schema.collections) {
      if (!this.collections.has(col.slug)) {
        this.collections.set(col.slug, new Map());
      }
    }
  }

  private getCollectionStore(collection: string): Map<string, BaseDocument> {
    let store = this.collections.get(collection);
    if (!store) {
      store = new Map();
      this.collections.set(collection, store);
    }
    return store;
  }

  async find<T extends BaseDocument = BaseDocument>(
    collection: string,
    query: NormalizedFindQuery,
  ): Promise<PaginatedResult<T>> {
    const store = this.getCollectionStore(collection);
    let docs = Array.from(store.values());

    if (query.where) {
      docs = docs.filter((doc) => matchesWhere(doc, query.where));
    }
    if (query.search) {
      const search = query.search;
      docs = docs.filter((doc) => matchesSearch(doc, search));
    }

    docs = sortDocs(docs, query.sort);

    const totalDocs = docs.length;
    const totalPages = Math.max(1, Math.ceil(totalDocs / query.limit));
    const offset = (query.page - 1) * query.limit;
    const paged = docs.slice(offset, offset + query.limit).map((d) => clone(d) as T);

    return {
      docs: paged,
      totalDocs,
      limit: query.limit,
      page: query.page,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPrevPage: query.page > 1,
    };
  }

  async findById<T extends BaseDocument = BaseDocument>(
    collection: string,
    id: string,
  ): Promise<T | null> {
    const doc = this.getCollectionStore(collection).get(id);
    return doc ? (clone(doc) as T) : null;
  }

  async findOne<T extends BaseDocument = BaseDocument>(
    collection: string,
    where: WhereClause,
  ): Promise<T | null> {
    const store = this.getCollectionStore(collection);
    for (const doc of store.values()) {
      if (matchesWhere(doc, where)) {
        return clone(doc) as T;
      }
    }
    return null;
  }

  async create<T extends BaseDocument = BaseDocument>(
    collection: string,
    data: Record<string, unknown>,
  ): Promise<T> {
    const store = this.getCollectionStore(collection);
    const now = new Date().toISOString();
    const id =
      typeof data.id === 'string' && data.id.length > 0
        ? data.id
        : randomUUID();

    const doc: BaseDocument = {
      ...clone(data),
      id,
      createdAt: typeof data.createdAt === 'string' ? data.createdAt : now,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : now,
    };

    store.set(id, doc);
    return clone(doc) as T;
  }

  async update<T extends BaseDocument = BaseDocument>(
    collection: string,
    id: string,
    data: Record<string, unknown>,
  ): Promise<T | null> {
    const store = this.getCollectionStore(collection);
    const existing = store.get(id);
    if (!existing) return null;

    const updated: BaseDocument = {
      ...clone(existing),
      ...clone(data),
      id,
      createdAt: existing.createdAt,
      updatedAt:
        typeof data.updatedAt === 'string'
          ? data.updatedAt
          : new Date().toISOString(),
    };

    store.set(id, updated);
    return clone(updated) as T;
  }

  async delete(collection: string, id: string): Promise<boolean> {
    return this.getCollectionStore(collection).delete(id);
  }

  async count(collection: string, where?: WhereClause): Promise<number> {
    const store = this.getCollectionStore(collection);
    if (!where) return store.size;
    let total = 0;
    for (const doc of store.values()) {
      if (matchesWhere(doc, where)) total++;
    }
    return total;
  }

  async getGlobal<T extends Record<string, unknown> = Record<string, unknown>>(
    slug: string,
  ): Promise<T | null> {
    const value = this.globals.get(slug);
    return value ? (clone(value) as T) : null;
  }

  async updateGlobal<T extends Record<string, unknown> = Record<string, unknown>>(
    slug: string,
    data: Record<string, unknown>,
  ): Promise<T> {
    const existing = this.globals.get(slug) ?? {};
    const merged: Record<string, unknown> = {
      ...clone(existing),
      ...clone(data),
      updatedAt: new Date().toISOString(),
    };
    this.globals.set(slug, merged);
    return clone(merged) as T;
  }

  async transaction<T>(fn: (tx: DatabaseAdapter) => Promise<T>): Promise<T> {
    const collectionsSnapshot = clone(this.collections);
    const globalsSnapshot = clone(this.globals);
    try {
      return await fn(this);
    } catch (error) {
      this.collections = collectionsSnapshot;
      this.globals = globalsSnapshot;
      throw error;
    }
  }
}
