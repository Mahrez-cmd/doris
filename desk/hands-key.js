// The header the front desk sends with every call to her hands (see computer/hands.js). The key itself is kept in
// the file hands-key next to the code folders, on both machines, and is never in the code, the logs or the repo.
'use strict';
const fs = require('fs'), path = require('path');
const FILE = process.env.DORIS_HANDS_KEY_FILE || path.join(__dirname, '..', 'hands-key');
function header() { try { const k = fs.readFileSync(FILE, 'utf8').trim(); return k ? { 'x-doris-key': k } : {}; } catch { return {}; } }
module.exports = { header };
