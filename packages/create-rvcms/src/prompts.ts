import { emitKeypressEvents, type Key } from 'node:readline';
import { createInterface } from 'node:readline/promises';

export class PromptCancelledError extends Error {
  constructor(message = 'Prompt cancelled by user.') {
    super(message);
    this.name = 'PromptCancelledError';
  }
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

export interface PromptStreams {
  input?: NodeJS.ReadStream;
  output?: NodeJS.WriteStream;
  color?: boolean;
}

const initializedKeypressStreams = new WeakSet<NodeJS.ReadableStream>();

// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE_RE = /\x1b\[[0-9;?]*[a-zA-Z]/g;

function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE_RE, '');
}

function countVisualRows(lines: string[], columns: number): number {
  const width = Math.max(20, columns || 80);
  let rows = 0;
  for (const line of lines) {
    const visibleLength = stripAnsi(line).length;
    rows += Math.max(1, Math.ceil(visibleLength / width));
  }
  return rows;
}

function createStyler(enabled: boolean) {
  const wrap = (open: string, close: string) => (text: string) =>
    enabled ? `${open}${text}${close}` : text;
  return {
    bold: wrap('\x1b[1m', '\x1b[22m'),
    dim: wrap('\x1b[2m', '\x1b[22m'),
    cyan: wrap('\x1b[36m', '\x1b[39m'),
    green: wrap('\x1b[32m', '\x1b[39m'),
    red: wrap('\x1b[31m', '\x1b[39m'),
  };
}

function resolveColorEnabled(output: NodeJS.WriteStream, override?: boolean): boolean {
  if (typeof override === 'boolean') return override;
  if (process.env.NO_COLOR !== undefined) return false;
  return Boolean(output.isTTY);
}

function ensureKeypressEvents(input: NodeJS.ReadStream): void {
  if (!initializedKeypressStreams.has(input)) {
    emitKeypressEvents(input);
    initializedKeypressStreams.add(input);
  }
}

function clearRenderedLines(output: NodeJS.WriteStream, rowCount: number): void {
  if (rowCount <= 0) return;
  output.write(`\x1b[${rowCount}A\x1b[0J`);
}

function hasRawMode(input: NodeJS.ReadStream): input is NodeJS.ReadStream & {
  setRawMode: (mode: boolean) => NodeJS.ReadStream;
} {
  return Boolean(input.isTTY) && typeof input.setRawMode === 'function';
}

export async function promptText(params: {
  message: string;
  defaultValue: string;
  streams?: PromptStreams;
}): Promise<string> {
  const input = params.streams?.input ?? process.stdin;
  const output = params.streams?.output ?? process.stdout;
  const color = resolveColorEnabled(output, params.streams?.color);
  const style = createStyler(color);

  const rl = createInterface({ input, output });
  let cancelled = false;

  const onSigint = () => {
    cancelled = true;
    rl.close();
  };
  rl.once('SIGINT', onSigint);

  const questionText = `${style.cyan('?')} ${style.bold(params.message)} ${style.dim(`[${params.defaultValue}]`)}: `;

  try {
    let answer = '';
    try {
      answer = await rl.question(questionText);
    } catch (err) {
      if (cancelled || (err instanceof Error && err.name === 'AbortError')) {
        if (output.isTTY) {
          output.write(`\r\x1b[2K${style.red('✖')} ${style.bold(params.message)} ${style.dim('· Cancelled')}\n`);
        }
        throw new PromptCancelledError();
      }
      throw err;
    }

    if (cancelled) {
      if (output.isTTY) {
        output.write(`\r\x1b[2K${style.red('✖')} ${style.bold(params.message)} ${style.dim('· Cancelled')}\n`);
      }
      throw new PromptCancelledError();
    }

    const value = answer.trim() || params.defaultValue;
    if (output.isTTY) {
      const cols = output.columns || 80;
      const rows = countVisualRows([`${questionText}${answer}`], cols);
      clearRenderedLines(output, rows);
      output.write(`${style.green('✔')} ${style.bold(params.message)} ${style.dim('·')} ${style.cyan(value)}\n`);
    }
    return value;
  } finally {
    rl.removeListener('SIGINT', onSigint);
    rl.close();
  }
}

