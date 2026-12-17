(() => {
'use strict';

/* ============================================================
   Helpers
   ============================================================ */
const $ = (id) => document.getElementById(id);

async function resolveOpfsDir(root, path) {
  if (!path) return root;
  let h = root;
  for (const p of path.split('/').filter(Boolean)) {
    h = await h.getDirectoryHandle(p);
  }
  return h;
}
async function resolveOpfsHandle(root, path) {
  const parts = path.split('/').filter(Boolean);
  let h = root;
  for (let i = 0; i < parts.length - 1; i++) {
    h = await h.getDirectoryHandle(parts[i]);
  }
  const last = parts[parts.length - 1];
  try { return await h.getFileHandle(last); } catch {}
  return await h.getDirectoryHandle(last);
}
async function resolveFsaHandle(root, path) {
  if (!path) return root;
  let h = root;
  for (const p of path.split('/').filter(Boolean)) {
    if (h.kind === 'directory') {
      try { h = await h.getDirectoryHandle(p); continue; } catch {}
      try { h = await h.getFileHandle(p); continue; } catch {}
      throw new Error('Not found: ' + p);
    }
  }
  return h;
}

/* ============================================================
   Source adapters
   ============================================================ */
const OPFS = {
  async list(path) {
    const root = await navigator.storage.getDirectory();
    const dir = await resolveOpfsDir(root, path);
    const out = [];
    for await (const [name, h] of dir.entries()) {
      out.push({
        name,
        path: path ? path + '/' + name : name,
        type: h.kind === 'directory' ? 'dir' : 'file',
      });
    }
    return out.sort((a, b) => a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name));
  },
  async read(path) {
    const root = await navigator.storage.getDirectory();
    const h = await resolveOpfsHandle(root, path);
    if (h.kind !== 'file') throw new Error('Not a file');
    return await h.getFile();
  },
  async write(path, content) {
    const root = await navigator.storage.getDirectory();
    const parts = path.split('/').filter(Boolean);
    let d = root;
    for (let i = 0; i < parts.length - 1; i++) {
      d = await d.getDirectoryHandle(parts[i], { create: true });
    }
    const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
    const w = await fh.createWritable();
    await w.write(content);
    await w.close();
  },
  async delete(path) {
    const root = await navigator.storage.getDirectory();
    const parts = path.split('/').filter(Boolean);
    let d = root;
    for (let i = 0; i < parts.length - 1; i++) {
      d = await d.getDirectoryHandle(parts[i]);
    }
    await d.removeEntry(parts[parts.length - 1], { recursive: true });
  },
  async mkdir(path) {
    const root = await navigator.storage.getDirectory();
    let d = root;
    for (const p of path.split('/').filter(Boolean)) {
      d = await d.getDirectoryHandle(p, { create: true });
    }
  },
  async rename(from, to) {
    const content = await this.read(from);
    await this.write(to, content);
    await this.delete(from);
  },
};

const Disk = {
  rootHandle: null,
  async pick() {
    this.rootHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
  },
  async list(path) {
    if (!this.rootHandle) throw new Error('No directory picked. Click "Pick Directory" first.');
    const d = await resolveFsaHandle(this.rootHandle, path);
    if (d.kind !== 'directory') throw new Error('Not a directory');
    const out = [];
    for await (const [name, h] of d.entries()) {
      out.push({
        name,
        path: path ? path + '/' + name : name,
        type: h.kind === 'directory' ? 'dir' : 'file',
      });
    }
    return out.sort((a, b) => a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name));
  },
  async read(path) {
    const h = await resolveFsaHandle(this.rootHandle, path);
    if (h.kind !== 'file') throw new Error('Not a file');
    return await h.getFile();
  },
  async write(path, content) {
    const parts = path.split('/').filter(Boolean);
    let d = this.rootHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      d = await d.getDirectoryHandle(parts[i], { create: true });
    }
    const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
    const w = await fh.createWritable();
    await w.write(content);
    await w.close();
  },
  async delete(path) {
    const parts = path.split('/').filter(Boolean);
    let d = this.rootHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      d = await d.getDirectoryHandle(parts[i]);
    }
    await d.removeEntry(parts[parts.length - 1], { recursive: true });
  },
  async mkdir(path) {
    let d = this.rootHandle;
    for (const p of path.split('/').filter(Boolean)) {
      d = await d.getDirectoryHandle(p, { create: true });
    }
  },
  async rename(from, to) {
    const content = await this.read(from);
    await this.write(to, content);
    await this.delete(from);
  },
};

