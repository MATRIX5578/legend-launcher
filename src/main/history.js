'use strict';

const fs = require('fs');

const MAX_ITEMS = 300;
const MAX_QUERIES = 2000;

// Remembers what the user opens, to rank it higher next time and to show
// recent items when the search bar is empty.
class History {
  constructor(file) {
    this.file = file;
    this.data = { items: {}, queries: {} };
    this.saveTimer = null;
  }

  load() {
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = { items: d.items || {}, queries: d.queries || {} };
    } catch { /* first run */ }
  }

  record(item, normalizedQuery) {
    const now = Date.now();
    const e = this.data.items[item.id] || { count: 0 };
    e.count += 1;
    e.last = now;
    e.item = { id: item.id, type: item.type, title: item.title, subtitle: item.subtitle, target: item.target, icon: item.icon, launch: item.launch };
    this.data.items[item.id] = e;
    // Learn "this prefix means this item": typing "ch" then picking Chrome.
    if (normalizedQuery) {
      const q = normalizedQuery.slice(0, 12);
      for (let i = 1; i <= q.length; i++) this.data.queries[q.slice(0, i)] = item.id;
    }
    this.prune();
    this.scheduleSave();
  }

  forget(id) {
    delete this.data.items[id];
    for (const [q, v] of Object.entries(this.data.queries)) if (v === id) delete this.data.queries[q];
    this.scheduleSave();
  }

  boost(item, normalizedQuery) {
    let b = 0;
    const e = this.data.items[item.id];
    if (e) {
      b += Math.min(240, 60 * Math.log2(1 + e.count));
      if (Date.now() - e.last < 86400000) b += 40;
    }
    if (normalizedQuery && this.data.queries[normalizedQuery] === item.id) b += 400;
    return b;
  }

  recent(limit) {
    return Object.values(this.data.items)
      .sort((a, b) => b.last - a.last)
      .slice(0, limit)
      .map((e) => e.item);
  }

  prune() {
    const items = Object.entries(this.data.items);
    if (items.length > MAX_ITEMS) {
      items.sort((a, b) => a[1].last - b[1].last);
      for (const [id] of items.slice(0, items.length - MAX_ITEMS)) delete this.data.items[id];
    }
    const qs = Object.keys(this.data.queries);
    if (qs.length > MAX_QUERIES) for (const q of qs.slice(0, qs.length - MAX_QUERIES)) delete this.data.queries[q];
  }

  scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), 500);
  }

  saveNow() {
    clearTimeout(this.saveTimer);
    try { fs.writeFileSync(this.file, JSON.stringify(this.data), 'utf8'); } catch { /* not fatal */ }
  }
}

module.exports = { History };
