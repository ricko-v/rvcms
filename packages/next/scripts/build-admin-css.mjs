import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/postcss';
import postcss from 'postcss';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');
const srcPath = resolve(pkgRoot, 'src/admin/styles.css');
const outPath = resolve(pkgRoot, 'dist/admin/styles.css');

const source = await readFile(srcPath, 'utf8');
const result = await postcss([tailwindcss({ base: resolve(pkgRoot, 'src/admin') })]).process(
  source,
  {
    from: srcPath,
    to: outPath,
  },
);

if (!result.css.trim()) {
  throw new Error('Compiled admin CSS output is empty.');
}

await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, result.css, 'utf8');
console.log(
  `CSS dist/admin/styles.css (${(Buffer.byteLength(result.css, 'utf8') / 1024).toFixed(2)} KB)`,
);
