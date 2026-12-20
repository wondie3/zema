import type { MediaSource, MediaTrack } from '../types/media';
import { parseTimeParam, uid } from './format';

const AUDIO_EXT_RE = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|weba)(\?.*)?$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|ogv|mov|m4v|mkv)(\?.*)?$/i;

export function sourceLabel(source: MediaSource): string {
  switch (source) {
    case 'youtube':
      return 'YouTube';
    case 'youtube-playlist':
      return 'YT Playlist';
    case 'vimeo':
      return 'Vimeo';
    case 'soundcloud':
      return 'SoundCloud';
    case 'spotify':
      return 'Spotify';
    case 'audio':
      return 'Direct Audio';
    case 'video':
      return 'Direct Video';
    case 'local-audio':
      return 'Local Audio';
    case 'local-video':
      return 'Local Video';
    case 'demo':
      return 'Studio Demo';
  }
}

export function isVideoSource(source: MediaSource): boolean {
  return (
    source === 'youtube' ||
    source === 'youtube-playlist' ||
    source === 'vimeo' ||
    source === 'video' ||
    source === 'local-video'
  );
}

export function isHtml5Source(source: MediaSource): boolean {
  return (
    source === 'audio' ||
    source === 'video' ||
    source === 'local-audio' ||
    source === 'local-video' ||
    source === 'demo'
  );
}

/** Extract the first URL from pasted or shared text (e.g., mobile share sheets). */
export function extractUrlFromText(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Bare 11-char YouTube video ID support
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return `https://www.youtube.com/watch?v=${trimmed}`;
  }

  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) return urlMatch[0];

  // Try adding https:// if it looks like a domain
  if (/^(www\.)?(youtube\.com|youtu\.be|music\.youtube\.com|vimeo\.com|soundcloud\.com)\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }

  return null;
}

export function extractYouTubeInfo(url: URL): { videoId?: string; playlistId?: string; startAt?: number } {
  const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '').toLowerCase();
  const startAt = parseTimeParam(url.searchParams.get('t') || url.searchParams.get('start'));
  const playlistId = url.searchParams.get('list') || undefined;

  if (host === 'youtu.be') {
    const seg = url.pathname.split('/').filter(Boolean)[0];
    return { videoId: seg && /^[A-Za-z0-9_-]{11}$/.test(seg) ? seg : undefined, playlistId, startAt };
  }

  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
    const v = url.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) {
      return { videoId: v, playlistId, startAt };
    }
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'v') {
      const candidate = parts[1];
      if (candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate)) {
        return { videoId: candidate, playlistId, startAt };
      }
    }
    if ((parts[0] === 'playlist' || parts[0] === 'watch' || parts.length === 0) && playlistId) {
      return { playlistId, startAt };
    }
  }

  return {};
}

export function extractVimeoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'vimeo.com' && host !== 'player.vimeo.com') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (/^\d{6,12}$/.test(parts[i])) return parts[i];
  }
  return null;
}

export function isSoundCloudUrl(url: URL): boolean {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  return host === 'soundcloud.com' || host === 'm.soundcloud.com' || host === 'on.soundcloud.com';
}

function filenameFromUrl(url: URL): string {
  const last = url.pathname.split('/').filter(Boolean).pop() || 'Media Stream';
  try {
    return decodeURIComponent(last).replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'Media Stream';
  } catch {
    return last.replace(/\.[^.]+$/, '') || 'Media Stream';
  }
}