const Remote = {
  async api(method, path, body) {
    const key = localStorage.getItem('vfs_api_key') || '';
    const res = await fetch('/api/fs/' + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  },
  async list(path) {
    const res = await this.api('GET', 'list?prefix=' + encodeURIComponent(path));
    return res.entries;
  },
  async read(path) {
    const key = localStorage.getItem('vfs_api_key') || '';
    const res = await fetch('/api/fs/download?path=' + encodeURIComponent(path), {
      headers: { 'X-API-Key': key },
    });
    if (!res.ok) throw new Error('Download failed: ' + res.statusText);
    return await res.blob();
  },
  async write(path, content) {
    const buf = content instanceof Blob ? await content.arrayBuffer()
      : typeof content === 'string' ? new TextEncoder().encode(content).buffer
      : content;
    const bytes = new Uint8Array(buf);
    let b64 = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      b64 += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    b64 = btoa(b64);
    await this.api('POST', 'upload', { path, content: b64, encoding: 'base64' });
  },
  async delete(path, recursive = false) {
    await this.api('POST', 'delete', { path, recursive });
  },
  async mkdir(path) {
    await this.api('POST', 'mkdir', { path });
  },
  async rename(from, to) {
    await this.api('POST', 'move', { from, to });
  },
};

const sources = { opfs: OPFS, disk: Disk, remote: Remote };

/* ============================================================
   State
   ============================================================ */
const state = {
  source: 'opfs',
  path: '',
  selected: null,
  previewObjectUrl: null,
};

/* ============================================================
   Render
   ============================================================ */
async function refresh() {
  const entriesEl = $('entries');
  entriesEl.innerHTML = '<div class="loading">Loading…</div>';
  $('pathBar').textContent = '/' + state.path;

  const updateBtns = () => {
    const hasSel = !!state.selected;
    $('btnDelete').disabled = !hasSel;
    $('btnRename').disabled = !hasSel;
    $('btnDownload').disabled = !hasSel || state.source === 'disk';
    $('btnSyncToRemote').disabled = state.source === 'remote';
    $('btnSyncFromRemote').disabled = state.source === 'remote';
    $('btnPickDisk').style.display = state.source === 'disk' ? '' : 'none';
  };
  updateBtns();

  try {
    const entries = await sources[state.source].list(state.path);
    entriesEl.innerHTML = '';
    if (!entries.length) {
      entriesEl.innerHTML = '<div class="empty">(empty)</div>';
      return;
    }
    for (const e of entries) {
      const el = document.createElement('div');
      el.className = 'entry ' + e.type + (state.selected && state.selected.path === e.path ? ' selected' : '');
      el.dataset.path = e.path;
      el.dataset.type = e.type;
      el.textContent = (e.type === 'dir' ? '📁 ' : '📄 ') + e.name;
      entriesEl.appendChild(el);
    }
  } catch (e) {
    entriesEl.innerHTML = '<div class="error">Error: ' + e.message + '</div>';
  }
}

/* ============================================================
   Preview
   ============================================================ */
async function previewFile(path) {
  const iframe = $('preview');
  const hdr = $('previewHeader');

  if (state.previewObjectUrl) {
    URL.revokeObjectURL(state.previewObjectUrl);
    state.previewObjectUrl = null;
  }

  hdr.textContent = path;

  if (state.source === 'opfs') {
    iframe.src = '/__opfs__/' + path;
  } else if (state.source === 'remote') {
    iframe.src = '/__remote__/' + path;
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


/* ============================================================
   Entry click
   ============================================================ */
$('entries').addEventListener('click', async (e) => {
  const el = e.target.closest('.entry');
  if (!el) return;
  const path = el.dataset.path;
  const type = el.dataset.type;

  if (type === 'dir') {
    state.path = path;
    state.selected = null;
    refresh();
  } else {
    document.querySelectorAll('.entry.selected').forEach(x => x.classList.remove('selected'));
    el.classList.add('selected');
    state.selected = { path, type };
    refresh();
    if (/\.(html?|svg)$/i.test(path)) previewFile(path);
  }
});

/* ============================================================
   Toolbar actions
   ============================================================ */
$('btnNewFile').addEventListener('click', async () => {
  const name = prompt('File name:');
  if (!name) return;
  const path = state.path ? state.path + '/' + name : name;
  try { await sources[state.source].write(path, ''); refresh(); }
  catch (e) { alert('Failed: ' + e.message); }
});

$('btnNewDir').addEventListener('click', async () => {
  const name = prompt('Folder name:');
  if (!name) return;
  const path = state.path ? state.path + '/' + name : name;
  try { await sources[state.source].mkdir(path); refresh(); }
  catch (e) { alert('Failed: ' + e.message); }
});

$('btnUpload').addEventListener('click', () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.onchange = async () => {
    for (const file of input.files) {
      const path = state.path ? state.path + '/' + file.name : file.name;
      try { await sources[state.source].write(path, file); }
      catch (e) { alert('Upload failed for ' + file.name + ': ' + e.message); }
    }
    refresh();
  };
  input.click();
});

$('btnDownload').addEventListener('click', async () => {
  if (!state.selected) return;
  try {
    const blob = await sources[state.source].read(state.selected.path);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = state.selected.path.split('/').pop();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { alert('Download failed: ' + e.message); }
});

$('btnRename').addEventListener('click', async () => {
  if (!state.selected) return;
  const cur = state.selected.path;
  const dir = cur.split('/').slice(0, -1).join('/');
  const name = prompt('New name:', cur.split('/').pop());
  if (!name || name === cur.split('/').pop()) return;
  const to = dir ? dir + '/' + name : name;
  try {
    await sources[state.source].rename(cur, to);
    state.selected = null;
    refresh();
  } catch (e) { alert('Rename failed: ' + e.message); }
});

$('btnDelete').addEventListener('click', async () => {
  if (!state.selected) return;
  if (!confirm('Delete "' + state.selected.path + '"?\n\nThis may delete a folder and its contents.')) return;
  try {
    await sources[state.source].delete(state.selected.path, true);
    state.selected = null;
    refresh();
  } catch (e) { alert('Delete failed: ' + e.message); }
});

$('btnPickDisk').addEventListener('click', async () => {
  try {
    await Disk.pick();
    state.path = '';
    state.selected = null;
    refresh();
  } catch (e) { alert('Pick failed: ' + e.message); }
});

/* ============================================================
   Sync
   ============================================================ */
async function syncToRemote(adapter, path) {
  const entries = await adapter.list(path);
  for (const e of entries) {
    if (e.type === 'dir') {
      await Remote.mkdir(e.path);
      await syncToRemote(adapter, e.path);
    } else {
      const blob = await adapter.read(e.path);
      await Remote.write(e.path, blob);
    }
  }
}
async function syncFromRemote(adapter, path) {
  const entries = await Remote.list(path);
  for (const e of entries) {
    if (e.type === 'dir') {
      await adapter.mkdir(e.path);
      await syncFromRemote(adapter, e.path);
    } else {
      const blob = await Remote.read(e.path);
      await adapter.write(e.path, blob);
    }
  }
}

$('btnSyncToRemote').addEventListener('click', async () => {
  if (!confirm('Recursively copy "' + state.source + '/' + state.path + '" to Remote? Existing remote files with the same paths will be overwritten.')) return;
  try {
    await syncToRemote(sources[state.source], state.path);
    alert('Sync ↑ complete.');
  } catch (e) { alert('Sync ↑ failed: ' + e.message); }
});

$('btnSyncFromRemote').addEventListener('click', async () => {
  if (!confirm('Recursively copy "Remote/' + state.path + '" into "' + state.source + '/' + state.path + '"? Local files with the same paths will be overwritten.')) return;
  try {
    await syncFromRemote(sources[state.source], state.path);
    alert('Sync ↓ complete.');
  } catch (e) { alert('Sync ↓ failed: ' + e.message); }
});

/* ============================================================
   Source switch
   ============================================================ */
document.querySelectorAll('[data-source]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-source]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.source = btn.dataset.source;
    state.path = '';
    state.selected = null;
    $('preview').src = 'about:blank';
    $('previewHeader').textContent = 'No preview';
    refresh();
  });
});

/* ============================================================
   Auth
   ============================================================ */
$('apiKey').value = localStorage.getItem('vfs_api_key') || '';
$('saveKey').addEventListener('click', () => {
  const k = $('apiKey').value.trim();
  localStorage.setItem('vfs_api_key', k);
  navigator.serviceWorker.ready.then(reg => {
    reg.active?.postMessage({ type: 'setApiKey', key: k });
  });
  alert('API key saved.');
});

/* ============================================================
   Service Worker
   ============================================================ */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(reg => {
    console.log('SW registered:', reg.scope);
    setTimeout(() => {
      reg.active?.postMessage({ type: 'setApiKey', key: localStorage.getItem('vfs_api_key') || '' });
    }, 200);
  }).catch(e => console.warn('SW registration failed:', e));
}

/* ============================================================
   Init
   ============================================================ */
refresh();

})();
