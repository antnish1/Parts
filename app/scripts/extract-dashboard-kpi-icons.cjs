/* Extract only the eight known dashboard PNG assets from the committed ZIP.
   Runs before Vite dev/build; Node built-ins only. */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const source = path.resolve(__dirname, '../public/dashboard_icons.zip');
const target = path.resolve(__dirname, '../public/dashboard-kpi-icons');
const names = new Set(['orders.png','active_branches.png','loaded_parts.png','approvers.png','user_profiles.png','comments.png','pending_orders.png','processed_orders.png']);
if (!fs.existsSync(source)) throw new Error('Missing dashboard KPI icon archive: '+source);
const zip = fs.readFileSync(source);
fs.mkdirSync(target, {recursive:true});
let offset=0;
const extracted = new Set();
while(offset+30<=zip.length && zip.readUInt32LE(offset)===0x04034b50) {
  const flags=zip.readUInt16LE(offset+6);
  const method=zip.readUInt16LE(offset+8);
  const compressedSize=zip.readUInt32LE(offset+18);
  const nameLength=zip.readUInt16LE(offset+26);
  const extraLength=zip.readUInt16LE(offset+28);
  const name=zip.subarray(offset+30,offset+30+nameLength).toString('utf8');
  const start=offset+30+nameLength+extraLength;
  if (flags & 8) throw new Error('Unsupported ZIP data descriptor: '+name);
  if (start+compressedSize>zip.length) throw new Error('Truncated ZIP entry: '+name);
  if (names.has(name)) {
    const data=zip.subarray(start,start+compressedSize);
    const bytes=method===8?zlib.inflateRawSync(data):method===0?data:null;
    if (!bytes || bytes.readUInt32BE(0)!==0x89504e47) throw new Error('Invalid PNG in dashboard archive: '+name);
    fs.writeFileSync(path.join(target,name),bytes);
    extracted.add(name);
  }
  offset=start+compressedSize;
}
for (const name of names) if (!extracted.has(name)) throw new Error('Missing dashboard KPI icon: '+name);
console.log('Prepared '+extracted.size+' dashboard KPI icons');
