import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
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
