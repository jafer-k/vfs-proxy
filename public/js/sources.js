import { apiBase } from './config.js';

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

export const OPFS = {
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

export const Disk = {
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

function bytesToBase64(bytes) {
  let b64 = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    b64 += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(b64);
}

export const Remote = {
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
    const buf = content instanceof Blob ? await content.arrayBuffer()
      : typeof content === 'string' ? new TextEncoder().encode(content).buffer
      : content;
    const bytes = new Uint8Array(buf);
    const b64 = bytesToBase64(bytes);

    if (!onProgress) {
      await this.api('POST', 'upload', { path, content: b64, encoding: 'base64' });
      return;
    }

    const key = localStorage.getItem('vfs_api_key') || '';
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiBase + '/api/fs/upload');   // ← was relative, fixed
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

export const sources = { opfs: OPFS, disk: Disk, remote: Remote };
