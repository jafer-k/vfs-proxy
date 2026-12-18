import { $ } from './utils.js';

export const uploadUI = {
  el() { return $('uploadToast'); },
  show() { this.el().classList.add('visible'); },
  hide() { this.el().classList.remove('visible'); },
  setIndeterminate(on) { this.el().classList.toggle('indeterminate', on); },
  update({ name, count, total, loaded, bytesTotal, indeterminate }) {
    $('uploadName').textContent = name || '';
    $('uploadCount').textContent = total ? (count + '/' + total) : '';
    if (indeterminate) {
      this.setIndeterminate(true);
      $('uploadPct').textContent = '';
    } else {
      this.setIndeterminate(false);
      const pct = bytesTotal
        ? Math.min(100, Math.round((loaded / bytesTotal) * 100))
        : 0;
      $('uploadPct').textContent = pct + '%';
      $('uploadBarFill').style.width = pct + '%';
    }
  },
};
