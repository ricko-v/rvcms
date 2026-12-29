import type { ReactNode } from 'react';

interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

interface TipTapNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: TipTapMark[];
  content?: TipTapNode[];
}

function isSafeHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return false;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return false;
  if (trimmed.startsWith('/')) return !trimmed.includes('\\');
  return (
    trimmed.startsWith('#') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('mailto:')
  );
}

function renderMarks(text: string, marks: TipTapMark[] | undefined, key: string): ReactNode {
  let node: ReactNode = text;
  if (!marks) return node;

  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i];
    if (!mark) continue;
    switch (mark.type) {
      case 'bold':
        node = <strong key={`${key}-b-${i}`}>{node}</strong>;
        break;
      case 'italic':
        node = <em key={`${key}-i-${i}`}>{node}</em>;
        break;
      case 'strike':
        node = <s key={`${key}-s-${i}`}>{node}</s>;
        break;
      case 'code':
        node = (
          <code
            key={`${key}-c-${i}`}
            className="rounded bg-[var(--pub-surface-alt)] px-1.5 py-0.5 font-mono text-[0.875em] text-[var(--site-accent,#0f766e)]"
          >
            {node}
          </code>
        );
        break;
      case 'link': {
        const href = typeof mark.attrs?.href === 'string' ? mark.attrs.href : '';
        if (href && isSafeHref(href)) {
          node = (
            <a
              key={`${key}-a-${i}`}
              href={href}
              target={href.startsWith('http') ? '_blank' : undefined}
              rel={href.startsWith('http') ? 'noopener noreferrer' : undefined}
              className="font-medium text-[var(--site-accent,#0f766e)] underline underline-offset-2 hover:opacity-80"
            >
              {node}
            </a>
          );
        }
        break;
      }
      default:
        break;
    }
  }
  return node;
}

function renderNode(node: TipTapNode, key: string): ReactNode {
  const children = node.content?.map((child, idx) =>
    renderNode(child, `${key}-${idx}`),
  );

  switch (node.type) {
    case 'doc':
      return <>{children}</>;
    case 'text':
      return renderMarks(node.text ?? '', node.marks, key);
    case 'paragraph':
      return (
        <p key={key} className="my-4 text-base leading-7 text-[var(--pub-ink)]">
          {children && children.length > 0 ? children : <br />}
        </p>
      );
    case 'heading': {
      const level = Number(node.attrs?.level ?? 2);
      if (level === 1) {
        return (
          <h1 key={key} className="mt-8 mb-3 text-3xl font-bold tracking-tight">
            {children}
          </h1>
        );
      }
      if (level === 2) {
        return (
          <h2 key={key} className="mt-8 mb-3 text-2xl font-bold tracking-tight">
            {children}
          </h2>
        );
      }
      if (level === 3) {
        return (
          <h3 key={key} className="mt-6 mb-2 text-xl font-semibold tracking-tight">
            {children}
          </h3>
        );
      }
      return (
        <h4 key={key} className="mt-5 mb-2 text-lg font-semibold">
          {children}
        </h4>
      );
    }
    case 'bulletList':
      return (
        <ul key={key} className="my-4 list-disc space-y-1.5 pl-6 text-[var(--pub-ink)]">
          {children}
        </ul>
      );
    case 'orderedList':
      return (
        <ol key={key} className="my-4 list-decimal space-y-1.5 pl-6 text-[var(--pub-ink)]">
          {children}
        </ol>
      );
    case 'listItem':
      return (
        <li key={key} className="leading-7">
          {children}
        </li>
      );
    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="my-6 border-l-4 border-[var(--site-accent,#0f766e)] bg-[var(--pub-surface)] py-2 pr-4 pl-5 italic text-[var(--pub-muted)]"
        >
          {children}
        </blockquote>
      );
    case 'codeBlock': {
      const codeText =
        node.content?.map((c) => c.text ?? '').join('') ?? '';
      return (
        <pre
          key={key}
          className="my-6 overflow-x-auto rounded-lg border border-[var(--pub-border)] bg-[#1c1917] p-4 font-mono text-sm leading-6 text-[#f5f5f4]"
        >
          <code>{codeText}</code>
        </pre>
      );
    }
    case 'image': {
      const src = typeof node.attrs?.src === 'string' ? node.attrs.src : '';
      const alt = typeof node.attrs?.alt === 'string' ? node.attrs.alt : '';
      if (!src || !isSafeHref(src)) return null;
      return (
        <figure key={key} className="my-6 overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-surface)]">
          <img src={src} alt={alt} className="max-h-[480px] w-full object-cover" />
          {alt && (
            <figcaption className="px-4 py-2 text-center text-xs text-[var(--pub-subtle)]">
              {alt}
            </figcaption>
          )}
        </figure>
      );
    }
    case 'hardBreak':
      return <br key={key} />;
    case 'horizontalRule':
      return <hr key={key} className="my-8 border-[var(--pub-border)]" />;
    default:
      return children ?? null;
  }
}

export function TipTapRenderer({ doc }: { doc: unknown }) {
  if (!doc) return null;
  if (typeof doc === 'string') {
    return (
      <p className="whitespace-pre-line text-base leading-7 text-[var(--pub-ink)]">
        {doc}
      </p>
    );
  }
  if (typeof doc !== 'object') return null;

  const root = doc as TipTapNode;
  if (root.type !== 'doc' || !Array.isArray(root.content)) {
    return null;
  }

  return <div className="rvcms-article">{renderNode(root, 'root')}</div>;
}
