/**
 * tests.js – Ghost-Fare regression tests
 * Run with:  node tests.js
 *
 * No external dependencies. Uses Node's built-in assert module.
 */

'use strict';

const assert = require('assert');
const { assess, components } = require('./app.js');

let passed = 0;
let failed = 0;

function test(description, fn) {
  try {
    fn();
    console.log('  \u2713 ' + description);
    passed++;
  } catch (err) {
    console.error('  \u2717 ' + description);
    console.error('    ' + err.message);
    failed++;
  }
}

console.log('\nGhost-Fare tests\n');

/* ------------------------------------------------------------------ */
/* 1. Twin with no confirmed solo land rate                            */
/* ------------------------------------------------------------------ */
console.log('--- Twin occupancy / staleLand ---');

test('twin with blank land: missing includes Solo land rate and staleLand is true', () => {
  const result = assess(['', '30000', '2500'], 'twin', '52000');
  assert.ok(result.missing.some(m => m.startsWith('Solo land rate')),
    'Expected Solo land rate in missing');
  assert.strictEqual(result.staleLand, true, 'Expected staleLand true');
  assert.strictEqual(result.total, null, 'Expected total null while land missing');
});

test('explicitly confirmed solo land may equal the shared rate', () => {
  const result = assess(['52000', '30000', '2500'], 'twin', '52000');
  assert.strictEqual(result.total, 84500);
});

test('twin with a confirmed solo rate different from advertised: staleLand is false', () => {
  /* User entered 46000 as their actual solo rate, different from 52000 */
  const result = assess(['46000', '30000', '2500'], 'twin', '52000');
  assert.strictEqual(result.staleLand, false, 'Expected staleLand false for genuine solo rate');
  assert.strictEqual(result.missing.length, 0, 'Expected no missing items');
  assert.strictEqual(result.total, 78500, 'Expected correct total 46000+30000+2500');
});

/* ------------------------------------------------------------------ */
/* 2. Solo occupancy: advertised land should not trigger staleLand     */
/* ------------------------------------------------------------------ */
console.log('\n--- Solo occupancy ---');

test('solo occupancy: staleLand is false even when value matches advertisedLand', () => {
  const result = assess(['99000', '0', '2500'], 'solo', '99000');
  assert.strictEqual(result.staleLand, false, 'Solo occupancy: staleLand must be false');
  assert.strictEqual(result.total, 101500);
});

test('solo occupancy with all blanks: missing has all three components', () => {
  const result = assess(['', '', ''], 'solo', '');
  assert.strictEqual(result.missing.length, 3);
  assert.strictEqual(result.total, null);
});

/* ------------------------------------------------------------------ */
/* 3. Confirmed zero amounts are valid (e.g. flights included)        */
/* ------------------------------------------------------------------ */
console.log('\n--- Confirmed zero amounts ---');

test('value "0" is confirmed and counts as zero, not missing', () => {
  const result = assess(['99000', '0', '2500'], 'solo', '');
  assert.ok(!result.missing.includes(components[1]),
    'Airfare "0" must not appear in missing');
  assert.strictEqual(result.total, 101500);
});

test('all three confirmed zeros: total is 0, nothing missing', () => {
  const result = assess(['0', '0', '0'], 'solo', '');
  assert.strictEqual(result.missing.length, 0);
  assert.strictEqual(result.total, 0);
});

/* ------------------------------------------------------------------ */
/* 4. Occupancy switching: land must be cleared externally            */
/*    assess() does not clear fields – that is the caller's job.      */
/*    Test ensures that after clearing, the flag correctly signals.   */
/* ------------------------------------------------------------------ */
console.log('\n--- Occupancy switch invalidation ---');

test('after switching solo→twin and clearing land, staleLand is true', () => {
  /* Simulate: user had solo land 99000, switches to twin, land cleared */
  const result = assess(['', '30000', '2500'], 'twin', '52000');
  assert.strictEqual(result.staleLand, true);
  assert.strictEqual(result.total, null);
});

test('after switching twin→solo and entering new rate, staleLand is false', () => {
  /* Simulate: land cleared then user enters fresh solo rate */
  const result = assess(['46000', '30000', '2500'], 'solo', '52000');
  assert.strictEqual(result.staleLand, false);
  assert.strictEqual(result.total, 78500);
});

/* ------------------------------------------------------------------ */
/* 5. Offer name XSS safety                                           */
/*    assess() deals only with numbers; name safety is enforced by    */
/*    the DOM layer using textContent. Test that assess() does not    */
/*    return any name or source string – it only handles amounts.     */
/* ------------------------------------------------------------------ */
console.log('\n--- Name / XSS safety ---');

