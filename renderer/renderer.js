'use strict';

const FORMATS = {
  youtube:   { key: 'youtube',   label: 'YouTube',          sub: 'Horizontal 16:9',                ratio: 16 / 9, out: [1920, 1080], shape: [64, 36] },
  instagram: { key: 'instagram', label: 'Instagram Reels',  sub: 'Vertical 9:16',                  ratio: 9 / 16, out: [1080, 1920], shape: [36, 64] },
  tiktok:    { key: 'tiktok',    label: 'TikTok',           sub: 'Vertical 9:16',                  ratio: 9 / 16, out: [1080, 1920], shape: [36, 64] },
  full:      { key: 'full',      label: 'Pantalla completa', sub: 'Sin recortar, resolución nativa', ratio: null,   out: null,         shape: [64, 40] },
};

const $ = (s) => document.querySelector(s);
const video = $('#video');
const pv = $('#preview');
const pctx = pv.getContext('2d');

const state = {
  format: null, tab: 'screen', sources: [], sourceId: null, stream: null,
  rect: { x: 0, y: 0, w: 1, h: 1 }, // fracciones del cuadro capturado
  recording: false, scale: 1, settings: { outputDir: '', bitrateMbps: 16, quality: 'high', encoder: 'auto' },
};
let drag = null;
let rec = null;
let loopStarted = false;

// ---------- utilidades ----------
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = '';
  const s = document.createElement('span');
  s.textContent = msg;
  t.append(s);
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = action.fn;
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, action ? 14000 : 4500);
}

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const even = (n) => Math.max(2, Math.floor(n / 2) * 2);

// ---------- paso 1: formato ----------
function buildCards() {
  const wrap = $('#cards');
  Object.values(FORMATS).forEach((f) => {
    const b = document.createElement('button');
    b.className = 'card';
    b.dataset.key = f.key;
    b.innerHTML = `<div class="shape" style="width:${f.shape[0]}px;height:${f.shape[1]}px"></div><b>${f.label}</b><small>${f.sub}</small>`;
    b.onclick = () => chooseFormat(f.key);
    wrap.append(b);
  });
}

async function chooseFormat(key) {
  state.format = FORMATS[key];
  await loadSettings();
  $('#view-format').hidden = true;
  $('#view-main').hidden = false;
  $('#badge').textContent = state.format.label + (state.format.ratio ? ' · ' + (state.format.ratio < 1 ? '9:16' : '16:9') : '');
  $('#res-row').hidden = !state.format.out;
  updateTabHint();
  if (state.stream) resetRect();
  refreshSources();
  if (!loopStarted) { loopStarted = true; previewLoop(); }
}

$('#back').onclick = () => {
  if (state.recording) return toast('Detén la grabación primero');
  stopCapture();
  state.sourceId = null;
  $('#view-main').hidden = true;
  $('#view-format').hidden = false;
};

// ---------- paso 2: fuentes ----------
function updateTabHint() {
  $('#tabhint').textContent = state.tab === 'window'
    ? 'Ventana: el recuadro se pega a esa ventana. Puedes tapar la ventana con otras, pero no minimizarla.'
    : 'Pantalla: el recuadro queda fijo sobre una zona de la pantalla.';
}

async function refreshSources() {
  state.sources = await window.api.listSources();
  renderSources();
}

function renderSources() {
  const box = $('#sources');
  box.innerHTML = '';
  state.sources.filter((s) => s.type === state.tab).forEach((s) => {
    const b = document.createElement('button');
    b.className = 'src' + (s.id === state.sourceId ? ' sel' : '');
    const img = document.createElement('img');
    img.src = s.thumb;
    const name = document.createElement('span');
    name.textContent = s.name;
    b.append(img, name);
    b.onclick = () => selectSource(s.id);
    box.append(b);
  });
}

document.querySelectorAll('.tab').forEach((t) => {
  t.onclick = () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    state.tab = t.dataset.tab;
    updateTabHint();
    renderSources();
  };
});
$('#refresh').onclick = refreshSources;

async function selectSource(id) {
  if (state.recording) return toast('Detén la grabación para cambiar de fuente');
  state.sourceId = id;
  renderSources();
  await startCapture();
}

function stopCapture() {
  if (state.stream) state.stream.getTracks().forEach((t) => t.stop());
  state.stream = null;
  video.srcObject = null;
  pv.style.display = 'none';
  $('#empty').style.display = '';
  $('#rec').disabled = true;
}

