/** Un fitxer d'un tema; `path` són les subcarpetes del tema que el contenen (buit si és a l'arrel). */
export type TopicFile = { id: number; name: string; hidden?: boolean; path?: string[] };

export type FileTreeFolder<F> = { name: string; key: string; folders: FileTreeFolder<F>[]; files: F[] };

/** Agrupa els fitxers per carpeta: carpetes i fitxers, cadascun ordenat per nom. */
export function buildFileTree<F extends { name: string; path?: string[] }>(files: F[]): FileTreeFolder<F> {
  const root: FileTreeFolder<F> = { name: '', key: '', folders: [], files: [] };
  for (const file of files) {
    let node = root;
    for (const name of file.path ?? []) {
      let child = node.folders.find((f) => f.name === name);
      if (!child) {
        child = { name, key: `${node.key}/${name}`, folders: [], files: [] };
        node.folders.push(child);
      }
      node = child;
    }
    node.files.push(file);
  }
  const sortNode = (node: FileTreeFolder<F>) => {
    node.folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    node.files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    node.folders.forEach(sortNode);
  };
  sortNode(root);
  return root;
}

/** Nombre de fitxers d'una carpeta, comptant les subcarpetes. */
export function countFiles<F>(node: FileTreeFolder<F>): number {
  return node.files.length + node.folders.reduce((n, f) => n + countFiles(f), 0);
}
