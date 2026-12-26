// Run on a freshly unpacked, tested OfferPlus preview. Keep the public key across updates.
import { createHash, generateKeyPairSync } from 'node:crypto'
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = fileURLToPath(new URL('./.output/tested', import.meta.url))
const destination = fileURLToPath(new URL('./.output/pilot', import.meta.url))
const api = new URL(process.env.OFFERPLUS_API_ORIGIN || 'https://preview.invalid')
if (api.href !== api.origin + '/' || api.protocol !== 'https:' || api.hostname.endsWith('.invalid') ||
    api.hostname.includes('*')) throw new Error('Set OFFERPLUS_API_ORIGIN to the HTTPS project origin')
const readManifest = (dir) => JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
const manifest = readManifest(source)
if (manifest.name !== 'OfferPlus – Job Application Tracker' || manifest.host_permissions?.length !== 1 ||
    manifest.host_permissions[0] !== 'https://preview.invalid/*')
  throw new Error('Expected an unpacked OfferPlus offline preview')

function pilotKey() {
  if (existsSync(destination)) {
    const previous = readManifest(destination)
    if (previous.name !== 'OfferPlus · Connected pilot' || !previous.key ||
        previous.host_permissions?.[0] !== api.origin + '/*')
      throw new Error('Choose a separate directory for each pilot and API origin')
    return previous.key
  }
  // Chrome needs only the public SPKI to keep the same ID across unpacked installs.
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
}

manifest.key = pilotKey()
manifest.name = 'OfferPlus · Connected pilot'
manifest.host_permissions = [api.origin + '/*']
cpSync(source, destination, { recursive: true, filter: (path) => path !== join(source, 'manifest.json') })
writeFileSync(join(destination, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
const digest = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex')
const id = Array.from(digest.slice(0, 32), (digit) => 'abcdefghijklmnop'[Number.parseInt(digit, 16)]).join('')
console.log('https://' + id + '.chromiumapp.org/offerplus')
