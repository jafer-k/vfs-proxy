import { put, del, list } from '@vercel/blob';
import { auth } from '../_auth.js';
import { mimeFor } from '../_mime.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!auth(req, res)) return;

  const { from, to, recursive = false } = req.body || {};
  if (!from || !to) return res.status(400).json({ error: 'from and to required' });

  const cleanFrom = from.replace(/^\/+|\/+$/g, '');
  const cleanTo   = to.replace(/^\/+|\/+$/g, '');
  if (cleanFrom.includes('..') || cleanTo.includes('..')) {
    return res.status(400).json({ error: 'invalid path' });
  }

  try {
    const toDelete = [];
    let count = 0;

    if (recursive) {
      const prefix = `vfs/${cleanFrom}/`;
      let cursor;
      do {
        const result = await list({ prefix, cursor, limit: 1000 });
        for (const blob of result.blobs) {
          const rel = blob.pathname.slice(prefix.length);
          if (rel === '.dir') continue;
          const newPath = `vfs/${cleanTo}/${rel}`;
          const resp = await fetch(blob.url);
          const buf = Buffer.from(await resp.arrayBuffer());
          await put(newPath, buf, {
            access: 'public',
            addRandomSuffix: false,
            contentType: mimeFor(newPath).split(';')[0],
          });
          toDelete.push(blob.url);
          count++;
        }
        cursor = result.cursor;
      } while (cursor);

      await put(`vfs/${cleanTo}/.dir`, '', {
        access: 'public', addRandomSuffix: false, contentType: 'text/plain',
      });
    } else {
      const { blobs } = await list({ prefix: `vfs/${cleanFrom}`, limit: 10 });
      const exact = blobs.find(b => b.pathname === `vfs/${cleanFrom}`);
      if (!exact) return res.status(404).json({ error: 'source not found' });
      const resp = await fetch(exact.url);
      const buf = Buffer.from(await resp.arrayBuffer());
      await put(`vfs/${cleanTo}`, buf, {
        access: 'public',
        addRandomSuffix: false,
        contentType: mimeFor(cleanTo).split(';')[0],
      });
      toDelete.push(exact.url);
      count++;
    }

    if (toDelete.length) await del(toDelete);
    res.json({ moved: count, from: cleanFrom, to: cleanTo });
  } catch (e) {
    console.error('move error:', e);
    res.status(500).json({ error: e.message });
  }
}
