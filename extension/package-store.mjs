// The default build is deliberately offline. Only this command produces a store upload.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { zip as buildZip } from 'wxt'
import { storeOrigin, verifyStoreOrigin } from './store-origin.mjs'

const api = process.env.OFFERPLUS_API_ORIGIN
assert.match(api ?? '', /^https:\/\/[a-z0-9]{20}\.supabase\.co$/, 'Expected a Supabase project origin')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const filename = `offerplus-chrome-${version}-chrome.zip`
const zip = '.output/' + filename
const out = '.output/store'
mkdirSync(out, { recursive: true })
for (const path of [zip, out + '/' + filename, out + '/SHA256SUMS']) rmSync(path, { force: true })
process.env.OFFERPLUS_WEB_ORIGIN = storeOrigin
await buildZip({ browser: 'chrome' })
const unzip = (...args) => execFileSync('/usr/bin/unzip', args, { encoding: 'utf8' })
const files = unzip('-Z1', zip).trim().split('\n')
assert.equal(files.length, new Set(files).size)
const manifest = JSON.parse(unzip('-p', zip, 'manifest.json'))
assert.equal(manifest.version, version)
assert.equal(manifest.manifest_version, 3)
assert.equal(manifest.name, 'OfferPlus – Job Application Tracker')
assert.ok(manifest.description.length <= 132)
assert.deepEqual(manifest.host_permissions, [api + '/*'])
assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'identity', 'scripting', 'sidePanel', 'storage'])
assert.deepEqual(manifest.externally_connectable, { matches: [storeOrigin + '/*'] })
assert.equal(manifest.side_panel.default_path, 'sidepanel.html')
for (const key of ['key', 'update_url', 'content_scripts', 'optional_permissions', 'optional_host_permissions'])
  assert.ok(!(key in manifest), key)
assert.equal(manifest.action.default_popup, undefined)
const required = ['manifest.json', 'sidepanel.html', 'background.js', 'capture.js', 'preview.js', 'review.js',
  ...[16, 20, 24, 32, 48, 128].map(size => `icons/owlffer-${size}.png`)]
for (const file of required) assert.ok(files.includes(file), file)
for (const file of files) {
  assert.ok(required.includes(file) || /^(chunks\/(sidepanel|style)-[\w-]+\.js|assets\/(sidepanel|style)-[\w-]+\.css)$/.test(file), file)
  if (!file.endsWith('.png')) {
    const text = unzip('-p', zip, file)
    assert.doesNotMatch(text, /preview\.invalid|pilot\.test|sb_secret_|service_role|BEGIN PRIVATE KEY|eyJhbGciOi/)
    if (file === 'background.js') verifyStoreOrigin(text)
  }
}
const sha = createHash('sha256').update(readFileSync(zip)).digest('hex')
renameSync(zip, out + '/' + filename)
writeFileSync(out + '/SHA256SUMS', sha + '  ' + filename + '\n')
console.log('Store upload:', out + '/' + filename, sha)
