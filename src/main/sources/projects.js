'use strict';

const fs = require('fs');
const path = require('path');

const EXE_NAMES = ['Legend Code.exe', 'LegendCode.exe', 'legend-code.exe'];

/**
 * Find Legend Code's executable: the setting if given, then a Start Menu
 * shortcut named "Legend Code", then the usual install folders.
 */
function findLegendCode(configured, apps, env = process.env) {
  if (configured && fs.existsSync(configured)) return configured;
  const fromStartMenu = apps.find((a) => a.launch === 'path' && /^legend\s*code$/i.test(a.title)
    && /\.exe$/i.test(a.subtitle) && fs.existsSync(a.subtitle));
  if (fromStartMenu) return fromStartMenu.subtitle;
  const bases = [
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'),
    env.ProgramFiles,
    env['ProgramFiles(x86)'],
  ].filter(Boolean);
  for (const base of bases) {
    for (const dir of ['Legend Code', 'LegendCode', 'legend-code']) {
      for (const exe of EXE_NAMES) {
        const p = path.join(base, dir, exe);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  return '';
}

function readRecentFile(file) {
  if (!file) return [];
  try {
    let data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    if (!Array.isArray(data)) data = data.projects || data.recent || data.entries || [];
    return data
      .map((e) => (typeof e === 'string' ? { path: e } : { path: e.path || e.folder || e.folderUri, name: e.name || e.title }))
      .filter((e) => typeof e.path === 'string' && e.path)
      .map((e) => ({ ...e, path: e.path.replace(/^file:\/\/\/?/i, '').replace(/%20/g, ' ') }));
  } catch {
    return [];
  }
}

async function scanProjects({ projectRoots = [], recentProjectsFile = '' }) {
  const found = new Map();
  const add = (dir, name) => {
    const key = path.normalize(dir).toLowerCase();
    if (found.has(key)) return;
    found.set(key, {
      id: `project:${key}`,
      type: 'project',
      title: name || path.basename(dir),
      subtitle: dir,
      target: dir,
      icon: dir,
      launch: 'legendProject',
    });
  };
  for (const e of readRecentFile(recentProjectsFile)) if (fs.existsSync(e.path)) add(e.path, e.name);
  for (const root of projectRoots) {
    let entries = [];
    try { entries = await fs.promises.readdir(root, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      if (ent.isDirectory() && !ent.name.startsWith('.')) add(path.join(root, ent.name));
    }
  }
  return [...found.values()];
}

module.exports = { scanProjects, findLegendCode, readRecentFile };
