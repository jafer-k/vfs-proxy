(() => {
'use strict';

/* ============================================================
   Helpers
   ============================================================ */
const $ = (id) => document.getElementById(id);
const apiBase = "https://vfs-proxy-murex.vercel.app";

function formatSize(bytes) {
  if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return bytes + ' B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ' + units[i];
}

async function runWithConcurrency(items, limit, fn) {
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const idx = next++;
        await fn(items[idx], idx).catch(() => {});
      }
    }
  );
  await Promise.all(workers);
}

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
   Dialog (alert / confirm / prompt)
   ============================================================ */
const dlg = $('dlg');

function openDialog(opts) {
  return new Promise((resolve) => {
    const titleEl  = $('dlgTitle');
    const msgEl    = $('dlgMsg');
    const inputEl  = $('dlgInput');
    const okBtn    = $('dlgOk');
    const cancelBtn = $('dlgCancel');

    titleEl.textContent  = opts.title || '';
    titleEl.style.display = opts.title ? '' : 'none';
    msgEl.textContent    = opts.message || '';
    msgEl.style.display  = opts.message ? '' : 'none';

    inputEl.style.display  = opts.input ? '' : 'none';
    inputEl.value          = opts.value || '';
    inputEl.placeholder    = opts.placeholder || '';

    cancelBtn.style.display = opts.showCancel ? '' : 'none';
    cancelBtn.textContent   = opts.cancelText || 'Cancel';

    okBtn.textContent = opts.okText || 'OK';
    okBtn.className   = 'primary' + (opts.danger ? ' danger' : '');

    const ac = new AbortController();
    const { signal } = ac;
    let result = opts.input ? null : false;

    const finish = (value) => {
      if (!dlg.open) return;          // guard: already closed
      result = value;
      ac.abort();                     // removes all dialog listeners below
      dlg.close();
    };

    okBtn.addEventListener('click', () => {
      finish(opts.input ? inputEl.value : true);
    }, { signal });

    cancelBtn.addEventListener('click', () => finish(null), { signal });

    // Native Esc → prevent default, run our close path so result is set
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); }, { signal });

    if (opts.input) {
      inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(inputEl.value); }
      }, { signal });
    }

    // Resolve on the real 'close' event (fires after dlg.close()).
    // Intentionally NOT wired to `signal` — it must outlive ac.abort().
    dlg.addEventListener('close', () => resolve(result), { once: true });

    dlg.showModal();

    if (opts.input) {
      inputEl.focus();
      inputEl.select();
    } else {
      okBtn.focus();
    }
  });
}

const ui = {
  alert(message, opts = {}) {
    return openDialog({
      title: opts.title || '',
      message,
      okText: opts.okText || 'OK',
      showCancel: false,
    }).then(() => undefined);
  },
  confirm(message, opts = {}) {
    return openDialog({
      title: opts.title || 'Confirm',
      message,
      okText: opts.okText || 'OK',
      cancelText: opts.cancelText || 'Cancel',
      showCancel: true,
      danger: !!opts.danger,
    }).then((v) => v === true);
  },
  prompt(message, defaultValue = '', opts = {}) {
    return openDialog({
      title: opts.title || '',
      message,
      input: true,
      value: defaultValue,
      placeholder: opts.placeholder || '',
      okText: opts.okText || 'OK',
      cancelText: opts.cancelText || 'Cancel',
      showCancel: true,
    });
  },
};

/* ============================================================
   Upload progress toast
   ============================================================ */
const uploadUI = {
  el() { return $('uploadToast'); },
  show() { this.el().classList.add('visible'); },
  hide() { this.el().classList.remove('visible'); },
  setIndeterminate(on) { this.el().classList.toggle('indeterminate', on); },
  update({ name, count, total, loaded, bytesTotal, indeterminate }) {
    $('uploadName').textContent = name || '';
    $('uploadCount').textContent = total ? (count + '/' + total) : '';
    if (indeterminate) {
      this.setIndeterminate(true);
      $('uploadPct').textContent = '';
    } else {
      this.setIndeterminate(false);
      const pct = bytesTotal ?
        Math.min(100, Math.round((loaded / bytesTotal) * 100)) :
        0;
      $('uploadPct').textContent = pct + '%';
      $('uploadBarFill').style.width = pct + '%';
    }
  },
};

