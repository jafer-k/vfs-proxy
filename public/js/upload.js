import { $, runWithConcurrency } from './utils.js';
import { state } from './state.js';
import { sources } from './sources.js';
import { uploadUI } from './toast.js';
import { ui } from './dialog.js';
import { refresh } from './render.js';

export function wireUpload() {
  $('btnUpload').addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files);
      if (!files.length) return;

      const errors = [];
      uploadUI.show();

      const perFile = files.map(f => ({ loaded: 0, size: f.size }));
      const totalBytes = perFile.reduce((s, f) => s + f.size, 0);
      let doneCount = 0;

      const render = (name, indeterminate) => {
        const sumLoaded = perFile.reduce((s, f) => s + f.loaded, 0);
        uploadUI.update({
          name,
          count: doneCount,
          total: files.length,
          loaded: sumLoaded,
          bytesTotal: totalBytes,
          indeterminate,
        });
      };

      const uploadOne = async (file, i) => {
        const path = state.path ? state.path + '/' + file.name : file.name;
        render(file.name, true);
        try {
          await sources[state.source].write(path, file, (loaded, total) => {
            perFile[i].loaded = total > 0 ? (loaded / total) * file.size : 0;
            render(file.name, false);
          });
          perFile[i].loaded = file.size;
        } catch (e) {
          errors.push(file.name + ': ' + e.message);
        } finally {
          doneCount++;
          render(file.name, false);
        }
      };

      if (state.source === 'remote') {
        await runWithConcurrency(files, 3, uploadOne);
      } else {
        for (let i = 0; i < files.length; i++) await uploadOne(files[i], i);
      }

      uploadUI.hide();
      refresh();

      if (errors.length === 1) {
        await ui.alert('Upload failed: ' + errors[0], { title: 'Error' });
      } else if (errors.length > 1) {
        await ui.alert(errors.length + ' files failed:\n\n' + errors.join('\n'),
                       { title: 'Upload errors' });
      }
    };
    input.click();
  });
}
