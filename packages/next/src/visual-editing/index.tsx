'use client';

import { useEffect, useRef, useState } from 'react';
import {
  isVisualEditingMessage,
  VISUAL_EDITING_QUERY_PARAM,
  type RVCMSVisualEditingMessage,
} from './protocol.js';

export {
  appendVisualEditingParam,
  isVisualEditingMessage,
  rvcmsBlockProps,
  VISUAL_EDITING_QUERY_PARAM,
  type RVCMSBlockDataAttributes,
  type RVCMSThemePreviewPayload,
  type RVCMSVisualEditingMessage,
} from './protocol.js';

export interface VisualEditingBridgeProps {
  accentColor?: string;
  forceEnable?: boolean;
}

interface OverlayBox {
  top: number;
  left: number;
  width: number;
  height: number;
  label: string;
}

function getBlockLabel(el: HTMLElement): string {
  const explicit = el.getAttribute('data-rvcms-block-label')?.trim();
  const blockType = el.getAttribute('data-rvcms-block-type')?.trim();
  const idxRaw = Number(el.getAttribute('data-rvcms-block-index'));
  const num = Number.isInteger(idxRaw) && idxRaw >= 0 ? `#${idxRaw + 1}` : '';
  const name = explicit || blockType || 'Block';
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}${num ? ` ${num}` : ''}`;
}

function measureOverlay(el: HTMLElement | null): OverlayBox | null {
  if (!el || !el.isConnected) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return {
    top: Math.max(0, rect.top),
    left: Math.max(0, rect.left),
    width: Math.min(rect.width, window.innerWidth - Math.max(0, rect.left)),
    height: rect.height,
    label: getBlockLabel(el),
  };
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

function safeAccentColor(raw: string): string {
  const trimmed = raw.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : '#0f766e';
}

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, '');
}

function findBlockElement(field: string, index: number): HTMLElement | null {
  const escapedField = escapeAttrValue(field);
  const exact = document.querySelector<HTMLElement>(
    `[data-rvcms-block-field="${escapedField}"][data-rvcms-block-index="${index}"]`,
  );
  if (exact) return exact;
  return document.querySelector<HTMLElement>(
    `[data-rvcms-block-index="${index}"]`,
  );
}

export function VisualEditingBridge({
  accentColor: rawAccentColor = '#0f766e',
  forceEnable = false,
}: VisualEditingBridgeProps) {
  const accentColor = safeAccentColor(rawAccentColor);
  const [enabled, setEnabled] = useState(false);
  const [interactive, setInteractive] = useState(true);
  const [hoveredBox, setHoveredBox] = useState<OverlayBox | null>(null);
  const [activeBox, setActiveBox] = useState<OverlayBox | null>(null);

  const activeElRef = useRef<HTMLElement | null>(null);
  const hoveredElRef = useRef<HTMLElement | null>(null);

  // Live theme preview token sync (independent of rvcms_visual=1 so browsing stays enabled)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.self === window.top) return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('rvcms_theme')) return;

    const origin = window.location.origin;
    const handleThemeMessage = (event: MessageEvent) => {
      if (event.origin !== origin) return;
      if (!isVisualEditingMessage(event.data)) return;
      if (event.data.type !== 'rvcms:theme-preview') return;

      const payload = event.data.payload;
      const roots = document.querySelectorAll<HTMLElement>('[data-rvcms-theme]');
      roots.forEach((el) => {
        el.removeAttribute('data-rv-user-scheme');
        el.setAttribute('data-rv-color-mode', payload.colorMode);
        el.setAttribute('data-rv-font', payload.fontPairing);
        el.setAttribute('data-font-pairing', payload.fontPairing);
        el.setAttribute('data-rv-header', payload.headerStyle);
        el.setAttribute('data-rv-hero', payload.heroStyle);
        el.setAttribute('data-rv-card', payload.cardStyle);
        el.setAttribute('data-rv-section-layout', payload.sectionLayout);

        if (payload.uppercaseButtons === true) {
          el.setAttribute('data-rv-uppercase-cta', 'true');
        } else if (payload.uppercaseButtons === false) {
          el.removeAttribute('data-rv-uppercase-cta');
        }

        if (payload.gridOverlay === true) {
          el.setAttribute('data-rv-grid-overlay', 'true');
        } else if (payload.gridOverlay === false) {
          el.removeAttribute('data-rv-grid-overlay');
        }

        el.style.colorScheme = payload.colorScheme;
        for (const [varName, varVal] of Object.entries(payload.cssVars)) {
          el.style.setProperty(varName, varVal);
        }
      });
    };

    window.addEventListener('message', handleThemeMessage);
    window.parent.postMessage({ type: 'rvcms:theme-preview-ready' }, origin);

    return () => {
      window.removeEventListener('message', handleThemeMessage);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const inIframe = window.self !== window.top;
    if (!inIframe) return;
    const hasParam =
      new URLSearchParams(window.location.search).get(
        VISUAL_EDITING_QUERY_PARAM,
      ) === '1';
    if (!forceEnable && !hasParam) return;
    setEnabled(true);
  }, [forceEnable]);

  useEffect(() => {
    if (!enabled) return;

    const origin = window.location.origin;
    const postToParent = (msg: RVCMSVisualEditingMessage) => {
      window.parent.postMessage(msg, origin);
    };

    const syncOverlays = () => {
      setActiveBox(measureOverlay(activeElRef.current));
      setHoveredBox(
        hoveredElRef.current && hoveredElRef.current !== activeElRef.current
          ? measureOverlay(hoveredElRef.current)
          : null,
      );
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== origin) return;
      if (!isVisualEditingMessage(event.data)) return;
      const msg = event.data;

      if (msg.type === 'rvcms:highlight-block') {
        const el = findBlockElement(msg.field, msg.index);
        activeElRef.current = el;
        if (el && msg.scroll !== false) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        setActiveBox(measureOverlay(el));
        return;
      }

      if (msg.type === 'rvcms:clear-highlight') {
        activeElRef.current = null;
        setActiveBox(null);
        return;
      }

      if (msg.type === 'rvcms:set-mode') {
        setInteractive(msg.interactive);
        if (!msg.interactive) {
          hoveredElRef.current = null;
          setHoveredBox(null);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('scroll', syncOverlays, {
      passive: true,
      capture: true,
    });
    window.addEventListener('resize', syncOverlays, { passive: true });

    postToParent({ type: 'rvcms:preview-ready' });

    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('scroll', syncOverlays, true);
      window.removeEventListener('resize', syncOverlays);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !interactive) return;

    const origin = window.location.origin;

    const handleMouseMove = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const blockEl = target?.closest<HTMLElement>('[data-rvcms-block-index]') ?? null;
      if (blockEl === hoveredElRef.current) return;
      hoveredElRef.current = blockEl;
      if (!blockEl || blockEl === activeElRef.current) {
        setHoveredBox(null);
        return;
      }
      setHoveredBox(measureOverlay(blockEl));
    };

    const handleMouseLeave = () => {
      hoveredElRef.current = null;
      setHoveredBox(null);
    };

    const handleClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const blockEl = target?.closest<HTMLElement>('[data-rvcms-block-index]');
      if (!blockEl) return;

      const field = blockEl.getAttribute('data-rvcms-block-field') ?? 'sections';
      const index = Number(blockEl.getAttribute('data-rvcms-block-index'));
      if (!Number.isInteger(index) || index < 0) return;

      event.preventDefault();
      event.stopPropagation();

      activeElRef.current = blockEl;
      hoveredElRef.current = null;
      setHoveredBox(null);
      setActiveBox(measureOverlay(blockEl));

      const msg: RVCMSVisualEditingMessage = {
        type: 'rvcms:select-block',
        field,
        index,
      };
      window.parent.postMessage(msg, origin);
    };

    document.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('mouseleave', handleMouseLeave);
    document.addEventListener('click', handleClick, true);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
      document.removeEventListener('click', handleClick, true);
    };
  }, [enabled, interactive]);

  if (!enabled) return null;

  return (
    <>
      {hoveredBox && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            pointerEvents: 'none',
            zIndex: 9998,
            top: hoveredBox.top,
            left: hoveredBox.left,
            width: hoveredBox.width,
            height: hoveredBox.height,
            border: `2px dashed ${accentColor}`,
            borderRadius: 12,
            boxSizing: 'border-box',
            transition: 'all 80ms ease-out',
          }}
        >
          <span
            style={{
              position: 'absolute',
              top: 8,
              right: 8,
              backgroundColor: accentColor,
              color: '#ffffff',
              fontSize: 11,
              fontWeight: 600,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              padding: '3px 8px',
              borderRadius: 9999,
              boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
              whiteSpace: 'nowrap',
            }}
          >
            Click to edit · {hoveredBox.label}
          </span>
        </div>
      )}

      {activeBox && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            pointerEvents: 'none',
            zIndex: 9999,
            top: activeBox.top,
            left: activeBox.left,
            width: activeBox.width,
            height: activeBox.height,
            border: `2px solid ${accentColor}`,
            borderRadius: 12,
            boxSizing: 'border-box',
            boxShadow: `0 0 0 4px color-mix(in srgb, ${accentColor} 18%, transparent)`,
            transition: 'all 120ms ease-out',
          }}
        >
          <span
            style={{
              position: 'absolute',
              top: 8,
              left: 8,
              backgroundColor: accentColor,
              color: '#ffffff',
              fontSize: 11,
              fontWeight: 600,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              padding: '3px 8px',
              borderRadius: 9999,
              boxShadow: '0 2px 10px rgba(0,0,0,0.22)',
              whiteSpace: 'nowrap',
            }}
          >
            Editing · {activeBox.label}
          </span>
        </div>
      )}
    </>
  );
}
