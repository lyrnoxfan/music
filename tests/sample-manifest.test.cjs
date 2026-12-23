const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const manifest = require('../samples/manifest.js');

test('sample manifest describes every committed WAV byte for byte', () => {
  const dir = path.join(__dirname, '..', 'samples');
  const ids = new Set();
  for (const entry of manifest.files) {
    assert.equal(ids.has(entry.id), false, `duplicate sample id: ${entry.id}`);
    ids.add(entry.id);
    const bytes = fs.readFileSync(path.join(dir, `${entry.id}.wav`));
    assert.equal(bytes.length, entry.bytes, `size: ${entry.id}`);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), entry.sha256, `hash: ${entry.id}`);
  }
  const wavIds = fs.readdirSync(dir).filter(f => f.endsWith('.wav')).map(f => f.slice(0, -4));
  assert.deepEqual([...ids].sort(), wavIds.sort(), 'manifest and committed WAV files must agree');
});
