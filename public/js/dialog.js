import { $ } from './utils.js';

const dlg = $('dlg');

function openDialog(opts) {
  return new Promise((resolve) => {
    const titleEl  = $('dlgTitle');
    const msgEl    = $('dlgMsg');
    const inputEl  = $('dlgInput');
    const okBtn    = $('dlgOk');
    const cancelBtn = $('dlgCancel');

    titleEl.textContent = opts.title || '';
    titleEl.style.display = opts.title ? '' : 'none';
    msgEl.textContent = opts.message || '';
    msgEl.style.display = opts.message ? '' : 'none';
    inputEl.style.display = opts.input ? '' : 'none';
    inputEl.value = opts.value || '';
    inputEl.placeholder = opts.placeholder || '';
    cancelBtn.style.display = opts.showCancel ? '' : 'none';
    cancelBtn.textContent = opts.cancelText || 'Cancel';
    okBtn.textContent = opts.okText || 'OK';
    okBtn.className = 'primary' + (opts.danger ? ' danger' : '');

    const ac = new AbortController();
    const { signal } = ac;
    let result = opts.input ? null : false;

    const finish = (value) => {
      if (!dlg.open) return;
      result = value;
      ac.abort();
      dlg.close();
    };

    okBtn.addEventListener('click', () => {
      finish(opts.input ? inputEl.value : true);
    }, { signal });
    cancelBtn.addEventListener('click', () => finish(null), { signal });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); }, { signal });
    if (opts.input) {
      inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(inputEl.value); }
      }, { signal });
    }
    dlg.addEventListener('close', () => resolve(result), { once: true });

    dlg.showModal();
    if (opts.input) { inputEl.focus(); inputEl.select(); } else { okBtn.focus(); }
  });
}

export const ui = {
  alert(message, opts = {}) {
    return openDialog({
      title: opts.title || '',
      message,
      okText: opts.okText || 'OK',
      showCancel: false,
    }).then(() => undefined);
  },
  confirm(message, opts = {}) {
    return openDialog({
      title: opts.title || 'Confirm',
      message,
      okText: opts.okText || 'OK',
      cancelText: opts.cancelText || 'Cancel',
      showCancel: true,
      danger: !!opts.danger,
    }).then((v) => v === true);
  },
  prompt(message, defaultValue = '', opts = {}) {
    return openDialog({
      title: opts.title || '',
      message,
      input: true,
      value: defaultValue,
      placeholder: opts.placeholder || '',
      okText: opts.okText || 'OK',
      cancelText: opts.cancelText || 'Cancel',
      showCancel: true,
    });
  },
};
