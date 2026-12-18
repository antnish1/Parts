// Extract only the approved PNG entries from the committed ZIP archives.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const root = path.resolve(__dirname, '../public');
const expected = new Set('dashboard new-order orders-track parts-diary approvals credit-dispatch inventory reports developer manager pending queue search master payments user-access delayed-vor ta-da engine-breaker docket-scanner uploads'.split(' ').map(x => x + '.png'));
const images = new Map();

// New transparent PNG artwork from files.zip. Keys match the existing route
// registry; the original approved archives remain as fallback assets.
const replacementFiles = {
  'd8c86a4635f0b9d4bb214377b4068f5c.png': 'engine-breaker.png',
  'b8f8cf7ab526083480fc463c0b1f05f3.png': 'docket-scanner.png',
  '9664ca2ea2a6892106aff750db727cb7.png': 'delayed-vor.png',
  'c9ee6601f05809d1d12bb258e7dfb6bd.png': 'user-access.png',
  '93bd6c2508f1cc646a0263a0da247136.png': 'search.png',
  'cde9b5ce5d41f5b1d6755555cb0485ea.png': 'reports.png',
  'c8d881d85bf1eb1b86ce69aa2c2973a7.png': 'orders-track.png',
  'bfbfe341494efc4259ded0971e887ab2.png': 'pending.png',
  'ee2c8c9b1130e7b5412946225f572d98.png': 'payments.png',
  '5a32e4feb87427f9bebbd8dd7e2c08b2.png': 'parts-diary.png',
  'ffc4ace8eaa3c85b11d6735a39748a65.png': 'queue.png',
  'f165cc7f5e53bb412cbf3675363009f5.png': 'new-order.png',
  '0f26766766900c937177d3ba0e04c61c.png': 'master.png',
  'b84786b8f30bbb06cb2c8c8fcec0e37a.png': 'manager.png',
  '1c82b5537cf45a920d674a1a280e7ac8.png': 'inventory.png',
  'd19554b5c0a8c7444f9d4df3cd3c5e16.png': 'developer.png',
  '2091b34d6d9a407fdfc9b4438efea91d.png': 'dashboard.png',
  '4f45dbea874943b5d4a6c510139e8ef7.png': 'approvals.png',
  '796b59d9832c65f3afb0c1c615f1d6f1.png': 'credit-dispatch.png',
  '7e1ab7e49bd29a95177463994f57bbfb.png': 'uploads.png',
  '24adc4ea021f12d9dd1f0e059782b558.png': 'ta-da.png',
};

for (const archive of ['jcb_parts_3d_icons_only.zip', 'jcb_missing_3d_icons.zip', 'files.zip']) {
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
    const outputName = archive === 'files.zip' ? replacementFiles[name] : name;
    if (!outputName || !expected.has(outputName)) continue;
    if ((archive === 'files.zip' && Object.values(replacementFiles).filter(x => x === outputName).length !== 1) || flags & 1 || size > 5 * 1024 * 1024 || b.readUInt32LE(offset) !== 0x04034b50) throw new Error('Invalid icon entry: ' + name);
    const start = offset + 30 + b.readUInt16LE(offset + 26) + b.readUInt16LE(offset + 28);
    const raw = b.subarray(start, start + compressed);
    const png = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: 5 * 1024 * 1024 }) : null;
    if (!png || png.length !== size || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Invalid PNG: ' + name);
    // Transparent PNG assets in files.zip intentionally replace prior artwork.
    images.set(outputName, png);
  }
}
if (Object.keys(replacementFiles).length !== 21) throw new Error('Expected 21 new icons');
const missing = [...expected].filter(name => !images.has(name));
if (missing.length) throw new Error('Missing 3D icons: ' + missing.join(', '));
const out = path.join(root, 'icons/3d');
fs.mkdirSync(out, { recursive: true });
for (const [name, png] of images) fs.writeFileSync(path.join(out, name), png);
console.log('Prepared ' + images.size + ' portal 3D icons.');
