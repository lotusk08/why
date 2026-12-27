import { createMapper } from './reasons/index.js';
import { loadMap, saveMap } from './storage.js';
import { decodeHash, encodeMap, validateMap } from './share.js';
import { downloadBlob } from './download.js';
import { saveToIo, today } from './io.js';
import { printSvg } from './print.js';
import { embedFonts, loadFonts } from './reasons/fonts.js';
import { DEFAULT_MAP } from './defaults.js';

const initialMapState = {
  ready: false,
  canUndo: false,
  canRedo: false,
  scale: 1,
  nodes: 0,
  edges: 0,
  selected: 0,
  focused: null
};
const XML_PROLOG = '<?xml version="1.0" encoding="UTF-8"?>\n';
const initialUiState = { editing: null, help: false, toast: '' };
const NOTICES = {
  'both-ways': 'Linked both ways',
  duplicate: 'Already linked',
  'link-start': 'Tab picks an idea, Enter links, Esc cancels',
  'link-none': 'Select an idea first, then press L',
  'link-alone': 'Add another idea to link to'
};

export const map = $state(initialMapState);
export const ui = $state(initialUiState);

let mapper = null;
let saveTimer = null;
let unsaved = null;
let toastTimer = null;
let exporting = false;

function clearHash() {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

function flush() {
  clearTimeout(saveTimer);
  if (unsaved !== null) saveMap(unsaved);
  unsaved = null;
}

function persist(json) {
  unsaved = json;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
  clearHash();
}

function hasIdeas() {
  if (mapper && map.nodes) return true;
  toast('Add an idea first');
  return false;
}

async function exportAs(kind, task) {
  if (exporting || !hasIdeas()) return;
  exporting = true;
  try {
    await task();
  } catch {
    toast(`Could not save the ${kind}. Try again.`);
  } finally {
    exporting = false;
  }
}

function toast(message) {
  ui.toast = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (ui.toast = ''), 2200);
}

export async function initialMap() {
  const shared = await decodeHash(location.hash);
  const own = validateMap(loadMap());
  if (shared && !own?.length) {
    saveMap(JSON.stringify(shared));
    return { elements: shared, shared: null };
  }
  return { elements: own ?? DEFAULT_MAP, shared };
}

function openShared(elements) {
  if (mapper.open(elements)) toast('Shared map opened. Undo brings your map back.');
}

async function onHashChange() {
  const shared = await decodeHash(location.hash);
  if (!shared || !mapper) return;
  if (ui.editing) actions.cancelEdit();
  openShared(shared);
}

function onHidden() {
  if (document.visibilityState === 'hidden') flush();
}

export function mountMap(container, { elements, shared }) {
  mapper = createMapper(container, {
    blocked: () => Boolean(ui.editing || ui.help),
    onState: (state) => Object.assign(map, state),
    onChange: persist,
    onNotice: (kind) => {
      if (NOTICES[kind]) toast(NOTICES[kind]);
    },
    onEdit: (el, isNew, details) => {
      ui.editing = {
        id: el.id,
        kind: el.kind,
        text: el.kind === 'node' ? el.text : el.type,
        lineType: el.lineType ?? 'solid',
        color: el.color ?? '',
        isNew,
        ...details
      };
    }
  });
  mapper.load(elements);
  if (shared) openShared(shared);
  map.ready = true;
  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onHidden);
  return () => {
    window.removeEventListener('hashchange', onHashChange);
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', onHidden);
    flush();
    mapper?.destroy();
    mapper = null;
    map.ready = false;
  };
}

export const actions = {
  undo: () => mapper?.undo(),
  redo: () => mapper?.redo(),
  zoomIn: () => mapper?.zoomIn(),
  zoomOut: () => mapper?.zoomOut(),
  fit: () => mapper?.fit(),
  refreshTheme: () => mapper?.refreshTheme(),
  focusMap: () => mapper?.focusMap(),
  clear() {
    if (!mapper || !map.nodes) return;
    mapper.clear();
    toast('Map cleared. Undo brings it back.');
  },
  reset() {
    if (!mapper) return;
    mapper.replace(DEFAULT_MAP);
    toast('Demo restored. Undo brings your map back.');
  },
  openHelp: () => (ui.help = true),
  closeHelp: () => (ui.help = false),
  savePng: () =>
    exportAs('PNG', async () => {
      const blob = await mapper.toPNG();
      if (!blob) {
        toast('Too big for a PNG. Try SVG.');
        return;
      }
      downloadBlob(blob, 'argument-map.png');
      toast('PNG saved');
    }),
  saveSvg: () =>
    exportAs('SVG', async () => {
      const fonts = mapper.fonts();
      await loadFonts(fonts);
      const style = await embedFonts(fonts);
      downloadBlob(
        new Blob([XML_PROLOG, mapper.toSVG({ style }).markup], { type: 'image/svg+xml' }),
        'argument-map.svg'
      );
      toast('SVG saved');
    }),
  savePdf: () =>
    exportAs('PDF', async () => {
      await loadFonts(mapper.fonts());
      printSvg(mapper.toSVG());
    }),
  saveIo() {
    if (!mapper) return;
    const text = JSON.stringify(mapper.export(), null, 2);
    if (!saveToIo('why', { name: `argument-map-${today()}.json`, mime: 'application/json', text })) {
      toast('Allow pop-ups for why to save to IO.');
    }
  },
  async share() {
    if (!mapper) return;
    const payload = await encodeMap(mapper.export());
    history.replaceState(null, '', `#${payload}`);
    try {
      await navigator.clipboard.writeText(location.href);
      toast('Link copied');
    } catch {
      toast('Link is in the address bar');
    }
  },
  submitEdit(text, lineType, direction, color) {
    const editing = ui.editing;
    if (!editing || !mapper) return;
    const value = text.trim();
    if (editing.kind === 'node') {
      if (value) mapper.update(editing.id, { text: value, lineType, color });
      else mapper.remove(editing.id);
    } else {
      mapper.update(editing.id, { type: value, direction: editing.joint ? undefined : direction });
    }
    ui.editing = null;
  },
  cancelEdit() {
    const editing = ui.editing;
    if (editing?.isNew && mapper) mapper.remove(editing.id);
    ui.editing = null;
  },
  deleteEditing() {
    if (ui.editing && mapper) mapper.remove(ui.editing.id);
    ui.editing = null;
  },
  detach(sourceId) {
    if (!ui.editing || !mapper) return;
    ui.editing = { ...ui.editing, ...mapper.detach(ui.editing.id, sourceId) };
  }
};
