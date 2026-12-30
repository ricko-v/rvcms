import { describe, expect, it } from 'vitest';
import {
  appendTipTapDocs,
  markdownToTipTapDoc,
  tipTapDocToMarkdown,
} from '../src/index.js';

describe('TipTap Markdown converter', () => {
  it('converts Markdown blocks and inline marks into safe TipTap JSON', () => {
    const md = [
      '## Getting Started',
      '',
      'Use **bold**, *italic*, `code`, [Docs](https://rvcms.dev), [Bad](javascript:alert(1)), and [Slash](/\\evil.com).',
      '',
      '> Great quote here.',
      '',
      '- First item',
      '- Second item',
      '',
      '1. Step one',
      '2. Step two',
      '',
      '```ts',
      'const x = 1;',
      '```',
      '',
      '---',
    ].join('\n');

    const doc = markdownToTipTapDoc(md);
    expect(doc.type).toBe('doc');
    expect(doc.content.map((n) => n.type)).toEqual([
      'heading',
      'paragraph',
      'blockquote',
      'bulletList',
      'orderedList',
      'codeBlock',
      'horizontalRule',
    ]);

    const para = doc.content[1]!.content!;
    // Ensure unsafe javascript: and backslash /\ schemes were stripped from link marks
    const badNode = para.find((n) => n.text === 'Bad');
    expect(badNode?.marks).toBeUndefined();
    const slashNode = para.find((n) => n.text === 'Slash');
    expect(slashNode?.marks).toBeUndefined();

    const goodLink = para.find((n) => n.text === 'Docs');
    expect(goodLink?.marks).toEqual([
      { type: 'link', attrs: { href: 'https://rvcms.dev' } },
    ]);

    // Ensure no empty text nodes exist
    for (const node of para) {
      if (node.type === 'text') {
        expect(node.text!.length).toBeGreaterThan(0);
      }
    }

    const roundTrip = tipTapDocToMarkdown(doc);
    expect(roundTrip).toContain('## Getting Started');
    expect(roundTrip).toContain('**bold**');
    expect(roundTrip).toContain('[Docs](https://rvcms.dev)');
    expect(roundTrip).toContain('> Great quote here.');
    expect(roundTrip).toContain('- First item');
    expect(roundTrip).toContain('1. Step one');
    expect(roundTrip).toContain('```ts\nconst x = 1;\n```');
  });

  it('appends TipTap docs cleanly while trimming trailing empty paragraphs', () => {
    const existing = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Intro' }] },
        { type: 'paragraph' },
      ],
    };
    const addition = markdownToTipTapDoc('## Added Section\n\nMore copy.');
    const merged = appendTipTapDocs(existing, addition);
    expect(merged.content.map((n) => n.type)).toEqual([
      'paragraph',
      'heading',
      'paragraph',
    ]);
  });
});
