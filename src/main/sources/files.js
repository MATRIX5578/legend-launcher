'use strict';

const path = require('path');
const { walk } = require('./walk');

async function scanFiles(opts) {
  const {
    roots = [], maxDepth = 5, maxItems = 50000, includeFolders = true, includeHidden = false,
    excludeNames = [], excludeExtensions = [],
  } = opts;
  const exclude = new Set(excludeNames.map((n) => n.toLowerCase()));
  const excludeExt = new Set(excludeExtensions.map((e) => e.toLowerCase()));
  const items = [];
  const seenRoots = new Set();
  for (const root of roots) {
    const key = root.toLowerCase();
    if (!root || seenRoots.has(key)) continue;
    seenRoots.add(key);
    if (items.length >= maxItems) break;
    await walk(root, {
      maxDepth,
      shouldStop: () => items.length >= maxItems,
      onEntry(full, ent) {
        const name = ent.name;
        if (!includeHidden && (name.startsWith('.') || name.startsWith('~$'))) return false;
        if (/^desktop\.ini$|^thumbs\.db$/i.test(name)) return false;
        if (ent.isDirectory()) {
          if (exclude.has(name.toLowerCase())) return false;
          if (includeFolders) items.push(entry('folder', full, name));
          return true;
        }
        if (!ent.isFile()) return false;
        if (excludeExt.has(path.extname(name).toLowerCase())) return false;
        items.push(entry('file', full, name));
        return true;
      },
    });
  }
  return items;
}

function entry(type, full, name) {
  return {
    id: `${type}:${full.toLowerCase()}`,
    type,
    title: name,
    subtitle: path.dirname(full),
    target: full,
    icon: full,
    launch: 'path',
  };
}

module.exports = { scanFiles };
