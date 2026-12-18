import { list } from '@vercel/blob';
import { auth } from '../_auth.js';
import { cors } from '../_cors.js';

const EMPTY_LEN = '__VFS_EMPTY_SENTINEL__'.length;

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!auth(req, res)) return;

  const prefix = (req.query.prefix || '').replace(/^\/+|\/+$/g, '');
  const blobPrefix = prefix ? `vfs/${prefix}/` : 'vfs/';

  try {
    const all = [];
    let cursor;
    do {
      const result = await list({ prefix: blobPrefix, cursor, limit: 1000 });
      all.push(...result.blobs);
      cursor = result.cursor;
    } while (cursor);

    const entries = new Map();
    for (const blob of all) {
      const rel = blob.pathname.slice(blobPrefix.length);
      if (!rel || rel === '.dir') continue;
      if (rel.includes('/')) {
        const dir = rel.split('/')[0];
        if (!entries.has(dir)) {
          entries.set(dir, { name: dir, path: (prefix ? prefix + '/' : '') + dir, type: 'dir' });
        }
      } else {
        entries.set(rel, {
          name: rel,
          path: (prefix ? prefix + '/' : '') + rel,
          type: 'file',
          size: blob.size === EMPTY_LEN ? 0 : blob.size,   // ← here
          uploadedAt: blob.uploadedAt,
        });
      }
    }

    const sorted = Array.from(entries.values()).sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    res.json({ prefix, entries: sorted });
  } catch (e) {
    console.error('list error:', e);
    res.status(500).json({ error: e.message });
  }
}
