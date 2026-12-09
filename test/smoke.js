'use strict';
// Comprueba la interfaz, los cuatro formatos, el panel de configuración y el puente seguro IPC.
const { _electron: electron } = require('playwright');
(async () => {
  const app = await electron.launch({ args: ['.', '--no-sandbox'] });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForSelector('.card');
  const n = await page.locator('.card').count();
  if (n !== 4) throw new Error('Se esperaban 4 formatos y hay ' + n);
  await page.click('.card[data-key="instagram"]');
  await page.waitForSelector('#view-main:not([hidden])');
  if (!(await page.textContent('#badge')).includes('9:16')) throw new Error('Badge de formato inesperado');
  const apiOk = await page.evaluate(() => ['listSources','getSettings','saveSettings','chooseFolder','listEncoders'].every(k => typeof window.api[k] === 'function'));
  if (!apiOk) throw new Error('API de configuración incompleta');
  await page.click('#settings-open');
  await page.waitForSelector('#settings-modal:not([hidden])');
  for (const id of ['#bitrate','#quality','#encoder','#choose-folder','#settings-save']) {
    if (!(await page.locator(id).count())) throw new Error('Falta control de configuración: ' + id);
  }
  await page.click('#settings-cancel');
  if (errors.length) throw new Error('Errores JS: ' + errors.join(' | '));
  console.log('OK: formatos, navegación, configuración y API');
  await app.close();
})().catch(e => { console.error(e); process.exit(1); });