async function startCapture() {
  stopCapture();
  if (!state.sourceId) return;
  const sys = $('#sys').checked;
  const fps = +$('#fps').value;
  await window.api.setSource(state.sourceId, sys);
  try {
    state.stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: fps }, width: { max: 7680 }, height: { max: 4320 } },
      audio: sys,
    });
  } catch (e) {
    toast('No se pudo capturar esa fuente');
    return;
  }
  state.stream.getVideoTracks()[0].onended = () => {
    if (state.recording) stopRec();
    stopCapture();
    toast('La fuente dejó de estar disponible');
  };
  video.srcObject = state.stream;
  await video.play().catch(() => {});
  if (!video.videoWidth) await new Promise((r) => { video.onloadedmetadata = () => r(); });
  resetRect();
  pv.style.display = 'block';
  $('#empty').style.display = 'none';
  $('#rec').disabled = false;
}

$('#sys').onchange = () => { if (state.sourceId && !state.recording) startCapture(); };
$('#fps').onchange = () => { if (state.sourceId && !state.recording) startCapture(); };

// ---------- audio: micrófono ----------
$('#mic').onchange = async () => {
  const sel = $('#micdev');
  if (!$('#mic').checked) { sel.hidden = true; return; }
  try {
    const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
    tmp.getTracks().forEach((t) => t.stop());
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    sel.innerHTML = '';
    devs.forEach((d) => {
      const o = document.createElement('option');
      o.value = d.deviceId;
      o.textContent = d.label || 'Micrófono';
      sel.append(o);
    });
    sel.hidden = false;
  } catch (e) {
    $('#mic').checked = false;
    toast('No se pudo acceder al micrófono');
  }
};

// ---------- encuadre ----------
function vsize() { return { vw: video.videoWidth || 1, vh: video.videoHeight || 1 }; }

