import { $, formatSize } from './utils.js';
import { state } from './state.js';
import { sources } from './sources.js';
import { renderPathBar } from './navigation.js';

export async function refresh() {
  const entriesEl = $('entries');
  entriesEl.innerHTML = '<div class="loading">Loading…</div>';
  renderPathBar();

  const hasSel = !!state.selected;
  $('btnDelete').disabled = !hasSel;
  $('btnRename').disabled = !hasSel;
  $('btnDownload').disabled = !hasSel || state.source === 'disk';
  $('btnSyncToRemote').disabled = state.source === 'remote';
  $('btnSyncFromRemote').disabled = state.source === 'remote';
  $('btnPickDisk').style.display = state.source === 'disk' ? '' : 'none';

  try {
    const entries = await sources[state.source].list(state.path);
    entriesEl.innerHTML = '';
    if (!entries.length) {
      entriesEl.innerHTML = '<div class="empty">(empty)</div>';
      return;
    }
    for (const e of entries) {
      const el = document.createElement('div');
      el.className = 'entry ' + e.type +
        (state.selected && state.selected.path === e.path ? ' selected' : '');
      el.dataset.path = e.path;
      el.dataset.type = e.type;

      const nameEl = document.createElement('span');
      nameEl.className = 'entry-name';
      nameEl.textContent = (e.type === 'dir' ? '📁 ' : '📄 ') + e.name;

      const sizeEl = document.createElement('span');
      sizeEl.className = 'entry-size';
      if (e.type === 'file' && typeof e.size === 'number') {
        sizeEl.textContent = formatSize(e.size);
      }

      el.append(nameEl, sizeEl);
      entriesEl.appendChild(el);
    }
  } catch (e) {
    entriesEl.innerHTML = '<div class="error">Error: ' + e.message + '</div>';
  }
}
