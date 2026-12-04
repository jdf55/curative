import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        name: 'دوائي — تذكير الأدوية',
        short_name: 'دوائي',
        description: 'تذكير بمواعيد الأدوية، ومساعد ذكي يقرأ علبة الدواء والوصفة، وتنبيه للتداخلات.',
        lang: 'ar',
        dir: 'rtl',
        start_url: '/today',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F7F3EC',
        theme_color: '#0B5D45',
        categories: ['health', 'medical', 'lifestyle'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
    }),
  ],
  build: { target: 'es2020', sourcemap: false },
  test: { include: ['shared/**/*.test.ts', 'src/**/*.test.ts'] },
} as never);
