import { describe, expect, it } from 'vitest';
import {
  ConflictError,
  createRVCMS,
  field,
  ForbiddenError,
  MemoryDatabaseAdapter,
  NotFoundError,
  ValidationError,
  type RequestContext,
} from '../src/index.js';

const adminReq: RequestContext = {
  user: { id: 'admin-1', email: 'admin@rvcms.dev', role: 'admin' },
};

const viewerReq: RequestContext = {
  user: { id: 'viewer-1', email: 'viewer@rvcms.dev', role: 'viewer' },
};

describe('dynamic content-type builder', () => {
  it('creates, updates, enforces access, validates schema, and deletes dynamic collections', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [
        { slug: 'posts', fields: [field.text('title', { required: true })] },
      ],
    });
    await cms.init();

    // Viewer cannot manage content types
    await expect(
      cms.createContentType(
        {
          slug: 'products',
          label: 'Product',
          fields: [{ name: 'name', type: 'text', required: true }],
        },
        { req: viewerReq },
      ),
    ).rejects.toThrow(ForbiddenError);

    // Reject reserved system slug and code-defined slug
    await expect(
      cms.createContentType(
        {
          slug: 'users',
          label: 'Users',
          fields: [{ name: 'name', type: 'text' }],
        },
        { req: adminReq },
      ),
    ).rejects.toThrow(ValidationError);

    await expect(
      cms.createContentType(
        {
          slug: 'posts',
          label: 'Posts',
          fields: [{ name: 'name', type: 'text' }],
        },
        { req: adminReq },
      ),
    ).rejects.toThrow(ValidationError);

    // Create dynamic "products" catalog
    const productType = await cms.createContentType(
      {
        slug: 'products',
        label: 'Product',
        pluralLabel: 'Products',
        drafts: true,
        publicRead: true,
        fields: [
          { name: 'name', label: 'Name', type: 'text', required: true },
          { name: 'slug', label: 'Slug', type: 'slug', from: 'name', unique: true },
          { name: 'price', label: 'Price', type: 'number', required: true },
          {
            name: 'category',
            label: 'Category',
            type: 'select',
            options: ['Hardware', 'Software'],
          },
        ],
      },
      { req: adminReq },
    );

    // Duplicate slug rejected
    await expect(
      cms.createContentType(
        {
          slug: 'products',
          label: 'Duplicate',
          fields: [{ name: 'name', type: 'text' }],
        },
        { req: adminReq },
      ),
    ).rejects.toThrow(ConflictError);

    // Schema summary includes dynamic flag
    const summary = cms.getSchemaSummary();
    expect(
      summary.collections.find((c) => c.slug === 'products')?.dynamic,
    ).toBe(true);
    expect(
      summary.collections.find((c) => c.slug === 'posts')?.dynamic,
    ).toBe(false);

    // Immediate CRUD & Zod validation
    await expect(
      cms.create('products', { name: 'Missing Price' }, { req: adminReq }),
    ).rejects.toThrow(ValidationError);

    const draftItem = await cms.create(
      'products',
      { name: 'Mechanical Keyboard', price: 149, status: 'draft' },
      { req: adminReq },
    );
    expect(draftItem.slug).toBe('mechanical-keyboard');

    const liveItem = await cms.create(
      'products',
      {
        name: 'Cloud License',
        price: 29,
        category: 'Software',
        status: 'published',
      },
      { req: adminReq },
    );

    // Anonymous public read only sees published docs
    const anonList = await cms.find('products', {}, { req: { user: null } });
    expect(anonList.docs.map((d) => d.id)).toEqual([liveItem.id]);

    // Update schema to add discountPrice field; slug mutation rejected
    await expect(
      cms.updateContentType(
        productType.id,
        { slug: 'renamed_products' },
        { req: adminReq },
      ),
    ).rejects.toThrow(ValidationError);

    await cms.updateContentType(
      productType.id,
      {
        fields: [
          { name: 'name', label: 'Name', type: 'text', required: true },
          { name: 'slug', label: 'Slug', type: 'slug', from: 'name', unique: true },
          { name: 'price', label: 'Price', type: 'number', required: true },
          { name: 'discountPrice', label: 'Discount', type: 'number' },
        ],
      },
      { req: adminReq },
    );

    const updatedItem = await cms.update(
      'products',
      liveItem.id,
      { discountPrice: 19 },
      { req: adminReq },
    );
    expect(updatedItem.discountPrice).toBe(19);

    // Delete dynamic content type unregisters it cleanly
    const deleted = await cms.deleteContentType(productType.id, {
      req: adminReq,
    });
    expect(deleted).toBe(true);
    await expect(
      cms.find('products', {}, { req: adminReq }),
    ).rejects.toThrow(NotFoundError);

    await cms.close();
  });
});
