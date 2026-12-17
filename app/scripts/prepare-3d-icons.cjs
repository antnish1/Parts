// Extract only the approved PNG entries from the committed ZIP archives.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const root = path.resolve(__dirname, '../public');
const expected = new Set('dashboard new-order orders-track parts-diary approvals credit-dispatch inventory reports developer manager pending queue search master payments user-access delayed-vor ta-da engine-breaker docket-scanner uploads'.split(' ').map(x => x + '.png'));
const images = new Map();
for (const archive of ['jcb_parts_3d_icons_only.zip', 'jcb_missing_3d_icons.zip']) {
  const b = fs.readFileSync(path.join(root, archive));
  let end = b.length - 22;
  while (end >= Math.max(0, b.length - 65557) && b.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0 || b.readUInt32LE(end) !== 0x06054b50) throw new Error('Invalid ZIP: ' + archive);
  const count = b.readUInt16LE(end + 10);
  let pos = b.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    if (b.readUInt32LE(pos) !== 0x02014b50) throw new Error('Invalid ZIP directory');
    const flags = b.readUInt16LE(pos + 8), method = b.readUInt16LE(pos + 10);
    const compressed = b.readUInt32LE(pos + 20), size = b.readUInt32LE(pos + 24);
    const nameLen = b.readUInt16LE(pos + 28), extra = b.readUInt16LE(pos + 30), comment = b.readUInt16LE(pos + 32);
    const offset = b.readUInt32LE(pos + 42);
    const name = path.basename(b.toString('utf8', pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extra + comment;
    if (!expected.has(name)) continue;
    if (images.has(name) || flags & 1 || size > 5 * 1024 * 1024 || b.readUInt32LE(offset) !== 0x04034b50) throw new Error('Invalid icon entry: ' + name);
    const start = offset + 30 + b.readUInt16LE(offset + 26) + b.readUInt16LE(offset + 28);
    const raw = b.subarray(start, start + compressed);
    const png = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: 5 * 1024 * 1024 }) : null;
    if (!png || png.length !== size || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Invalid PNG: ' + name);
    images.set(name, png);
  }
}
const missing = [...expected].filter(name => !images.has(name));
if (missing.length) throw new Error('Missing 3D icons: ' + missing.join(', '));
const out = path.join(root, 'icons/3d');
fs.mkdirSync(out, { recursive: true });
for (const [name, png] of images) fs.writeFileSync(path.join(out, name), png);
console.log('Prepared ' + images.size + ' portal 3D icons.');
