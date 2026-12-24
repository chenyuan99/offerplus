import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import { defineConfig } from 'wxt'

const api = new URL(process.env.OFFERPLUS_API_ORIGIN ?? 'https://preview.invalid')
if (api.protocol !== 'https:' || api.pathname !== '/' || api.username || api.password)
  throw new Error('Expected HTTPS API origin')
const site = new URL(process.env.OFFERPLUS_WEB_ORIGIN ?? 'https://www.offerplus.io')
if (site.protocol !== 'https:') throw new Error('Expected HTTPS website')

//= openspec/changes/brand-chrome-icon/specs/chrome-extension/spec.md#requirement-extension-icons
//# OfferPlus SHALL package local Owl’ffer PNGs for both the Chrome toolbar and extension identity without changing the popup or requested permissions.
const sizes = [16, 20, 24, 32, 48, 128]
const icons = Object.fromEntries(sizes.map(size => [size, `icons/owlffer-${size}.png`]))

export default defineConfig({
  hooks: {
    'build:publicAssets'({ config }, files) {
      const svg = readFileSync(new URL('../frontend/public/icons/owlffer.svg', import.meta.url))
      for (const size of sizes) {
        // WXT accepts binary public assets by path. Stage them outside the source tree.
        const absoluteSrc = join(config.wxtDir, `owlffer-${size}.png`)
        const image = new Resvg(svg, { fitTo: { mode: 'width', value: size } })
        writeFileSync(absoluteSrc, image.render().asPng())
        files.push({ absoluteSrc, relativeDest: icons[size] })
      }
    },
  },
  manifest: {
    name: 'OfferPlus · Job assistant',
    description: 'Check the selected job, save it privately, and track completed applications.',
    icons,
    action: { default_icon: icons },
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