/* ============================================================
   Source adapters
   ============================================================ */
const OPFS = {
  async list(path) {
  const root = await navigator.storage.getDirectory();
  const dir = await resolveOpfsDir(root, path);
  const out = [];
  for await (const [name, h] of dir.entries()) {
    let size;
    if (h.kind === 'file') {
      try { size = (await h.getFile()).size; } catch {}
    }
    out.push({
      name,
      path: path ? path + '/' + name : name,
      type: h.kind === 'directory' ? 'dir' : 'file',
      size,
    });
  }
  return out.sort((a, b) =>
    a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name));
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
    let size;
    if (h.kind === 'file') {
      try { size = (await h.getFile()).size; } catch {}
    }
    out.push({
      name,
      path: path ? path + '/' + name : name,
      type: h.kind === 'directory' ? 'dir' : 'file',
      size,
    });
  }
  return out.sort((a, b) =>
    a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name));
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
    const res = await fetch(apiBase + '/api/fs/' + path, {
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
    const res = await fetch(apiBase + '/api/fs/download?path=' + encodeURIComponent(path), {
      headers: { 'X-API-Key': key },
    });
    if (!res.ok) throw new Error('Download failed: ' + res.statusText);
    return await res.blob();
  },
  async write(path, content, onProgress) {
  const buf = content instanceof Blob ? await content.arrayBuffer() :
    typeof content === 'string' ? new TextEncoder().encode(content).buffer :
    content;
  const bytes = new Uint8Array(buf);
  let b64 = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    b64 += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  b64 = btoa(b64);
  
  // No progress requested (sync, new-file, etc.) → existing fetch path.
  if (!onProgress) {
    await this.api('POST', 'upload', { path, content: b64, encoding: 'base64' });
    return;
  }
  
  // Progress requested → XHR (fetch has no upload progress event).
  const key = localStorage.getItem('vfs_api_key') || '';
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/fs/upload');
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('X-API-Key', key);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded, e.total);
    };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || ('HTTP ' + xhr.status)));
    };
    xhr.onerror = () => reject(new Error('Network error'));
    xhr.onabort = () => reject(new Error('Upload aborted'));
    xhr.send(JSON.stringify({ path, content: b64, encoding: 'base64' }));
  });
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
  history: [''], // path strings, oldest → newest
  historyIndex: 0,
};

/* ============================================================
   Navigation
   ============================================================ */
function navigateTo(path) {
  // Drop forward history, push new path
  state.history = state.history.slice(0, state.historyIndex + 1);
  state.history.push(path);
  state.historyIndex = state.history.length - 1;
  state.path = path;
  state.selected = null;
  refresh();
}

function goBack() {
  if (state.historyIndex <= 0) return;
  state.historyIndex--;
  state.path = state.history[state.historyIndex];
  state.selected = null;
  refresh();
}

function goUp() {
  if (!state.path) return;
  const parent = state.path.includes('/') ?
    state.path.slice(0, state.path.lastIndexOf('/')) :
    '';
  navigateTo(parent);
}

