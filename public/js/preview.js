import { $ } from './utils.js';
import { state } from './state.js';
import { Disk } from './sources.js';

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

export function wirePreview() {
  $('preview').addEventListener('load', darkenPreview);
  darkenPreview();
}

export async function previewFile(path) {
  const iframe = $('preview');
  const hdr = $('previewHeader');

  if (state.previewObjectUrl) {
    URL.revokeObjectURL(state.previewObjectUrl);
    state.previewObjectUrl = null;
  }

  hdr.textContent = path;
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
      hdr.textContent = path + ' (blob — external assets may not resolve)';
    } catch (e) {
      hdr.textContent = 'Preview failed: ' + e.message;
    }
  }
}
