import { del, list } from '@vercel/blob';
import { auth } from '../_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!auth(req, res)) return;

  const { path, recursive = false } = req.body || {};
  if (!path || typeof path !== 'string') return res.status(400).json({ error: 'path required' });

  const clean = path.replace(/^\/+|\/+$/g, '');
  const segs = clean.split('/');
  if (!clean || segs.some(s => !s || s === '.' || s === '..')) {
    return res.status(400).json({ error: 'invalid path' });
  }

  try {
    const urls = [];

    // Exact file match (always attempted — covers both branches)
    {
      const { blobs } = await list({ prefix: `vfs/${clean}`, limit: 10 });
      const exact = blobs.find(b => b.pathname === `vfs/${clean}`);
      if (exact) urls.push(exact.url);
    }

    if (recursive) {
      // Everything under vfs/<clean>/ — includes the .dir marker of the dir itself
      const prefix = `vfs/${clean}/`;
      let cursor;
      do {
        const result = await list({ prefix, cursor, limit: 1000 });
        urls.push(...result.blobs.map(b => b.url));
        cursor = result.cursor;
      } while (cursor);
    }

    if (!urls.length) return res.status(404).json({ error: 'not found' });

    await del(urls);
    res.json({ deleted: urls.length, recursive: !!recursive });
  } catch (e) {
    console.error('delete error:', e);
    res.status(500).json({ error: e.message });
  }
}
