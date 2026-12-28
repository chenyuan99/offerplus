import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'

// Run under a private Xvfb display. Pin by ID in a fresh profile before startup.
// Chrome grants temporary access only on a browser UI gesture.
export async function launch(extension, args) {
  const manifest = JSON.parse(readFileSync(join(extension, 'manifest.json')))
  const profile = mkdtempSync(join(tmpdir(), 'offerplus-'))
  const key = manifest.key ? Buffer.from(manifest.key, 'base64') : extension
  const hash = createHash('sha256').update(key).digest('hex').slice(0, 32)
  const id = [...hash].map((c) => 'abcdefghijklmnop'[Number.parseInt(c, 16)]).join('')
  mkdirSync(join(profile, 'Default'), { recursive: true })
  writeFileSync(
    join(profile, 'Default/Preferences'),
    JSON.stringify({ extensions: { ui: { developer_mode: true }, pinned_extensions: [id] } }),
  )
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    executablePath: process.env.CHROMIUM_147,
    headless: false,
    viewport: null,
    args: [
      ...args,
      '--window-position=0,0',
      '--disable-extensions-except=' + extension,
      '--load-extension=' + extension,
    ],
  })
  context.on('close', () => rmSync(profile, { force: true, recursive: true, maxRetries: 5 }))
  return context
}

// Chrome changes the position when it pins its own panel control. Match the
// packaged Owl artwork inside the browser toolbar, above the page and panel.
export async function toolbar() {
  for (let attempt = 0; attempt < 30; attempt++) {
    const pixels = execFileSync('/usr/bin/import', [
      '-window',
      'root',
      '-crop',
      '400x58+900+40',
      '-depth',
      '8',
      'rgb:-',
    ])
    const xs = [],
      ys = []
    for (let i = 0; i < pixels.length; i += 3) {
      if (pixels[i] === 134 && pixels[i + 1] === 31 && pixels[i + 2] === 65) {
        xs.push((i / 3) % 400)
        ys.push(Math.floor(i / 1200))
      }
    }
    if (xs.length >= 30 && xs.length < 300 && Math.max(...xs) - Math.min(...xs) < 24) {
      const x = 900 + Math.round((Math.max(...xs) + Math.min(...xs)) / 2)
      const y = 40 + Math.round((Math.max(...ys) + Math.min(...ys)) / 2)
      console.log('Clicking native OfferPlus button', x, y)
      execFileSync('/usr/bin/xdotool', ['mousemove', String(x), String(y), 'click', '1'])
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('Pinned OfferPlus icon missing from the private Xvfb toolbar')
}

export function registerToolbar(runPanel) {
  test('A signed-out toolbar click opens local review without sharing', () => runPanel())
}
