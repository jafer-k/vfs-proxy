import { put } from '@vercel/blob';
import { auth } from '../_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!auth(req, res)) return;

  const { path } = req.body || {};
  if (!path || typeof path !== 'string') return res.status(400).json({ error: 'path required' });

  const clean = path.replace(/^\/+|\/+$/g, '');
  if (!clean || clean.includes('..')) return res.status(400).json({ error: 'invalid path' });

  try {
    await put(`vfs/${clean}/.dir`, '', {
      access: 'public',
      addRandomSuffix: false,
      contentType: 'text/plain',
    });
    res.json({ path: clean, created: true });
  } catch (e) {
    console.error('mkdir error:', e);
    res.status(500).json({ error: e.message });
  }
}
