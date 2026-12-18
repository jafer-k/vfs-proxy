import { $ } from './utils.js';
import { state } from './state.js';
import { sources, Remote } from './sources.js';
import { ui } from './dialog.js';

async function syncToRemote(adapter, path) {
  const entries = await adapter.list(path);
  for (const e of entries) {
    if (e.type === 'dir') {
      await Remote.mkdir(e.path);
      await syncToRemote(adapter, e.path);
    } else {
      const blob = await adapter.read(e.path);
      await Remote.write(e.path, blob);
    }
  }
}

async function syncFromRemote(adapter, path) {
  const entries = await Remote.list(path);
  for (const e of entries) {
    if (e.type === 'dir') {
      await adapter.mkdir(e.path);
      await syncFromRemote(adapter, e.path);
    } else {
      const blob = await Remote.read(e.path);
      await adapter.write(e.path, blob);
    }
  }
}

export function wireSync() {
  $('btnSyncToRemote').addEventListener('click', async () => {
    const ok = await ui.confirm(
      'Recursively copy "' + state.source + '/' + state.path + '" to Remote? Existing remote files with the same paths will be overwritten.',
      { danger: true, okText: 'Sync' }
    );
    if (!ok) return;
    try {
      await syncToRemote(sources[state.source], state.path);
      await ui.alert('Sync ↑ complete.', { title: 'Done' });
    } catch (e) { await ui.alert('Sync ↑ failed: ' + e.message, { title: 'Error' }); }
  });

  $('btnSyncFromRemote').addEventListener('click', async () => {
    const ok = await ui.confirm(
      'Recursively copy "Remote/' + state.path + '" into "' + state.source + '/' + state.path + '"? Local files with the same paths will be overwritten.',
      { danger: true, okText: 'Sync' }
    );
    if (!ok) return;
    try {
      await syncFromRemote(sources[state.source], state.path);
      await ui.alert('Sync ↓ complete.', { title: 'Done' });
    } catch (e) { await ui.alert('Sync ↓ failed: ' + e.message, { title: 'Error' }); }
  });
}
