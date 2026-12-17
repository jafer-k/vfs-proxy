import { list } from '@vercel/blob';
import { auth } from '../_auth.js';
import { mimeFor } from '../_mime.js';
import { cors } from '../_cors.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!auth(req, res)) return;

  const path = (req.query.path || '').replace(/^\/+|\/+$/g, '');
  if (!path) return res.status(400).json({ error: 'path required' });

  const segs = path.split('/');
  if (segs.some(s => !s || s === '.' || s === '..')) {
    return res.status(400).json({ error: 'invalid path' });
  }

  try {
    const { blobs } = await list({ prefix: `vfs/${path}`, limit: 10 });
    const exact = blobs.find(b => b.pathname === `vfs/${path}`);
    if (!exact) return res.status(404).json({ error: 'not found' });

    const resp = await fetch(exact.url);
    if (!resp.ok) return res.status(500).json({ error: 'blob fetch failed' });

    const buf = Buffer.from(await resp.arrayBuffer());
    res.setHeader('Content-Type', mimeFor(path));
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.send(buf);
  } catch (e) {
    console.error('download error:', e);
    res.status(500).json({ error: e.message });
  }
}
