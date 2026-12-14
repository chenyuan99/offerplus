import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

function read(name) {
  return JSON.parse(readFileSync(new URL('../src/interview/' + name, import.meta.url), 'utf8'));
}

function verified() {
  const records = read('problems.json');
  const fingerprints = new Map(Object.entries(read('approved.json')));
  if (!Array.isArray(records) || !records.length || records.length !== fingerprints.size) return false;
  return records.every(record => {
    const canonical = JSON.stringify(record, Object.keys(record).sort());
    const digest = createHash('sha256').update(canonical).digest('hex');
    return fingerprints.get(record.slug) === digest && fingerprints.delete(record.slug);
  });
}

try {
  if (!verified()) process.exitCode = 1;
} catch {
  process.exitCode = 1;
}
if (process.exitCode) console.error('Interview catalog differs from the reviewed exercise list.');
