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
        // Chrome recommends 16 transparent pixels on each side of the 128px store icon.
        const source = size === 128
          ? `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><image x="16" y="16" width="96" height="96" href="data:image/svg+xml;base64,${svg.toString('base64')}"/></svg>`
          : svg
        const image = new Resvg(source, { fitTo: { mode: 'width', value: size } })
        writeFileSync(absoluteSrc, image.render().asPng())
        files.push({ absoluteSrc, relativeDest: icons[size] })
      }
    },
  },
  manifest: {
    name: 'OfferPlus – Job Application Tracker',
    description: 'Save jobs, check past applications, review reapplication restrictions and see historical H-1B filings as you browse job listings.',
    icons,
    action: { default_icon: icons },
    minimum_chrome_version: '116',
    permissions: ['activeTab', 'scripting', 'identity', 'sidePanel', 'storage'],
    externally_connectable: { matches: [site.origin + '/*'] },
    host_permissions: [api.origin + '/*'],
  },
  vite: () => ({
    // Resolve JSX for the shared artwork from this build's own installation.
    esbuild: { jsx: 'automatic' },
    resolve: { dedupe: ['react', 'react-dom'] },
    define: { __WEB__: JSON.stringify(site.origin) },
  }),
})
