// Copies one finished visit to Box through the connector and reads the folder back. Runs on the front desk.
// Usage: node desk/test-box.js VISIT_ID
'use strict';
const fs = require('fs'), path = require('path'), box = require('./box');
const DATA = path.join(__dirname, '..', 'data'), id = process.argv[2];
(async () => {
  const v = JSON.parse(fs.readFileSync(path.join(DATA, 'visits', id + '.json'), 'utf8'));
  const t = Date.now(); const r = await box.saveVisit(v, path.join(DATA, 'shots', id));
  console.log(JSON.stringify(r), `${Date.now() - t}ms`);
  if (!r.ok) process.exit(1);
  const base = await box.connected();
  const items = await (await fetch(`${base}/2.0/folders/${r.folderId}/items?limit=100`)).json();
  console.log('in Box:', items.total_count, 'files:', (items.entries || []).map(e => e.name).join(' '));
  console.log(items.total_count === r.files ? 'RESULT box PASS' : 'RESULT box FAIL');
})();
