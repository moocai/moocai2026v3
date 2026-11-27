// Vista d'alumne per petició: el professorat veu un curs com l'alumnat des de l'àrea d'alumne.
//
// Tot el que no és `/teacher` és l'àrea d'alumne. Des d'allà, cada petició autenticada porta
// `X-View-As: student` i el servidor la respon com si qui la fa fos un alumne del curs: ni
// temes bloquejats ni fitxers amagats, ni permisos d'edició. L'àrea de professorat no
// l'envia mai, així que conserva els seus permisos, encara que totes dues estiguin obertes
// alhora en pestanyes diferents. A l'alumnat la capçalera no li canvia res: ja ho és.

export type ViewArea = 'teacher' | 'student';

export const VIEW_AS_HEADER = 'X-View-As';

export function viewAreaOf(pathname: string): ViewArea {
  return pathname === '/teacher' || pathname.startsWith('/teacher/') ? 'teacher' : 'student';
}

/** Àrea de la pàgina actual. */
export function currentViewArea(): ViewArea {
  return viewAreaOf(window.location.pathname);
}
