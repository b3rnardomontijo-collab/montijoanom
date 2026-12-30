// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

// Static-first build. Deployable to Cloudflare Pages (build: `npm run build`, output: `dist`)
// and Vercel (`vercel.json` runs the same build).
export default defineConfig({
  site: 'https://montijoanom.vercel.app',
  output: 'static',
  trailingSlash: 'ignore',
  compressHTML: true,
  build: { inlineStylesheets: 'auto' },
  vite: {
    plugins: [tailwindcss()],
  },
});
