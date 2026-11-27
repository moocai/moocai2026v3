import { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import { Box, Button, IconButton, Tooltip } from '@mui/material';
import { Play, RotateCcw, Square } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConsolePanel, type ConsoleLine } from './ConsolePanel';
import { usePythonRun } from '../hooks/usePythonRun';
import { getMonacoEditorTheme, loadMonaco } from '../utils/monaco';
import { useThemeMode } from '../hooks/useTheme';
import { useCodeSurface } from '../theme/codeSurface';

const FONT_SIZE = 14;
const LINE_HEIGHT = 20;
const EDITOR_PADDING = 8;

/** El contenidor més proper que fa scroll vertical (o `null`, la finestra). */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return null;
}

/**
 * Exemple de Python de la teoria que l'alumne pot editar i executar (com a algorien): el mateix
 * aspecte que el codi dels companys, però editable, i la sortida a sota, en una consola pròpia.
 * Res no es desa: en tornar a la pàgina surt el codi original.
 */
export function RunnableCodeBlock({ code }: { code: string }) {
  const { t } = useTranslation();
  // Com el codi dels companys: segueix el mode de la web (el tema de Monaco és global a la pàgina)
  const { mode } = useThemeMode();
  const c = useCodeSurface();
  const dividerColor = mode === 'light' ? '#000' : 'divider';
  const [value, setValue] = useState(code);
  const [output, setOutput] = useState<ConsoleLine[] | null>(null);
  // Monaco són ~1,3 MB de JavaScript: no es baixa fins que el bloc és a dues pantalles de la part
  // visible (o se'n clica el codi). Mentrestant es mostra el codi com a text (Executar ja funciona sense
  // editor); en general l'editor, amb colors, ja hi és quan l'alumne arriba al bloc.
  const rootRef = useRef<HTMLDivElement>(null);
  const [editorWanted, setEditorWanted] = useState(false);
  const [monacoReady, setMonacoReady] = useState(false);
  const [height, setHeight] = useState(code.split('\n').length * LINE_HEIGHT + EDITOR_PADDING * 2);
  const { isRunning, inputActive, run, stop, submitInput } = usePythonRun(setOutput);

  useEffect(() => { setValue(code); setOutput(null); }, [code]);
  useEffect(() => {
    if (editorWanted) return;
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setEditorWanted(true); return; }
    // Dues alçades de la zona visible abans d'arribar-hi: l'editor té temps de baixar-se i ja hi és
    // quan s'hi arriba. L'arrel ha de ser el contenidor que fa scroll (la teoria fa scroll dins
    // d'una caixa, no de la finestra): amb la finestra, la caixa retalla el marge i no s'avança res.
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setEditorWanted(true);
    }, { root: scrollParent(el), rootMargin: '200% 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [editorWanted]);
  // L'editor només es crea amb el Monaco local configurat (si no, el carregaria d'un CDN)
  useEffect(() => {
    if (!editorWanted) return;
    let cancelled = false;
    loadMonaco().then(() => { if (!cancelled) setMonacoReady(true); }).catch(() => {});
    return () => { cancelled = true; };
  }, [editorWanted]);

  const runLabel = t('lesson.run_button');
  const stopLabel = t('lesson.stop_button');
  const resetLabel = t('lesson.theory_reset_code');
  const edited = value !== code;

  // El codi estàtic també és la vista mentre Monaco es baixa: en clicar-hi s'activa l'edició.
  // És un <div> i no un <pre>: dins de la teoria, els estils de Markdown per a `pre` (marge,
  // padding, fons) l'empenyien cap avall i quedava tallat per sota dins de l'alçada fixa.
  const staticCode = (
    <Box
      component="div"
      onClick={() => setEditorWanted(true)}
      sx={{ m: 0, px: 1.5, py: `${EDITOR_PADDING}px`, overflowX: 'auto', fontFamily: "'Fira Code', 'Consolas', monospace", fontSize: FONT_SIZE, lineHeight: `${LINE_HEIGHT}px`, color: c.stdout, whiteSpace: 'pre' }}
    >
      {value}
    </Box>
  );

  return (
    <Box ref={rootRef} sx={{ my: 2.5, border: '1px solid', borderColor: dividerColor, borderRadius: 1.5, overflow: 'hidden', bgcolor: c.bg }}>
      {/* Executar a l'esquerra, al costat del codi (com les cel·les de Jupyter): a la dreta quedava
          massa lluny en pantalles grans */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1, py: 0.5, bgcolor: c.bar, borderBottom: `1px solid ${c.border}`, minHeight: 36 }}>
        <Button
          size="small"
          onClick={() => (isRunning ? stop() : void run(value))}
          startIcon={isRunning ? <Square size={12} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
          sx={{
            textTransform: 'none', fontWeight: 700, fontSize: '0.8rem', minWidth: 0, px: 1.25, py: 0.25, borderRadius: 1,
            color: isRunning ? c.error : '#fff', bgcolor: isRunning ? 'transparent' : '#8400ff',
            border: '1px solid', borderColor: isRunning ? c.error : '#8400ff',
            '&:hover': { bgcolor: isRunning ? c.hover : '#6d00d4' },
          }}
        >
          {isRunning ? stopLabel : runLabel}
        </Button>
        {edited && (
          <Tooltip title={resetLabel} arrow>
            <IconButton size="small" onClick={() => setValue(code)} aria-label={resetLabel} sx={{ color: c.icon, '&:hover': { bgcolor: c.hover } }}>
              <RotateCcw size={14} />
            </IconButton>
          </Tooltip>
        )}
        <Box component="span" sx={{ ml: 'auto', color: c.accentText, fontSize: '0.75rem', fontWeight: 700, fontFamily: "'Fira Code', 'Consolas', monospace" }}>Python</Box>
      </Box>

      <Box sx={{ height }}>
        {monacoReady ? (
          <Editor
            value={value}
            language="python"
            theme={getMonacoEditorTheme(mode)}
            onChange={(v) => setValue(v ?? '')}
            onMount={(editor) => {
              // L'alçada segueix el codi: sense barra de desplaçament dins de la teoria
              const fit = () => setHeight(editor.getContentHeight());
              editor.onDidContentSizeChange(fit);
              fit();
            }}
            loading={staticCode}
            options={{
              fontSize: FONT_SIZE,
              lineHeight: LINE_HEIGHT,
              minimap: { enabled: false },
              lineNumbers: 'on',
              lineNumbersMinChars: 3,
              folding: false,
              glyphMargin: false,
              wordWrap: 'on',
              renderLineHighlight: 'none',
              overviewRulerLanes: 0,
              hideCursorInOverviewRuler: true,
              scrollBeyondLastLine: false,
              scrollbar: { vertical: 'hidden', horizontal: 'hidden', alwaysConsumeMouseWheel: false },
              padding: { top: EDITOR_PADDING, bottom: EDITOR_PADDING },
              stickyScroll: { enabled: false },
              quickSuggestions: false,
              insertSpaces: true,
              detectIndentation: false,
              tabSize: 4,
              automaticLayout: true,
            }}
          />
        ) : staticCode}
      </Box>

      {/* La sortida apareix a sota en executar-lo, com a algorien */}
      {output !== null && (
        <Box sx={{ display: 'flex', maxHeight: 300, bgcolor: mode === 'light' ? c.bg : '#0a0a0a' }}>
          <ConsolePanel
            output={output}
            inputActive={inputActive}
            onInputSubmit={submitInput}
            inputLabel={t('lesson.console_input_label')}
            inputPlaceholder={t('lesson.console_input_placeholder')}
          />
        </Box>
      )}
    </Box>
  );
}
