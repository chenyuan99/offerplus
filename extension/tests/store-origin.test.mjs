import assert from 'node:assert/strict'
import { test } from 'node:test'
import { verifyStoreOrigin } from '../store-origin.mjs'

test('store worker uses only the production web origin', () => {
  verifyStoreOrigin('const site = "https://www.offerplus.io", scheme = "https://"')
})

test('a comment, URL substring or additional host cannot satisfy the store check', () => {
  for (const source of [
    '// https://www.offerplus.io',
    'const site = "https://www.offerplus.io.example.org"',
    'const site = "https://example.org/?next=https://www.offerplus.io"',
    'const site = "https://www.offerplus.io@other.example"',
    'const site = "https://www.offerplus.io", other = "https://example.org"',
  ]) {
    assert.throws(() => verifyStoreOrigin(source), /Unexpected web URL/)
  }
})