export async function promptSelect<T extends string>(params: {
  message: string;
  options: readonly SelectOption<T>[];
  defaultValue: T;
  streams?: PromptStreams;
}): Promise<T> {
  if (params.options.length === 0) {
    throw new Error(`promptSelect("${params.message}") requires at least one option.`);
  }

  const input = params.streams?.input ?? process.stdin;
  const output = params.streams?.output ?? process.stdout;
  const color = resolveColorEnabled(output, params.streams?.color);
  const style = createStyler(color);

  const defaultIdx = params.options.findIndex((o) => o.value === params.defaultValue);
  let cursor = defaultIdx >= 0 ? defaultIdx : 0;

  if (!hasRawMode(input)) {
    return params.options[cursor]!.value;
  }

  ensureKeypressEvents(input);

  const wasRaw = Boolean(input.isRaw);
  const cols = () => output.columns || 80;
  let lastRowCount = 0;

  const buildLines = (): string[] => {
    const header = `${style.cyan('?')} ${style.bold(params.message)} ${style.dim('(↑/↓ to move, Enter to select)')}`;
    const items = params.options.map((opt, idx) => {
      const active = idx === cursor;
      const pointer = active ? style.cyan('❯ ●') : style.dim('  ○');
      const label = active ? style.cyan(style.bold(opt.label)) : opt.label;
      const hint = opt.hint ? `  ${style.dim(opt.hint)}` : '';
      return `${pointer} ${label}${hint}`;
    });
    return [header, ...items];
  };

  const render = () => {
    if (lastRowCount > 0) {
      clearRenderedLines(output, lastRowCount);
    }
    const lines = buildLines();
    output.write(`${lines.join('\n')}\n`);
    lastRowCount = countVisualRows(lines, cols());
  };

  return await new Promise<T>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      input.removeListener('keypress', onKeypress);
      output.write('\x1b[?25h');
      if (!wasRaw && hasRawMode(input)) {
        input.setRawMode(false);
      }
      input.pause();
    };

    const finishSelect = () => {
      if (settled) return;
      settled = true;
      const selected = params.options[cursor]!;
      clearRenderedLines(output, lastRowCount);
      output.write(
        `${style.green('✔')} ${style.bold(params.message)} ${style.dim('·')} ${style.cyan(selected.label)}\n`,
      );
      cleanup();
      resolve(selected.value);
    };

    const finishCancel = () => {
      if (settled) return;
      settled = true;
      clearRenderedLines(output, lastRowCount);
      output.write(
        `${style.red('✖')} ${style.bold(params.message)} ${style.dim('· Cancelled')}\n`,
      );
      cleanup();
      reject(new PromptCancelledError());
    };

    const onKeypress = (str: string | undefined, key: Key | undefined) => {
      if (settled) return;
      const name = key?.name;
      const ctrl = Boolean(key?.ctrl);

      if ((ctrl && name === 'c') || str === '\u0003' || name === 'escape') {
        finishCancel();
        return;
      }

      if (name === 'return' || name === 'enter') {
        finishSelect();
        return;
      }

      if (name === 'up' || name === 'k') {
        cursor = (cursor - 1 + params.options.length) % params.options.length;
        render();
        return;
      }

      if (name === 'down' || name === 'j') {
        cursor = (cursor + 1) % params.options.length;
        render();
        return;
      }

      if (name === 'home') {
        cursor = 0;
        render();
        return;
      }

      if (name === 'end') {
        cursor = params.options.length - 1;
        render();
        return;
      }

      if (str && /^[1-9]$/.test(str)) {
        const numericIdx = Number(str) - 1;
        if (numericIdx >= 0 && numericIdx < params.options.length) {
          cursor = numericIdx;
          render();
        }
      }
    };

    try {
      input.setRawMode(true);
      input.resume();
      output.write('\x1b[?25l');
      input.on('keypress', onKeypress);
      render();
    } catch (err) {
      cleanup();
      reject(err);
    }
  });
}

export async function promptConfirm(params: {
  message: string;
  defaultValue: boolean;
  streams?: PromptStreams;
}): Promise<boolean> {
  const input = params.streams?.input ?? process.stdin;
  const output = params.streams?.output ?? process.stdout;
  const color = resolveColorEnabled(output, params.streams?.color);
  const style = createStyler(color);

  let value = params.defaultValue;

  if (!hasRawMode(input)) {
    return value;
  }

  ensureKeypressEvents(input);

  const wasRaw = Boolean(input.isRaw);
  const cols = () => output.columns || 80;
  let lastRowCount = 0;

  const buildLines = (): string[] => {
    const yesLabel = value ? style.cyan(style.bold('● Yes')) : style.dim('○ Yes');
    const noLabel = !value ? style.cyan(style.bold('● No')) : style.dim('○ No');
    return [
      `${style.cyan('?')} ${style.bold(params.message)} ${yesLabel} ${style.dim('/')} ${noLabel} ${style.dim('(←/→, y/n, Enter)')}`,
    ];
  };

  const render = () => {
    if (lastRowCount > 0) {
      clearRenderedLines(output, lastRowCount);
    }
    const lines = buildLines();
    output.write(`${lines.join('\n')}\n`);
    lastRowCount = countVisualRows(lines, cols());
  };

  return await new Promise<boolean>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      input.removeListener('keypress', onKeypress);
      output.write('\x1b[?25h');
      if (!wasRaw && hasRawMode(input)) {
        input.setRawMode(false);
      }
      input.pause();
    };

    const finishConfirm = (result: boolean) => {
      if (settled) return;
      settled = true;
      clearRenderedLines(output, lastRowCount);
      output.write(
        `${style.green('✔')} ${style.bold(params.message)} ${style.dim('·')} ${style.cyan(result ? 'Yes' : 'No')}\n`,
      );
      cleanup();
      resolve(result);
    };

    const finishCancel = () => {
      if (settled) return;
      settled = true;
      clearRenderedLines(output, lastRowCount);
      output.write(
        `${style.red('✖')} ${style.bold(params.message)} ${style.dim('· Cancelled')}\n`,
      );
      cleanup();
      reject(new PromptCancelledError());
    };

    const onKeypress = (str: string | undefined, key: Key | undefined) => {
      if (settled) return;
      const name = key?.name;
      const ctrl = Boolean(key?.ctrl);

      if ((ctrl && name === 'c') || str === '\u0003' || name === 'escape') {
        finishCancel();
        return;
      }

      if (name === 'return' || name === 'enter') {
        finishConfirm(value);
        return;
      }

      if (name === 'y' || str === 'y' || str === 'Y') {
        value = true;
        render();
        return;
      }

      if (name === 'n' || str === 'n' || str === 'N') {
        value = false;
        render();
        return;
      }

      if (
        name === 'left' ||
        name === 'right' ||
        name === 'up' ||
        name === 'down' ||
        name === 'h' ||
        name === 'l' ||
        name === 'j' ||
        name === 'k' ||
        name === 'tab'
      ) {
        value = !value;
        render();
      }
    };

    try {
      input.setRawMode(true);
      input.resume();
      output.write('\x1b[?25l');
      input.on('keypress', onKeypress);
      render();
    } catch (err) {
      cleanup();
      reject(err);
    }
  });
}
