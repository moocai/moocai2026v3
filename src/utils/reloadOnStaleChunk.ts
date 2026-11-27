/**
 * Després d'un desplegament, els fitxers de codi de cada pàgina (carregats sota demanda) canvien de
 * nom i els antics ja no existeixen. Una pestanya oberta d'abans que navegui a una pàgina que encara
 * no havia carregat els demanaria i fallaria (pàgina en blanc). Vite avisa amb `vite:preloadError`:
 * es recarrega la pàgina, que porta l'index.html nou amb els noms bons.
 *
 * Per no entrar en bucle si l'error no és d'un desplegament (p. ex. sense xarxa), només es
 * recarrega un cop cada minut.
 */
const KEY = 'stale-chunk-reload-at';
const MIN_INTERVAL_MS = 60_000;

export function shouldReloadForStaleChunk(now: number, lastReloadAt: number | null): boolean {
  return lastReloadAt === null || now - lastReloadAt > MIN_INTERVAL_MS;
}

function readLastReload(): number | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

export function installStaleChunkReload(): void {
  window.addEventListener('vite:preloadError', (event) => {
    const now = Date.now();
    if (!shouldReloadForStaleChunk(now, readLastReload())) return;
    try { sessionStorage.setItem(KEY, String(now)); } catch { /* sense storage: es recarrega igualment */ }
    event.preventDefault();
    window.location.reload();
  });
}