function resetRect() {
  const ratio = state.format && state.format.ratio;
  const { vw, vh } = vsize();
  if (!ratio) { state.rect = { x: 0, y: 0, w: 1, h: 1 }; return; }
  let w, h;
  if (vw / vh >= ratio) { h = 1; w = (ratio * vh) / vw; } else { w = 1; h = vw / (ratio * vh); }
  state.rect = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

// Recorte en píxeles del cuadro capturado; mantiene la proporción aunque la ventana cambie de tamaño.
function cropPx() {
  const { vw, vh } = vsize();
  const ratio = state.format && state.format.ratio;
  if (!ratio) return { sx: 0, sy: 0, sw: vw, sh: vh };
  const r = state.rect;
  let sw = r.w * vw, sh = sw / ratio;
  if (sh > vh) { sh = vh; sw = sh * ratio; }
  if (sw > vw) { sw = vw; sh = sw / ratio; }
  const cx = (r.x + r.w / 2) * vw, cy = (r.y + r.h / 2) * vh;
  return { sx: clamp(cx - sw / 2, 0, vw - sw), sy: clamp(cy - sh / 2, 0, vh - sh), sw, sh };
}

function setRectPx(x, y, w, h) {
  const { vw, vh } = vsize();
  state.rect = { x: x / vw, y: y / vh, w: w / vw, h: h / vh };
}

function outputSize() {
  const f = state.format;
  const c = cropPx();
  if (f.out && $('#res').value === 'social') return f.out;
  return [even(c.sw), even(c.sh)];
}

function toVideoPx(e) {
  const r = pv.getBoundingClientRect();
  return { x: (e.clientX - r.left) / state.scale, y: (e.clientY - r.top) / state.scale };
}

function cornerAt(p, c) {
  const tol = 16 / state.scale;
  const pts = { nw: [c.sx, c.sy], ne: [c.sx + c.sw, c.sy], sw: [c.sx, c.sy + c.sh], se: [c.sx + c.sw, c.sy + c.sh] };
  return Object.keys(pts).find((k) => Math.abs(p.x - pts[k][0]) < tol && Math.abs(p.y - pts[k][1]) < tol) || null;
}

pv.addEventListener('pointerdown', (e) => {
  const ratio = state.format && state.format.ratio;
  if (!ratio || !state.stream) return;
  const p = toVideoPx(e), c = cropPx();
  const corner = cornerAt(p, c);
  if (corner) {
    const dx = corner.includes('e') ? 1 : -1, dy = corner.includes('s') ? 1 : -1;
    drag = { mode: 'resize', dx, dy, ax: dx > 0 ? c.sx : c.sx + c.sw, ay: dy > 0 ? c.sy : c.sy + c.sh };
  } else if (p.x >= c.sx && p.x <= c.sx + c.sw && p.y >= c.sy && p.y <= c.sy + c.sh) {
    drag = { mode: 'move', ox: p.x - c.sx, oy: p.y - c.sy };
  }
  if (drag) pv.setPointerCapture(e.pointerId);
});

pv.addEventListener('pointermove', (e) => {
  const ratio = state.format && state.format.ratio;
  if (!ratio || !state.stream) return;
  const p = toVideoPx(e), c = cropPx(), { vw, vh } = vsize();
  if (!drag) {
    const k = cornerAt(p, c);
    pv.style.cursor = k ? (k === 'nw' || k === 'se' ? 'nwse-resize' : 'nesw-resize')
      : (p.x >= c.sx && p.x <= c.sx + c.sw && p.y >= c.sy && p.y <= c.sy + c.sh ? 'move' : 'default');
    return;
  }
  if (drag.mode === 'move') {
    setRectPx(clamp(p.x - drag.ox, 0, vw - c.sw), clamp(p.y - drag.oy, 0, vh - c.sh), c.sw, c.sh);
  } else {
    const { dx, dy, ax, ay } = drag;
    let w = Math.max((p.x - ax) * dx, (p.y - ay) * dy * ratio);
    const maxW = Math.min(dx > 0 ? vw - ax : ax, (dy > 0 ? vh - ay : ay) * ratio);
    w = clamp(w, Math.min(vw * 0.06, maxW), maxW);
    const h = w / ratio;
    setRectPx(dx > 0 ? ax : ax - w, dy > 0 ? ay : ay - h, w, h);
  }
});
const endDrag = () => { drag = null; };
pv.addEventListener('pointerup', endDrag);
pv.addEventListener('pointercancel', endDrag);

// ---------- vista previa ----------
let lastInfo = '';
function previewLoop() {
  requestAnimationFrame(previewLoop);
  if (!state.stream || !video.videoWidth || $('#view-main').hidden) return;
  const { vw, vh } = vsize();
  const box = pv.parentElement.getBoundingClientRect();
  const scale = Math.min(box.width / vw, box.height / vh);
  const cw = Math.max(1, Math.floor(vw * scale)), ch = Math.max(1, Math.floor(vh * scale));
  const dpr = window.devicePixelRatio || 1;
  if (pv.width !== Math.round(cw * dpr) || pv.height !== Math.round(ch * dpr)) {
    pv.width = Math.round(cw * dpr);
    pv.height = Math.round(ch * dpr);
    pv.style.width = cw + 'px';
    pv.style.height = ch + 'px';
  }
  state.scale = cw / vw;
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  pctx.drawImage(video, 0, 0, cw, ch);

  if (state.format.ratio) {
    const c = cropPx(), s = state.scale;
    const x = c.sx * s, y = c.sy * s, w = c.sw * s, h = c.sh * s;
    pctx.fillStyle = 'rgba(0,0,0,.6)';
    pctx.beginPath();
    pctx.rect(0, 0, cw, ch);
    pctx.rect(x, y, w, h);
    pctx.fill('evenodd');
    pctx.strokeStyle = '#ff6b3d';
    pctx.lineWidth = 2;
    pctx.strokeRect(x, y, w, h);
    pctx.fillStyle = '#ff6b3d';
    [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach(([hx, hy]) => pctx.fillRect(hx - 6, hy - 6, 12, 12));
  }
  const [W, H] = outputSize();
  const info = `Fuente ${vw}×${vh} → salida ${W}×${H} · ${$('#fps').value} fps · MP4`;
  if (info !== lastInfo) { $('#info').textContent = info; lastInfo = info; }
}

// ---------- grabación ----------
const tickWorker = new Worker(URL.createObjectURL(new Blob(
  ['let t=null;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),1000/e.data)}'],
  { type: 'text/javascript' })));

function pickMime() {
  return [
    'video/mp4;codecs=avc1.640033,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=h264,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ].find((t) => MediaRecorder.isTypeSupported(t));
}

async function startRec() {
  if (state.recording) return;
  if (!state.stream) return toast('Elige primero una pantalla o ventana');
  const fps = +$('#fps').value;
  const [W, H] = outputSize();
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const octx = out.getContext('2d', { alpha: false });
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  const draw = () => {
    const c = cropPx();
    octx.drawImage(video, c.sx, c.sy, c.sw, c.sh, 0, 0, W, H);
  };
  draw();
  const outStream = out.captureStream(fps);

  // Mezcla de audio: sonido del PC + micrófono.
  let ctx = null, micStream = null;
  const sysTrack = state.stream.getAudioTracks()[0];
  const wantMic = $('#mic').checked;
  if (sysTrack || wantMic) {
    ctx = new AudioContext({ sampleRate: 48000 });
    await ctx.resume();
    const dest = ctx.createMediaStreamDestination();
    if (sysTrack) ctx.createMediaStreamSource(new MediaStream([sysTrack])).connect(dest);
    if (wantMic) {
      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: $('#micdev').value || undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        ctx.createMediaStreamSource(micStream).connect(dest);
      } catch (e) { toast('Micrófono no disponible; se graba sin él'); }
    }
    dest.stream.getAudioTracks().forEach((t) => outStream.addTrack(t));
  }

  const mime = pickMime();
  const bps = clamp((Number(state.settings.bitrateMbps) || 16) * 1e6, 2e6, 100e6);
  const recorder = new MediaRecorder(outStream, { mimeType: mime, videoBitsPerSecond: bps, audioBitsPerSecond: 256000 });
  let chain = Promise.resolve();
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size) chain = chain.then(() => e.data.arrayBuffer()).then((b) => window.api.recChunk(b));
  };
  recorder.onstop = async () => {
    tickWorker.postMessage(0);
    await chain;
    if (ctx) ctx.close();
    if (micStream) micStream.getTracks().forEach((t) => t.stop());
    toast('Procesando MP4…');
    const res = await window.api.recFinish({ mime, fps });
    window.api.restore();
    if (res.ok) toast('Grabación guardada · codificador ' + (res.encoder || 'automático'), { label: 'Mostrar en carpeta', fn: () => window.api.showInFolder(res.path) });
    else toast(res.error || 'Error al guardar', res.path ? { label: 'Mostrar', fn: () => window.api.showInFolder(res.path) } : null);
  };

  await window.api.recStart();
  tickWorker.onmessage = draw;
  tickWorker.postMessage(fps);
  recorder.start(1000);
  rec = { recorder, t0: Date.now() };
  state.recording = true;
  const b = $('#rec');
  b.textContent = '■ Detener';
  b.classList.add('on');
  rec.timer = setInterval(() => {
    const s = Math.floor((Date.now() - rec.t0) / 1000);
    $('#timer').textContent = `● ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }, 500);
  if ($('#minimize').checked) window.api.minimize();
}

function stopRec() {
  if (!state.recording || !rec) return;
  state.recording = false;
  clearInterval(rec.timer);
  $('#timer').textContent = '';
  const b = $('#rec');
  b.textContent = '● Grabar';
  b.classList.remove('on');
  rec.recorder.stop();
}

$('#rec').onclick = () => (state.recording ? stopRec() : startRec());
window.api.onHotkey(() => {
  if ($('#view-main').hidden) return;
  if (state.recording) stopRec(); else startRec();
});

buildCards();

/* ---------- configuración persistente ---------- */
async function loadSettings() {
  try {
    state.settings = await window.api.getSettings();
    if ($('#fps')) $('#fps').value = $('#fps').value || '30';
    syncSettingsForm();
  } catch (e) { toast('No se pudieron cargar los ajustes'); }
}
function syncSettingsForm() {
  $('#save-folder').textContent = state.settings.outputDir || 'Videos / Grabador PC (predeterminado)';
  $('#bitrate').value = state.settings.bitrateMbps || 16;
  $('#quality').value = state.settings.quality || 'high';
  $('#encoder').value = state.settings.encoder || 'auto';
}
async function openSettings() {
  if (state.recording) return toast('Detén la grabación antes de cambiar la configuración');
  await loadSettings();
  $('#settings-modal').hidden = false;
  try {
    const encoders = await window.api.listEncoders();
    const labels = { h264_amf: 'AMD AMF', h264_nvenc: 'NVIDIA NVENC', h264_qsv: 'Intel Quick Sync', libx264: 'CPU x264' };
    $('#encoder-info').textContent = encoders.length ? 'Disponibles en FFmpeg: ' + encoders.map(x => labels[x] || x).join(', ') : 'No se detectaron codificadores; se usará CPU si está disponible.';
  } catch (_) { $('#encoder-info').textContent = 'No se pudo consultar FFmpeg.'; }
}
$('#settings-open').onclick = openSettings;
$('#settings-close').onclick = () => { $('#settings-modal').hidden = true; };
$('#settings-cancel').onclick = () => { syncSettingsForm(); $('#settings-modal').hidden = true; };
$('#choose-folder').onclick = async () => {
  const folder = await window.api.chooseFolder();
  if (folder) { state.settings.outputDir = folder; $('#save-folder').textContent = folder; }
};
$('#settings-save').onclick = async () => {
  const value = {
    outputDir: state.settings.outputDir || '',
    bitrateMbps: Number($('#bitrate').value),
    quality: $('#quality').value,
    encoder: $('#encoder').value,
  };
  try {
    state.settings = await window.api.saveSettings(value);
    $('#settings-modal').hidden = true;
    toast('Configuración guardada');
  } catch (e) { toast('No se pudo guardar la configuración'); }
};
loadSettings();
