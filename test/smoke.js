'use strict';
// Prueba corta: la app abre, muestra los 4 formatos y pasa a la pantalla principal sin errores.
// En Linux: xvfb-run -a npm test
const { _electron: electron } = require('playwright');

(async () => {
  const app = await electron.launch({ args: ['.', '--no-sandbox'] });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForSelector('.card');
  const n = await page.locator('.card').count();
  if (n !== 4) throw new Error('Se esperaban 4 formatos y hay ' + n);
  await page.click('.card[data-key="instagram"]');
  await page.waitForSelector('#view-main:not([hidden])');
  const badge = await page.textContent('#badge');
  if (!badge.includes('9:16')) throw new Error('Badge inesperado: ' + badge);
  const apiOk = await page.evaluate(() => typeof window.api.listSources === 'function');
  if (!apiOk) throw new Error('window.api no expuesta');
  if (errors.length) throw new Error('Errores JS: ' + errors.join(' | '));
  console.log('OK: formatos, navegación y API');
  await app.close();
})().catch((e) => { console.error(e); process.exit(1); });
