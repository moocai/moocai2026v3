import { useState, type ReactNode } from 'react';
import { Box, Typography, alpha, useTheme } from '@mui/material';
import { ChevronDown, ChevronRight, Folder, FolderOpen } from 'lucide-react';
import { buildFileTree, countFiles, type FileTreeFolder } from '../utils/fileTree';

/**
 * Fitxers d'un tema agrupats per carpeta. Cada carpeta és un desplegable (tancat per defecte):
 * en clicar-la es mostren els seus fitxers a sota, sense sortir de la pàgina. Primer les
 * carpetes, després els fitxers de l'arrel. `renderFile` pinta cada fitxer.
 */
export function FileTree<F extends { id: number; name: string; path?: string[] }>({ files, renderFile, size = 'md' }: {
  files: F[];
  renderFile: (file: F) => ReactNode;
  /** 'md': pàgina del curs; 'sm': panell lateral de materials */
  size?: 'sm' | 'md';
}) {
  const tree = buildFileTree(files);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (key: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  return <FolderContents node={tree} open={open} toggle={toggle} renderFile={renderFile} size={size} />;
}

function FolderContents<F extends { id: number }>({ node, open, toggle, renderFile, size }: {
  node: FileTreeFolder<F>;
  open: Set<string>;
  toggle: (key: string) => void;
  renderFile: (file: F) => ReactNode;
  size: 'sm' | 'md';
}) {
  const theme = useTheme();
  const iconSize = size === 'sm' ? 16 : 18;
  return (
    <>
      {node.folders.map((folder) => {
        const expanded = open.has(folder.key);
        return (
          <Box key={`folder-${folder.key}`}>
            <Box
              component="button" type="button" aria-expanded={expanded} onClick={() => toggle(folder.key)}
              sx={{
                display: 'flex', alignItems: 'center', gap: size === 'sm' ? 1 : 1.5, width: '100%',
                px: 1, py: size === 'sm' ? 1 : 1.25, border: 'none', borderBottom: '1px solid', borderColor: 'divider',
                bgcolor: 'transparent', color: 'text.primary', cursor: 'pointer', textAlign: 'left', font: 'inherit',
                '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.06) },
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0, color: 'primary.main' }}>
                {expanded ? <ChevronDown size={iconSize - 2} /> : <ChevronRight size={iconSize - 2} />}
                {expanded ? <FolderOpen size={iconSize} /> : <Folder size={iconSize} />}
              </Box>
              <Typography sx={size === 'sm'
                ? { flex: 1, minWidth: 0, fontSize: '0.85rem', fontWeight: 700, overflowWrap: 'anywhere' }
                : { flex: 1, minWidth: 0, fontSize: '1.3rem', fontWeight: 600, letterSpacing: '0.05rem', overflowWrap: 'anywhere' }}
              >
                {folder.name}
              </Typography>
              <Typography sx={{ fontSize: size === 'sm' ? '0.7rem' : '0.85rem', color: 'text.secondary', flexShrink: 0 }}>
                {countFiles(folder)}
              </Typography>
            </Box>
            {expanded && (
              <Box sx={{ pl: size === 'sm' ? 2 : 3, borderLeft: '2px solid', borderColor: alpha(theme.palette.primary.main, 0.25), ml: 1.5 }}>
                <FolderContents node={folder} open={open} toggle={toggle} renderFile={renderFile} size={size} />
              </Box>
            )}
          </Box>
        );
      })}
      {node.files.map((file) => <Box key={`file-${file.id}`}>{renderFile(file)}</Box>)}
    </>
  );
}
