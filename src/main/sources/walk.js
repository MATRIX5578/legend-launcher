'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Bounded async directory walk. Calls onEntry(fullPath, dirent, depth).
 * Returning false from onEntry for a directory skips its contents.
 * The walk ends early once shouldStop() returns true.
 * Never follows symlinks/junctions, swallows permission errors, and yields
 * to the event loop now and then so the UI stays responsive.
 */
async function walk(root, { maxDepth = 5, shouldStop = () => false, onEntry }) {
  let sinceYield = 0;
  const stack = [{ dir: root, depth: 0 }];
  while (stack.length) {
    const { dir, depth } = stack.pop();
    let handle;
    try {
      handle = await fs.promises.opendir(dir);
    } catch {
      continue;
    }
    try {
      for await (const ent of handle) {
        if (ent.isSymbolicLink()) continue;
        const full = path.join(dir, ent.name);
        const keep = onEntry(full, ent, depth);
        if (shouldStop()) return;
        if (ent.isDirectory() && keep !== false && depth + 1 < maxDepth) stack.push({ dir: full, depth: depth + 1 });
        if (++sinceYield >= 500) {
          sinceYield = 0;
          await new Promise((r) => setImmediate(r));
        }
      }
    } catch { /* directory vanished or access denied mid-read */ }
  }
}

module.exports = { walk };
