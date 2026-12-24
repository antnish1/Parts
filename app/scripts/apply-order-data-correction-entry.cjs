const fs = require('fs');
const path = require('path');

const filePath = path.resolve(__dirname, '../src/features/orders/OrderDetailPage.tsx');
let source = fs.readFileSync(filePath, 'utf8');

const marker = `        <button type="button" className="h-8 rounded-md border border-[#cfd8e3] bg-white px-3 text-xs font-medium text-[#0f172a] hover:bg-[#f3f8ff]" disabled={isBlockingAction} onClick={() => navigate(-1)}>Back</button>`;
const replacement = `        {(role === 'manager' || role === 'director' || role === 'developer') ? <button type="button" className="order-detail-correct-data h-8 rounded-md border border-[#ffd32a] bg-[#ffd32a] px-3 text-xs font-bold text-[#151515] hover:bg-[#d4a900] hover:border-[#d4a900]" disabled={isBlockingAction} onClick={() => navigate(\`/orders/\${orderId}/correct\`)}>Correct Data</button> : null}\n${marker}`;

// The redesigned footer already provides the role-gated Correct Data action.
const redesignedFooter = source.includes('className="order-detail-correct"');
if (!redesignedFooter && !source.includes(replacement)) {
  if (!source.includes(marker)) throw new Error('Order Detail action marker not found');
  source = source.replace(marker, replacement);
  fs.writeFileSync(filePath, source);
}

console.log('Order correction entry applied.');