function renderPathBar() {
  const bar = $('pathBar');
  bar.innerHTML = '';
  
  const parts = state.path ? state.path.split('/') : [];
  
  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'crumb' + (parts.length === 0 ? ' current' : '');
  root.textContent = '/';
  root.onclick = () => { if (parts.length) navigateTo(''); };
  bar.appendChild(root);
  
  let acc = '';
  for (const part of parts) {
    acc = acc ? acc + '/' + part : part;
    
    const sep = document.createElement('span');
    sep.className = 'crumb-sep';
    sep.textContent = '/';
    bar.appendChild(sep);
    
    const crumb = document.createElement('button');
    crumb.type = 'button';
    const isCurrent = acc === state.path;
    crumb.className = 'crumb' + (isCurrent ? ' current' : '');
    crumb.textContent = part;
    if (!isCurrent) crumb.onclick = () => navigateTo(acc);
    bar.appendChild(crumb);
  }
  
  // Scroll so the current segment is visible (long paths truncate from the left)
  requestAnimationFrame(() => { bar.scrollLeft = bar.scrollWidth; });
  
  $('btnBack').disabled = state.historyIndex <= 0;
  $('btnUp').disabled = !state.path;
}

$('btnBack').addEventListener('click', goBack);
$('btnUp').addEventListener('click', goUp);

/* ============================================================
   Render
   ============================================================ */
