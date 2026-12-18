import { $ } from './utils.js';
import { state } from './state.js';
import { Disk } from './sources.js';

const mainEl = () => document.querySelector('.main');

function darkenPreview() {
  try {
    const doc = $('preview').contentDocument;
    if (!doc) return;
    if (doc.getElementById('__vfs_dark__')) return;
    const style = doc.createElement('style');
    style.id = '__vfs_dark__';
    style.textContent = `
      html { background: #0d0f12 !important; }
      body { background: transparent !important; color: #e9ecf1; }
    `;
    (doc.head || doc.documentElement).appendChild(style);
  } catch {}
}

function updatePreviewUI() {
  const main = mainEl();
  if (!main) return;
  main.classList.toggle('preview-closed', !state.previewOpen);
  main.classList.toggle('preview-max', state.previewMax);

  // Hide chrome while preview is maximized so the preview owns the screen
  document.querySelectorAll('.tabs, .toolbar, .path-bar').forEach(el => {
    el.hidden = state.previewMax;
  });

  const maxBtn = $('btnPreviewMax');
  if (maxBtn) {
    maxBtn.disabled = !state.previewOpen;
    maxBtn.textContent = state.previewMax ? '⤡' : '⤢';
    maxBtn.title = state.previewMax ? 'Restore' : 'Maximize';
    maxBtn.setAttribute('aria-label', state.previewMax ? 'Restore preview' : 'Maximize preview');
  }
}

function openPreview() {
  if (!state.previewOpen) {
    state.previewOpen = true;
    updatePreviewUI();
  }
}

function closePreview() {
  state.previewOpen = false;
  state.previewMax = false;
  updatePreviewUI();
}

function toggleMaxPreview() {
  if (!state.previewOpen) return;
  state.previewMax = !state.previewMax;
  updatePreviewUI();
}

export function wirePreview() {
  $('preview').addEventListener('load', darkenPreview);
  darkenPreview();
  $('btnPreviewMax').addEventListener('click', toggleMaxPreview);
  $('btnPreviewClose').addEventListener('click', closePreview);
  updatePreviewUI();
}

export async function previewFile(path) {
  openPreview();

  const iframe = $('preview');
  const titleEl = $('previewTitle');

  if (state.previewObjectUrl) {
    URL.revokeObjectURL(state.previewObjectUrl);
    state.previewObjectUrl = null;
  }

  titleEl.textContent = path;
  const enc = path.split('/').map(encodeURIComponent).join('/');

  if (state.source === 'opfs') {
    iframe.src = '/__opfs__/' + enc;
  } else if (state.source === 'remote') {
    iframe.src = '/__remote__/' + enc;
  } else {
    try {
      const file = await Disk.read(path);
      const url = URL.createObjectURL(file);
      state.previewObjectUrl = url;
      iframe.src = url;
      titleEl.textContent = path + ' (blob — external assets may not resolve)';
    } catch (e) {
      titleEl.textContent = 'Preview failed: ' + e.message;
    }
  }
}
