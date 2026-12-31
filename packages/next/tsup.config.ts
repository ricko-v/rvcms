import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
      'api/index': 'src/api/index.ts',
    },
    format: ['esm'],
    dts: true,
    sourcemap: true,
    clean: false,
  },
  {
    entry: {
      'admin/index': 'src/admin/index.tsx',
    },
    format: ['esm'],
    dts: true,
    sourcemap: true,
    clean: false,
    banner: {
      js: '"use client";',
    },
    external: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'next',
      'antd',
      '@ant-design/icons',
      '@ant-design/cssinjs',
      '@tiptap/react',
      '@tiptap/starter-kit',
      '@tiptap/extension-image',
      '@tiptap/pm',
    ],
  },
  {
    entry: {
      'visual-editing/index': 'src/visual-editing/index.tsx',
    },
    format: ['esm'],
    dts: true,
    sourcemap: true,
    clean: false,
    banner: {
      js: '"use client";',
    },
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  },
  {
    entry: {
      'themes/client': 'src/themes/client.tsx',
    },
    format: ['esm'],
    dts: true,
    sourcemap: true,
    clean: false,
    banner: {
      js: '"use client";',
    },
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  },
  {
    entry: {
      'themes/index': 'src/themes/index.tsx',
    },
    format: ['esm'],
    dts: true,
    sourcemap: true,
    clean: false,
    external: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      '@rvcms/core',
      './client.js',
      '../visual-editing/index.js',
    ],
  },
]);