test('assess() returns no name or source strings (not a vector for injection)', () => {
  const result = assess(['<script>alert(1)</script>', '', ''], 'solo', '');
  /* The raw string is not a valid integer, so it ends up in missing[] */
  assert.ok(result.missing.includes(components[0]),
    'Non-numeric land must appear in missing, never echoed as HTML');
  assert.ok(!Object.values(result).some(v =>
    typeof v === 'string' && v.includes('<script>')),
    'No <script> tag must appear in assess() output values');
  assert.strictEqual(result.total, null);
});

test('assess() missing array contains only the predefined component label, not user input', () => {
  const malicious = '<img src=x onerror=alert(1)>';
  const result = assess([malicious, '0', '0'], 'solo', '');
  /* missing[0] must be the component label, not the raw user string */
  assert.strictEqual(result.missing[0], components[0],
    'Missing label must be the constant component name, not raw user input');
});

/* ------------------------------------------------------------------ */
/* 6. Ranking logic: total comparison                                 */
/* ------------------------------------------------------------------ */
console.log('\n--- Ranking logic ---');

test('two complete solo offers: lower total can be identified', () => {
  const a = assess(['52000', '28000', '2500'], 'solo', '');
  const b = assess(['99000', '0',     '2500'], 'solo', '');
  assert.strictEqual(a.total, 82500);
  assert.strictEqual(b.total, 101500);
  const cheaper = a.total < b.total ? 'a' : 'b';
  assert.strictEqual(cheaper, 'a', 'a should be cheaper');
  assert.strictEqual(Math.abs(a.total - b.total), 19000);
});

test('one offer incomplete: ranking not possible (at least one null)', () => {
  const a = assess(['', '28000', '2500'], 'solo', '');
  const b = assess(['99000', '0', '2500'], 'solo', '');
  assert.strictEqual(a.total, null, 'Incomplete offer must have null total');
  assert.ok(a.total === null || b.total === null, 'Cannot rank when one is null');
});

test('equal totals are detected correctly', () => {
  const a = assess(['80000', '0', '2500'], 'solo', '');
  const b = assess(['79000', '1000', '2500'], 'solo', '1000');
  assert.strictEqual(a.total, b.total, 'Totals must be equal');
});

/* ------------------------------------------------------------------ */
/* 7. Unknown / non-numeric values remain pending                     */
/* ------------------------------------------------------------------ */
console.log('\n--- Pending / unknown handling ---');

test('"Unknown" placeholder string is treated as missing', () => {
  const result = assess(['Unknown', '0', '0'], 'solo', '');
  assert.ok(result.missing.includes(components[0]));
  assert.strictEqual(result.total, null);
});

test('whitespace-only value is treated as missing', () => {
  const result = assess(['   ', '0', '0'], 'solo', '');
  assert.ok(result.missing.includes(components[0]));
});

test('negative number string is treated as missing', () => {
  const result = assess(['-500', '0', '0'], 'solo', '');
  assert.ok(result.missing.includes(components[0]));
});

test('decimal value is treated as missing (integer rupees only)', () => {
  const result = assess(['1500.50', '0', '0'], 'solo', '');
  assert.ok(result.missing.includes(components[0]));
});

/* ------------------------------------------------------------------ */
/* 8. Default occupancy argument                                      */
/* ------------------------------------------------------------------ */
console.log('\n--- Default / edge cases ---');

test('omitting occupancy argument defaults to solo (backward compatible)', () => {
  const result = assess(['50000', '20000', '2500']);
  assert.strictEqual(result.staleLand, false);
  assert.strictEqual(result.total, 72500);
});

test('twin with no advertisedLand: verbatim check is skipped, confirmed rate accepted', () => {
  /* advertisedLand is empty string – no known twin rate to compare against */
  const result = assess(['46000', '30000', '2500'], 'twin', '');
  assert.strictEqual(result.staleLand, false,
    'Without an advertisedLand to compare, confirmed rate must be accepted');
  assert.strictEqual(result.total, 78500);
});

/* ------------------------------------------------------------------ */
/* Summary                                                            */
/* ------------------------------------------------------------------ */
console.log('\n' + (failed ? '\u2718' : '\u2714') +
  ' ' + passed + ' passed, ' + failed + ' failed.\n');

if (failed > 0) process.exit(1);
