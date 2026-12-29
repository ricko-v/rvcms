import { defineConfig } from 'astro/config';

const site = process.env.DOCS_SITE_URL || 'https://ricko-v.github.io';
const base = process.env.DOCS_BASE_PATH || '/';

export default defineConfig({
  site,
  base,
  output: 'static',
  markdown: {
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark-dimmed',
      },
      wrap: false,
    },
  },
});
