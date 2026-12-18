import { put } from '@vercel/blob';
import { auth } from '../_auth.js';
import { cors } from '../_cors.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!auth(req, res)) return;

  const { path } = req.body || {};
  if (!path || typeof path !== 'string') return res.status(400).json({ error: 'path required' });

  const clean = path.replace(/^\/+|\/+$/g, '');
  const segs = clean.split('/');
  if (!clean || segs.some(s => !s || s === '.' || s === '..')) {
    return res.status(400).json({ error: 'invalid path' });
  }

  try {
    // Non-empty marker — put() rejects an empty body.
    await put(`vfs/${clean}/.dir`, 'dir', {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'text/plain',
    });
    res.json({ path: clean, created: true });
  } catch (e) {
    console.error('mkdir error:', e);
    res.status(500).json({ error: e.message });
  }
}
