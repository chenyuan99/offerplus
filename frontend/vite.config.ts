import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'offerplus-install-icons',
      apply: 'build',
      generateBundle() {
        // Keep one vector source for each shape. iOS applies its own corner mask.
        for (const [name, width, shape] of [
          ['icon-192', 192, 'icon'],
          ['icon-512', 512, 'icon'],
          ['icon-maskable-512', 512, 'icon-maskable'],
          ['apple-touch-icon', 180, 'icon-maskable'],
        ] as const) {
          const svg = readFileSync(`public/icons/${shape}.svg`);
          const image = new Resvg(svg, { fitTo: { mode: 'width', value: width } });
          this.emitFile({ type: 'asset', fileName: `icons/${name}.png`, source: image.render().asPng() });
        }
      },
    },
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      // Keep the existing manifest link and production-only registration.
      manifest: false,
      injectRegister: false,
      injectManifest: {
        globPatterns: ['index.html', 'offline.html', 'manifest.webmanifest', 'icons/*.{svg,png}', 'assets/**/*.{js,css,woff2,png,svg,webp}'],
      },
    }),
  ],
  //= openspec/changes/restore-registration/specs/registration/spec.md#requirement-working-registration-form
  //# The production app SHALL render email and password registration with Google and GitHub options at /register for signed-out visitors.
  // Supabase Auth UI bundles its own React dependency. Hooks must use the renderer's instance.
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  envPrefix: 'NEXT_PUBLIC_',
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
});
