import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  manifestVersion: 3,
  modules: ['@wxt-dev/module-svelte'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'Context Grabber – AI Bug Reports',
    description:
      'Capture browser errors, failed requests and selected elements. Review a local bug report and share it with your coding tools.',
    permissions: ['activeTab', 'storage', 'clipboardWrite'],
    host_permissions: ['<all_urls>'],
    action: {
      default_title: 'Context Grabber',
    },
  },
});
