export interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  text?: string;
  marks?: TipTapMark[];
}

export interface TipTapDoc {
  type: 'doc';
  content: TipTapNode[];
}

function isSafeLinkHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('\\')) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('#')) return true;
  return /^https?:\/\//i.test(trimmed);
}

function parseInlineMarks(input: string): TipTapNode[] {
  const nodes: TipTapNode[] = [];
  const tokenRe =
    /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\[[^\]]+\]\([^)\s]+\)|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushPlain = (text: string) => {
    if (text) {
      nodes.push({ type: 'text', text });
    }
  };

  while ((match = tokenRe.exec(input)) !== null) {
    if (match.index > lastIndex) {
      pushPlain(input.slice(lastIndex, match.index));
    }
    const token = match[0];

    if (token.startsWith('`') && token.endsWith('`') && token.length >= 2) {
      const code = token.slice(1, -1);
      if (code) {
        nodes.push({ type: 'text', text: code, marks: [{ type: 'code' }] });
      }
    } else if (
      ((token.startsWith('**') && token.endsWith('**')) ||
        (token.startsWith('__') && token.endsWith('__'))) &&
      token.length > 4
    ) {
      const inner = token.slice(2, -2);
      if (inner) {
        nodes.push({ type: 'text', text: inner, marks: [{ type: 'bold' }] });
      }
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      const inner = token.slice(1, -1);
      if (inner) {
        nodes.push({ type: 'text', text: inner, marks: [{ type: 'italic' }] });
      }
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (linkMatch) {
        const label = linkMatch[1] ?? '';
        const href = (linkMatch[2] ?? '').trim();
        if (label) {
          if (isSafeLinkHref(href)) {
            nodes.push({
              type: 'text',
              text: label,
              marks: [{ type: 'link', attrs: { href } }],
            });
          } else {
            nodes.push({ type: 'text', text: label });
          }
        }
      } else {
        pushPlain(token);
      }
    } else {
      pushPlain(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < input.length) {
    pushPlain(input.slice(lastIndex));
  }

  return nodes;
}

function makeParagraph(text: string): TipTapNode {
  const inline = parseInlineMarks(text);
  if (inline.length === 0) {
    return { type: 'paragraph' };
  }
  return { type: 'paragraph', content: inline };
}

export function markdownToTipTapDoc(markdown: string): TipTapDoc {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const content: TipTapNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const language = fenceMatch[1] || null;
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      const codeText = codeLines.join('\n');
      content.push({
        type: 'codeBlock',
        ...(language ? { attrs: { language } } : {}),
        ...(codeText ? { content: [{ type: 'text', text: codeText }] } : {}),
      });
      continue;
    }

    // Horizontal rule
    if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
      content.push({ type: 'horizontalRule' });
      i += 1;
      continue;
    }

    // Heading (# .. #### clamped to 1..3)
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const rawLevel = headingMatch[1]!.length;
      const level = Math.max(1, Math.min(3, rawLevel));
      const text = (headingMatch[2] ?? '').trim();
      const inline = parseInlineMarks(text);
      content.push({
        type: 'heading',
        attrs: { level },
        ...(inline.length > 0 ? { content: inline } : {}),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const quoteText = quoteLines.join(' ').trim();
      content.push({
        type: 'blockquote',
        content: [makeParagraph(quoteText)],
      });
      continue;
    }

    // Bullet list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: TipTapNode[] = [];
      while (i < lines.length && /^[-*]\s+/.test((lines[i] ?? '').trim())) {
        const itemText = (lines[i] ?? '').trim().replace(/^[-*]\s+/, '');
        items.push({
          type: 'listItem',
          content: [makeParagraph(itemText)],
        });
        i += 1;
      }
      content.push({ type: 'bulletList', content: items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: TipTapNode[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        const itemText = (lines[i] ?? '').trim().replace(/^\d+\.\s+/, '');
        items.push({
          type: 'listItem',
          content: [makeParagraph(itemText)],
        });
        i += 1;
      }
      content.push({ type: 'orderedList', content: items });
      continue;
    }

    // Regular paragraph (combine consecutive plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = (lines[i] ?? '').trim();
      if (
        !cur ||
        cur.startsWith('```') ||
        cur.startsWith('#') ||
        cur.startsWith('>') ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        /^(?:---|\*\*\*|___)\s*$/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    const paraText = paraLines.join(' ').trim();
    if (paraText) {
      content.push(makeParagraph(paraText));
    }
  }

  return {
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }],
  };
}

