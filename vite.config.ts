import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // Capacitor's minWebViewVersion is 89 (capacitor.config.ts): older WebViews get the "unsupported"
    // page instead of the app, so a legacy (SystemJS + polyfills) bundle would never be used. Targeting
    // Chrome 89 keeps the syntax compatible without shipping a second copy of every chunk (BUG-022).
    target: ['chrome89', 'safari16'],
  },
});
