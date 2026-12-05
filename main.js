'use strict';
const { app, BrowserWindow, ipcMain, desktopCapturer, session, globalShortcut, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

// Que la grabación no se congele cuando la ventana del programa está minimizada o tapada.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-background-timer-throttling');

let win = null;
let chosenSourceId = null;
let wantSystemAudio = true;
let rec = null; // { tmp, stream }

function ffmpegPath() {
  return require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#14161a',
    autoHideMenuBar: true,
    title: 'Grabador PC',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function setupSession() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, permission, cb) => cb(['media', 'display-capture'].includes(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => ['media', 'display-capture'].includes(permission));
  // getDisplayMedia() usa la fuente elegida en la interfaz (sin diálogo del sistema).
  ses.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } });
      const src = sources.find((s) => s.id === chosenSourceId);
      if (!src) return callback({});
      const result = { video: src };
      if (wantSystemAudio && process.platform === 'win32') result.audio = 'loopback';
      callback(result);
    } catch (e) {
      callback({});
    }
  });
}

ipcMain.handle('sources:list', async () => {
  const own = win && !win.isDestroyed() ? win.getMediaSourceId() : null;
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 360, height: 202 },
    fetchWindowIcons: true,
  });
  return sources
    .filter((s) => s.id !== own && s.name)
    .map((s) => ({
      id: s.id,
      name: s.name,
      type: s.id.startsWith('screen') ? 'screen' : 'window',
      thumb: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL(),
    }));
});

ipcMain.handle('source:set', (_e, id, systemAudio) => {
  chosenSourceId = id;
  wantSystemAudio = !!systemAudio;
  return true;
});

ipcMain.handle('rec:start', () => {
  const tmp = path.join(os.tmpdir(), `grabador-pc-${Date.now()}.tmp`);
  rec = { tmp, stream: fs.createWriteStream(tmp) };
  return true;
});

ipcMain.on('rec:chunk', (_e, buf) => {
  if (rec) rec.stream.write(Buffer.from(buf));
});

function runFfmpeg(args) {
  return new Promise((resolve) => {
    const p = spawn(ffmpegPath(), args, { windowsHide: true });
    let log = '';
    p.stderr.on('data', (d) => { log += d.toString(); if (log.length > 4000) log = log.slice(-4000); });
    p.on('error', (err) => resolve({ code: -1, log: String(err) }));
    p.on('close', (code) => resolve({ code, log }));
  });
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

ipcMain.handle('rec:finish', async (_e, info) => {
  if (!rec) return { ok: false, error: 'No había grabación activa' };
  const { tmp, stream } = rec;
  rec = null;
  await new Promise((r) => stream.end(r));
  const dir = path.join(app.getPath('videos'), 'Grabador PC');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `grabacion-${stamp()}.mp4`);
  const isMp4 = /mp4/i.test(info && info.mime || '');
  const fps = String((info && info.fps) || 30);

  const reencode = ['-y', '-i', tmp, '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', '-r', fps,
    '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out];
  let res;
  if (isMp4) {
    // El navegador ya entregó H.264: solo se reempaqueta (sin pérdida de calidad).
    res = await runFfmpeg(['-y', '-i', tmp, '-c', 'copy', '-movflags', '+faststart', out]);
    if (res.code !== 0) res = await runFfmpeg(reencode);
  } else {
    res = await runFfmpeg(reencode);
  }
  if (res.code !== 0) {
    // Se conserva el archivo original para no perder la grabación.
    const raw = out.replace(/\.mp4$/, isMp4 ? '.mp4' : '.webm');
    try { fs.copyFileSync(tmp, raw); fs.unlinkSync(tmp); } catch (_) { /* nada */ }
    return { ok: false, error: 'No se pudo convertir a MP4. Se guardó el original.', path: raw, log: res.log };
  }
  try { fs.unlinkSync(tmp); } catch (_) { /* nada */ }
  return { ok: true, path: out };
});

ipcMain.handle('shell:show', (_e, p) => { shell.showItemInFolder(p); return true; });
ipcMain.handle('win:minimize', () => { if (win) win.minimize(); return true; });
ipcMain.handle('win:restore', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } return true; });

app.whenReady().then(() => {
  setupSession();
  createWindow();
  // Atajo global para iniciar/detener aunque el programa esté minimizado.
  globalShortcut.register('CommandOrControl+Shift+R', () => {
    if (win && !win.isDestroyed()) win.webContents.send('hotkey:toggle');
  });
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
