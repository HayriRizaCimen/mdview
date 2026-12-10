export interface Settings {
  theme: 'auto' | 'light' | 'dark';
  maxWidth: number;
  showToc: boolean;
}

export const DEFAULTS: Settings = { theme: 'auto', maxWidth: 920, showToc: true };

export function normalize(raw: Partial<Record<keyof Settings, unknown>>): Settings {
  const theme = raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'auto';
  const w = Number(raw.maxWidth);
  const maxWidth = Number.isFinite(w) ? Math.min(2000, Math.max(400, Math.round(w))) : DEFAULTS.maxWidth;
  const showToc = typeof raw.showToc === 'boolean' ? raw.showToc : DEFAULTS.showToc;
  return { theme, maxWidth, showToc };
}

export async function loadSettings(): Promise<Settings> {
  return normalize(await chrome.storage.sync.get(DEFAULTS as unknown as Record<string, unknown>));
}
