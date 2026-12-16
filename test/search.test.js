'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { normalize, search, prepareItem, scoreToken, prepare } = require('../src/main/search');
const { History } = require('../src/main/history');

const mk = (type, title, subtitle = 'C:\\x') => prepareItem({ id: `${type}:${title}`, type, title, subtitle, target: subtitle });
const titles = (r) => r.map((x) => x.item.title);

test('arabic normalization: hamza forms, taa marbuta, alef maqsura, tashkeel, tatweel', () => {
  assert.strictEqual(normalize('أحمد'), normalize('احمد'));
  assert.strictEqual(normalize('إدارة'), 'اداره');
  assert.strictEqual(normalize('مُسْتَنَد'), 'مستند');
  assert.strictEqual(normalize('مستشفى'), 'مستشفي');
  assert.strictEqual(normalize('تقريـــر'), 'تقرير');
  assert.strictEqual(normalize('Café'), 'cafe');
});

test('prefix beats substring beats fuzzy', () => {
  const items = [mk('app', 'Notepad++'), mk('app', 'OneNote'), mk('app', 'Notepad'), mk('file', 'annotated.txt')];
  const r = search(items, 'note');
  assert.deepStrictEqual(titles(r).slice(0, 2), ['Notepad', 'Notepad++']);
  assert.ok(titles(r).includes('OneNote'));
});

test('acronyms and camelCase', () => {
  const items = [mk('app', 'Visual Studio Code'), mk('app', 'VLC media player'), mk('project', 'LegendCode')];
  assert.strictEqual(titles(search(items, 'vsc'))[0], 'Visual Studio Code');
  assert.strictEqual(titles(search(items, 'lc'))[0], 'LegendCode');
});

test('fuzzy matches with typos in order, rejects scattered noise', () => {
  assert.ok(scoreToken('chrm', prepare('Google Chrome')));
  assert.strictEqual(scoreToken('zq', prepare('Google Chrome')), null);
  assert.strictEqual(scoreToken('gce', prepare('agbbbbbbbbbbbbbbcbbbbbbbbbbe')), null);
});

test('multi-word queries match all tokens, path tokens count', () => {
  const items = [mk('file', 'report.docx', 'C:\\Users\\me\\Documents\\2026'), mk('file', 'report.docx', 'C:\\Users\\me\\Old'), mk('file', 'budget.xlsx')];
  const r = search(items, 'report 2026');
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].item.subtitle, 'C:\\Users\\me\\Documents\\2026');
});

test('arabic queries find arabic titles regardless of hamza', () => {
  const items = [mk('file', 'إدارة المشاريع.pdf'), mk('file', 'الميزانية.xlsx')];
  assert.strictEqual(titles(search(items, 'اداره'))[0], 'إدارة المشاريع.pdf');
  assert.strictEqual(titles(search(items, 'مشاريع'))[0], 'إدارة المشاريع.pdf');
});

test('highlight indexes point into the original title', () => {
  const [r] = search([mk('app', 'Visual Studio Code')], 'studio');
  assert.deepStrictEqual(r.highlight, [7, 8, 9, 10, 11, 12]);
  const [a] = search([mk('file', 'إدارة.pdf')], 'ادا');
  assert.deepStrictEqual(a.highlight, [0, 1, 2]);
});

test('apps outrank files with the same name; history learns choices', () => {
  const app = mk('app', 'Spotify');
  const file = mk('file', 'spotify.txt');
  assert.strictEqual(search([file, app], 'spot')[0].item, app);

  const h = new History('/nonexistent/h.json');
  h.scheduleSave = () => {};
  const chrome = mk('app', 'Google Chrome');
  const charm = mk('app', 'Charmap');
  assert.strictEqual(search([chrome, charm], 'ch', { history: h })[0].item, charm);
  h.record(chrome, 'ch');
  assert.strictEqual(search([chrome, charm], 'ch', { history: h })[0].item, chrome);
  assert.strictEqual(h.recent(5)[0].id, chrome.id);
});

test('empty query returns nothing; 50k items search stays fast', () => {
  assert.deepStrictEqual(search([mk('app', 'x')], '   '), []);
  const items = [];
  for (let i = 0; i < 50000; i++) items.push(mk('file', `document_${i}_final version ${i % 97}.pdf`, `C:\\Users\\me\\Docs\\${i % 300}`));
  const t = process.hrtime.bigint();
  search(items, 'docfin');
  search(items, 'final 42');
  const ms = Number(process.hrtime.bigint() - t) / 1e6 / 2;
  assert.ok(ms < 150, `search took ${ms.toFixed(1)}ms`);
});