function serializeInlineNode(node: TipTapNode): string {
  if (node.type === 'hardBreak') return '\n';
  if (node.type !== 'text' || typeof node.text !== 'string') {
    return (node.content ?? []).map(serializeInlineNode).join('');
  }
  let text = node.text;
  const marks = Array.isArray(node.marks) ? node.marks : [];
  for (const mark of marks) {
    if (mark.type === 'code') {
      text = `\`${text}\``;
    } else if (mark.type === 'bold') {
      text = `**${text}**`;
    } else if (mark.type === 'italic') {
      text = `*${text}*`;
    } else if (mark.type === 'link') {
      const href =
        typeof mark.attrs?.href === 'string' ? mark.attrs.href.trim() : '';
      if (href) {
        text = `[${text}](${href})`;
      }
    }
  }
  return text;
}

function serializeBlockNode(node: TipTapNode): string {
  const children = Array.isArray(node.content) ? node.content : [];
  switch (node.type) {
    case 'doc':
      return children.map(serializeBlockNode).filter(Boolean).join('\n\n');
    case 'heading': {
      const raw = Number(node.attrs?.level ?? 2);
      const level = Number.isFinite(raw) ? Math.max(1, Math.min(6, Math.round(raw))) : 2;
      return `${'#'.repeat(level)} ${children.map(serializeInlineNode).join('')}`;
    }
    case 'paragraph':
      return children.map(serializeInlineNode).join('');
    case 'blockquote':
      return children
        .map(serializeBlockNode)
        .filter(Boolean)
        .join('\n')
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
    case 'bulletList':
      return children
        .map((item) => {
          const itemChildren = Array.isArray(item.content) ? item.content : [];
          return `- ${itemChildren.map(serializeBlockNode).join(' ').trim()}`;
        })
        .join('\n');
    case 'orderedList':
      return children
        .map((item, idx) => {
          const itemChildren = Array.isArray(item.content) ? item.content : [];
          return `${idx + 1}. ${itemChildren.map(serializeBlockNode).join(' ').trim()}`;
        })
        .join('\n');
    case 'codeBlock': {
      const lang =
        typeof node.attrs?.language === 'string' ? node.attrs.language : '';
      const code = children.map((c) => c.text ?? '').join('');
      return `\`\`\`${lang}\n${code}\n\`\`\``;
    }
    case 'horizontalRule':
      return '---';
    default:
      return children.map(serializeBlockNode).filter(Boolean).join('\n\n');
  }
}

export function tipTapDocToMarkdown(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') {
    return value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as TipTapNode;
    if (obj.type === 'doc' || Array.isArray(obj.content)) {
      return serializeBlockNode(obj).trim();
    }
  }
  return '';
}

function isEmptyParagraph(node: TipTapNode): boolean {
  return (
    node.type === 'paragraph' &&
    (!Array.isArray(node.content) || node.content.length === 0)
  );
}

export function appendTipTapDocs(
  existing: unknown,
  addition: TipTapDoc,
): TipTapDoc {
  const baseNodes =
    existing &&
    typeof existing === 'object' &&
    !Array.isArray(existing) &&
    Array.isArray((existing as TipTapDoc).content)
      ? [...(existing as TipTapDoc).content]
      : [];

  while (baseNodes.length > 0 && isEmptyParagraph(baseNodes[baseNodes.length - 1]!)) {
    baseNodes.pop();
  }

  const combined = [...baseNodes, ...(addition.content ?? [])];
  return {
    type: 'doc',
    content: combined.length > 0 ? combined : [{ type: 'paragraph' }],
  };
}
