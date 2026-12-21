export interface YTVideoData {
  video_id?: string;
  author?: string;
  title?: string;
}

export interface YTPlayer {
  loadPlaylist?: (playlist: string | string[] | { list: string; listType?: string; index?: number; startSeconds?: number }, index?: number, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoLoadedFraction: () => number;
  getPlaylist: () => string[] | null;
  getPlaylistIndex: () => number;
  nextVideo: () => void;
  previousVideo: () => void;
  playVideoAt: (index: number) => void;
  setLoop: (loopPlaylists: boolean) => void;
  setShuffle: (shufflePlaylist: boolean) => void;
  getVideoData: () => YTVideoData;
  loadVideoById: (options: { videoId: string; startSeconds?: number }) => void;
  destroy: () => void;
}

export interface YTPlayerOptions {
  height?: string | number;
  width?: string | number;
  videoId?: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: { target: YTPlayer }) => void;
    onStateChange?: (event: { data: number; target: YTPlayer }) => void;
    onError?: (event: { data: number; target: YTPlayer }) => void;
  };
}

export interface YTNamespace {
  Player: new (element: HTMLElement | string, options: YTPlayerOptions) => YTPlayer;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loadPromise: Promise<YTNamespace> | null = null;

const IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';

function isApiReady(): boolean {
  return Boolean(window.YT && typeof window.YT.Player === 'function');
}

/**
 * Loads the official YouTube IFrame Player API exactly once.
 * Resolves as soon as `window.YT.Player` exists, whether via the official
 * `onYouTubeIframeAPIReady` callback or via polling (covers a script that was
 * already injected earlier and therefore never fires the callback again).
 */
export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (isApiReady()) {
    return Promise.resolve(window.YT as YTNamespace);
  }
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<YTNamespace>((resolve, reject) => {
    let settled = false;
    let pollId = 0;
    let timeoutId = 0;

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearInterval(pollId);
      window.clearTimeout(timeoutId);
      if (error) {
        loadPromise = null;
        reject(error);
      } else {
        resolve(window.YT as YTNamespace);
      }
    };

    const check = () => {
      if (isApiReady()) finish();
    };

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        if (typeof prevCallback === 'function') prevCallback();
      } catch {
        // ignore foreign callback errors
      }
      check();
    };

    pollId = window.setInterval(check, 100);
    timeoutId = window.setTimeout(() => finish(new Error('YouTube IFrame API timed out')), 15000);

    // Drop any stale tag from a failed earlier attempt so the browser refetches it.
    document.querySelectorAll(`script[src="${IFRAME_API_SRC}"]`).forEach((el) => el.remove());

    const tag = document.createElement('script');
    tag.src = IFRAME_API_SRC;
    tag.async = true;
    tag.onerror = () => finish(new Error('Could not load YouTube IFrame API'));
    document.head.appendChild(tag);
  });

  return loadPromise;
}

export function describeYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID, playlist ID or URL.';
    case 4:
      return 'This YouTube playlist could not be loaded (it may be private, empty or auto-generated).';
    case 5:
      return 'Playback error inside the YouTube HTML5 player.';
    case 100:
      return 'This YouTube video was removed or marked private.';
    case 101:
    case 150:
      return 'The video owner disabled embedded playback. You can still open it directly on YouTube.';
    default:
      return 'Could not play this YouTube video here. Try opening it directly on YouTube.';
  }
}
