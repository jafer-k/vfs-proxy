import { $ } from './utils.js';
import { state } from './state.js';
import { refresh } from './render.js';
import { wireNavigation } from './navigation.js';
import { wirePreview } from './preview.js';
import { wireActions } from './actions.js';
import { wireUpload } from './upload.js';
import { wireSync } from './sync.js';
import { ui } from './dialog.js';

function wireSourceTabs() {
  document.querySelectorAll('[data-source]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-source]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.source = btn.dataset.source;
      state.path = '';
      state.selected = null;
      state.history = [''];
      state.historyIndex = 0;
      $('preview').src = 'about:blank';
      $('preview').src = 'about:blank';
$('previewTitle').textContent = 'No preview';
      refresh();
    });
  });
}

function wireAuth() {
  $('apiKey').value = localStorage.getItem('vfs_api_key') || '';
  $('saveKey').addEventListener('click', async () => {
    const k = $('apiKey').value.trim();
    localStorage.setItem('vfs_api_key', k);
    navigator.serviceWorker.ready.then(reg => {
      reg.active?.postMessage({ type: 'setApiKey', key: k });
    });
    await ui.alert('API key saved.');
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(reg => {
    console.log('SW registered:', reg.scope);
    setTimeout(() => {
      reg.active?.postMessage({
        type: 'setApiKey',
        key: localStorage.getItem('vfs_api_key') || '',
      });
    }, 200);
  }).catch(e => console.warn('SW registration failed:', e));
}

export function bootstrap() {
  wireNavigation();
  wirePreview();
  wireActions();
  wireUpload();
  wireSync();
  wireSourceTabs();
  wireAuth();
  registerServiceWorker();
  refresh();
}