async function refresh() {
  const entriesEl = $('entries');
  entriesEl.innerHTML = '<div class="loading">Loading…</div>';
renderPathBar();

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
  el.className = 'entry ' + e.type +
    (state.selected && state.selected.path === e.path ? ' selected' : '');
  el.dataset.path = e.path;
  el.dataset.type = e.type;
  
  const nameEl = document.createElement('span');
  nameEl.className = 'entry-name';
  nameEl.textContent = (e.type === 'dir' ? '📁 ' : '📄 ') + e.name;
  
  const sizeEl = document.createElement('span');
  sizeEl.className = 'entry-size';
  if (e.type === 'file' && typeof e.size === 'number') {
    sizeEl.textContent = formatSize(e.size);
  }
  
  el.append(nameEl, sizeEl);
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



/* ============================================================
   Entry click
   ============================================================ */
$('entries').addEventListener('click', async (e) => {
  const el = e.target.closest('.entry');
  if (!el) return;
  const path = el.dataset.path;
  const type = el.dataset.type;
  
  if (type === 'dir') {
    navigateTo(path);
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
  const name = await ui.prompt('File name:', '', { title: 'New file' });
  if (!name) return;
  const path = state.path ? state.path + '/' + name : name;
  try { await sources[state.source].write(path, ''); refresh(); }
  catch (e) { await ui.alert('Failed: ' + e.message, { title: 'Error' }); }
});

$('btnNewDir').addEventListener('click', async () => {
  const name = await ui.prompt('Folder name:', '', { title: 'New folder' });
  if (!name) return;
  const path = state.path ? state.path + '/' + name : name;
  try { await sources[state.source].mkdir(path); refresh(); }
  catch (e) { await ui.alert('Failed: ' + e.message, { title: 'Error' }); }
});

async function uploadWithProgress(source, path, file, onProgress) {
  if (source === 'remote') {
    return await Remote.write(path, file, onProgress);
  }
  // OPFS / Disk — no progress API, caller shows indeterminate
  await sources[source].write(path, file);
}

$('btnUpload').addEventListener('click', () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.onchange = async () => {
    const files = Array.from(input.files);
    if (!files.length) return;

    const errors = [];
    uploadUI.show();

    // Per-file progress state (bytes uploaded, in original-file units)
    const perFile = files.map(f => ({ loaded: 0, size: f.size }));
    const totalBytes = perFile.reduce((s, f) => s + f.size, 0);
    let doneCount = 0;

    const render = (name, indeterminate) => {
      const sumLoaded = perFile.reduce((s, f) => s + f.loaded, 0);
      uploadUI.update({
        name,
        count: doneCount,
        total: files.length,
        loaded: sumLoaded,
        bytesTotal: totalBytes,
        indeterminate,
      });
    };

    const uploadOne = async (file, i) => {
      const path = state.path ? state.path + '/' + file.name : file.name;
      render(file.name, true);
      try {
        await uploadWithProgress(state.source, path, file, (loaded, total) => {
          perFile[i].loaded = total > 0 ? (loaded / total) * file.size : 0;
          render(file.name, false);
        });
        perFile[i].loaded = file.size;
      } catch (e) {
        errors.push(file.name + ': ' + e.message);
      } finally {
        doneCount++;
        render(file.name, false);
      }
    };

    if (state.source === 'remote') {
      await runWithConcurrency(files, 3, uploadOne);
    } else {
      for (let i = 0; i < files.length; i++) await uploadOne(files[i], i);
    }

    uploadUI.hide();
    refresh();

    if (errors.length === 1) {
      await ui.alert('Upload failed: ' + errors[0], { title: 'Error' });
    } else if (errors.length > 1) {
      await ui.alert(errors.length + ' files failed:\n\n' + errors.join('\n'),
                     { title: 'Upload errors' });
    }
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
  } catch (e) { await ui.alert('Download failed: ' + e.message, { title: 'Error' }); }
});

$('btnRename').addEventListener('click', async () => {
  if (!state.selected) return;
  const cur = state.selected.path;
  const dir = cur.split('/').slice(0, -1).join('/');
  const name = await ui.prompt('New name:', cur.split('/').pop(), { title: 'Rename' });
  if (!name || name === cur.split('/').pop()) return;
  const to = dir ? dir + '/' + name : name;
  try {
    await sources[state.source].rename(cur, to);
    state.selected = null;
    refresh();
  } catch (e) { await ui.alert('Rename failed: ' + e.message, { title: 'Error' }); }
});

$('btnDelete').addEventListener('click', async () => {
  if (!state.selected) return;
  const ok = await ui.confirm(
    'Delete "' + state.selected.path + '"?\n\nThis may delete a folder and its contents.',
    { danger: true, okText: 'Delete' }
  );
  if (!ok) return;
  try {
    await sources[state.source].delete(state.selected.path, state.selected.type === 'dir');
    state.selected = null;
    refresh();
  } catch (e) { await ui.alert('Delete failed: ' + e.message, { title: 'Error' }); }
});

$('btnPickDisk').addEventListener('click', async () => {
  try {
    await Disk.pick();
    state.path = '';
    state.selected = null;
    refresh();
  } catch (e) { await ui.alert('Pick failed: ' + e.message, { title: 'Error' }); }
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
  const ok = await ui.confirm(
    'Recursively copy "' + state.source + '/' + state.path + '" to Remote? Existing remote files with the same paths will be overwritten.',
    { danger: true, okText: 'Sync' }
  );
  if (!ok) return;
  try {
    await syncToRemote(sources[state.source], state.path);
    await ui.alert('Sync ↑ complete.', { title: 'Done' });
  } catch (e) { await ui.alert('Sync ↑ failed: ' + e.message, { title: 'Error' }); }
});

$('btnSyncFromRemote').addEventListener('click', async () => {
  const ok = await ui.confirm(
    'Recursively copy "Remote/' + state.path + '" into "' + state.source + '/' + state.path + '"? Local files with the same paths will be overwritten.',
    { danger: true, okText: 'Sync' }
  );
  if (!ok) return;
  try {
    await syncFromRemote(sources[state.source], state.path);
    await ui.alert('Sync ↓ complete.', { title: 'Done' });
  } catch (e) { await ui.alert('Sync ↓ failed: ' + e.message, { title: 'Error' }); }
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
    state.history = [''];
    state.historyIndex = 0;
    $('preview').src = 'about:blank';
    $('previewHeader').textContent = 'No preview';
    refresh();
  });
});

/* ============================================================
   Auth
   ============================================================ */
$('apiKey').value = localStorage.getItem('vfs_api_key') || '';

$('saveKey').addEventListener('click', async () => {
  const k = $('apiKey').value.trim();
  localStorage.setItem('vfs_api_key', k);
  navigator.serviceWorker.ready.then(reg => {
    reg.active?.postMessage({ type: 'setApiKey', key: k });
  });
  await ui.alert('API key saved.');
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
