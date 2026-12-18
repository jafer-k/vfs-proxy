import { ui } from './dialog.js';
import { sources } from './sources.js';
import { uploadUI } from './toast.js';

async function collectDir(sourceName, dirPath) {
  const source = sources[sourceName];
  const out = new Map();

  async function walk(path, prefix) {
    const entries = await source.list(path);
    for (const e of entries) {
      if (e.type === 'dir') {
        await walk(e.path, prefix + e.name + '/');
      } else {
        const blob = await source.read(e.path);
        const buf = new Uint8Array(await blob.arrayBuffer());
        out.set(prefix + e.name, buf);
      }
    }
  }

  await walk(dirPath, '');
  return out;
}

export async function downloadDirAsZip(sourceName, dirPath) {
  const fflate = window.fflate;
  if (!fflate) throw new Error('ZIP library (fflate) not loaded');

  const clean = dirPath.replace(/\/+$/, '');
  const folderName = clean.split('/').pop() || 'download';

  uploadUI.show();
  uploadUI.update({
    name: 'Zipping ' + folderName + '…',
    count: 0, total: 0,
    loaded: 0, bytesTotal: 0,
    indeterminate: true,
  });

  try {
    const entries = await collectDir(sourceName, dirPath);
    if (entries.size === 0) {
      await ui.alert('Folder is empty — nothing to zip.', { title: 'Download' });
      return;
    }

    const zipMap = {};
    for (const [path, data] of entries) {
      zipMap[folderName + '/' + path] = data;
    }

    // Yield so the toast paints before the synchronous zip blocks the thread
    await new Promise((r) => setTimeout(r, 0));

    const zipped = fflate.zipSync(zipMap, { level: 6 });
    const blob = new Blob([zipped], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = folderName + '.zip';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } finally {
    uploadUI.hide();
  }
}
