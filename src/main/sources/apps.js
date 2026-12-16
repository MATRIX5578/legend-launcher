'use strict';

const path = require('path');
const { execFile } = require('child_process');
const { walk } = require('./walk');

const SHORTCUT_EXT = new Set(['.lnk', '.url', '.appref-ms']);
// Start Menu entries that are noise in a launcher.
const SKIP_TITLE = /(^|\b)(uninstall|uninst|remove|readme|read me|release notes|license|help|documentation|manual|website)(\b|$)|إلغاء التثبيت|ازالة|إزالة/i;
const SKIP_TARGET = /(unins\d*\.exe|uninstall[^\\/]*\.exe|\.(txt|chm|pdf|html?|rtf|md))$/i;

function startMenuFolders(env = process.env) {
  const dirs = [];
  if (env.ProgramData) dirs.push(path.join(env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
  if (env.APPDATA) dirs.push(path.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
  return dirs;
}

/** Scan folders for shortcuts. readShortcut(lnk) -> { target, icon } | null (Electron's shell.readShortcutLink). */
async function scanShortcuts(folders, readShortcut) {
  const items = [];
  const seen = new Set();
  for (const root of folders) {
    await walk(root, {
      maxDepth: 6,
      onEntry(full, ent) {
        if (!ent.isFile()) return;
        const ext = path.extname(ent.name).toLowerCase();
        if (!SHORTCUT_EXT.has(ext)) return;
        const title = ent.name.slice(0, -ext.length).trim();
        if (!title || SKIP_TITLE.test(title)) return;
        let target = '';
        let iconFrom = full;
        if (ext === '.lnk' && readShortcut) {
          const link = readShortcut(full);
          if (link) {
            target = link.target || '';
            if (target && SKIP_TARGET.test(target)) return;
            if (link.icon && /\.(exe|ico|dll)$/i.test(link.icon) && !link.iconIndex) iconFrom = link.icon;
            else if (/\.exe$/i.test(target)) iconFrom = target;
          }
        }
        // Same app listed for "all users" and for this user: keep one.
        const key = `${title.toLowerCase()}|${(target || '').toLowerCase()}`;
        if (seen.has(key)) return;
        seen.add(key);
        items.push({
          id: `app:${(target || full).toLowerCase()}|${title.toLowerCase()}`,
          type: 'app',
          title,
          subtitle: target || full,
          target: full,
          icon: iconFrom,
          launch: 'path',
        });
      },
    });
  }
  return items;
}

/** Packaged (Microsoft Store / UWP) apps: Calculator, Settings, Photos... via Get-StartApps. */
function scanStoreApps(timeoutMs = 20000) {
  if (process.platform !== 'win32') return Promise.resolve([]);
  const script = '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress';
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout) => {
        if (err || !stdout.trim()) return resolve([]);
        try {
          let list = JSON.parse(stdout);
          if (!Array.isArray(list)) list = [list];
          resolve(list
            // Packaged apps have "Family!App" ids; plain desktop apps are already covered by the shortcut scan.
            .filter((a) => a && a.Name && a.AppID && a.AppID.includes('!') && !SKIP_TITLE.test(a.Name))
            .map((a) => ({
              id: `app:uwp:${a.AppID.toLowerCase()}`,
              type: 'app',
              title: a.Name,
              subtitle: 'Microsoft Store',
              target: a.AppID,
              icon: null,
              launch: 'appsFolder',
            })));
        } catch {
          resolve([]);
        }
      });
  });
}

async function scanApps({ extraFolders = [], includeStoreApps = true, readShortcut }) {
  const [shortcuts, store] = await Promise.all([
    scanShortcuts([...startMenuFolders(), ...extraFolders], readShortcut),
    includeStoreApps ? scanStoreApps() : Promise.resolve([]),
  ]);
  const titles = new Set(shortcuts.map((a) => a.title.toLowerCase()));
  return [...shortcuts, ...store.filter((a) => !titles.has(a.title.toLowerCase()))];
}

module.exports = { scanApps, scanShortcuts, startMenuFolders, SKIP_TITLE };
