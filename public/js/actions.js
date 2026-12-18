import { $ } from './utils.js';
import { state } from './state.js';
import { sources, Disk } from './sources.js';
import { ui } from './dialog.js';
import { refresh } from './render.js';
import { navigateTo } from './navigation.js';
import { previewFile } from './preview.js';
import { downloadDirAsZip } from './zip.js';

function wireEntriesClick() {
  $('entries').addEventListener('click', async (e) => {
    const el = e.target.closest('.entry');
    if (!el) return;
    const path = el.dataset.path;
    const type = el.dataset.type;

    if (type === 'dir') {
      navigateTo(path);
    } else {
      document.querySelectorAll('.entry.selected').forEach(x => x.classList.remove('selected'));
      el.classList.add('selected');
      state.selected = { path, type };
      refresh();
      if (/\.(html?|svg)$/i.test(path)) previewFile(path);
    }
  });
}

function wireNewFile() {
  $('btnNewFile').addEventListener('click', async () => {
    const name = await ui.prompt('File name:', '', { title: 'New file' });
    if (!name) return;
    const path = state.path ? state.path + '/' + name : name;
    try { await sources[state.source].write(path, ''); refresh(); }
    catch (e) { await ui.alert('Failed: ' + e.message, { title: 'Error' }); }
  });
}

function wireNewDir() {
  $('btnNewDir').addEventListener('click', async () => {
    const name = await ui.prompt('Folder name:', '', { title: 'New folder' });
    if (!name) return;
    const path = state.path ? state.path + '/' + name : name;
    try { await sources[state.source].mkdir(path); refresh(); }
    catch (e) { await ui.alert('Failed: ' + e.message, { title: 'Error' }); }
  });
}

function wireDownload() {
  $('btnDownload').addEventListener('click', async () => {
    if (!state.selected) return;
    try {
      if (state.selected.type === 'dir') {
        await downloadDirAsZip(state.source, state.selected.path);
      } else {
        const blob = await sources[state.source].read(state.selected.path);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = state.selected.path.split('/').pop();
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch (e) {
      await ui.alert('Download failed: ' + e.message, { title: 'Error' });
    }
  });
}

function wireRename() {
  $('btnRename').addEventListener('click', async () => {
    if (!state.selected) return;
    const cur = state.selected.path;
    const dir = cur.split('/').slice(0, -1).join('/');
    const name = await ui.prompt('New name:', cur.split('/').pop(), { title: 'Rename' });
    if (!name || name === cur.split('/').pop()) return;
    const to = dir ? dir + '/' + name : name;
    try {
      await sources[state.source].rename(cur, to);
      state.selected = null;
      refresh();
    } catch (e) { await ui.alert('Rename failed: ' + e.message, { title: 'Error' }); }
  });
}

function wireDelete() {
  $('btnDelete').addEventListener('click', async () => {
    if (!state.selected) return;
    const ok = await ui.confirm(
      'Delete "' + state.selected.path + '"?\n\nThis may delete a folder and its contents.',
      { danger: true, okText: 'Delete' }
    );
    if (!ok) return;
    try {
      await sources[state.source].delete(state.selected.path, state.selected.type === 'dir');
      state.selected = null;
      refresh();
    } catch (e) { await ui.alert('Delete failed: ' + e.message, { title: 'Error' }); }
  });
}

function wirePickDisk() {
  $('btnPickDisk').addEventListener('click', async () => {
    try {
      await Disk.pick();
      state.path = '';
      state.selected = null;
      refresh();
    } catch (e) { await ui.alert('Pick failed: ' + e.message, { title: 'Error' }); }
  });
}

export function wireActions() {
  wireEntriesClick();
  wireNewFile();
  wireNewDir();
  wireDownload();
  wireRename();
  wireDelete();
  wirePickDisk();
}
