import type { MediaTrack } from '../types/media';
import { uid } from './format';
import { cleanArtist } from './lyricsService';

export type SpotifyKind = 'track' | 'album' | 'playlist' | 'episode' | 'show' | 'artist';

export interface SpotifyRef {
  kind: SpotifyKind;
  id: string;
  url: string;
  embedUrl: string;
}

const SPOTIFY_URL_RE =
  /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,30})/i;
const SPOTIFY_URI_RE = /^spotify:(track|album|playlist|episode|show|artist):([A-Za-z0-9]{10,30})$/i;

export function parseSpotifyInput(input: string): SpotifyRef | null {
  const text = (input || '').trim();
  const m = text.match(SPOTIFY_URL_RE) || text.match(SPOTIFY_URI_RE);
  if (!m) return null;
  const kind = (m[1] as string).toLowerCase() as SpotifyKind;
  const id = m[2];
  return {
    kind,
    id,
    url: `https://open.spotify.com/${kind}/${id}`,
    embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
  };
}

export interface SpotifyOEmbed {
  title: string;
  thumbnail?: string;
  /** Best-effort artist; Spotify oEmbed doesn't officially provide one. */
  artist?: string;
}

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    window.clearTimeout(t);
  }
}

export async function fetchSpotifyOEmbed(url: string): Promise<SpotifyOEmbed | null> {
  try {
    const res = await fetchWithTimeout(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`, 8000);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      thumbnail_url?: string;
      author_name?: string;
    };
    if (!data.title) return null;
    let title = data.title.trim();
    let artist = data.author_name?.trim();
    // Some responses read "Song - song and lyrics by Artist" / "Song by Artist"
    const byMatch = title.match(/^(.*?)\s*(?:[-–|]\s*)?(?:song(?: and lyrics)?\s+)?by\s+(.+?)(?:\s*\|\s*Spotify)?$/i);
    if (byMatch && byMatch[1] && byMatch[2] && !artist) {
      title = byMatch[1].replace(/\s*[-–|]\s*$/, '').trim() || title;
      artist = byMatch[2].trim();
    }
    // Upgrade the 300px cover to the largest size Spotify's CDN serves
    const thumb = data.thumbnail_url?.replace(/(ab67616d)0000(?:b273|1e02|4851)/, '$10000b273');
    return { title, thumbnail: thumb || data.thumbnail_url, artist };
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- YouTube resolver */

export interface ResolvedYouTube {
  videoId: string;
  title: string;
  channel: string;
  duration?: number;
}

const BAD_WORDS = /\b(cover|karaoke|instrumental|reaction|tutorial|lesson|nightcore|slowed|sped up|8d|remix|live|concert|piano version|acoustic|loop|1 hour|10 hours)\b/i;

function scoreCandidate(c: ResolvedYouTube, query: string, artist?: string): number {
  let s = 0;
  const t = c.title.toLowerCase();
  const q = query.toLowerCase();
  if (/-\s*topic$/i.test(c.channel)) s += 10;
  if (/\bofficial\b/i.test(c.title)) s += 2;
  if (/\bofficial (audio|music video|video)\b/i.test(c.title)) s += 1;
  if (/vevo$/i.test(c.channel)) s += 2;
  if (BAD_WORDS.test(c.title) && !BAD_WORDS.test(q)) s -= 6;
  if (artist && (c.channel.toLowerCase().includes(artist.toLowerCase()) || t.includes(artist.toLowerCase()))) s += 3;
  if (c.duration && (c.duration < 60 || c.duration > 12 * 60)) s -= 6;
  return s;
}

const PIPED = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de', 'https://api.piped.private.coffee'];
const INVIDIOUS = ['https://inv.nadeko.net', 'https://yewtu.be', 'https://invidious.nerdvpn.de'];

function parseIso8601Duration(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (parseInt(m[1] || '0', 10) * 3600) + (parseInt(m[2] || '0', 10) * 60) + parseInt(m[3] || '0', 10);
}

async function searchYouTubeDataApi(query: string, key: string): Promise<ResolvedYouTube[]> {
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: '8',
    q: query,
    key,
  });
  const res = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/search?${params}`, 8000);
  if (!res.ok) throw new Error(`YouTube API ${res.status}`);
  const data = (await res.json()) as {
    items?: { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string } }[];
  };
  const base = (data.items || [])
    .filter((i) => i.id?.videoId)
    .map((i) => ({
      videoId: i.id!.videoId!,
      title: decodeEntities(i.snippet?.title || ''),
      channel: i.snippet?.channelTitle || '',
    }));
  if (base.length === 0) return [];
  // Fetch durations to filter out shorts / mixes (best-effort)
  try {
    const dp = new URLSearchParams({ part: 'contentDetails', id: base.map((b) => b.videoId).join(','), key });
    const dr = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/videos?${dp}`, 8000);
    if (dr.ok) {
      const dd = (await dr.json()) as { items?: { id: string; contentDetails?: { duration?: string } }[] };
      const map = new Map((dd.items || []).map((i) => [i.id, parseIso8601Duration(i.contentDetails?.duration || '')]));
      return base.map((b) => ({ ...b, duration: map.get(b.videoId) || undefined }));
    }
  } catch {
    // ignore
  }
  return base;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function searchPiped(base: string, query: string): Promise<ResolvedYouTube[]> {
  const res = await fetchWithTimeout(`${base}/search?q=${encodeURIComponent(query)}&filter=music_songs`, 5000);
  if (!res.ok) throw new Error(`Piped ${res.status}`);
  const data = (await res.json()) as { items?: { url?: string; title?: string; uploaderName?: string; duration?: number }[] };
  const out: ResolvedYouTube[] = [];
  for (const i of data.items || []) {
    const id = i.url?.match(/[?&]v=([A-Za-z0-9_-]{11})/)?.[1];
    if (id) out.push({ videoId: id, title: i.title || '', channel: i.uploaderName || '', duration: i.duration });
  }
  if (out.length === 0) throw new Error('empty');
  return out;
}

async function searchInvidious(base: string, query: string): Promise<ResolvedYouTube[]> {
  const res = await fetchWithTimeout(`${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`, 5000);
  if (!res.ok) throw new Error(`Invidious ${res.status}`);
  const data = (await res.json()) as { videoId?: string; title?: string; author?: string; lengthSeconds?: number }[];
  const out = (Array.isArray(data) ? data : [])
    .filter((i) => i.videoId && /^[A-Za-z0-9_-]{11}$/.test(i.videoId))
    .map((i) => ({ videoId: i.videoId!, title: i.title || '', channel: i.author || '', duration: i.lengthSeconds }));
  if (out.length === 0) throw new Error('empty');
  return out;
}

/**
 * Resolve a "Artist - Title" query to a YouTube video.
 * Tier 1: YouTube Data API (needs VITE_YOUTUBE_API_KEY). Tier 2: public Piped/Invidious instances (best effort).
 * Returns null when nothing usable is found so the caller can fall back to the Spotify embed.
 */
export async function resolveYouTubeMatches(query: string, artist?: string): Promise<ResolvedYouTube[]> {
  let candidates: ResolvedYouTube[] = [];
  const key = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_YOUTUBE_API_KEY;

  if (key) {
    try {
      candidates = await searchYouTubeDataApi(query, key);
    } catch {
      candidates = [];
    }
  }

  if (candidates.length === 0) {
    const attempts = [
      ...PIPED.map((b) => () => searchPiped(b, query)),
      ...INVIDIOUS.map((b) => () => searchInvidious(b, query)),
    ];
    try {
      candidates = await Promise.any(attempts.map((fn) => fn()));
    } catch {
      candidates = [];
    }
  }

  if (candidates.length === 0) return [];
  const ranked = candidates
    .map((c) => ({ c, score: scoreCandidate(c, query, artist) }))
    .sort((a, b) => b.score - a.score);
  // Reject if the best one still looks like a cover / karaoke upload
  if (ranked[0].score < -3) return [];
  return ranked.filter((r) => r.score >= -3).slice(0, 5).map((r) => r.c);
}

export async function resolveYouTubeMatch(query: string, artist?: string): Promise<ResolvedYouTube | null> {
  const all = await resolveYouTubeMatches(query, artist);
  return all[0] ?? null;
}

const SPOTIFY_CACHE_KEY = 'Zema_spotify_yt_cache_v1';

function readSpotifyCache(): Record<string, ResolvedYouTube[]> {
  try {
    const raw = localStorage.getItem(SPOTIFY_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, ResolvedYouTube[]>) : {};
  } catch {
    return {};
  }
}

function writeSpotifyCache(trackId: string, matches: ResolvedYouTube[]): void {
  if (matches.length === 0) return;
  try {
    const cache = readSpotifyCache();
    cache[trackId] = matches;
    const keys = Object.keys(cache);
    if (keys.length > 250) {
      delete cache[keys[0]];
    }
    localStorage.setItem(SPOTIFY_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore storage quota errors
  }
}

/* ---------------------------------------------------------------- Track builders */

export function buildSpotifyEmbedTrack(ref: SpotifyRef, meta: SpotifyOEmbed | null, note?: string): MediaTrack {
  const label =
    ref.kind === 'track' ? 'Spotify Track' : ref.kind === 'album' ? 'Spotify Album' : ref.kind === 'playlist' ? 'Spotify Playlist' : `Spotify ${ref.kind}`;
  return {
    id: uid('sp'),
    title: meta?.title || label,
    artist: meta?.artist || 'Spotify',
    source: 'spotify',
    url: ref.url,
    providerId: ref.id,
    embedUrl: ref.embedUrl,
    thumbnail: meta?.thumbnail,
    spotifyUrl: ref.url,
    spotifyEmbedUrl: ref.embedUrl,
    playbackNote: note ?? (ref.kind === 'track' ? undefined : 'Spotify embed'),
    addedAt: Date.now(),
    downloadable: false,
    accentHue: 145,
  };
}

/**
 * Resolve a Spotify URL into a playable track.
 * Tracks → YouTube audio (full-length, transport + lyrics). Anything else / any failure → Spotify embed.
 */
export async function resolveSpotifyTrack(ref: SpotifyRef): Promise<MediaTrack> {
  const meta = await fetchSpotifyOEmbed(ref.url);

  if (ref.kind !== 'track') {
    return buildSpotifyEmbedTrack(ref, meta, ref.kind === 'album' || ref.kind === 'playlist' ? 'Spotify embed' : undefined);
  }
  if (!meta) {
    return buildSpotifyEmbedTrack(ref, null, 'No YouTube match — Spotify embed');
  }

    const query = `${meta.artist ? `${meta.artist} ` : ''}${meta.title}`;
  const cached = readSpotifyCache()[ref.id];
  const matches = cached && cached.length > 0 ? cached : await resolveYouTubeMatches(query, meta.artist);
  if (matches.length > 0 && (!cached || cached.length === 0)) {
    writeSpotifyCache(ref.id, matches);
  }
  const match = matches[0];
  if (!match) {
    return buildSpotifyEmbedTrack(ref, meta, 'No YouTube match — Spotify embed');
  }

  const artist = meta.artist || cleanArtist(match.channel) || 'Spotify';
  return {
    id: uid('yt'),
    title: meta.title,
    artist,
    source: 'youtube',
    url: `https://www.youtube.com/watch?v=${match.videoId}`,
    providerId: match.videoId,
    thumbnail: meta.thumbnail || `https://i.ytimg.com/vi/${match.videoId}/hqdefault.jpg`,
    spotifyUrl: ref.url,
    spotifyEmbedUrl: ref.embedUrl,
    resolvedFromSpotify: true,
    fallbackVideoIds: matches.slice(1).map((m) => m.videoId),
    playbackNote: 'Playing via YouTube',
    duration: match.duration,
    addedAt: Date.now(),
    downloadable: false,
    accentHue: 145,
  };
}

/** Swap a YouTube-resolved Spotify track for its official embed (used when YouTube playback fails). */
export function toSpotifyEmbedFallback(track: MediaTrack): MediaTrack | null {
  if (!track.spotifyUrl || !track.spotifyEmbedUrl) return null;
  return {
    ...track,
    id: uid('sp'),
    source: 'spotify',
    url: track.spotifyUrl,
    embedUrl: track.spotifyEmbedUrl,
    providerId: track.spotifyUrl.split('/').pop(),
    resolvedFromSpotify: false,
    playbackNote: 'YouTube unavailable — Spotify embed',
    thumbnail: track.thumbnail,
    accentHue: 145,
  };
}
