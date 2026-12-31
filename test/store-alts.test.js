const test = require('node:test');
const assert = require('node:assert/strict');
const { altProblems } = require('../lib/store/alts');

test('an unquoted alt with ": " is reported as a YAML mapping', () => {
  const yaml = 'title: x\nalts:\n  - ארבעה שלבים: בוחרים חוט\n  - תמונה רגילה\n';
  const problems = altProblems(yaml);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /mapping/);
});

test('a quoted alt with ": " and a normal list pass', () => {
  const yaml = 'alts:\n  - "שלבים: בוחרים חוט"\n  - תמונה רגילה\n';
  assert.deepEqual(altProblems(yaml), []);
});

test('alt entries that are empty, JSON or \\u escaped are reported', () => {
  const yaml = 'alts:\n  - \n  - {"x":1}\n  - \\u05D0\\u05E8\\u05D1\\u05E2\\u05D4\n';
  const problems = altProblems(yaml);
  assert.equal(problems.length, 3);
});

test('altProblems ignores lines after the alts block', () => {
  const yaml = 'alts:\n  - תמונה\ngallery:\n  - a: b\n';
  assert.deepEqual(altProblems(yaml), []);
});
