import type { EqSettings, MediaTrack, PlayerSettings, Playlist, ThemeMode } from '../types/media';
import { DEFAULT_EQ, sanitizeEq } from './equalizer';
import { hydrateDemoTrack } from './demoTracks';

const KEYS = {
  queue: 'Zema_queue_v1',
  history: 'Zema_history_v1',
  favorites: 'Zema_favorites_v1',
  playlists: 'Zema_playlists_v1',
  settings: 'Zema_settings_v1',
  eq: 'Zema_eq_v1',
  theme: 'Zema_theme_v1',
};

export const DEFAULT_SETTINGS: PlayerSettings = {
  volume: 0.85,
  muted: false,
  playbackRate: 1,
  repeat: 'off',
  shuffle: false,
  showVisualizer: true,
  viewMode: 'stage',
  autoPlayNext: true,
  showVideo: false,
  autoplaySimilar: false,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function sanitizeTrackList(tracks: MediaTrack[]): MediaTrack[] {
  return tracks
    .filter((t) => t && t.id && (t.source === 'demo' || !t.url.startsWith('blob:')))
    .map((t) => (t.source === 'demo' ? hydrateDemoTrack(t) : t));
}

export function loadQueue(): MediaTrack[] {
  return sanitizeTrackList(readJson<MediaTrack[]>(KEYS.queue, []));
}

export function saveQueue(tracks: MediaTrack[]): void {
  writeJson(
    KEYS.queue,
    tracks.filter((t) => t.source === 'demo' || !t.url.startsWith('blob:'))
  );
}

export function loadHistory(): MediaTrack[] {
  return sanitizeTrackList(readJson<MediaTrack[]>(KEYS.history, []));
}

export function saveHistory(tracks: MediaTrack[]): void {
  writeJson(
    KEYS.history,
    tracks.filter((t) => t.source === 'demo' || !t.url.startsWith('blob:')).slice(0, 50)
  );
}

export function loadFavorites(): MediaTrack[] {
  return sanitizeTrackList(readJson<MediaTrack[]>(KEYS.favorites, []));
}

export function saveFavorites(tracks: MediaTrack[]): void {
  writeJson(
    KEYS.favorites,
    tracks.filter((t) => t.source === 'demo' || !t.url.startsWith('blob:'))
  );
}

export function loadPlaylists(): Playlist[] {
  const list = readJson<Playlist[]>(KEYS.playlists, []);
  return list.map((p) => ({
    ...p,
    tracks: sanitizeTrackList(p.tracks || []),
  }));
}

export function savePlaylists(playlists: Playlist[]): void {
  const clean = playlists.map((p) => ({
    ...p,
    tracks: p.tracks.filter((t) => t.source === 'demo' || !t.url.startsWith('blob:')),
  }));
  writeJson(KEYS.playlists, clean);
}

export function loadSettings(): PlayerSettings {
  const saved = readJson<Partial<PlayerSettings>>(KEYS.settings, {});
  const merged = { ...DEFAULT_SETTINGS, ...saved };
  // Audio Focus is now the default presentation; old 'audio' view mode migrates to 'stage'
  if (merged.viewMode === 'audio') merged.viewMode = 'stage';
  return merged;
}

export function saveSettings(settings: PlayerSettings): void {
  writeJson(KEYS.settings, settings);
}

export function exportPlaylistAsM3U(name: string, tracks: MediaTrack[]): string {
  const lines = ['#EXTM3U', `#PLAYLIST:${name}`];
  for (const t of tracks) {
    if (t.url.startsWith('blob:')) continue;
    const dur = t.duration ? Math.floor(t.duration) : -1;
    lines.push(`#EXTINF:${dur},${t.artist ? `${t.artist} - ` : ''}${t.title}`);
    lines.push(t.url);
  }
  return lines.join('\n');
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/plain'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function loadEq(): EqSettings {
  return sanitizeEq(readJson<unknown>(KEYS.eq, DEFAULT_EQ));
}

export function saveEq(eq: EqSettings): void {
  writeJson(KEYS.eq, eq);
}

export function loadTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(KEYS.theme);
    if (raw === 'dark' || raw === 'light') return raw;
  } catch {
    // ignore
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(KEYS.theme, theme);
  } catch {
    // ignore
  }
}
