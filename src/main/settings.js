'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULTS = {
  // Global shortcut that opens the search bar (Electron accelerator syntax).
  hotkey: 'Alt+Space',
  maxResults: 8,
  launchOnStartup: true,
  // Full re-index interval, in minutes.
  reindexMinutes: 30,
  apps: {
    // Microsoft Store / packaged apps (Calculator, Settings, ...), read with Get-StartApps.
    includeStoreApps: true,
    // Extra folders scanned for shortcuts (.lnk / .url), besides the Start Menu.
    extraFolders: [],
  },
  files: {
    roots: ['%USERPROFILE%\\Desktop', '%USERPROFILE%\\Documents', '%USERPROFILE%\\Downloads'],
    maxDepth: 5,
    maxItems: 50000,
    includeFolders: true,
    includeHidden: false,
    excludeNames: ['node_modules', '.git', '.svn', '.hg', '__pycache__', '.venv', 'venv', '$RECYCLE.BIN',
      'System Volume Information', '.cache', '.idea', '.vs', 'obj'],
    excludeExtensions: ['.tmp', '.lnk', '.ini', '.crdownload', '.part'],
  },
  legendCode: {
    // Path to Legend Code's exe. Empty = detect it from the Start Menu or the usual install folders.
    executable: '',
    // Every direct sub-folder of these folders is shown as a Legend Code project.
    projectRoots: ['%USERPROFILE%\\Projects', '%USERPROFILE%\\LegendCode\\Projects'],
    // Optional: a JSON file of recent projects (array of paths, or of { name, path }).
    recentProjectsFile: '',
  },
};

function isObject(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

function merge(base, over) {
  const out = { ...base };
  if (!isObject(over)) return out;
  for (const [k, v] of Object.entries(over)) {
    if (k.startsWith('//')) continue;
    out[k] = isObject(base[k]) && isObject(v) ? merge(base[k], v) : v;
  }
  return out;
}

/** Expand %VAR% (Windows style), $VAR and a leading ~ in a path. */
function expandPath(p) {
  if (!p || typeof p !== 'string') return '';
  let s = p.trim()
    .replace(/%([^%]+)%/g, (m, name) => {
      const key = Object.keys(process.env).find((k) => k.toLowerCase() === name.toLowerCase());
      if (key) return process.env[key];
      if (name.toLowerCase() === 'userprofile') return os.homedir();
      return m;
    })
    .replace(/\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?/g, (m, name) => process.env[name] ?? m);
  // Settings are written with Windows separators; keep them usable on other OSes during development.
  if (path.sep === '/') s = s.replace(/\\/g, '/');
  if (s === '~' || s.startsWith('~/') || s.startsWith('~\\')) s = path.join(os.homedir(), s.slice(1));
  return path.normalize(s);
}

class Settings {
  constructor(file) {
    this.file = file;
    this.value = DEFAULTS;
    this.error = null;
  }

  load() {
    this.error = null;
    try {
      if (!fs.existsSync(this.file)) {
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        fs.writeFileSync(this.file, JSON.stringify(DEFAULTS, null, 2), 'utf8');
      }
      const raw = fs.readFileSync(this.file, 'utf8').replace(/^﻿/, '');
      this.value = merge(DEFAULTS, JSON.parse(raw));
    } catch (e) {
      // Keep the last good settings; report the problem in the tray.
      this.error = e.message;
    }
    return this.value;
  }

  /** Write a single top-level key back to the file, keeping the user's other edits. */
  set(key, val) {
    let current = {};
    try {
      current = JSON.parse(fs.readFileSync(this.file, 'utf8').replace(/^﻿/, ''));
    } catch { /* rewrite from the in-memory value */ current = { ...this.value }; }
    current[key] = val;
    fs.writeFileSync(this.file, JSON.stringify(current, null, 2), 'utf8');
    this.value = merge(DEFAULTS, current);
  }

  watch(onChange) {
    let timer = null;
    try {
      fs.watch(path.dirname(this.file), (ev, name) => {
        if (name && name !== path.basename(this.file)) return;
        clearTimeout(timer);
        timer = setTimeout(() => onChange(this.load()), 300);
      });
    } catch { /* watching is a convenience only */ }
  }
}

module.exports = { Settings, DEFAULTS, expandPath, merge };
