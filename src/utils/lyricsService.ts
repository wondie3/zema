/**
 * Time-synced lyrics via LRCLIB (https://lrclib.net) — free, no API key.
 */

export interface LyricLine {
  /** Start time in seconds (synced lyrics only) */
  time: number;
  text: string;
}

export interface LyricsResult {
  status: 'synced' | 'plain' | 'instrumental' | 'none';
  lines: LyricLine[];
  plain: string;
  source?: string;
}

const API = 'https://lrclib.net/api';
const NONE: LyricsResult = { status: 'none', lines: [], plain: '' };

/** Remove decoration commonly found in YouTube titles so LRCLIB can match. */
export function cleanTitle(raw: string): string {
  let t = raw || '';
  // bracketed / parenthesised noise
  t = t.replace(
    /[([{【［][^)\]}】］]*\b(official|lyric|lyrics|video|audio|music video|mv|hd|hq|4k|visuali[sz]er|remaster(ed)?|live|explicit|clean|full|version|ft\.?|feat\.?|prod\.?|topic)\b[^)\]}】］]*[)\]}】］]/gi,
    ' '
  );
  // trailing " | something", " // something"
  t = t.replace(/\s*[|/]{1,2}\s.*$/, ' ');
  // ft. / feat. / featuring … (until a separator)
  t = t.replace(/\s+(ft\.?|feat\.?|featuring)\s+.*$/i, ' ');
  // dangling words
  t = t.replace(/\b(official\s+(music\s+)?video|official\s+audio|lyric\s+video|lyrics?|audio)\b/gi, ' ');
  t = t.replace(/\b(new\s+)?ethiopian\s+music(\s+20\d{2})?\b/gi, ' ').replace(/\b20\d{2}\b/g, ' ');
  t = t.replace(/\s{2,}/g, ' ').replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, '');
  return t.trim();
}

export function cleanArtist(raw: string): string {
  let a = raw || '';
  a = a.replace(/\s*-\s*topic$/i, '').replace(/VEVO$/i, '').replace(/\bofficial\b/gi, '');
  a = a.replace(/\s+(ft\.?|feat\.?|featuring|x|&|,)\s+.*$/i, '');
  return a.replace(/\s{2,}/g, ' ').trim();
}

/** Split "Artist - Title" patterns out of a YouTube title. */
export function splitArtistTitle(title: string, channel?: string): { artist: string; track: string } {
  const cleaned = cleanTitle(title);
  const m = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (m) return { artist: cleanArtist(m[1]), track: cleanTitle(m[2]) };
  return { artist: cleanArtist(channel || ''), track: cleaned };
}

/** Parse LRC text ("[mm:ss.xx] line") into sorted lines. */
export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = [];
  const stampRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  for (const rawLine of lrc.split(/\r?\n/)) {
    const stamps: number[] = [];
    let last = 0;
    let m: RegExpExecArray | null;
    stampRe.lastIndex = 0;
    while ((m = stampRe.exec(rawLine)) !== null) {
      const frac = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) / 1000 : 0;
      stamps.push(parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + frac);
      last = stampRe.lastIndex;
    }
    if (stamps.length === 0) continue; // metadata tags like [ar:...] or blank lines
    const text = rawLine.slice(last).replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim();
    for (const time of stamps) out.push({ time, text });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

interface LrclibRecord {
  trackName?: string;
  artistName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

function toResult(rec: LrclibRecord): LyricsResult {
  if (rec.syncedLyrics) {
    const lines = parseLrc(rec.syncedLyrics);
    if (lines.length > 0) {
      return { status: 'synced', lines, plain: rec.plainLyrics || lines.map((l) => l.text).join('\n'), source: 'LRCLIB' };
    }
  }
  if (rec.plainLyrics && rec.plainLyrics.trim()) {
    return { status: 'plain', lines: [], plain: rec.plainLyrics.trim(), source: 'LRCLIB' };
  }
  if (rec.instrumental) return { status: 'instrumental', lines: [], plain: '', source: 'LRCLIB' };
  return NONE;
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  const res = await fetch(url, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
  return (await res.json()) as T;
}

const cache = new Map<string, LyricsResult>();

export interface LyricsQuery {
  title: string;
  artist?: string;
  duration?: number;
}

export async function fetchLyrics(query: LyricsQuery, outerSignal?: AbortSignal): Promise<LyricsResult> {
  const { artist: parsedArtist, track } = splitArtistTitle(query.title, query.artist);
  const artist = cleanArtist(query.artist || '') && !/^(youtube|spotify)/i.test(query.artist || '')
    ? parsedArtist || cleanArtist(query.artist || '')
    : parsedArtist;
  const key = `${artist.toLowerCase()}|${track.toLowerCase()}|${Math.round(query.duration || 0)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (!track) return NONE;

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  const onAbort = () => ctrl.abort();
  outerSignal?.addEventListener('abort', onAbort);

  try {
    let rec: LrclibRecord | null = null;

    if (artist) {
      const base = new URLSearchParams({ track_name: track, artist_name: artist });
      if (query.duration && query.duration > 0) {
        const withDur = new URLSearchParams(base);
        withDur.set('duration', String(Math.round(query.duration)));
        rec = await getJson<LrclibRecord>(`${API}/get?${withDur}`, ctrl.signal).catch(() => null);
      }
      if (!rec) rec = await getJson<LrclibRecord>(`${API}/get?${base}`, ctrl.signal).catch(() => null);
    }

    let result = rec ? toResult(rec) : NONE;

    if (result.status === 'none') {
      const q = artist ? `${artist} ${track}` : track;
      const list = await getJson<LrclibRecord[]>(`${API}/search?q=${encodeURIComponent(q)}`, ctrl.signal).catch(
        () => null
      );
      if (Array.isArray(list) && list.length > 0) {
        const dur = query.duration || 0;
        const scored = list
          .filter((r) => r.syncedLyrics || r.plainLyrics || r.instrumental)
          .map((r) => {
            let score = 0;
            if (r.syncedLyrics) score += 3;
            if (dur && r.duration) score -= Math.min(Math.abs(r.duration - dur), 30) / 6;
            if (artist && r.artistName && r.artistName.toLowerCase().includes(artist.toLowerCase())) score += 2;
            if (r.trackName && r.trackName.toLowerCase() === track.toLowerCase()) score += 2;
            return { r, score };
          })
          .sort((a, b) => b.score - a.score);
        if (scored[0]) result = toResult(scored[0].r);
      }
    }

    if (result.status === 'none' && track.length >= 2) {
      const byTrack = await getJson<LrclibRecord[]>(`${API}/search?track_name=${encodeURIComponent(track)}`, ctrl.signal).catch(
        () => null
      );
      if (Array.isArray(byTrack) && byTrack.length > 0) {
        const hitRec = byTrack.find((r) => r.syncedLyrics) || byTrack.find((r) => r.plainLyrics);
        if (hitRec) result = toResult(hitRec);
      }
    }

    if (result.status !== 'none') {
      cache.set(key, result);
    }
    return result;
  } catch {
    return NONE;
  } finally {
    window.clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onAbort);
  }
}
