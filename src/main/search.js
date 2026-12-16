'use strict';

// Search engine: text normalization (Arabic + Latin), fuzzy matching with
// highlight positions, and result ranking. Pure module with no Electron
// dependency, so it can be tested with plain node.

const SEPARATORS = new Set([' ', '-', '_', '.', '/', '\\', '(', ')', '[', ']', '+', ',', '&', '@', '#', ':']);
// Arabic diacritics (tashkeel), Quranic marks, superscript alef, and tatweel.
const AR_STRIP = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/;

function normalizeChar(ch) {
  let out = '';
  for (const c of ch.normalize('NFKD')) {
    const code = c.codePointAt(0);
    if (code >= 0x300 && code <= 0x36f) continue; // Latin combining accents
    if (AR_STRIP.test(c)) continue; // includes hamza marks left over from أ إ آ ؤ ئ
    if (c === 'ة') out += 'ه';
    else if (c === 'ى') out += 'ي';
    else out += c.toLowerCase();
  }
  return out;
}

/** Normalize a string and keep, for every output char, the index of its source char. */
function normalizeWithMap(str) {
  let text = '';
  const map = [];
  let i = 0;
  for (const ch of str) {
    const n = normalizeChar(ch);
    for (let k = 0; k < n.length; k++) map.push(i);
    text += n;
    i += ch.length;
  }
  return { text, map };
}

function normalize(str) {
  return normalizeWithMap(str).text;
}

/** Precompute what the matcher needs for a title. */
function prepare(str) {
  const { text, map } = normalizeWithMap(str);
  const starts = [];
  for (let i = 0; i < text.length; i++) {
    if (SEPARATORS.has(text[i])) continue;
    if (i === 0 || SEPARATORS.has(text[i - 1])) { starts.push(i); continue; }
    // camelCase boundary in the original string: "LegendCode" -> L, C
    const o = str[map[i]];
    const p = str[map[i - 1]];
    if (o && p && o !== o.toLowerCase() && p === p.toLowerCase() && p !== p.toUpperCase()) starts.push(i);
  }
  return { raw: str, text, map, starts, startSet: new Set(starts) };
}

function range(from, len) {
  const r = [];
  for (let i = 0; i < len; i++) r.push(from + i);
  return r;
}

function fuzzyFrom(q, t, startSet, first) {
  const pos = [first];
  let score = startSet.has(first) ? 12 : 0;
  let ti = first + 1;
  for (let qi = 1; qi < q.length; qi++) {
    const found = t.indexOf(q[qi], ti);
    if (found < 0) return null;
    if (found === ti) score += 8; // consecutive
    else score -= Math.min(found - ti, 10);
    if (startSet.has(found)) score += 10;
    pos.push(found);
    ti = found + 1;
  }
  return { score, pos };
}

/**
 * Score one normalized token against a prepared text.
 * Returns { score, pos } (pos are indexes into the normalized text) or null.
 */
function scoreToken(q, p) {
  const t = p.text;
  if (!q || !t) return null;
  const idx = t.indexOf(q);
  if (idx === 0 && t.length === q.length) return { score: 1000, pos: range(0, q.length) };
  if (idx === 0) return { score: 900 - Math.min(80, t.length - q.length), pos: range(0, q.length) };
  if (idx > 0) {
    // Prefer a later occurrence that starts a word over an earlier mid-word one.
    let w = idx;
    while (w >= 0 && !p.startSet.has(w)) w = t.indexOf(q, w + 1);
    if (w > 0) return { score: 800 - Math.min(60, w) - Math.min(40, (t.length - q.length) / 2), pos: range(w, q.length) };
  }

  // Acronym: "vsc" -> Visual Studio Code, "lc" -> LegendCode
  if (q.length >= 2 && p.starts.length >= q.length) {
    const pos = [];
    let j = 0;
    for (const s of p.starts) {
      if (t[s] === q[j]) { pos.push(s); j++; if (j === q.length) break; }
    }
    if (j === q.length) return { score: 720 - Math.min(40, p.starts.length - q.length), pos };
  }

  if (idx > 0) return { score: 600 - Math.min(100, idx), pos: range(idx, q.length) };

  // Fuzzy subsequence: try a few starting points, keep the best.
  if (q.length < 2) return null;
  let best = null;
  let from = t.indexOf(q[0]);
  for (let tries = 0; from >= 0 && tries < 8; tries++) {
    const r = fuzzyFrom(q, t, p.startSet, from);
    if (!r) break; // later starts cannot match if this one could not
    if (!best || r.score > best.score) best = r;
    from = t.indexOf(q[0], from + 1);
  }
  if (!best) return null;
  // Reject very scattered matches: they are mostly noise.
  const spread = best.pos[best.pos.length - 1] - best.pos[0] + 1;
  if (spread > q.length * 4 + 4) return null;
  return { score: Math.max(100, Math.min(500, 350 + best.score)), pos: best.pos };
}

function tokenize(query) {
  return normalize(query).split(/\s+/).filter(Boolean);
}

/**
 * Score an item (with prepared `_title` and optional `_sub`) against a query.
 * Returns { score, highlight } where highlight are indexes into the raw title.
 */
function scoreItem(query, tokens, item) {
  const title = item._title;
  let total = 0;
  const pos = new Set();
  for (const tok of tokens) {
    const r = scoreToken(tok, title);
    if (r) {
      total += r.score;
      r.pos.forEach((x) => pos.add(x));
      continue;
    }
    // A token that only matches the path (e.g. folder name) counts, but little.
    if (item._sub && tok.length >= 2 && item._sub.text.includes(tok)) {
      total += 120;
      continue;
    }
    return null;
  }
  let score = total / tokens.length;
  if (tokens.length > 1) {
    const whole = normalize(query).trim();
    const r = scoreToken(whole, title);
    if (r && r.score > score) {
      score = r.score;
      r.pos.forEach((x) => pos.add(x));
    }
  }
  const highlight = [...new Set([...pos].map((i) => title.map[i]))].sort((a, b) => a - b);
  return { score, highlight };
}

const TYPE_BOOST = { app: 60, project: 50, folder: 15, file: 0 };

/**
 * Rank items for a query.
 * history: { boost(item, normalizedQuery) -> number }
 */
function search(items, query, { limit = 8, history } = {}) {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const nq = tokens.join(' ');
  const out = [];
  for (const item of items) {
    const r = scoreItem(query, tokens, item);
    if (!r) continue;
    let score = r.score + (TYPE_BOOST[item.type] || 0);
    if (history) score += history.boost(item, nq);
    out.push({ item, score, highlight: r.highlight });
  }
  out.sort((a, b) => b.score - a.score || a.item.title.length - b.item.title.length);
  return out.slice(0, limit);
}

/** Attach the precomputed matcher data to an item in place. */
function prepareItem(item) {
  item._title = prepare(item.title);
  item._sub = item.subtitle ? { text: normalize(item.subtitle) } : null;
  return item;
}

module.exports = { normalize, prepare, scoreToken, search, prepareItem, tokenize };
