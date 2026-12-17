let apiKey = '';

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'setApiKey') {
    apiKey = event.data.key || '';
  }
});

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const MIME = {
  '.html':'text/html; charset=utf-8', '.htm':'text/html; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.js':'application/javascript; charset=utf-8',
  '.mjs':'application/javascript; charset=utf-8', '.json':'application/json; charset=utf-8',
  '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg',
  '.jpeg':'image/jpeg', '.gif':'image/gif', '.webp':'image/webp',
  '.ico':'image/x-icon', '.txt':'text/plain; charset=utf-8',
  '.woff':'font/woff', '.woff2':'font/woff2', '.ttf':'font/ttf',
};
function guessMime(p) {
  const m = p.match(/(\.[^./]+)$/);
  return MIME[m ? m[1].toLowerCase() : ''] || 'application/octet-stream';
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/__opfs__/')) {
    const rel = decodeURIComponent(url.pathname.slice('/__opfs__/'.length));
    event.respondWith(serveOpfs(rel));
  } else if (url.pathname.startsWith('/__remote__/')) {
    const rel = decodeURIComponent(url.pathname.slice('/__remote__/'.length));
    event.respondWith(serveRemote(rel));
  }
});

async function serveOpfs(relPath) {
  try {
    const root = await navigator.storage.getDirectory();
    const parts = relPath.split('/').filter(Boolean);
    let h = root;
    for (let i = 0; i < parts.length - 1; i++) {
      h = await h.getDirectoryHandle(parts[i]);
    }
    const fh = await h.getFileHandle(parts[parts.length - 1]);
    const file = await fh.getFile();
    return new Response(file, {
      headers: { 'Content-Type': guessMime(parts[parts.length - 1]) },
    });
  } catch (e) {
    return new Response('Not found: ' + relPath, { status: 404 });
  }
}

async function serveRemote(relPath) {
  try {
    const res = await fetch('/api/fs/download?path=' + encodeURIComponent(relPath), {
      headers: { 'X-API-Key': apiKey },
    });
    if (!res.ok) {
      return new Response('HTTP ' + res.status + ' from /api/fs/download', {
        status: res.status,
        headers: { 'Content-Type': 'text/plain' },
      });
    }
    const blob = await res.blob();
    return new Response(blob, {
      headers: { 'Content-Type': guessMime(relPath) },
    });
  } catch (e) {
    return new Response('Error: ' + e.message, { status: 500 });
  }
}
