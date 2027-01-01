const routes = new Map();
let runCurrent = async () => {};

export const addRoute = (name, handler) => routes.set(name, handler);
/** Menggambar ulang halaman yang sedang dibuka (mis. setelah menghapus data). */
export const refresh = () => runCurrent();

/** guard(name) mengembalikan nama halaman tujuan bila perlu dialihkan, atau null. */
export function startRouter({ guard, fallback }) {
  runCurrent = async () => {
    const [rawPath, rawQuery = ''] = location.hash.slice(1).split('?');
    const [name, ...params] = rawPath.split('/');
    const query = new URLSearchParams(rawQuery);
    const redirect = guard(name);
    if (redirect) { location.hash = redirect; return; }
    try {
      await (routes.get(name) ?? routes.get(fallback))(params, query);
    } catch (error) {
      document.getElementById('app').textContent = error.message;
    }
  };
  addEventListener('hashchange', runCurrent);
  return runCurrent();
}
