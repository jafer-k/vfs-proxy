import { $ } from './utils.js';
import { state } from './state.js';
import { refresh } from './render.js';

export function navigateTo(path) {
  state.history = state.history.slice(0, state.historyIndex + 1);
  state.history.push(path);
  state.historyIndex = state.history.length - 1;
  state.path = path;
  state.selected = null;
  refresh();
}

function goBack() {
  if (state.historyIndex <= 0) return;
  state.historyIndex--;
  state.path = state.history[state.historyIndex];
  state.selected = null;
  refresh();
}

function goUp() {
  if (!state.path) return;
  const parent = state.path.includes('/')
    ? state.path.slice(0, state.path.lastIndexOf('/'))
    : '';
  navigateTo(parent);
}

export function renderPathBar() {
  const bar = $('pathBar');
  bar.innerHTML = '';
  const parts = state.path ? state.path.split('/') : [];

  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'crumb' + (parts.length === 0 ? ' current' : '');
  root.textContent = '/';
  root.onclick = () => { if (parts.length) navigateTo(''); };
  bar.appendChild(root);

  let acc = '';
  for (const part of parts) {
    acc = acc ? acc + '/' + part : part;
    const sep = document.createElement('span');
    sep.className = 'crumb-sep';
    sep.textContent = '/';
    bar.appendChild(sep);
    const crumb = document.createElement('button');
    crumb.type = 'button';
    const isCurrent = acc === state.path;
    crumb.className = 'crumb' + (isCurrent ? ' current' : '');
    crumb.textContent = part;
    if (!isCurrent) crumb.onclick = () => navigateTo(acc);
    bar.appendChild(crumb);
  }

  requestAnimationFrame(() => { bar.scrollLeft = bar.scrollWidth; });
  $('btnBack').disabled = state.historyIndex <= 0;
  $('btnUp').disabled = !state.path;
}

export function wireNavigation() {
  $('btnBack').addEventListener('click', goBack);
  $('btnUp').addEventListener('click', goUp);
}
