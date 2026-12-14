import { defineConfig } from 'wxt'

const api = new URL(process.env.OFFERPLUS_API_ORIGIN ?? 'https://preview.invalid')
if (api.protocol !== 'https:' || api.pathname !== '/' || api.username || api.password)
  throw new Error('Expected HTTPS API origin')
const site = new URL(process.env.OFFERPLUS_WEB_ORIGIN ?? 'https://www.offerplus.io')
if (site.protocol !== 'https:') throw new Error('Expected HTTPS website')
export default defineConfig({
  manifest: {
    name: 'OfferPlus · Job assistant',
    description: 'Check the selected job, save it privately, and track completed applications.',
    minimum_chrome_version: '116',
    permissions: ['activeTab', 'scripting', 'identity', 'storage'],
    host_permissions: [api.origin + '/*'],
  },
  vite: () => ({
    // Resolve JSX for the shared artwork from this build's own installation.
    esbuild: { jsx: 'automatic' },
    resolve: { dedupe: ['react', 'react-dom'] },
    define: { __WEB__: JSON.stringify(site.origin) },
  }),
})
