import { DEFAULTS, loadSettings, type Settings } from './settings.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const theme = $<HTMLSelectElement>('theme');
const width = $<HTMLInputElement>('width');
const widthValue = $('width-value');
const toc = $<HTMLInputElement>('toc');

const save = (patch: Partial<Settings>) => chrome.storage.sync.set(patch);

void (async () => {
  const s = await loadSettings();
  theme.value = s.theme;
  width.value = String(s.maxWidth);
  widthValue.textContent = `${s.maxWidth}px`;
  toc.checked = s.showToc;

  theme.onchange = () => save({ theme: theme.value as Settings['theme'] });
  width.oninput = () => (widthValue.textContent = `${width.value}px`);
  width.onchange = () => save({ maxWidth: Number(width.value) || DEFAULTS.maxWidth });
  toc.onchange = () => save({ showToc: toc.checked });

  chrome.extension.isAllowedFileSchemeAccess((allowed) => {
    $('file-access').hidden = allowed;
    $('file-ok').hidden = !allowed;
  });
  $('open-settings').onclick = () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
})();
