import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const rawBase = process.env.VITE_BASE_PATH || '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return {
    base: normalizedBase,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'sw-notifications.js',
        ],
        manifest: {
          id: normalizedBase,
          name: "GMAO Field Ledger — Carnet d'Ingénierie & Maintenance",
          short_name: 'GMAO Ledger',
          description: "Carnet d'ingénierie de maintenance industrielle hors-ligne, diagnostic RCA et rapports techniques A4.",
          theme_color: '#F2F4F7',
          background_color: '#F2F4F7',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'portrait',
          lang: 'fr',
          dir: 'ltr',
          categories: ['productivity', 'utilities', 'business'],
          start_url: `${normalizedBase}?source=pwa`,
          scope: normalizedBase,
          shortcuts: [
            {
              name: 'Déclarer Panne / Correctif',
              short_name: 'Correctif',
              description: 'Ouvrir directement l’assistant d’intervention corrective',
              url: `${normalizedBase}?tab=dashboard&action=new_corrective`,
              icons: [{ src: `${normalizedBase}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Calendrier Préventif',
              short_name: 'Préventif',
              description: 'Consulter et valider les gammes préventives du jour',
              url: `${normalizedBase}?tab=preventive`,
              icons: [{ src: `${normalizedBase}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Parc Machines',
              short_name: 'Machines',
              description: 'Consulter le registre, les compteurs et dossiers BOM',
              url: `${normalizedBase}?tab=machines`,
              icons: [{ src: `${normalizedBase}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
          ],
          icons: [
            {
              src: `${normalizedBase}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${normalizedBase}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${normalizedBase}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          navigateFallback: `${normalizedBase}index.html`,
          cleanupOutdatedCaches: true,
          importScripts: [`${normalizedBase}sw-notifications.js`],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/')) {
              return 'react-vendor';
            }
            if (id.includes('node_modules/lucide-react/')) {
              return 'icons-vendor';
            }
            if (id.includes('node_modules/motion') || id.includes('node_modules/framer-motion')) {
              return 'motion-vendor';
            }
            if (id.includes('node_modules/pdfjs-dist/')) {
              return 'pdfjs-vendor';
            }
            if (id.includes('node_modules/jspdf/') || id.includes('node_modules/fflate/') || id.includes('node_modules/canvg/')) {
              return 'jspdf-vendor';
            }
            if (id.includes('node_modules/html2canvas/')) {
              return 'html2canvas-vendor';
            }
            if (id.includes('src/vendor/exceljs') || id.includes('src/vendor/xlsx')) {
              return 'excel-vendor';
            }
          },
        },
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
        exceljs: path.resolve(import.meta.dirname, '../src/vendor/exceljs/index.ts'),
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'motion/react', 'lucide-react'],
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
