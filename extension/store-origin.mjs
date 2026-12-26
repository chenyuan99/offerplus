import assert from 'node:assert/strict'
import ts from 'typescript'

export const storeOrigin = 'https://www.offerplus.io'

// Inspect literal URLs in the built worker without executing the bundle.
// The protocol prefix used to construct API requests is not a complete URL.
export function verifyStoreOrigin(source) {
  const worker = ts.createSourceFile('background.js', source, ts.ScriptTarget.Latest)
  const urls = new Set()
  function visit(node) {
    if (ts.isStringLiteralLike(node) && URL.canParse(node.text)) {
      const { protocol } = new URL(node.text)
      if (protocol === 'https:' || protocol === 'http:') urls.add(node.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(worker)
  assert.deepEqual([...urls], [storeOrigin], 'Unexpected web URL in the Chrome worker')
}
