import { describe, expect, it } from 'vitest';
import {
  appendVisualEditingParam,
  isVisualEditingMessage,
  rvcmsBlockProps,
} from '../src/visual-editing/protocol.js';

describe('Interactive Visual Editing protocol helpers', () => {
  it('appends rvcms_visual=1 cleanly while preserving query and hash', () => {
    expect(appendVisualEditingParam('/home')).toBe('/home?rvcms_visual=1');
    expect(appendVisualEditingParam('/about?lang=id')).toBe(
      '/about?lang=id&rvcms_visual=1',
    );
    expect(appendVisualEditingParam('/pricing?lang=en#faq')).toBe(
      '/pricing?lang=en&rvcms_visual=1#faq',
    );
    expect(appendVisualEditingParam('/home?rvcms_visual=1&lang=en')).toBe(
      '/home?rvcms_visual=1&lang=en',
    );
  });

  it('produces semantic data-rvcms-block-* attributes', () => {
    expect(rvcmsBlockProps('sections', 0, 'hero')).toEqual({
      'data-rvcms-block-field': 'sections',
      'data-rvcms-block-index': '0',
      'data-rvcms-block-type': 'hero',
    });

    expect(rvcmsBlockProps('sections', 2, 'pricing', 'Pricing Plans')).toEqual({
      'data-rvcms-block-field': 'sections',
      'data-rvcms-block-index': '2',
      'data-rvcms-block-type': 'pricing',
      'data-rvcms-block-label': 'Pricing Plans',
    });
  });

  it('validates postMessage payloads strictly', () => {
    expect(isVisualEditingMessage({ type: 'rvcms:preview-ready' })).toBe(true);
    expect(isVisualEditingMessage({ type: 'rvcms:clear-highlight' })).toBe(true);
    expect(
      isVisualEditingMessage({
        type: 'rvcms:select-block',
        field: 'sections',
        index: 0,
      }),
    ).toBe(true);
    expect(
      isVisualEditingMessage({
        type: 'rvcms:highlight-block',
        field: 'sections',
        index: 3,
        scroll: false,
      }),
    ).toBe(true);
    expect(
      isVisualEditingMessage({ type: 'rvcms:set-mode', interactive: false }),
    ).toBe(true);

    // Invalid payloads
    expect(isVisualEditingMessage(null)).toBe(false);
    expect(isVisualEditingMessage([])).toBe(false);
    expect(isVisualEditingMessage({ type: 'unknown' })).toBe(false);
    expect(
      isVisualEditingMessage({
        type: 'rvcms:select-block',
        field: '',
        index: 0,
      }),
    ).toBe(false);
    expect(
      isVisualEditingMessage({
        type: 'rvcms:select-block',
        field: 'sections',
        index: -1,
      }),
    ).toBe(false);
    expect(
      isVisualEditingMessage({
        type: 'rvcms:highlight-block',
        field: 'sections',
        index: 1.5,
      }),
    ).toBe(false);
    expect(
      isVisualEditingMessage({ type: 'rvcms:set-mode', interactive: 'yes' }),
    ).toBe(false);
  });
});