export function parseMediaInput(rawInput: string, overrideTitle?: string): MediaTrack | null {
  const rawUrl = extractUrlFromText(rawInput);
  if (!rawUrl) return null;

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  const now = Date.now();

  // YouTube
  const yt = extractYouTubeInfo(url);
  if (yt.videoId) {
    return {
      id: uid('yt'),
      title: overrideTitle?.trim() || `YouTube Video (${yt.videoId})`,
      artist: 'YouTube',
      source: 'youtube',
      url: yt.playlistId
        ? `https://www.youtube.com/watch?v=${yt.videoId}&list=${yt.playlistId}`
        : `https://www.youtube.com/watch?v=${yt.videoId}`,
      providerId: yt.videoId,
      playlistId: yt.playlistId,
      thumbnail: `https://i.ytimg.com/vi/${yt.videoId}/hqdefault.jpg`,
      startAt: yt.startAt,
      addedAt: now,
      downloadable: false,
      accentHue: 255,
    };
  }
  if (yt.playlistId) {
    return {
      id: uid('ytpl'),
      title: overrideTitle?.trim() || 'YouTube Playlist',
      artist: 'YouTube Playlist',
      source: 'youtube-playlist',
      url: `https://www.youtube.com/playlist?list=${yt.playlistId}`,
      providerId: yt.playlistId,
      playlistId: yt.playlistId,
      embedUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(yt.playlistId)}&enablejsapi=1&autoplay=1`,
      addedAt: now,
      downloadable: false,
      accentHue: 265,
    };
  }

  // Vimeo
  const vimeoId = extractVimeoId(url);
  if (vimeoId) {
    return {
      id: uid('vm'),
      title: overrideTitle?.trim() || `Vimeo Video #${vimeoId}`,
      artist: 'Vimeo',
      source: 'vimeo',
      url: `https://vimeo.com/${vimeoId}`,
      providerId: vimeoId,
      embedUrl: `https://player.vimeo.com/video/${vimeoId}?autoplay=1&title=0&byline=0&portrait=0`,
      addedAt: now,
      downloadable: false,
      accentHue: 195,
    };
  }

  // SoundCloud
  if (isSoundCloudUrl(url)) {
    const cleanUrl = url.toString();
    return {
      id: uid('sc'),
      title: overrideTitle?.trim() || filenameFromUrl(url) || 'SoundCloud Track',
      artist: 'SoundCloud',
      source: 'soundcloud',
      url: cleanUrl,
      embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(cleanUrl)}&color=%237c5cff&auto_play=true&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false&visual=true`,
      addedAt: now,
      downloadable: false,
      accentHue: 25,
    };
  }

  // Direct Video URL
  if (VIDEO_EXT_RE.test(url.pathname + url.search)) {
    const name = filenameFromUrl(url);
    return {
      id: uid('vid'),
      title: overrideTitle?.trim() || name,
      artist: url.hostname.replace(/^www\./, ''),
      source: 'video',
      url: url.toString(),
      addedAt: now,
      downloadable: true,
      accentHue: 190,
      filename: url.pathname.split('/').pop() || `${name}.mp4`,
    };
  }

  // Direct Audio URL (or unknown HTTP stream fallback to audio element)
  const isKnownAudio = AUDIO_EXT_RE.test(url.pathname + url.search);
  const name = filenameFromUrl(url);
  return {
    id: uid('aud'),
    title: overrideTitle?.trim() || name,
    artist: url.hostname.replace(/^www\./, ''),
    source: isKnownAudio ? 'audio' : 'audio',
    url: url.toString(),
    addedAt: now,
    downloadable: true,
    accentHue: 220,
    filename: url.pathname.split('/').pop() || `${name}.mp3`,
  };
}

export function createTrackFromLocalFile(file: File): MediaTrack {
  const objectUrl = URL.createObjectURL(file);
  const isVideo = file.type.startsWith('video/') || VIDEO_EXT_RE.test(file.name);
  const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || file.name;
  return {
    id: uid('loc'),
    title: cleanTitle,
    artist: isVideo ? 'Local Video File' : 'Local Audio File',
    source: isVideo ? 'local-video' : 'local-audio',
    url: objectUrl,
    addedAt: Date.now(),
    downloadable: true,
    isEphemeral: true,
    filename: file.name,
    accentHue: isVideo ? 195 : 275,
  };
}

/** Try to fetch rich title/author/thumbnail via public oEmbed endpoints (no API key needed). */
export async function fetchTrackMetadata(track: MediaTrack): Promise<Partial<MediaTrack> | null> {
  try {
    if (track.source === 'youtube' && track.providerId) {
      const res = await fetch(
        `https://noembed.com/embed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${track.providerId}`)}`
      );
      if (res.ok) {
        const data = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
        if (data.title) {
          return {
            title: data.title,
            artist: data.author_name || 'YouTube',
            thumbnail: data.thumbnail_url || track.thumbnail,
          };
        }
      }
    }

    if (track.source === 'vimeo' && track.providerId) {
      const res = await fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(track.url)}`);
      if (res.ok) {
        const data = (await res.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
          duration?: number;
        };
        return {
          title: data.title || track.title,
          artist: data.author_name || 'Vimeo',
          thumbnail: data.thumbnail_url || track.thumbnail,
          duration: data.duration,
        };
      }
    }

    if (track.source === 'soundcloud') {
      const res = await fetch(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(track.url)}`);
      if (res.ok) {
        const data = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
        return {
          title: data.title || track.title,
          artist: data.author_name || 'SoundCloud',
          thumbnail: data.thumbnail_url || track.thumbnail,
        };
      }
    }
  } catch {
    // Offline or blocked CORS — keep graceful fallback metadata
  }
  return null;
}

export function buildShareUrl(track: MediaTrack, currentTime = 0, includeTimestamp = false): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams();
  if (track.source === 'youtube' && track.providerId) {
    params.set('v', track.providerId);
  } else {
    params.set('src', track.url);
  }
  if (track.title && !track.isEphemeral) {
    params.set('title', track.title);
  }
  if (includeTimestamp && currentTime >= 1) {
    params.set('t', String(Math.floor(currentTime)));
  }
  return `${base}?${params.toString()}`;
}
