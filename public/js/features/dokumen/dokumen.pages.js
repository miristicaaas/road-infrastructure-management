import { isAdmin } from '../../core/session.js';
import { dokumenFormView } from './dokumen.form.js';
import { dokumenView } from './dokumen.view.js';

/** #dok | #dok/new | #dok/new/{objek}/{ref} | #dok/edit/{id} */
export async function dokumenPage([action, a, b]) {
  if (action === 'new' || action === 'edit') {
    if (!isAdmin()) {
      alert('Hanya Admin yang dapat mengubah data.');
      location.hash = 'dok';
      return;
    }
    return action === 'edit'
      ? dokumenFormView({ id: Number(a) })
      : dokumenFormView({ objek: a || 'ruas', ref: b || '' });
  }
  return dokumenView();
}
