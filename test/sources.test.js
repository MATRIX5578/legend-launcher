'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { scanFiles } = require('../src/main/sources/files');
const { scanShortcuts } = require('../src/main/sources/apps');
const { scanProjects, readRecentFile } = require('../src/main/sources/projects');
const { expandPath, merge, DEFAULTS } = require('../src/main/settings');

function tree(spec) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'll-'));
  for (const p of spec) {
    const full = path.join(root, p);
    if (p.endsWith('/')) fs.mkdirSync(full, { recursive: true });
    else { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, ''); }
  }
  return root;
}

test('file scan respects excludes, hidden, depth and limit', async () => {
  const root = tree(['a.txt', 'Docs/b.pdf', 'Docs/deep/1/2/3/c.md', 'node_modules/x.js', '.git/HEAD', '.hidden', 'x.tmp', 'تقرير.docx']);
  const items = await scanFiles({ ...DEFAULTS.files, roots: [root], maxDepth: 3 });
  const names = items.map((i) => i.title).sort();
  assert.deepStrictEqual(names, ['1', 'Docs', 'a.txt', 'b.pdf', 'deep', 'تقرير.docx'].sort());
  const limited = await scanFiles({ ...DEFAULTS.files, roots: [root], maxItems: 2 });
  assert.strictEqual(limited.length, 2);
  const missing = await scanFiles({ ...DEFAULTS.files, roots: [path.join(root, 'nope')] });
  assert.deepStrictEqual(missing, []);
});

test('shortcut scan skips uninstallers and duplicates', async () => {
  const root = tree(['Programs/Chrome.lnk', 'Programs/Tools/Uninstall Tool.lnk', 'Programs/Tools/Tool.lnk', 'Programs/Tools/Readme.txt', 'Other/Chrome.lnk']);
  const items = await scanShortcuts([path.join(root, 'Programs'), path.join(root, 'Other')],
    (p) => ({ target: p.includes('Chrome') ? 'C:\\chrome.exe' : 'C:\\tool.exe' }));
  assert.deepStrictEqual(items.map((i) => i.title).sort(), ['Chrome', 'Tool']);
});

test('projects: root sub-folders and recent file, deduplicated', async () => {
  const root = tree(['Projects/alpha/', 'Projects/beta/', 'Projects/.cache/', 'Projects/notes.txt']);
  const recent = path.join(root, 'recent.json');
  fs.writeFileSync(recent, JSON.stringify([{ name: 'Alpha App', path: path.join(root, 'Projects', 'alpha') }, '/does/not/exist']));
  const items = await scanProjects({ projectRoots: [path.join(root, 'Projects')], recentProjectsFile: recent });
  assert.deepStrictEqual(items.map((i) => i.title).sort(), ['Alpha App', 'beta']);
  assert.ok(items.every((i) => i.launch === 'legendProject'));
  assert.deepStrictEqual(readRecentFile('/nope.json'), []);
});

test('settings: env expansion and deep merge', () => {
  process.env.LL_TEST = '/tmp/x';
  assert.strictEqual(expandPath('%ll_test%/a'), path.normalize('/tmp/x/a'));
  assert.strictEqual(expandPath('~/a'), path.join(os.homedir(), 'a'));
  const m = merge(DEFAULTS, { files: { maxDepth: 2 }, hotkey: 'Ctrl+Space' });
  assert.strictEqual(m.files.maxDepth, 2);
  assert.strictEqual(m.files.maxItems, DEFAULTS.files.maxItems);
  assert.strictEqual(m.hotkey, 'Ctrl+Space');
});
