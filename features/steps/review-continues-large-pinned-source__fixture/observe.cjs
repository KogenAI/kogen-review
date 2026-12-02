const assert = require('node:assert/strict');
function check(row, want) {
  assert.ok(row, 'missing replay result');
  for (const [key, value] of Object.entries(want)) {
    if (key === 'maxPost') {
      assert.ok(Number.isInteger(row.post) && row.post >= 1 && row.post <= value, `post-target requests: ${row.post}, maximum ${value}`);
    } else assert.equal(row[key], value, `${key}: got ${JSON.stringify(row[key])}, expected ${JSON.stringify(value)}; replay ${JSON.stringify(row)}`);
  }
}
module.exports = check;
if (require.main === module) {
  try { check(JSON.parse(process.argv[2]), JSON.parse(process.argv[3])); }
  catch (e) { console.error(e.message.split('; replay')[0].split('\n')[0]); process.exitCode = 1; }
}
