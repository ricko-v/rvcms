import { describe, expect, it } from 'vitest';
import {
  matchesWhere,
  mergeWhereClauses,
  normalizeFindQuery,
  normalizeSort,
} from '../src/index.js';

describe('query utilities', () => {
  it('normalizes sort strings and objects', () => {
    expect(normalizeSort(undefined, '-createdAt')).toEqual([
      { field: 'createdAt', direction: 'desc' },
    ]);
    expect(normalizeSort(['title', '-views'])).toEqual([
      { field: 'title', direction: 'asc' },
      { field: 'views', direction: 'desc' },
    ]);
    expect(normalizeSort({ field: 'updatedAt', direction: 'asc' })).toEqual([
      { field: 'updatedAt', direction: 'asc' },
    ]);
  });

  it('clamps pagination limit and merges status filter', () => {
    const normalized = normalizeFindQuery({
      page: 0,
      limit: 500,
      status: 'published',
      where: { category: { equals: 'tech' } },
      search: '  next  ',
    });

    expect(normalized.page).toBe(1);
    expect(normalized.limit).toBe(100);
    expect(normalized.search).toBe('next');
    expect(normalized.where).toEqual({
      and: [
        { category: { equals: 'tech' } },
        { status: { equals: 'published' } },
      ],
    });

    const allStatus = normalizeFindQuery({ status: 'all' });
    expect(allStatus.where).toBeUndefined();
  });

  it('merges where clauses cleanly', () => {
    expect(mergeWhereClauses(undefined, {})).toBeUndefined();
    expect(mergeWhereClauses({ a: { equals: 1 } })).toEqual({
      a: { equals: 1 },
    });
  });

  it('evaluates all 12 where operators and nested and/or', () => {
    const doc = {
      title: 'Hello RVCMS World',
      views: 42,
      status: 'published',
      tags: ['cms', 'nextjs'],
      subtitle: null,
      author: { role: 'admin' },
    };

    expect(matchesWhere(doc, { status: { equals: 'published' } })).toBe(true);
    expect(matchesWhere(doc, { status: { not_equals: 'draft' } })).toBe(true);
    expect(matchesWhere(doc, { title: { contains: 'rvcms' } })).toBe(true);
    expect(matchesWhere(doc, { tags: { contains: 'nextjs' } })).toBe(true);
    expect(matchesWhere(doc, { title: { starts_with: 'hello' } })).toBe(true);
    expect(matchesWhere(doc, { title: { ends_with: 'world' } })).toBe(true);
    expect(matchesWhere(doc, { status: { in: ['draft', 'published'] } })).toBe(
      true,
    );
    expect(matchesWhere(doc, { status: { not_in: ['archived'] } })).toBe(true);
    expect(matchesWhere(doc, { views: { gt: 40 } })).toBe(true);
    expect(matchesWhere(doc, { views: { gte: 42 } })).toBe(true);
    expect(matchesWhere(doc, { views: { lt: 50 } })).toBe(true);
    expect(matchesWhere(doc, { views: { lte: 42 } })).toBe(true);
    expect(matchesWhere(doc, { subtitle: { exists: false } })).toBe(true);
    expect(matchesWhere(doc, { title: { exists: true } })).toBe(true);
    expect(matchesWhere(doc, { 'author.role': { equals: 'admin' } })).toBe(true);

    expect(
      matchesWhere(doc, {
        and: [
          { status: { equals: 'published' } },
          {
            or: [{ views: { gt: 100 } }, { title: { contains: 'RVCMS' } }],
          },
        ],
      }),
    ).toBe(true);

    expect(
      matchesWhere(doc, {
        and: [
          { status: { equals: 'draft' } },
          { views: { gte: 42 } },
        ],
      }),
    ).toBe(false);
  });
});
