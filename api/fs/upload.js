import { put } from '@vercel/blob';
import { auth } from '../_auth.js';
import { mimeFor } from '../_mime.js';
import { cors } from '../_cors.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!auth(req, res)) return;

  const { path, content, encoding = 'base64' } = req.body || {};
  if (!path || typeof path !== 'string') return res.status(400).json({ error: 'path required' });
  if (content === undefined) return res.status(400).json({ error: 'content required' });

  const clean = path.replace(/^\/+|\/+$/g, '');
  const segs = clean.split('/');
  if (!clean || segs.some(s => !s || s === '.' || s === '..')) {
    return res.status(400).json({ error: 'invalid path' });
  }

  try {
    const body = encoding === 'base64' ? Buffer.from(content, 'base64') : content;
    const mime = mimeFor(clean).split(';')[0];

    const blob = await put(`vfs/${clean}`, body, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: mime,
    });
    res.json({ path: clean, url: blob.url, size: blob.size });
  } catch (e) {
    console.error('upload error:', e);
    res.status(500).json({ error: e.message });
  }
}
