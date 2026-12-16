// Renders assets/icon.svg to PNGs and a multi-size .ico (PNG-compressed entries).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '..', 'assets', 'icon.svg'), 'utf8');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pngs = {};
  for (const s of sizes) {
    await page.setViewportSize({ width: s, height: s });
    await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${svg.replace('<svg ', `<svg width="${s}" height="${s}" `)}`);
    pngs[s] = await page.screenshot({ omitBackground: true });
  }
  await browser.close();
  fs.writeFileSync(path.join(__dirname, '..', 'assets', 'icon.png'), pngs[256]);
  fs.writeFileSync(path.join(__dirname, '..', 'assets', 'tray.png'), pngs[32]);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  const dir = [];
  let offset = 6 + 16 * sizes.length;
  for (const s of sizes) {
    const e = Buffer.alloc(16);
    e.writeUInt8(s === 256 ? 0 : s, 0); e.writeUInt8(s === 256 ? 0 : s, 1);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(pngs[s].length, 8); e.writeUInt32LE(offset, 12);
    offset += pngs[s].length;
    dir.push(e);
  }
  fs.writeFileSync(path.join(__dirname, '..', 'assets', 'icon.ico'), Buffer.concat([header, ...dir, ...sizes.map((s) => pngs[s])]));
  console.log('icons written');
})();
