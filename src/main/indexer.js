'use strict';

const fs = require('fs');
const { EventEmitter } = require('events');
const { scanApps } = require('./sources/apps');
const { scanFiles } = require('./sources/files');
const { scanProjects, findLegendCode } = require('./sources/projects');
const { expandPath } = require('./settings');
const { prepareItem } = require('./search');

const CACHE_VERSION = 1;

// Holds everything searchable. Loads the last index from disk at start so the
// first search is instant, then rebuilds each source in the background.
class Indexer extends EventEmitter {
  constructor({ cacheFile, readShortcut }) {
    super();
    this.cacheFile = cacheFile;
    this.readShortcut = readShortcut;
    this.sources = { app: [], project: [], file: [] };
    this.items = [];
    this.byId = new Map();
    this.legendCodeExe = '';
    this.running = null;
    this.lastRun = 0;
  }

  loadCache() {
    try {
      const c = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
      if (c.version !== CACHE_VERSION) return;
      this.sources = { app: c.app || [], project: c.project || [], file: c.file || [] };
      this.legendCodeExe = c.legendCodeExe || '';
      this.rebuild();
    } catch { /* no cache yet */ }
  }

  saveCache() {
    const strip = (list) => list.map(({ _title, _sub, ...rest }) => rest);
    try {
      fs.writeFileSync(this.cacheFile, JSON.stringify({
        version: CACHE_VERSION,
        legendCodeExe: this.legendCodeExe,
        app: strip(this.sources.app),
        project: strip(this.sources.project),
        file: strip(this.sources.file),
      }), 'utf8');
    } catch { /* cache is optional */ }
  }

  rebuild() {
    this.items = [...this.sources.app, ...this.sources.project, ...this.sources.file];
    this.byId = new Map();
    for (const it of this.items) {
      if (!it._title) prepareItem(it);
      this.byId.set(it.id, it);
    }
    this.emit('changed', this.status());
  }

  status() {
    return {
      indexing: !!this.running,
      apps: this.sources.app.length,
      projects: this.sources.project.length,
      files: this.sources.file.filter((i) => i.type === 'file').length,
      folders: this.sources.file.filter((i) => i.type === 'folder').length,
      legendCode: !!this.legendCodeExe,
    };
  }

  /** Re-scan everything. Concurrent calls share the same run. */
  refresh(settings) {
    if (this.running) return this.running;
    this.running = this._refresh(settings).finally(() => {
      this.running = null;
      this.lastRun = Date.now();
      this.saveCache();
      this.emit('changed', this.status());
    });
    this.emit('changed', this.status());
    return this.running;
  }

  async _refresh(s) {
    const lc = s.legendCode || {};
    const apps = scanApps({
      extraFolders: (s.apps.extraFolders || []).map(expandPath),
      includeStoreApps: s.apps.includeStoreApps,
      readShortcut: this.readShortcut,
    }).then((list) => {
      this.sources.app = list.map(prepareItem);
      this.legendCodeExe = findLegendCode(expandPath(lc.executable), list);
      this.rebuild();
    });
    const projects = scanProjects({
      projectRoots: (lc.projectRoots || []).map(expandPath),
      recentProjectsFile: expandPath(lc.recentProjectsFile),
    }).then((list) => {
      this.sources.project = list.map(prepareItem);
      this.rebuild();
    });
    const files = scanFiles({ ...s.files, roots: (s.files.roots || []).map(expandPath) }).then((list) => {
      this.sources.file = list.map(prepareItem);
      this.rebuild();
    });
    const results = await Promise.allSettled([apps, projects, files]);
    for (const r of results) if (r.status === 'rejected') this.emit('error', r.reason);
  }
}

module.exports = { Indexer };
