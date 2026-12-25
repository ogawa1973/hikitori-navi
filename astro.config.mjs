import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://hikitori-navi.com',
  output: 'static',
  integrations: [sitemap()],
});
