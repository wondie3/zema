import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['zema-icon.jpg'],
      manifest: {
        name: 'Zema — Smart Media Player',
        short_name: 'Zema',
        description: 'Glassmorphic smart web media player with synced lyrics and audio-first mode.',
        theme_color: '#0e0c0a',
        background_color: '#0e0c0a',
        display: 'standalone',
        icons: [
          {
            src: '/zema-icon.jpg',
            sizes: '512x512',
            type: 'image/jpeg',
            purpose: 'any maskable'
          }
        ],
        file_handlers: [
          {
            action: '/',
            accept: {
              'audio/*': ['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac'],
              'video/*': ['.mp4', '.webm', '.mov', '.mkv']
            }
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,webmanifest}']
      }
    })
  ]
});
