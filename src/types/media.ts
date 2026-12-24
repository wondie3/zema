export type MediaSource =
  | 'youtube'
  | 'youtube-playlist'
  | 'vimeo'
  | 'soundcloud'
  | 'spotify'
  | 'audio'
  | 'video'
  | 'local-audio'
  | 'local-video'
  | 'demo';

export interface MediaTrack {
  id: string;
  title: string;
  artist?: string;
  source: MediaSource;
  url: string;
  /** Extracted provider ID (e.g., YouTube video ID, Vimeo ID, YouTube playlist ID) */
  providerId?: string;
  /** Optional embed URL for iframe players */
  embedUrl?: string;
  /** Thumbnail or cover image URL */
  thumbnail?: string;
  /** Optional duration in seconds (updated dynamically on load) */
  duration?: number;
  /** Timestamp when added */
  addedAt: number;
  /** Timestamp when last played */
  lastPlayedAt?: number;
  /** Whether the track can be downloaded directly from the browser */
  downloadable: boolean;
  /** Optional start offset in seconds (from shared URL &t=) */
  startAt?: number;
  /** Ephemeral blob URL for local files / generated demo WAVs (not persisted across reloads) */
  isEphemeral?: boolean;
  /** Accent hue for ambient glow when thumbnail is unavailable */
  accentHue?: number;
  /** Original filename for local downloads */
  filename?: string;
  /** Demo track key so we can regenerate WAV blobs when loaded */
  demoKey?: string;
  /** Optional YouTube playlist ID when a watch URL also carries a list param */
  playlistId?: string;
  /** Live active playlist item position (1-based index for display) */
  playlistIndex?: number;
  /** Live total items reported by the YouTube playlist player */
  playlistLength?: number;
  /** Original Spotify URL when this track came from (or falls back to) Spotify */
  spotifyUrl?: string;
  /** Official Spotify embed URL used as a fallback player */
  spotifyEmbedUrl?: string;
  /** Short status note shown as a subtle badge (e.g. "Playing via YouTube") */
  playbackNote?: string;
  /** True when audio is resolved from YouTube for a Spotify link */
  resolvedFromSpotify?: boolean;
  fallbackVideoIds?: string[];
}

export interface Playlist {
  id: string;
  name: string;
  tracks: MediaTrack[];
  createdAt: number;
  updatedAt: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type SleepTimerMode =
  | { type: 'off' }
  | { type: 'duration'; endAt: number; label: string }
  | { type: 'end-of-track' };

export type RightPanelTab = 'queue' | 'library' | 'history';

export type ViewMode = 'stage' | 'audio' | 'cinema';

export interface PlayerSettings {
  volume: number;
  muted: boolean;
  playbackRate: number;
  repeat: RepeatMode;
  shuffle: boolean;
  showVisualizer: boolean;
  viewMode: ViewMode;
  autoPlayNext: boolean;
  /** Show the video frame instead of the audio-first stage (YouTube / video sources) */
  showVideo: boolean;
  /** When the queue ends, load the current song's YouTube Radio Mix */
  autoplaySimilar: boolean;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export interface EqSettings {
  enabled: boolean;
  /** Preamp gain in dB (-12 … +12) */
  preamp: number;
  /** Active preset id, or 'custom' once a band is moved manually */
  preset: string;
  /** Gain in dB for each of the 8 bands (-12 … +12) */
  bands: number[];
}

export type ThemeMode = 'light' | 'dark';
