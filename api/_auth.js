export function auth(req, res) {
  const key = req.headers['x-api-key'];
  const expected = process.env.VFS_API_KEY;
  if (!expected) {
    res.status(500).json({ error: 'Server misconfigured: VFS_API_KEY not set' });
    return false;
  }
  if (key !== expected) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}
