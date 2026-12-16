'use strict';

const api = window.launcher;
const $q = document.getElementById('q');
const $list = document.getElementById('list');
const $empty = document.getElementById('empty');
const $section = document.getElementById('section');
const $status = document.getElementById('status');
const $panel = document.getElementById('panel');

const LABELS = { app: 'برنامج', project: 'مشروع', file: 'ملف', folder: 'مجلد' };
const SVG = {
  app: '<path d="M4 5h16v14H4z"/><path d="M4 9h16"/>',
  project: '<path d="m9 8-4 4 4 4"/><path d="m15 8 4 4-4 4"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
};

let results = [];
let selected = 0;
let seq = 0;
let busy = false;

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function highlighted(title, marks) {
  if (!marks || !marks.length) return esc(title);
  const set = new Set(marks);
  let out = '';
  let open = false;
  for (let i = 0; i < title.length; i++) {
    const on = set.has(i);
    if (on && !open) { out += '<mark>'; open = true; }
    if (!on && open) { out += '</mark>'; open = false; }
    out += esc(title[i]);
  }
  return out + (open ? '</mark>' : '');
}

/** C:\Users\me\Documents\Work\2026\Reports -> C:\Users\…\2026\Reports (fits one line) */
function shortPath(p, max = 64) {
  if (!p || p.length <= max) return p || '';
  const sep = p.includes('\\') ? '\\' : '/';
  const parts = p.split(sep);
  for (const head of [3, 2, 1]) {
    for (const tail of [2, 1]) {
      if (parts.length <= head + tail) continue;
      const s = [...parts.slice(0, head), '…', ...parts.slice(-tail)].join(sep);
      if (s.length <= max) return s;
    }
  }
  return `…${p.slice(-(max - 1))}`;
}

function render(list, { recent, query }) {
  results = list;
  selected = 0;
  $section.hidden = !(recent && list.length);
  $section.textContent = 'آخر ما فتحت';
  $list.innerHTML = list.map((r, i) => `
    <li class="row" role="option" id="r${i}" data-i="${i}">
      <span class="icon"><svg viewBox="0 0 24 24">${SVG[r.type] || SVG.file}</svg></span>
      <span class="text">
        <span class="title" dir="auto">${highlighted(r.title, r.highlight)}</span>
        <span class="sub" dir="ltr">${esc(r.type === 'app' && r.subtitle === 'Microsoft Store' ? 'Microsoft Store' : shortPath(r.subtitle))}</span>
      </span>
      <span class="badge">${LABELS[r.type] || ''}</span>
    </li>`).join('');
  const hasQuery = query.trim().length > 0;
  $empty.hidden = !(hasQuery && !list.length);
  if (!$empty.hidden) $empty.textContent = busy ? 'ما لقيت شي إلى الحين… الفهرسة شغالة.' : `ما لقيت شي يطابق "${query.trim()}".`;
  select(0);
  loadIcons(list);
  fit();
}

async function loadIcons(list) {
  const mine = results;
  await Promise.all(list.map(async (r, i) => {
    const url = await api.icon(r.id);
    if (!url || mine !== results) return;
    const slot = $list.querySelector(`#r${i} .icon`);
    if (slot) slot.innerHTML = `<img alt="" src="${url}">`;
  }));
}

function select(i) {
  if (!results.length) { $q.removeAttribute('aria-activedescendant'); return; }
  selected = (i + results.length) % results.length;
  $list.querySelectorAll('.row').forEach((el, k) => {
    el.classList.toggle('sel', k === selected);
    el.setAttribute('aria-selected', String(k === selected));
  });
  $q.setAttribute('aria-activedescendant', `r${selected}`);
  const el = document.getElementById(`r${selected}`);
  if (el) el.scrollIntoView({ block: 'nearest' });
}

function fit() {
  const rect = $panel.getBoundingClientRect();
  api.resize(rect.height + 14 + 22); // panel + top/bottom margin (room for the shadow)
}

async function runSearch() {
  const my = ++seq;
  const query = $q.value;
  const res = await api.search(query);
  if (my !== seq) return; // a newer keystroke already answered
  render(res.results, { recent: res.recent, query });
}

async function open(mode) {
  const r = results[selected];
  if (!r) return;
  const res = await api.open(r.id, mode, $q.value);
  if (res && res.ok) {
    $q.value = '';
  } else if (res) {
    $empty.hidden = false;
    $empty.textContent = `ما قدرت أفتحه: ${res.error}`;
    fit();
  }
}

async function refreshStatus() {
  const s = await api.status();
  busy = s.indexing;
  $status.classList.toggle('busy', s.indexing);
  $status.textContent = s.indexing
    ? 'جاري الفهرسة…'
    : `${s.apps} برنامج · ${s.projects} مشروع · ${(s.files + s.folders).toLocaleString('en-US')} ملف`;
}

$q.addEventListener('input', runSearch);
$q.addEventListener('keydown', (e) => {
  switch (e.key) {
    case 'ArrowDown': e.preventDefault(); select(selected + 1); break;
    case 'ArrowUp': e.preventDefault(); select(selected - 1); break;
    case 'PageDown': e.preventDefault(); select(Math.min(results.length - 1, selected + 5)); break;
    case 'PageUp': e.preventDefault(); select(Math.max(0, selected - 5)); break;
    case 'Enter': e.preventDefault(); open(e.shiftKey || e.ctrlKey ? 'reveal' : 'open'); break;
    case 'Escape':
      e.preventDefault();
      if ($q.value) { $q.value = ''; runSearch(); } else api.hide();
      break;
    default:
  }
});

$list.addEventListener('mousemove', (e) => {
  const row = e.target.closest('.row');
  if (row && Number(row.dataset.i) !== selected) select(Number(row.dataset.i));
});
$list.addEventListener('click', (e) => {
  const row = e.target.closest('.row');
  if (!row) return;
  select(Number(row.dataset.i));
  open(e.shiftKey || e.ctrlKey ? 'reveal' : 'open');
});

api.onShown(() => {
  $q.focus();
  $q.select();
  runSearch();
  refreshStatus();
});
api.onHidden(() => { seq++; });

setInterval(() => { if (document.hasFocus()) refreshStatus(); }, 1500);
refreshStatus();
runSearch();
