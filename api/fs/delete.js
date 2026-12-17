import { del, list } from '@vercel/blob';
import { auth } from '../_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!auth(req, res)) return;

  const { path, recursive = false } = req.body || {};
  if (!path || typeof path !== 'string') return res.status(400).json({ error: 'path required' });

  const clean = path.replace(/^\/+|\/+$/g, '');
  if (!clean || clean.includes('..')) return res.status(400).json({ error: 'invalid path' });

  try {
    if (recursive) {
      const prefix = `vfs/${clean}/`;
      const urls = [];
      let cursor;
      do {
        const result = await list({ prefix, cursor, limit: 1000 });
        urls.push(...result.blobs.map(b => b.url));
        cursor = result.cursor;
      } while (cursor);

      const markers = await list({ prefix: `vfs/${clean}.dir`, limit: 10 });
      urls.push(...markers.blobs.map(b => b.url));

      if (urls.length) await del(urls);
      res.json({ deleted: urls.length, recursive: true });
    } else {
      const { blobs } = await list({ prefix: `vfs/${clean}`, limit: 10 });
      const exact = blobs.find(b => b.pathname === `vfs/${clean}`);
      if (!exact) return res.status(404).json({ error: 'not found' });
      await del([exact.url]);
      res.json({ deleted: 1 });
    }
  } catch (e) {
    console.error('delete error:', e);
    res.status(500).json({ error: e.message });
  }
}
