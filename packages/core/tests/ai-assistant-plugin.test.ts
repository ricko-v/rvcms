import { describe, expect, it, vi } from 'vitest';
import {
  aiAssistantPlugin,
  createRVCMS,
  defineConfig,
  extractDocumentTextForAi,
  MemoryDatabaseAdapter,
  parseAiJsonObject,
  RVCMSError,
  sanitizeGeneratedBlocks,
  TooManyRequestsError,
  field,
} from '../src/index.js';

function makeRouteCtx(
  cms: ReturnType<typeof createRVCMS>,
  method: string,
  path: string,
  body?: Record<string, unknown>,
  userId = 'user-1',
) {
  const url = new URL(`http://localhost:3000/api/cms/plugins/ai-assistant${path}`);
  const request = new Request(url.toString(), {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    cms,
    req: {
      user: {
        id: userId,
        email: 'editor@rvcms.dev',
        name: 'Editor',
        role: 'editor' as const,
      },
    },
    request,
    url,
    method,
    params: {},
  };
}

describe('aiAssistantPlugin', () => {
  it('extracts plain text from TipTap JSON, HTML, and Page Builder blocks', () => {
    expect(extractDocumentTextForAi('<p>Hello <strong>AI</strong></p>')).toBe(
      'Hello AI',
    );
    expect(
      extractDocumentTextForAi({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'TipTap paragraph.' }],
          },
        ],
      }),
    ).toBe('TipTap paragraph.');

    const blockText = extractDocumentTextForAi([
      { blockType: 'hero', headline: 'Build Faster', subtitle: 'With rvcms' },
      {
        blockType: 'faq',
        items: [{ question: 'Is it free?', answer: 'Yes, MIT licensed.' }],
      },
    ]);
    expect(blockText).toContain('Build Faster');
    expect(blockText).toContain('With rvcms');
    expect(blockText).toContain('Is it free?');
    expect(blockText).toContain('Yes, MIT licensed.');
  });

  it('parses plain, fenced, and prose-wrapped JSON objects safely', () => {
    expect(parseAiJsonObject('{"metaTitle":"Hi"}')).toEqual({
      metaTitle: 'Hi',
    });
    expect(
      parseAiJsonObject('```json\n{"excerpt":"Short summary"}\n```'),
    ).toEqual({ excerpt: 'Short summary' });
    expect(
      parseAiJsonObject('Here is the JSON:\n{"metaTitle":"Wrapped"}\nHope it helps!'),
    ).toEqual({ metaTitle: 'Wrapped' });
    // Valid JSON containing embedded triple-backtick code fences inside string values
    expect(
      parseAiJsonObject(
        JSON.stringify({ markdown: '## Demo\n\n```ts\nconst a = 1;\n```' }),
      ),
    ).toEqual({ markdown: '## Demo\n\n```ts\nconst a = 1;\n```' });
    expect(() => parseAiJsonObject('not json')).toThrow(RVCMSError);
    expect(() => parseAiJsonObject('[1,2,3]')).toThrow(RVCMSError);
  });

  it('reports unconfigured status and returns 503 when calling AI routes without keys', async () => {
    const plugin = aiAssistantPlugin({
      provider: 'gemini',
      geminiApiKey: '',
    });
    const cms = createRVCMS(
      defineConfig({ db: new MemoryDatabaseAdapter(), plugins: [plugin] }),
    );
    await cms.init();

    const statusRoute = plugin.routes!.find((r) => r.path === '/status')!;
    const statusRes = await statusRoute.handler(
      makeRouteCtx(cms, 'GET', '/status'),
    );
    expect(await statusRes.json()).toEqual({
      configured: false,
      provider: null,
      model: null,
    });

    const seoRoute = plugin.routes!.find((r) => r.path === '/generate-seo')!;
    await expect(
      seoRoute.handler(
        makeRouteCtx(cms, 'POST', '/generate-seo', { title: 'Test' }),
      ),
    ).rejects.toMatchObject({
      code: 'AI_NOT_CONFIGURED',
      statusCode: 503,
    });

    await cms.close();
  });

  it('supports custom complete handler for SEO, summarize, and translate', async () => {
    const complete = vi.fn(async (req: { userPrompt: string }) => {
      if (req.userPrompt.includes('Translate') || req.userPrompt.includes('Fields JSON')) {
        return JSON.stringify({
          fields: {
            title: 'Halo Dunia',
            injectedExtraKey: 'should be ignored',
          },
        });
      }
      if (req.userPrompt.includes('Maximum length')) {
        return '```json\n{"excerpt":"Concise summary."}\n```';
      }
      return JSON.stringify({
        metaTitle: 'A'.repeat(200),
        metaDescription: 'B'.repeat(350),
      });
    });

    const plugin = aiAssistantPlugin({
      provider: 'custom',
      model: 'mock-llm',
      complete,
    });
    const cms = createRVCMS(
      defineConfig({ db: new MemoryDatabaseAdapter(), plugins: [plugin] }),
    );
    await cms.init();

    const seoRoute = plugin.routes!.find((r) => r.path === '/generate-seo')!;
    const seoRes = await seoRoute.handler(
      makeRouteCtx(cms, 'POST', '/generate-seo', {
        title: 'Hello World',
        content: '<p>Full body text</p>',
      }),
    );
    const seoBody = (await seoRes.json()) as {
      metaTitle: string;
      metaDescription: string;
      provider: string;
      model: string;
    };
    expect(seoBody.metaTitle).toHaveLength(160);
    expect(seoBody.metaDescription).toHaveLength(320);
    expect(seoBody.provider).toBe('custom');
    expect(seoBody.model).toBe('mock-llm');

    const summarizeRoute = plugin.routes!.find((r) => r.path === '/summarize')!;
    const sumRes = await summarizeRoute.handler(
      makeRouteCtx(cms, 'POST', '/summarize', {
        title: 'Guide',
        content: 'Long guide content here.',
      }),
    );
    expect(await sumRes.json()).toEqual({
      excerpt: 'Concise summary.',
      provider: 'custom',
      model: 'mock-llm',
    });

    const translateRoute = plugin.routes!.find((r) => r.path === '/translate')!;
    const trRes = await translateRoute.handler(
      makeRouteCtx(cms, 'POST', '/translate', {
        fields: { title: 'Hello World', empty: '   ' },
        sourceLocale: 'en',
        targetLocale: 'id',
        targetLocaleLabel: 'Bahasa Indonesia',
      }),
    );
    expect(await trRes.json()).toEqual({
      fields: { title: 'Halo Dunia' },
      sourceLocale: 'en',
      targetLocale: 'id',
      provider: 'custom',
      model: 'mock-llm',
    });

    await cms.close();
  });

  it('calls Gemini via x-goog-api-key header and OpenAI-compatible via Bearer token', async () => {
    const mockGeminiFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toContain('generativelanguage.googleapis.com');
      expect(String(input)).not.toContain('test-gemini-key');
      const headers = new Headers(init?.headers);
      expect(headers.get('x-goog-api-key')).toBe('test-gemini-key');
      const sentBody = JSON.parse(String(init?.body)) as {
        generationConfig?: {
          maxOutputTokens?: number;
          thinkingConfig?: { thinkingBudget?: number };
        };
      };
      expect(sentBody.generationConfig?.thinkingConfig).toEqual({
        thinkingBudget: 0,
      });
      // Omitted by default so thinking/reasoning models use their full native output budget
      expect('maxOutputTokens' in (sentBody.generationConfig ?? {})).toBe(
        false,
      );
      return Response.json({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                {
                  thought: true,
                  text: 'internal reasoning...',
                },
                {
                  text: JSON.stringify({
                    metaTitle: 'Gemini SEO',
                    metaDescription: 'Generated by Gemini.',
                  }),
                },
              ],
            },
          },
        ],
      });
    });

    const geminiPlugin = aiAssistantPlugin({
      provider: 'gemini',
      geminiApiKey: 'test-gemini-key',
      fetch: mockGeminiFetch as unknown as typeof fetch,
    });
    const cms1 = createRVCMS(
      defineConfig({ db: new MemoryDatabaseAdapter(), plugins: [geminiPlugin] }),
    );
    await cms1.init();
    const gSeo = await geminiPlugin.routes!
      .find((r) => r.path === '/generate-seo')!
      .handler(makeRouteCtx(cms1, 'POST', '/generate-seo', { title: 'Post' }));
    expect((await gSeo.json()) as Record<string, unknown>).toMatchObject({
      metaTitle: 'Gemini SEO',
      provider: 'gemini',
    });
    await cms1.close();

    const mockOpenAiFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe('https://custom.ai.local/v1/chat/completions');
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer test-openai-key');
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({ excerpt: 'OpenAI summary.' }),
            },
          },
        ],
      });
    });

    const openaiPlugin = aiAssistantPlugin({
      provider: 'openai',
      openaiApiKey: 'test-openai-key',
      baseUrl: 'https://custom.ai.local/v1/',
      model: 'custom-model',
      fetch: mockOpenAiFetch as unknown as typeof fetch,
    });
    const cms2 = createRVCMS(
      defineConfig({ db: new MemoryDatabaseAdapter(), plugins: [openaiPlugin] }),
    );
    await cms2.init();
    const oSum = await openaiPlugin.routes!
      .find((r) => r.path === '/summarize')!
      .handler(
        makeRouteCtx(cms2, 'POST', '/summarize', {
          content: 'Some long text.',
        }),
      );
    expect(await oSum.json()).toEqual({
      excerpt: 'OpenAI summary.',
      provider: 'openai',
      model: 'custom-model',
    });
    await cms2.close();

    // OpenRouter compatibility: no response_format, array content parts, and 200-with-error handling
    const mockOpenRouterFetch = vi.fn(
      async (_input: string | URL | Request, init?: RequestInit) => {
        const sentBody = JSON.parse(String(init?.body)) as Record<
          string,
          unknown
        >;
        expect('response_format' in sentBody).toBe(false);
        return Response.json({
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: [
                  {
                    type: 'text',
                    text: 'Sure! {"excerpt":"OpenRouter summary."}',
                  },
                ],
              },
            },
          ],
        });
      },
    );

    const openRouterPlugin = aiAssistantPlugin({
      provider: 'openai',
      openaiApiKey: 'test-or-key',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'google/gemini-2.5-flash',
      fetch: mockOpenRouterFetch as unknown as typeof fetch,
    });
    const cms3 = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        plugins: [openRouterPlugin],
      }),
    );
    await cms3.init();
    const orRes = await openRouterPlugin.routes!
      .find((r) => r.path === '/summarize')!
      .handler(
        makeRouteCtx(cms3, 'POST', '/summarize', {
          content: 'OpenRouter test text.',
        }),
      );
    expect(await orRes.json()).toEqual({
      excerpt: 'OpenRouter summary.',
      provider: 'openai',
      model: 'google/gemini-2.5-flash',
    });
    await cms3.close();

    // Explicit maxOutputTokens is forwarded when configured
    const cappedGeminiFetch = vi.fn(
      async (_input: string | URL | Request, init?: RequestInit) => {
        const sentBody = JSON.parse(String(init?.body)) as {
          generationConfig?: { maxOutputTokens?: number };
        };
        expect(sentBody.generationConfig?.maxOutputTokens).toBe(512);
        return Response.json({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ excerpt: 'Capped ok.' }) }],
              },
            },
          ],
        });
      },
    );
    const cappedPlugin = aiAssistantPlugin({
      provider: 'gemini',
      geminiApiKey: 'test-key',
      maxOutputTokens: 512,
      fetch: cappedGeminiFetch as unknown as typeof fetch,
    });
    const cmsCap = createRVCMS(
      defineConfig({ db: new MemoryDatabaseAdapter(), plugins: [cappedPlugin] }),
    );
    await cmsCap.init();
    const capRes = await cappedPlugin.routes!
      .find((r) => r.path === '/summarize')!
      .handler(makeRouteCtx(cmsCap, 'POST', '/summarize', { content: 'Cap test' }));
    expect(capRes.status).toBe(200);
    await cmsCap.close();

    const errorOpenRouterPlugin = aiAssistantPlugin({
      provider: 'openai',
      openaiApiKey: 'test-or-key',
      baseUrl: 'https://openrouter.ai/api/v1',
      fetch: (async () =>
        Response.json({
          error: { message: 'Quota exceeded on upstream provider' },
        })) as unknown as typeof fetch,
    });
    const cms4 = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        plugins: [errorOpenRouterPlugin],
      }),
    );
    await cms4.init();
    await expect(
      errorOpenRouterPlugin.routes!
        .find((r) => r.path === '/summarize')!
        .handler(
          makeRouteCtx(cms4, 'POST', '/summarize', { content: 'Trigger error' }),
        ),
    ).rejects.toMatchObject({
      code: 'AI_PROVIDER_ERROR',
      statusCode: 502,
      message: expect.stringContaining('Quota exceeded on upstream provider'),
    });
    await cms4.close();
  });

  it('enforces per-user sliding-window rate limiting', async () => {
    const plugin = aiAssistantPlugin({
      provider: 'custom',
      maxRequestsPerMinute: 2,
      complete: async () => '{"excerpt":"ok"}',
    });
    const cms = createRVCMS(
      defineConfig({ db: new MemoryDatabaseAdapter(), plugins: [plugin] }),
    );
    await cms.init();

    const summarizeRoute = plugin.routes!.find((r) => r.path === '/summarize')!;
    await summarizeRoute.handler(
      makeRouteCtx(cms, 'POST', '/summarize', { content: 'First' }, 'u1'),
    );
    await summarizeRoute.handler(
      makeRouteCtx(cms, 'POST', '/summarize', { content: 'Second' }, 'u1'),
    );
    await expect(
      summarizeRoute.handler(
        makeRouteCtx(cms, 'POST', '/summarize', { content: 'Third' }, 'u1'),
      ),
    ).rejects.toBeInstanceOf(TooManyRequestsError);

    // Different user has separate bucket
    const resOther = await summarizeRoute.handler(
      makeRouteCtx(cms, 'POST', '/summarize', { content: 'Other' }, 'u2'),
    );
    expect(resOther.status).toBe(200);

    await cms.close();
  });

  it('generates rich-text content as TipTap JSON and validates required inputs', async () => {
    const plugin = aiAssistantPlugin({
      provider: 'custom',
      model: 'writer-mock',
      complete: async (req) => {
        if (req.userPrompt.includes('Mode: outline')) {
          return JSON.stringify({
            suggestedTitle: 'Outline Title',
            markdown: '## Intro\n\n- Point A\n- Point B',
          });
        }
        return JSON.stringify({
          markdown: '## Why rvcms?\n\nBecause **flexibility** matters.',
        });
      },
    });
    const cms = createRVCMS(
      defineConfig({ db: new MemoryDatabaseAdapter(), plugins: [plugin] }),
    );
    await cms.init();

    const genRoute = plugin.routes!.find((r) => r.path === '/generate-content')!;

    // Draft requires prompt or title
    await expect(
      genRoute.handler(
        makeRouteCtx(cms, 'POST', '/generate-content', { mode: 'draft' }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Polish requires existingContent
    await expect(
      genRoute.handler(
        makeRouteCtx(cms, 'POST', '/generate-content', { mode: 'polish' }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    const outlineRes = await genRoute.handler(
      makeRouteCtx(cms, 'POST', '/generate-content', {
        mode: 'outline',
        prompt: 'Write an outline on headless CMS',
        tone: 'technical',
        length: 'short',
      }),
    );
    const outlineBody = (await outlineRes.json()) as {
      suggestedTitle?: string;
      content: { type: string; content: Array<{ type: string }> };
      provider: string;
    };
    expect(outlineBody.suggestedTitle).toBe('Outline Title');
    expect(outlineBody.content.type).toBe('doc');
    expect(outlineBody.content.content.map((n) => n.type)).toEqual([
      'heading',
      'bulletList',
    ]);

    const expandRes = await genRoute.handler(
      makeRouteCtx(cms, 'POST', '/generate-content', {
        mode: 'expand',
        existingContent: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Seed text' }] },
          ],
        },
      }),
    );
    expect(expandRes.status).toBe(200);

    await cms.close();

    // Raw Markdown response directly (including TITLE line and fenced code block)
    const rawMdPlugin = aiAssistantPlugin({
      provider: 'custom',
      model: 'raw-md-mock',
      complete: async () =>
        'TITLE: Clean Raw Markdown\n\n## Intro\n\nSome **bold** text.\n\n```ts\nconsole.log("hi");\n```',
    });
    const cmsMd = createRVCMS(
      defineConfig({ db: new MemoryDatabaseAdapter(), plugins: [rawMdPlugin] }),
    );
    await cmsMd.init();
    const rawRes = await rawMdPlugin.routes!
      .find((r) => r.path === '/generate-content')!
      .handler(
        makeRouteCtx(cmsMd, 'POST', '/generate-content', {
          mode: 'draft',
          prompt: 'Raw markdown test',
        }),
      );
    const rawBody = (await rawRes.json()) as {
      suggestedTitle?: string;
      content: { type: string; content: Array<{ type: string }> };
    };
    expect(rawBody.suggestedTitle).toBe('Clean Raw Markdown');
    expect(rawBody.content.content.map((n) => n.type)).toEqual([
      'heading',
      'paragraph',
      'codeBlock',
    ]);
    await cmsMd.close();
  });

  it('translates localized richTextFields from TipTap JSON back to TipTap JSON', async () => {
    const plugin = aiAssistantPlugin({
      provider: 'custom',
      model: 'translator-mock',
      complete: async () =>
        JSON.stringify({
          fields: { title: 'Panduan CMS' },
          richTextFields: {
            content: '## Pendahuluan\n\nHalo dari **rvcms**.',
          },
        }),
    });
    const cms = createRVCMS(
      defineConfig({ db: new MemoryDatabaseAdapter(), plugins: [plugin] }),
    );
    await cms.init();

    const translateRoute = plugin.routes!.find((r) => r.path === '/translate')!;
    const res = await translateRoute.handler(
      makeRouteCtx(cms, 'POST', '/translate', {
        fields: { title: 'CMS Guide' },
        richTextFields: {
          content: {
            type: 'doc',
            content: [
              {
                type: 'heading',
                attrs: { level: 2 },
                content: [{ type: 'text', text: 'Introduction' }],
              },
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Hello from rvcms.' }],
              },
            ],
          },
        },
        sourceLocale: 'en',
        targetLocale: 'id',
      }),
    );
    const body = (await res.json()) as {
      fields: Record<string, string>;
      richTextFields?: Record<string, { type: string; content: Array<{ type: string }> }>;
    };
    expect(body.fields).toEqual({ title: 'Panduan CMS' });
    expect(body.richTextFields?.content?.type).toBe('doc');
    expect(body.richTextFields?.content?.content.map((n) => n.type)).toEqual([
      'heading',
      'paragraph',
    ]);

    await cms.close();
  });

  it('sanitizes and generates schema-validated Page Builder blocks', async () => {
    const blockDefs = [
      {
        type: 'hero',
        label: 'Hero',
        fields: [
          field.text('headline', { required: true, maxLength: 80 }),
          field.text('ctaUrl'),
          field.select('align', {
            options: [
              { label: 'Center', value: 'center' },
              { label: 'Left', value: 'left' },
            ],
          }),
        ],
      },
      {
        type: 'features',
        label: 'Features',
        fields: [
          field.text('heading'),
          field.array('items', {
            maxItems: 2,
            fields: [field.text('title'), field.text('description')],
          }),
        ],
      },
      {
        type: 'richtext',
        label: 'Rich Text',
        fields: [field.richtext('body')],
      },
    ];

    const cleaned = sanitizeGeneratedBlocks(
      [
        {
          blockType: 'hero',
          headline: 'Build Faster',
          ctaUrl: 'javascript:alert(1)',
          align: 'invalid-option',
          unknownProp: 'ignored',
        },
        {
          blockType: 'unknown_block',
          headline: 'Drop me',
        },
        {
          blockType: 'features',
          heading: 'Core Features',
          items: [
            { title: 'One', description: 'First' },
            { title: 'Two', description: 'Second' },
            { title: 'Three', description: 'Clamped out' },
          ],
        },
        {
          blockType: 'richtext',
          body: '## Heading\n\nRich **copy**.',
        },
      ],
      blockDefs,
      3,
    );

    expect(cleaned).toHaveLength(3);
    expect(cleaned[0]).toEqual({
      blockType: 'hero',
      headline: 'Build Faster',
      ctaUrl: '',
    });
    expect(cleaned[1]).toEqual({
      blockType: 'features',
      heading: 'Core Features',
      items: [
        { title: 'One', description: 'First' },
        { title: 'Two', description: 'Second' },
      ],
    });
    expect((cleaned[2]?.body as { type: string }).type).toBe('doc');

    // End-to-end route test
    const plugin = aiAssistantPlugin({
      provider: 'custom',
      model: 'blocks-mock',
      complete: async () =>
        JSON.stringify({
          suggestedTitle: 'Agency Landing',
          suggestedExcerpt: 'Modern design & engineering studio.',
          blocks: [
            {
              blockType: 'hero',
              headline: 'Design That Ships',
              ctaUrl: '/#contact',
              align: 'center',
            },
            {
              blockType: 'features',
              heading: 'Dropped because filtered out',
            },
          ],
        }),
    });

    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        collections: [
          {
            slug: 'pages',
            fields: [
              field.text('title', { required: true }),
              field.blocks('sections', { blocks: blockDefs }),
            ],
          },
        ],
        plugins: [plugin],
      }),
    );
    await cms.init();

    const genBlocksRoute = plugin.routes!.find(
      (r) => r.path === '/generate-blocks',
    )!;

    // 404 unknown collection
    await expect(
      genBlocksRoute.handler(
        makeRouteCtx(cms, 'POST', '/generate-blocks', {
          collection: 'nope',
          field: 'sections',
          prompt: 'Hero page',
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });

    // 400 missing prompt
    await expect(
      genBlocksRoute.handler(
        makeRouteCtx(cms, 'POST', '/generate-blocks', {
          collection: 'pages',
          field: 'sections',
          prompt: '',
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Valid call filtered to hero only
    const res = await genBlocksRoute.handler(
      makeRouteCtx(cms, 'POST', '/generate-blocks', {
        collection: 'pages',
        field: 'sections',
        prompt: 'Agency landing page',
        selectedBlockTypes: ['hero'],
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      blocks: [
        {
          blockType: 'hero',
          headline: 'Design That Ships',
          ctaUrl: '/#contact',
          align: 'center',
        },
      ],
      suggestedTitle: 'Agency Landing',
      suggestedExcerpt: 'Modern design & engineering studio.',
      provider: 'custom',
      model: 'blocks-mock',
    });

    await cms.close();
  });

  it('enforces allowedRoles, prompt length bounds, and redacts API keys in upstream errors', async () => {
    const plugin = aiAssistantPlugin({
      provider: 'gemini',
      geminiApiKey: 'AIzaTestSecretKey123456789',
      maxInputChars: 500,
      fetch: (async () =>
        new Response('Invalid key AIzaTestSecretKey123456789 or sk-secret123456', {
          status: 401,
        })) as unknown as typeof fetch,
    });

    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        collections: [
          {
            slug: 'pages',
            fields: [
              field.text('title'),
              field.blocks('sections', {
                blocks: [
                  { type: 'hero', fields: [field.text('headline')] },
                ],
              }),
            ],
          },
        ],
        plugins: [plugin],
      }),
    );
    await cms.init();

    const viewerCtx = (path: string, body: Record<string, unknown>) => {
      const ctx = makeRouteCtx(cms, 'POST', path, body, 'viewer-1');
      return { ...ctx, req: { user: { ...ctx.req.user, role: 'viewer' as const } } };
    };

    const seoRoute = plugin.routes!.find((r) => r.path === '/generate-seo')!;
    await expect(
      seoRoute.handler(viewerCtx('/generate-seo', { title: 'Hello' })),
    ).rejects.toMatchObject({ statusCode: 403 });

    const blocksRoute = plugin.routes!.find((r) => r.path === '/generate-blocks')!;
    await expect(
      blocksRoute.handler(
        viewerCtx('/generate-blocks', {
          collection: 'pages',
          field: 'sections',
          prompt: 'Landing page',
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Oversized prompt rejected with 400
    await expect(
      blocksRoute.handler(
        makeRouteCtx(cms, 'POST', '/generate-blocks', {
          collection: 'pages',
          field: 'sections',
          prompt: 'x'.repeat(600),
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Upstream error redacts API keys
    await expect(
      seoRoute.handler(
        makeRouteCtx(cms, 'POST', '/generate-seo', { title: 'Trigger 401' }),
      ),
    ).rejects.toSatisfy((err: unknown) => {
      const msg = err instanceof Error ? err.message : '';
      return (
        msg.includes('[REDACTED]') &&
        !msg.includes('AIzaTestSecretKey123456789') &&
        !msg.includes('sk-secret123456')
      );
    });

    await cms.close();
  });

  it('generates and sanitizes a site theme proposal via POST /generate-theme', async () => {
    const themeAiPlugin = aiAssistantPlugin({
      provider: 'custom',
      model: 'mock-designer',
      complete: async () =>
        JSON.stringify({
          themeId: 'boutique-commerce',
          rationale: 'Warm espresso palette suits a specialty coffee roaster.',
          customization: {
            accent: '#7c2d12',
            canvas: '#faf7f2',
            radius: 10,
            headerStyle: 'centered',
            sectionLayout: 'editorial-rows',
            colorMode: 'not-a-real-mode',
          },
        }),
    });

    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        plugins: [themeAiPlugin],
      }),
    );
    await cms.init();

    const route = themeAiPlugin.routes!.find((r) => r.path === '/generate-theme')!;
    const res = await route.handler(
      makeRouteCtx(cms, 'POST', '/generate-theme', {
        prompt: 'Warm minimalist Japanese coffee roaster',
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      themeId: string;
      rationale?: string;
      customization: Record<string, unknown>;
    };
    expect(body.themeId).toBe('boutique-commerce');
    expect(body.rationale).toContain('coffee roaster');
    expect(body.customization).toMatchObject({
      accent: '#7c2d12',
      canvas: '#faf7f2',
      radius: 10,
      headerStyle: 'centered',
      sectionLayout: 'editorial-rows',
    });
    expect(body.customization.colorMode).toBeUndefined();

    // Viewer denied with 403
    const viewerRes = route.handler({
      ...makeRouteCtx(cms, 'POST', '/generate-theme', { prompt: 'Test' }),
      req: {
        user: {
          id: 'v1',
          email: 'v@rvcms.dev',
          name: 'Viewer',
          role: 'viewer',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
    });
    await expect(viewerRes).rejects.toMatchObject({ statusCode: 403 });

    await cms.close();
  });

  it('generates and sanitizes schemas via POST /generate-schema (create & extend modes)', async () => {
    const schemaAiPlugin = aiAssistantPlugin({
      provider: 'custom',
      model: 'mock-architect',
      maxInputChars: 500,
      complete: async (req) => {
        if (req.userPrompt.includes('Mode: extend')) {
          return JSON.stringify({
            rationale: 'Adds pricing and gallery specs.',
            fields: [
              { name: 'title', label: 'Duplicate Title', type: 'text' },
              { name: 'createdAt', label: 'Reserved Date', type: 'date' },
              { name: 'price', label: 'Price', type: 'number', sidebar: true },
              {
                name: 'badRel',
                label: 'Bad Relation',
                type: 'relation',
                relationTo: 'ghost_collection',
              },
              {
                name: 'category',
                label: 'Category',
                type: 'relation',
                relationTo: 'categories',
                sidebar: true,
              },
            ],
          });
        }
        return JSON.stringify({
          rationale: 'Structured real estate catalog schema.',
          collection: {
            slug: 'properties',
            label: 'Property',
            pluralLabel: 'Properties',
            description: 'Listings for sale and rent.',
            previewPath: '//evil.example.com/steal',
            useAsTitle: 'missingField',
            fields: [
              { name: 'id', label: 'Bad ID', type: 'text' },
              { name: '__proto__', label: 'Proto', type: 'text' },
              { name: 'title', label: 'Property Title', type: 'text', required: true },
              { name: 'slug', label: 'Slug', type: 'slug', from: 'nonExistent', unique: true },
              {
                name: 'listingType',
                label: 'Listing Type',
                type: 'select',
                options: ['For Sale', 'For Rent'],
                sidebar: true,
              },
              { name: 'emptySelect', label: 'Empty Select', type: 'select', options: [] },
              { name: 'price', label: 'Price', type: 'number', sidebar: true },
              {
                name: 'amenities',
                label: 'Amenities',
                type: 'array',
                fields: [{ name: 'name', label: 'Name', type: 'text', required: true }],
              },
            ],
          },
        });
      },
    });

    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        plugins: [schemaAiPlugin],
        collections: [
          { slug: 'categories', fields: [field.text('name', { required: true })] },
          { slug: 'properties', fields: [field.text('title', { required: true })] },
        ],
      }),
    );
    await cms.init();

    const route = schemaAiPlugin.routes!.find((r) => r.path === '/generate-schema')!;

    // Create mode: collision-dedupes slug, strips reserved/proto, downgrades empty select, strips unsafe previewPath, fixes slug.from & useAsTitle
    const createRes = await route.handler(
      makeRouteCtx(cms, 'POST', '/generate-schema', {
        mode: 'create',
        prompt: 'Real estate property listings',
      }),
    );
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as {
      mode: string;
      collection: {
        slug: string;
        useAsTitle?: string;
        previewPath?: string;
        fields: Array<Record<string, unknown>>;
      };
      rationale?: string;
    };
    expect(created.mode).toBe('create');
    expect(created.collection.slug).toBe('properties_2');
    expect(created.collection.previewPath).toBeUndefined();
    expect(created.collection.useAsTitle).toBe('title');
    expect(created.rationale).toContain('real estate');
    const fieldNames = created.collection.fields.map((f) => f.name);
    expect(fieldNames).not.toContain('id');
    expect(fieldNames).not.toContain('__proto__');
    expect(fieldNames).toContain('title');
    expect(created.collection.fields.find((f) => f.name === 'slug')?.from).toBe('title');
    expect(created.collection.fields.find((f) => f.name === 'emptySelect')?.type).toBe('text');
    expect(created.collection.fields.find((f) => f.name === 'listingType')?.admin).toEqual({
      position: 'sidebar',
    });

    // Extend mode: skips duplicate `title` & reserved `createdAt`, downgrades unknown `relationTo`, keeps valid `categories`
    const extendRes = await route.handler(
      makeRouteCtx(cms, 'POST', '/generate-schema', {
        mode: 'extend',
        prompt: 'Add pricing and category relation',
        existingCollection: {
          slug: 'properties',
          label: 'Property',
          fields: [{ name: 'title', type: 'text' }],
        },
      }),
    );
    expect(extendRes.status).toBe(200);
    const extended = (await extendRes.json()) as {
      mode: string;
      fields: Array<Record<string, unknown>>;
    };
    expect(extended.mode).toBe('extend');
    expect(extended.fields.map((f) => f.name)).toEqual(['price', 'badRel', 'category']);
    expect(extended.fields.find((f) => f.name === 'badRel')?.type).toBe('text');
    expect(extended.fields.find((f) => f.name === 'category')?.relationTo).toBe('categories');

    // Oversized prompt rejected (400)
    await expect(
      route.handler(
        makeRouteCtx(cms, 'POST', '/generate-schema', {
          mode: 'create',
          prompt: 'x'.repeat(600),
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Viewer denied (403)
    const viewerRes = route.handler({
      ...makeRouteCtx(cms, 'POST', '/generate-schema', {
        mode: 'create',
        prompt: 'Test',
      }),
      req: {
        user: {
          id: 'v1',
          email: 'v@rvcms.dev',
          name: 'Viewer',
          role: 'viewer',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
    });
    await expect(viewerRes).rejects.toMatchObject({ statusCode: 403 });

    await cms.close();
  });

  it('enforces checkQuota (429) and reports successful calls via onUsage', async () => {
    let calls = 0;
    const metered: Array<{ action: string; provider: string; model: string }> = [];
    const plugin = aiAssistantPlugin({
      provider: 'custom',
      model: 'mock-meter-1',
      complete: async () => JSON.stringify({ excerpt: 'Metered summary.' }),
      checkQuota: () => {
        calls += 1;
        if (calls > 1) {
          return { allowed: false, reason: 'Monthly AI quota exhausted.' };
        }
        return { allowed: true };
      },
      onUsage: ({ action, provider, model }) => {
        metered.push({ action, provider, model });
      },
    });
    const cms = createRVCMS(
      defineConfig({ db: new MemoryDatabaseAdapter(), plugins: [plugin] }),
    );
    await cms.init();

    const route = plugin.routes!.find((r) => r.path === '/summarize')!;
    const okRes = await route.handler(
      makeRouteCtx(cms, 'POST', '/summarize', { content: 'Hello world.' }),
    );
    expect(okRes.status).toBe(200);
    expect(metered).toEqual([
      { action: 'summarize', provider: 'custom', model: 'mock-meter-1' },
    ]);

    await expect(
      route.handler(
        makeRouteCtx(cms, 'POST', '/summarize', { content: 'Second call.' }),
      ),
    ).rejects.toMatchObject({
      statusCode: 429,
      message: 'Monthly AI quota exhausted.',
    });
    expect(metered).toHaveLength(1);

    await cms.close();
  });

  it('edits a single block via POST /edit-block, preserves images, sanitizes _style, and enforces RBAC + quota', async () => {
    let calls = 0;
    const metered: Array<{ action: string; provider: string; model: string }> = [];
    const plugin = aiAssistantPlugin({
      provider: 'custom',
      model: 'mock-edit-block-1',
      maxInputChars: 500,
      complete: async () =>
        JSON.stringify({
          summary: 'Headline sharpened and switched to a dark palette.',
          block: {
            blockType: 'hero',
            heading: 'Launch Faster With Visual Editing',
            subheading: 'Edit text, photos, and colors directly on your canvas.',
            // imageUrl omitted on purpose to verify existing image preservation
            _style: {
              bgColor: '#0f172a',
              textColor: '#f8fafc',
              accentColor: 'not-a-hex',
              paddingY: 'spacious',
              align: 'justify',
            },
          },
        }),
      checkQuota: () => {
        calls += 1;
        if (calls > 1) {
          return { allowed: false, reason: 'Edit block quota exceeded.' };
        }
        return { allowed: true };
      },
      onUsage: ({ action, provider, model }) => {
        metered.push({ action, provider, model });
      },
    });

    const pagesCol = {
      slug: 'pages',
      labels: { singular: 'Page', plural: 'Pages' },
      fields: [
        { name: 'title', type: 'text' as const },
        {
          name: 'layout',
          type: 'blocks' as const,
          blocks: [
            {
              type: 'hero',
              label: 'Hero',
              fields: [
                { name: 'heading', type: 'text' as const },
                { name: 'subheading', type: 'textarea' as const },
                { name: 'imageUrl', type: 'text' as const },
              ],
            },
          ],
        },
      ],
    };

    const cms = createRVCMS(
      defineConfig({
        db: new MemoryDatabaseAdapter(),
        collections: [pagesCol],
        plugins: [plugin],
      }),
    );
    await cms.init();

    const route = plugin.routes!.find((r) => r.path === '/edit-block')!;

    // Viewer denied (403)
    await expect(
      route.handler({
        ...makeRouteCtx(cms, 'POST', '/edit-block', {
          collection: 'pages',
          field: 'layout',
          prompt: 'Make it darker',
          block: { blockType: 'hero', heading: 'Hi' },
        }),
        req: {
          user: {
            id: 'v1',
            email: 'v@rvcms.dev',
            name: 'Viewer',
            role: 'viewer',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        },
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Unknown blockType (400)
    await expect(
      route.handler(
        makeRouteCtx(cms, 'POST', '/edit-block', {
          collection: 'pages',
          field: 'layout',
          prompt: 'Update copy',
          block: { blockType: 'unknown_section', heading: 'Hi' },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Oversized prompt (400)
    calls = 0;
    await expect(
      route.handler(
        makeRouteCtx(cms, 'POST', '/edit-block', {
          collection: 'pages',
          field: 'layout',
          prompt: 'x'.repeat(600),
          block: { blockType: 'hero', heading: 'Hi' },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Reset quota call counter so the valid edit executes as call #1
    calls = 0;

    const okRes = await route.handler(
      makeRouteCtx(cms, 'POST', '/edit-block', {
        collection: 'pages',
        field: 'layout',
        locale: 'en',
        tone: 'professional',
        prompt: 'Make headline bolder and switch to dark elegant colors',
        block: {
          blockType: 'hero',
          heading: 'Welcome',
          subheading: 'Old subheading',
          imageUrl: 'https://cdn.example.com/hero.jpg',
        },
      }),
    );
    expect(okRes.status).toBe(200);
    const data = (await okRes.json()) as {
      block: Record<string, unknown>;
      summary?: string;
      provider: string;
      model: string;
    };
    expect(data.summary).toContain('dark palette');
    expect(data.block.heading).toBe('Launch Faster With Visual Editing');
    expect(data.block.imageUrl).toBe('https://cdn.example.com/hero.jpg');
    expect(data.block._style).toEqual({
      bgColor: '#0f172a',
      textColor: '#f8fafc',
      paddingY: 'spacious',
    });
    expect(metered).toEqual([
      { action: 'edit-block', provider: 'custom', model: 'mock-edit-block-1' },
    ]);

    // Second allowed invocation hits checkQuota -> 429
    await expect(
      route.handler(
        makeRouteCtx(cms, 'POST', '/edit-block', {
          collection: 'pages',
          field: 'layout',
          prompt: 'Shorten headline',
          block: { blockType: 'hero', heading: 'Hello' },
        }),
      ),
    ).rejects.toMatchObject({
      statusCode: 429,
      message: 'Edit block quota exceeded.',
    });

    await cms.close();
  });
});
