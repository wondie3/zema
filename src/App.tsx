import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  ExternalLink,
  Headphones,
  Keyboard,
  Link2,
  ListMusic,
  Maximize2,
  Sparkles,
  Minimize2,
  Moon,
  PictureInPicture2,
  Play,
  Plus,
  SlidersHorizontal,
  Sun,
  Upload,
  Video,
} from 'lucide-react';
import {
  AddToPlaylistModal,
  DownloadInfoModal,
  ShareModal,
  ShortcutsModal,
  SleepTimerModal,
} from './components/Modals';
import { EqualizerPanel } from './components/EqualizerPanel';
import { SidePanel } from './components/SidePanel';
import { StageViewport, type MediaEngineHandle, type TrackMetaSyncPayload } from './components/StageViewport';
import { TrackActions } from './components/TrackActions';
import { TransportBar } from './components/TransportBar';
import type {
  EqSettings,
  MediaTrack,
  PlayerSettings,
  Playlist,
  RepeatMode,
  RightPanelTab,
  SleepTimerMode,
  ThemeMode,
  ToastItem,
  ViewMode,
} from './types/media';
import { getDemoTracks } from './utils/demoTracks';
import { parseSpotifyInput, resolveSpotifyTrack,
  resolveYouTubeMatch, toSpotifyEmbedFallback } from './utils/spotifyService';
import { formatTime, parseTimeParam, sanitizeFilename, uid } from './utils/format';
import {
  buildShareUrl,
  createTrackFromLocalFile,
  fetchTrackMetadata,
  isHtml5Source,
  parseMediaInput,
  sourceLabel,
  isVideoSource,
} from './utils/mediaParser';
import {
  exportPlaylistAsM3U,
  loadEq,
  loadFavorites,
  loadHistory,
  loadPlaylists,
  loadQueue,
  loadSettings,
  loadTheme,
  saveEq,
  saveFavorites,
  saveHistory,
  savePlaylists,
  saveQueue,
  saveSettings,
  saveTheme,
  triggerTextDownload,
} from './utils/storage';

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function App() {
  const [urlInput, setUrlInput] = useState('');
  const [queue, setQueue] = useState<MediaTrack[]>(() => loadQueue());
  const [currentTrack, setCurrentTrack] = useState<MediaTrack | null>(null);
  const [favorites, setFavorites] = useState<MediaTrack[]>(() => loadFavorites());
  const [playlists, setPlaylists] = useState<Playlist[]>(() => loadPlaylists());
  const [history, setHistory] = useState<MediaTrack[]>(() => loadHistory());
  const [settings, setSettings] = useState<PlayerSettings>(() => loadSettings());

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [abLoop, setAbLoop] = useState<{ a: number | null; b: number | null }>({ a: null, b: null });

  // Docked side-by-side on desktop (>=1200px, open by default); slide-over drawer below that
  const [panelOpen, setPanelOpen] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1200px)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1200px)');
    const onChange = (e: MediaQueryListEvent) => setPanelOpen(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [showEq, setShowEq] = useState(false);
  const [eq, setEq] = useState<EqSettings>(() => loadEq());
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [activeTab, setActiveTab] = useState<RightPanelTab>('queue');

  const [sleepTimer, setSleepTimer] = useState<SleepTimerMode>({ type: 'off' });
  const [sleepRemainingMs, setSleepRemainingMs] = useState(0);

  const [showShareModal, setShowShareModal] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [showSleepModal, setShowSleepModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<MediaTrack | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const engineRef = useRef<MediaEngineHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = uid('t');
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3200);
  }, []);

  // Persist data to localStorage
  useEffect(() => saveQueue(queue), [queue]);
  useEffect(() => saveFavorites(favorites), [favorites]);
  useEffect(() => savePlaylists(playlists), [playlists]);
  useEffect(() => saveHistory(history), [history]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveEq(eq), [eq]);
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  // Handle OS "Open with Zema" file launches via PWA File Handling API
  useEffect(() => {
    const lq = (window as unknown as { launchQueue?: { setConsumer: (cb: (params: { files?: Array<{ getFile: () => Promise<File> }> }) => void) => void } }).launchQueue;
    if (!lq) return;
    lq.setConsumer(async (launchParams) => {
      if (!launchParams.files || launchParams.files.length === 0) return;
      const files = await Promise.all(launchParams.files.map((handle) => handle.getFile()));
      const dt = new DataTransfer(); files.forEach((f) => dt.items.add(f)); handleLocalFiles(dt.files);
    });
  }, []);

  const lastSyncedVideoIdRef = useRef<string | undefined>(undefined);

  // Keep background playback alive on mobile when switching to another app (e.g., Telegram)
  const wasPlayingBeforeHideRef = useRef(false);
  useEffect(() => {
    const onVisChange = () => {
      if (document.hidden) {
        if (isPlaying && currentTrack) {
          wasPlayingBeforeHideRef.current = true;
          if ('mediaSession' in navigator) {
            navigator.mediaSession.playbackState = 'playing';
          }
          // Re-assert play right after mobile OS auto-pauses the hidden video frame on app switch
          window.setTimeout(() => {
            if (document.hidden && wasPlayingBeforeHideRef.current) {
              engineRef.current?.play();
            }
          }, 180);
          window.setTimeout(() => {
            if (document.hidden && wasPlayingBeforeHideRef.current) {
              engineRef.current?.play();
            }
          }, 600);
        }
      } else if (wasPlayingBeforeHideRef.current && currentTrack) {
        wasPlayingBeforeHideRef.current = false;
        window.setTimeout(() => {
          engineRef.current?.play();
        }, 200);
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [isPlaying, currentTrack]);

  const enrichTrackMetadata = useCallback(async (track: MediaTrack) => {
    if (track.source !== 'youtube' && track.source !== 'vimeo' && track.source !== 'soundcloud') return;
    if (track.resolvedFromSpotify) return; // keep Spotify's title / cover
    const meta = await fetchTrackMetadata(track);
    if (!meta) return;
    setCurrentTrack((prev) => (prev && prev.id === track.id ? { ...prev, ...meta } : prev));
    setQueue((prev) => prev.map((t) => (t.id === track.id ? { ...t, ...meta } : t)));
    setHistory((prev) => prev.map((t) => (t.id === track.id ? { ...t, ...meta } : t)));
    setFavorites((prev) => prev.map((t) => (t.id === track.id ? { ...t, ...meta } : t)));
  }, []);

  const recordHistory = useCallback((track: MediaTrack) => {
    const entry = { ...track, lastPlayedAt: Date.now() };
    setHistory((prev) => {
      const filtered = prev.filter((t) => !(t.url === track.url && t.source === track.source));
      return [entry, ...filtered].slice(0, 50);
    });
  }, []);

  const playTrack = useCallback(
    (track: MediaTrack, addToQueueIfMissing = false) => {
      lastSyncedVideoIdRef.current = undefined;
      setCurrentTrack(track);
      setCurrentTime(track.startAt || 0);
      setDuration(track.duration || 0);
      setBuffered(0);
      setAbLoop({ a: null, b: null });
      setIsPlaying(false);
      recordHistory(track);
      if (addToQueueIfMissing) {
        setQueue((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
      }
      enrichTrackMetadata(track);
    },
    [enrichTrackMetadata, recordHistory]
  );

  // Ingest shared / deep-linked URL query params on startup (?url=, ?src=, ?v=, ?text=, ?title=, ?t=)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ytV = params.get('v');
    const rawCandidate = params.get('src') || params.get('url') || params.get('text') || (ytV ? `https://www.youtube.com/watch?v=${ytV}` : null);
    if (!rawCandidate) return;

    const titleParam = params.get('title') || undefined;
    const tParam = parseTimeParam(params.get('t'));
    if (parseSpotifyInput(rawCandidate)) {
      void loadSpotify(rawCandidate, true);
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }
    const parsed = parseMediaInput(rawCandidate, titleParam);
    if (parsed) {
      if (tParam !== undefined) parsed.startAt = tParam;
      playTrack(parsed, true);
      pushToast(`Loaded shared ${sourceLabel(parsed.source)} media`, 'success');
    } else {
      pushToast('Shared link could not be recognized as playable media.', 'warning');
    }
    // Clean URL params from bar without reloading
    window.history.replaceState({}, document.title, window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sleep timer ticker
  useEffect(() => {
    if (sleepTimer.type !== 'duration') {
      setSleepRemainingMs(0);
      return;
    }
    const tick = () => {
      const rem = sleepTimer.endAt - Date.now();
      if (rem <= 0) {
        engineRef.current?.pause();
        setIsPlaying(false);
        setSleepTimer({ type: 'off' });
        setSleepRemainingMs(0);
        pushToast('Sleep timer finished — playback paused.', 'info');
      } else {
        setSleepRemainingMs(rem);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimer, pushToast]);

  /** Resolve a Spotify link (YouTube audio first, official embed as fallback) and play / queue it. */
  const loadSpotify = useCallback(
    async (rawInput: string, playImmediately: boolean) => {
      const ref = parseSpotifyInput(rawInput);
      if (!ref) return;
      pushToast('Resolving Spotify link…', 'info');
      const track = await resolveSpotifyTrack(ref);
      if (playImmediately) {
        playTrack(track, true);
      } else {
        setQueue((prev) => [...prev, track]);
      }
      pushToast(
        track.source === 'spotify'
          ? `Spotify: ${track.playbackNote || 'playing via official embed'}`
          : `Playing "${track.title}" via YouTube`,
        track.source === 'spotify' ? 'warning' : 'success'
      );
    },
    [playTrack, pushToast]
  );

  const handlePlaybackFailed = useCallback(
    (failed: MediaTrack) => {
      const fb = toSpotifyEmbedFallback(failed);
      if (!fb) return;
      setQueue((prev) => prev.map((t) => (t.id === failed.id ? fb : t)));
      setCurrentTrack((prev) => (prev && prev.id === failed.id ? fb : prev));
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      pushToast('YouTube could not play this track — switched to the Spotify embed.', 'warning');
    },
    [pushToast]
  );

  const handleLoadInput = (playImmediately: boolean) => {
    if (parseSpotifyInput(urlInput)) {
      const raw = urlInput;
      setUrlInput('');
      void loadSpotify(raw, playImmediately);
      return;
    }
    const parsed = parseMediaInput(urlInput);
    if (!parsed) {
      pushToast('Paste a valid YouTube, Vimeo, SoundCloud, or direct MP3/MP4 URL.', 'warning');
      return;
    }
    setUrlInput('');
    if (playImmediately) {
      playTrack(parsed, true);
      pushToast(`Playing ${sourceLabel(parsed.source)}`, 'success');
    } else {
      setQueue((prev) => [...prev, parsed]);
      enrichTrackMetadata(parsed);
      pushToast(`Added "${parsed.title}" to queue`, 'info');
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        pushToast('Clipboard is empty.', 'warning');
        return;
      }
      setUrlInput(text.trim());
      if (parseSpotifyInput(text)) {
        setUrlInput('');
        void loadSpotify(text, true);
        return;
      }
      const parsed = parseMediaInput(text);
      if (parsed) {
        setUrlInput('');
        playTrack(parsed, true);
        pushToast(`Pasted & playing ${sourceLabel(parsed.source)}`, 'success');
      } else {
        urlInputRef.current?.focus();
        pushToast('Pasted text — check URL and press Play.', 'info');
      }
    } catch {
      urlInputRef.current?.focus();
      pushToast('Clipboard permission denied — press Ctrl+V in the bar.', 'warning');
    }
  };

  const handleLocalFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const newTracks: MediaTrack[] = [];
      for (const file of Array.from(files)) {
        if (file.type.startsWith('audio/') || file.type.startsWith('video/') || /\.(mp3|wav|ogg|m4a|flac|mp4|webm|mov|mkv)$/i.test(file.name)) {
          newTracks.push(createTrackFromLocalFile(file));
        }
      }
      if (newTracks.length === 0) {
        pushToast('Select audio or video files (.mp3, .wav, .mp4, .webm, etc.).', 'warning');
        return;
      }
      setQueue((prev) => [...prev, ...newTracks]);
      playTrack(newTracks[0]);
      pushToast(
        newTracks.length === 1
          ? `Loaded "${newTracks[0].title}"`
          : `Added ${newTracks.length} local media files`,
        'success'
      );
    },
    [playTrack, pushToast]
  );

  const handleLoadDemo = useCallback(() => {
    const demos = getDemoTracks();
    setQueue((prev) => {
      const nonDemo = prev.filter((t) => t.source !== 'demo');
      return [...demos, ...nonDemo];
    });
    playTrack(demos[0]);
    pushToast('Loaded offline-ready Studio Demo tracks', 'success');
  }, [playTrack, pushToast]);

  const handleLoadSampleUrl = useCallback(
    (url: string, label: string) => {
      const parsed = parseMediaInput(url, label);
      if (!parsed) return;
      playTrack(parsed, true);
      pushToast(`Loading "${label}"`, 'info');
    },
    [playTrack, pushToast]
  );

  const handleNext = useCallback(() => {
    if (engineRef.current?.next?.()) return;
    if (queue.length === 0) return;
    const idx = currentTrack ? queue.findIndex((t) => t.id === currentTrack.id) : -1;
    if (settings.shuffle && queue.length > 1) {
      let randIdx = idx;
      while (randIdx === idx) {
        randIdx = Math.floor(Math.random() * queue.length);
      }
      playTrack(queue[randIdx]);
      return;
    }
    if (idx < queue.length - 1) {
      playTrack(queue[idx + 1]);
    } else if (settings.repeat === 'all') {
      playTrack(queue[0]);
    } else {
      engineRef.current?.stop();
    }
  }, [queue, currentTrack, settings.shuffle, settings.repeat, playTrack]);

  const handlePrev = useCallback(() => {
    if (engineRef.current?.prev?.()) return;
    if (queue.length === 0) return;
    if (currentTime > 4 && engineRef.current?.supportsExternalControl) {
      engineRef.current.seekTo(0);
      return;
    }
    const idx = currentTrack ? queue.findIndex((t) => t.id === currentTrack.id) : 0;
    const prevIdx = idx > 0 ? idx - 1 : queue.length - 1;
    playTrack(queue[prevIdx]);
  }, [queue, currentTrack, currentTime, playTrack]);

  const handleTrackEnded = useCallback(() => {
    if (sleepTimer.type === 'end-of-track') {
      setSleepTimer({ type: 'off' });
      pushToast('Sleep timer stopped playback at end of track.', 'info');
      return;
    }
    if (settings.repeat === 'one' && currentTrack) {
      engineRef.current?.seekTo(0);
      engineRef.current?.play();
      return;
    }
        // Autoplay Similar: when enabled, resolve a real similar track immediately (ignoring old queue unless Autoplay Similar is OFF)
    if (settings.autoplaySimilar && currentTrack && settings.repeat !== 'all' && !settings.shuffle) {
      const seedId =
        lastSyncedVideoIdRef.current ||
        (currentTrack.source === 'youtube' ? currentTrack.providerId : undefined);
      const artist = currentTrack.artist && currentTrack.artist !== 'Unknown artist' ? currentTrack.artist : '';
      const cleanTitle = currentTrack.title.replace(/\(official.*?\)|\[official.*?\]/gi, '').trim();
      const queries = artist
        ? [`${artist} top songs`, `${cleanTitle} ${artist} similar`, `${artist} mix`]
        : [`${cleanTitle} similar songs`, `${cleanTitle} mix`];

      void (async () => {
        pushToast('Autoplay Similar: finding next track�', 'info');
        for (const q of queries) {
          const match = await resolveYouTubeMatch(q, artist || undefined);
          if (match && match.videoId && match.videoId !== seedId) {
            const similarTrack: MediaTrack = {
              id: uid('yt'),
              title: match.title,
              artist: match.channel || artist || 'YouTube',
              source: 'youtube',
              url: `https://youtube.com{match.videoId}`,
              providerId: match.videoId,
              thumbnail: `https://ytimg.com{match.videoId}/hqdefault.jpg`,
              duration: match.duration,
              addedAt: Date.now(),
              downloadable: false,
              accentHue: currentTrack.accentHue,
            };
            setQueue((prev) => [...prev, similarTrack]);
            playTrack(similarTrack);
            return;
          }
        }
        // Fallback if search fails: advance in queue if available
        if (settings.autoPlayNext && queue.length > 0) {
          handleNext();
        }
      })();
      return;
    }
    if (settings.autoPlayNext && queue.length > 0) {
      handleNext();
    }
  }, [
    sleepTimer.type,
    settings.repeat,
    settings.shuffle,
    settings.autoPlayNext,
    settings.autoplaySimilar,
    currentTrack,
    queue,
    handleNext,
    playTrack,
    pushToast,
  ]);

  const handlePlayPause = useCallback(() => {
    if (!currentTrack || !engineRef.current?.supportsExternalControl) return;
    if (isPlaying) engineRef.current.pause();
    else engineRef.current.play();
  }, [currentTrack, isPlaying]);

  const handleStop = useCallback(() => {
    if (!currentTrack || !engineRef.current?.supportsExternalControl) return;
    engineRef.current.stop();
  }, [currentTrack]);

  const handleJump = useCallback(
    (delta: number) => {
      if (!engineRef.current?.supportsExternalControl) return;
      const target = Math.max(0, Math.min(duration || Number.MAX_SAFE_INTEGER, currentTime + delta));
      engineRef.current.seekTo(target);
    },
    [currentTime, duration]
  );

  const handleSeek = useCallback((time: number) => {
    engineRef.current?.seekTo(time);
    setCurrentTime(time);
  }, []);

  const handleVolumeChange = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setSettings((prev) => ({ ...prev, volume: clamped, muted: clamped === 0 }));
  }, []);

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const handleCycleSpeed = useCallback(() => {
    setSettings((prev) => {
      const idx = SPEED_OPTIONS.indexOf(prev.playbackRate);
      const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
      pushToast(`Playback speed: ${next}x`, 'info');
      return { ...prev, playbackRate: next };
    });
  }, [pushToast]);

  const handleCycleRepeat = useCallback(() => {
    const order: RepeatMode[] = ['off', 'all', 'one'];
    setSettings((prev) => {
      const next = order[(order.indexOf(prev.repeat) + 1) % order.length];
      return { ...prev, repeat: next };
    });
  }, []);

  const isFavorite = useMemo(
    () => (currentTrack ? favorites.some((t) => t.id === currentTrack.id || t.url === currentTrack.url) : false),
    [currentTrack, favorites]
  );

  const handleToggleFavorite = useCallback(() => {
    if (!currentTrack) return;
    setFavorites((prev) => {
      const exists = prev.some((t) => t.id === currentTrack.id || t.url === currentTrack.url);
      if (exists) {
        pushToast('Removed from Favorites', 'info');
        return prev.filter((t) => t.id !== currentTrack.id && t.url !== currentTrack.url);
      }
      pushToast('Saved to Favorites', 'success');
      return [currentTrack, ...prev];
    });
  }, [currentTrack, pushToast]);

  const handleCopyText = useCallback(
    async (text: string, label = 'Copied to clipboard') => {
      try {
        await navigator.clipboard.writeText(text);
        pushToast(label, 'success');
      } catch {
        pushToast('Could not access clipboard.', 'warning');
      }
    },
    [pushToast]
  );

  const handleDownload = useCallback(async () => {
    if (!currentTrack) return;
    if (!currentTrack.downloadable) {
      setShowDownloadModal(true);
      return;
    }
    const filename = sanitizeFilename(currentTrack.filename || `${currentTrack.title}.mp3`);
    try {
      if (currentTrack.url.startsWith('blob:')) {
        const a = document.createElement('a');
        a.href = currentTrack.url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        pushToast(`Downloading "${filename}"`, 'success');
        return;
      }
      // Try fetch-to-blob for direct URLs so browser triggers a real save dialog
      pushToast('Preparing download…', 'info');
      const res = await fetch(currentTrack.url);
      if (!res.ok) throw new Error('HTTP error');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
      pushToast(`Downloaded "${filename}"`, 'success');
    } catch {
      // Cross-origin file blocked fetch — fall back to opening link in new tab
      const a = document.createElement('a');
      a.href = currentTrack.url;
      a.download = filename;
      a.target = '_blank';
      a.rel = 'noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      pushToast('Opened media URL in a new tab (server blocked direct CORS download).', 'warning');
    }
  }, [currentTrack, pushToast]);

  const handleSetMarkerA = useCallback(() => {
    if (!currentTrack || !engineRef.current?.supportsExternalControl) return;
    setAbLoop((prev) => ({ a: currentTime, b: prev.b !== null && prev.b > currentTime ? prev.b : null }));
    pushToast(`Loop A set at ${formatTime(currentTime)}`, 'info');
  }, [currentTrack, currentTime, pushToast]);

  const handleSetMarkerB = useCallback(() => {
    if (!currentTrack || !engineRef.current?.supportsExternalControl) return;
    setAbLoop((prev) => {
      if (prev.a === null) {
        pushToast('Set marker A first.', 'warning');
        return prev;
      }
      if (currentTime <= prev.a) {
        pushToast('Marker B must be after marker A.', 'warning');
        return prev;
      }
      pushToast(`A-B Loop active: ${formatTime(prev.a)} → ${formatTime(currentTime)}`, 'success');
      return { ...prev, b: currentTime };
    });
  }, [currentTrack, currentTime, pushToast]);

  const handleCycleAB = () => {
    if (abLoop.a === null) handleSetMarkerA();
    else if (abLoop.b === null) handleSetMarkerB();
    else handleClearAB();
  };

  const handleClearAB = useCallback(() => {
    setAbLoop({ a: null, b: null });
    pushToast('A-B Loop cleared', 'info');
  }, [pushToast]);

  // Media Session API for OS hardware keys / lock screen
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist || sourceLabel(currentTrack.source),
        artwork: currentTrack.thumbnail ? [{ src: currentTrack.thumbnail, sizes: '480x360', type: 'image/jpeg' }] : [],
      });
      navigator.mediaSession.setActionHandler('play', () => engineRef.current?.play());
      navigator.mediaSession.setActionHandler('pause', () => engineRef.current?.pause());
      navigator.mediaSession.setActionHandler('stop', () => engineRef.current?.stop());
      navigator.mediaSession.setActionHandler('previoustrack', handlePrev);
      navigator.mediaSession.setActionHandler('nexttrack', handleNext);
    } catch {
      // Ignore unsupported handlers
    }
  }, [currentTrack, handleNext, handlePrev]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isTyping) return;

      if (e.key === '?') {
        e.preventDefault();
        setShowShortcutsModal((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        setShowShareModal(false);
        setShowDownloadModal(false);
        setShowSleepModal(false);
        setShowShortcutsModal(false);
        setPlaylistTargetTrack(null);
        setShowEq(false);
        // The docked desktop panel stays put on Escape; only the slide-over closes
        if (!window.matchMedia('(min-width: 1200px)').matches) setPanelOpen(false);
        return;
      }
      if (e.code === 'Space' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handlePlayPause();
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleStop();
      } else if (e.key.toLowerCase() === 'm') {
        handleToggleMute();
      } else if (e.key.toLowerCase() === 'j') {
        handleJump(-10);
      } else if (e.key.toLowerCase() === 'l') {
        handleJump(10);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleJump(-5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleJump(5);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleVolumeChange(settings.volume + 0.05);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleVolumeChange(settings.volume - 0.05);
      } else if (e.key.toLowerCase() === 'n') {
        handleNext();
      } else if (e.key.toLowerCase() === 'p') {
        handlePrev();
      } else if (e.key === '[') {
        handleSetMarkerA();
      } else if (e.key === ']') {
        handleSetMarkerB();
      } else if (e.key === '\\') {
        handleClearAB();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleClearAB,
    handleJump,
    handleNext,
    handlePlayPause,
    handlePrev,
    handleSetMarkerA,
    handleSetMarkerB,
    handleStop,
    handleToggleMute,
    handleVolumeChange,
    settings.volume,
  ]);

  const handleVolumeSync = useCallback((vol: number, isMuted: boolean) => {
    const clamped = Math.max(0, Math.min(1, Number(vol.toFixed(2))));
    setSettings((prev) => {
      if (prev.muted === isMuted && Math.abs(prev.volume - clamped) < 0.015) return prev;
      return { ...prev, volume: clamped, muted: isMuted };
    });
  }, []);

  const handleTrackMetaSync = useCallback((meta: TrackMetaSyncPayload) => {
    if (meta.videoId && meta.videoId !== lastSyncedVideoIdRef.current) {
      lastSyncedVideoIdRef.current = meta.videoId;
      setDuration(0);
    }
    setCurrentTrack((prev) => {
      if (!prev) return prev;
      if (prev.source !== 'youtube' && prev.source !== 'youtube-playlist') return prev;
      const keep = Boolean(prev.resolvedFromSpotify);
      const nextTitle = keep ? prev.title : meta.title || prev.title;
      const nextArtist = keep ? prev.artist : meta.artist || prev.artist;
      const nextThumb = keep ? prev.thumbnail : meta.thumbnail || prev.thumbnail;
      const nextIdx = meta.playlistIndex ?? prev.playlistIndex;
      const nextLen = meta.playlistLength ?? prev.playlistLength;
      if (
        nextTitle === prev.title &&
        nextArtist === prev.artist &&
        nextThumb === prev.thumbnail &&
        nextIdx === prev.playlistIndex &&
        nextLen === prev.playlistLength
      ) {
        return prev;
      }
      return {
        ...prev,
        title: nextTitle,
        artist: nextArtist,
        thumbnail: nextThumb,
        playlistIndex: nextIdx,
        playlistLength: nextLen,
      };
    });
  }, []);

  const controlsEnabled = Boolean(
    currentTrack &&
      currentTrack.source !== 'vimeo' &&
      currentTrack.source !== 'soundcloud' &&
      currentTrack.source !== 'spotify'
  );

  const actionsNode = currentTrack ? (
    <TrackActions
      isFavorite={isFavorite}
      onToggleFavorite={handleToggleFavorite}
      onAddToPlaylist={() => setPlaylistTargetTrack(currentTrack)}
      onShare={() => setShowShareModal(true)}
      onDownload={handleDownload}
    />
  ) : null;
  // Audio-first (and plain audio) stages use a taller card on phones
  const stageTall = Boolean(
    currentTrack &&
      (currentTrack.source === 'audio' ||
        currentTrack.source === 'local-audio' ||
        currentTrack.source === 'demo' ||
        (!settings.showVideo &&
          (currentTrack.source === 'youtube' ||
            currentTrack.source === 'youtube-playlist' ||
            currentTrack.source === 'video' ||
            currentTrack.source === 'local-video')))
  );

  const handleMoveQueueItem = (index: number, direction: -1 | 1) => {
    setQueue((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleRemoveQueueItem = (index: number) => {
    setQueue((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCreatePlaylist = (name: string) => {
    const pl: Playlist = {
      id: uid('pl'),
      name,
      tracks: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setPlaylists((prev) => [pl, ...prev]);
    pushToast(`Created playlist "${name}"`, 'success');
  };

  const handleCreatePlaylistAndAdd = (name: string, track: MediaTrack) => {
    const pl: Playlist = {
      id: uid('pl'),
      name,
      tracks: [track],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setPlaylists((prev) => [pl, ...prev]);
    pushToast(`Saved to new playlist "${name}"`, 'success');
  };

  const handleAddToPlaylist = (playlistId: string, track: MediaTrack) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        if (pl.tracks.some((t) => t.id === track.id || t.url === track.url)) {
          pushToast(`Already in "${pl.name}"`, 'info');
          return pl;
        }
        pushToast(`Added to "${pl.name}"`, 'success');
        return { ...pl, tracks: [...pl.tracks, track], updatedAt: Date.now() };
      })
    );
  };

  const handleExportAllJson = () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), favorites, playlists, queue }, null, 2);
    triggerTextDownload('Zema-library.json', payload, 'application/json');
    pushToast('Exported library backup (.json)', 'success');
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const data = JSON.parse(text) as { favorites?: MediaTrack[]; playlists?: Playlist[]; queue?: MediaTrack[] };
      if (Array.isArray(data.favorites)) setFavorites(data.favorites);
      if (Array.isArray(data.playlists)) setPlaylists(data.playlists);
      if (Array.isArray(data.queue)) setQueue(data.queue);
      pushToast('Imported Zema library successfully', 'success');
    } catch {
      pushToast('Invalid JSON backup file.', 'error');
    }
  };

  // Web Audio (EQ / analyser) is only attached to same-origin sources: local files and Studio Demo
  const eqSupported = Boolean(
    currentTrack &&
      isHtml5Source(currentTrack.source) &&
      (currentTrack.url.startsWith('blob:') || currentTrack.source === 'demo')
  );

  const setViewMode = (mode: ViewMode) => setSettings((prev) => ({ ...prev, viewMode: mode }));
  const ambientHue = currentTrack?.accentHue ?? 258;

  return (
    <div
      className={`app-shell ${settings.viewMode === 'cinema' ? 'cinema' : ''} ${panelOpen ? 'panel-open' : 'panel-closed'}`}
      style={{ '--ambient-hue': String(ambientHue) } as React.CSSProperties}
    >
      <div className="ambient-glow" aria-hidden="true" />

      {/* Top Header & Smart URL Paste Bar */}
      <header className="top-bar">
        <div className="brand">
          <div className="brand-logo"><img src="/zema-icon.jpg" alt="Zema logo" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "10px", display: "block" }} /></div>
          <div className="brand-text">
            <span className="brand-name">Zema</span>
            <span className="brand-tag">Smart Player</span>
          </div>
        </div>

        <form
          className="url-bar"
          onSubmit={(e) => {
            e.preventDefault();
            handleLoadInput(true);
          }}
        >
          <Link2 size={17} className="url-leading-icon" aria-hidden="true" />
          <input
            ref={urlInputRef}
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste YouTube, Spotify, Vimeo, SoundCloud, or MP3/MP4 URL…"
            aria-label="Paste media URL"
          />
          <button
            type="button"
            className="url-icon-btn"
            onClick={handlePasteFromClipboard}
            title="Paste from clipboard & play"
            aria-label="Paste from clipboard"
          >
            <ClipboardPaste size={16} />
          </button>
          <button
            type="button"
            className="url-action-btn secondary"
            onClick={() => handleLoadInput(false)}
            disabled={!urlInput.trim()}
            title="Add to queue"
          >
            <Plus size={15} />
            <span>Queue</span>
          </button>
          <button type="submit" className="url-action-btn primary" disabled={!urlInput.trim()}>
            <Play size={14} fill="currentColor" />
            <span>Play</span>
          </button>
        </form>

        <div className="top-actions">
          <button
            type="button"
            className="icon-btn top"
            onClick={() => fileInputRef.current?.click()}
            title="Open local audio/video files"
            aria-label="Open local files"
          >
            <Upload size={17} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/*,video/*"
            hidden
            onChange={(e) => {
              handleLocalFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className={`icon-btn top has-label hide-mobile ${showEq ? 'active' : ''}`}
            onClick={() => setShowEq((v) => !v)}
            title="Audio equalizer"
            aria-label="Audio equalizer"
            aria-pressed={showEq}
          >
            <SlidersHorizontal size={16} />
            <span className="btn-label">EQ</span>
          </button>
          <button
            type="button"
            className="icon-btn top hide-mobile"
            onClick={() => setShowShortcutsModal(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            <Keyboard size={17} />
          </button>
          <button
            type="button"
            className="icon-btn top"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            aria-label="Toggle light / dark theme"
          >
            {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
          </button>
          <button
            type="button"
            className={`drawer-toggle ${panelOpen ? 'active' : ''}`}
            onClick={() => setPanelOpen((v) => !v)}
            title="Queue, Library & History"
            aria-label="Toggle queue drawer"
            aria-expanded={panelOpen}
          >
            <ListMusic size={17} />
            <span className="btn-label">Queue ({queue.length})</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="app-body">
      <div className="main-col">
      <main className="workspace">
        <section className="stage-column">
          <div className={`stage-frame ${stageTall ? 'stage-tall' : ''}`}>
            <div className="stage-bleed" aria-hidden="true" />
            {currentTrack && (
              <div className="stage-header-tools">
                {(currentTrack.source === 'video' || currentTrack.source === 'local-video') && settings.showVideo && (
                  <button
                    type="button"
                    className="mode-toggle icon-only"
                    onClick={() => engineRef.current?.togglePiP().catch(() => pushToast('PiP unavailable.', 'warning'))}
                    title="Picture in picture"
                    aria-label="Picture in picture"
                  >
                    <PictureInPicture2 size={14} />
                  </button>
                )}
                {!currentTrack.isEphemeral && (
                  <a
                    href={currentTrack.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mode-toggle icon-only"
                    title="Open original link"
                    aria-label="Open original link"
                  >
                    <ExternalLink size={14} />
                  </a>
                )}
                <button
                  type="button"
                  className={`mode-toggle ${settings.viewMode === 'cinema' ? 'active' : ''}`}
                  onClick={() => setViewMode(settings.viewMode === 'cinema' ? 'stage' : 'cinema')}
                  aria-pressed={settings.viewMode === 'cinema'}
                  title={settings.viewMode === 'cinema' ? 'Exit cinema mode' : 'Cinema mode'}
                >
                  {settings.viewMode === 'cinema' ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  <span className="mode-label">Cinema</span>
                </button>
                {(currentTrack.source === 'youtube' ||
                  currentTrack.source === 'youtube-playlist' ||
                  currentTrack.source === 'video' ||
                  currentTrack.source === 'local-video') && (
                  <button
                    type="button"
                    className={`mode-toggle ${settings.showVideo ? 'active' : ''}`}
                    onClick={() => setSettings((prev) => ({ ...prev, showVideo: !prev.showVideo }))}
                    aria-pressed={settings.showVideo}
                    title={settings.showVideo ? 'Switch to Audio Only' : 'Show the video'}
                  >
                    {settings.showVideo ? <Headphones size={14} /> : <Video size={14} />}
                    <span className="mode-label">{settings.showVideo ? 'Audio Only' : 'Show Video'}</span>
                  </button>
                )}
              </div>
            )}
            <StageViewport
              track={currentTrack}
              volume={settings.volume}
              muted={settings.muted}
              playbackRate={settings.playbackRate}
              repeat={settings.repeat}
              shuffle={settings.shuffle}
              showVisualizer={settings.showVisualizer}
              viewMode={settings.viewMode}
              showVideo={settings.showVideo}
              currentTime={currentTime}
              duration={duration}
              onPlaybackFailed={handlePlaybackFailed}
              isPlaying={isPlaying}
              abLoop={abLoop}
              eq={eq}
              engineRef={engineRef}
              onTimeUpdate={(cur, dur, buf) => {
                setCurrentTime(cur);
                if (dur > 0) setDuration(dur);
                setBuffered(buf);
              }}
              onPlayStateChange={setIsPlaying}
              onVolumeSync={handleVolumeSync}
              onTrackMetaSync={handleTrackMetaSync}
              onEnded={handleTrackEnded}
              onLoadDemo={handleLoadDemo}
              onLoadSampleUrl={handleLoadSampleUrl}
              onPickLocalFiles={() => fileInputRef.current?.click()}
              onFileDrop={handleLocalFiles}
              onError={(msg) => pushToast(msg, 'error')}
            />
            {actionsNode && <div className="stage-footer">{actionsNode}</div>}
          </div>
          {/* Mobile-only View & Smart Controls Strip */}
          {currentTrack && (
            <div className="now-playing-card mobile-only-strip">
              <div className="smart-strip">
                <div className="smart-group">
                  <span className="strip-label">View</span>
                  <button
                    type="button"
                    className={`chip-btn ${settings.viewMode === 'stage' ? 'active' : ''}`}
                    onClick={() => setViewMode('stage')}
                  >
                    Stage
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${settings.viewMode === 'cinema' ? 'active' : ''}`}
                    onClick={() => setViewMode(settings.viewMode === 'cinema' ? 'stage' : 'cinema')}
                  >
                    {settings.viewMode === 'cinema' ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                    Cinema
                  </button>
                  {isVideoSource(currentTrack.source) &&
                    (currentTrack.source === 'video' || currentTrack.source === 'local-video') && (
                      <button
                        type="button"
                        className="chip-btn"
                        onClick={() => engineRef.current?.togglePiP().catch(() => pushToast('PiP unavailable.', 'warning'))}
                      >
                        <PictureInPicture2 size={13} />
                        PiP
                      </button>
                    )}
                </div>

                <div className="smart-group">
                  <span className="strip-label">Smart</span>
                  <button
                    type="button"
                    className={`chip-btn ${abLoop.a !== null ? 'active' : ''}`}
                    onClick={handleSetMarkerA}
                    disabled={!controlsEnabled}
                    title="Set A loop start ([)"
                  >
                    A
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${abLoop.b !== null ? 'active' : ''}`}
                    onClick={handleSetMarkerB}
                    disabled={!controlsEnabled}
                    title="Set B loop end (])"
                  >
                    B
                  </button>
                  {(abLoop.a !== null || abLoop.b !== null) && (
                    <button type="button" className="chip-btn" onClick={handleClearAB} title="Clear A-B loop (\)">
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    className={`chip-btn ${settings.showVisualizer ? 'active' : ''}`}
                    onClick={() => setSettings((prev) => ({ ...prev, showVisualizer: !prev.showVisualizer }))}
                  >
                    <Sparkles size={13} />
                    Visualizer
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${sleepTimer.type !== 'off' ? 'active' : ''}`}
                    onClick={() => setShowSleepModal(true)}
                  >
                    <Moon size={13} />
                    Timer
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

      </main>
      {/* Bottom Sticky Transport Bar */}
      <TransportBar
        track={currentTrack}
        isPlaying={isPlaying}
        isFavorite={isFavorite}
        currentTime={currentTime}
        duration={duration}
        buffered={buffered}
        volume={settings.volume}
        muted={settings.muted}
        playbackRate={settings.playbackRate}
        repeat={settings.repeat}
        shuffle={settings.shuffle}
        sleepTimer={sleepTimer}
        sleepRemainingMs={sleepRemainingMs}
        abLoop={abLoop}
        controlsEnabled={controlsEnabled}
        panelOpen={panelOpen}
        showVisualizer={settings.showVisualizer}
        onCycleAB={handleCycleAB}
        onToggleVisualizer={() => setSettings((prev) => ({ ...prev, showVisualizer: !prev.showVisualizer }))}
        onPlayPause={handlePlayPause}
        onStop={handleStop}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onJump={handleJump}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMute}
        onCycleSpeed={handleCycleSpeed}
        onCycleRepeat={handleCycleRepeat}
        onToggleShuffle={() => setSettings((prev) => ({ ...prev, shuffle: !prev.shuffle }))}
        onToggleFavorite={handleToggleFavorite}
        onOpenSleepTimer={() => setShowSleepModal(true)}
        onTogglePanel={() => setPanelOpen((v) => !v)}
      />
      </div>

        {panelOpen && (
          <>
          <div className="drawer-backdrop" onClick={() => setPanelOpen(false)} aria-hidden="true" />
          <SidePanel
            activeTab={activeTab}
            onTabChange={setActiveTab}
            queue={queue}
            currentTrackId={currentTrack?.id ?? null}
            favorites={favorites}
            playlists={playlists}
            history={history}
            onPlayTrack={playTrack}
            onMoveQueueItem={handleMoveQueueItem}
            onRemoveQueueItem={handleRemoveQueueItem}
            autoplaySimilar={settings.autoplaySimilar}
            onToggleAutoplaySimilar={(on) => {
              setSettings((prev) => ({ ...prev, autoplaySimilar: on }));
              pushToast(on ? 'Autoplay Similar on' : 'Autoplay Similar off', 'info');
            }}
            onClearQueue={() => {
              setQueue([]);
              pushToast('Queue cleared', 'info');
            }}
            onRemoveFavorite={(id) => setFavorites((prev) => prev.filter((t) => t.id !== id))}
            onPlayAll={(tracks, label) => {
              if (tracks.length === 0) return;
              setQueue(tracks);
              playTrack(tracks[0]);
              pushToast(`Playing ${label} (${tracks.length} tracks)`, 'success');
            }}
            onCreatePlaylist={handleCreatePlaylist}
            onDeletePlaylist={(id) => {
              setPlaylists((prev) => prev.filter((p) => p.id !== id));
              pushToast('Playlist deleted', 'info');
            }}
            onRemoveFromPlaylist={(plId, trackId) =>
              setPlaylists((prev) =>
                prev.map((p) =>
                  p.id === plId ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId), updatedAt: Date.now() } : p
                )
              )
            }
            onExportPlaylistM3U={(pl) => {
              const content = exportPlaylistAsM3U(pl.name, pl.tracks);
              triggerTextDownload(`${sanitizeFilename(pl.name)}.m3u`, content, 'audio/x-mpegurl');
              pushToast(`Exported "${pl.name}.m3u"`, 'success');
            }}
            onExportAllJson={handleExportAllJson}
            onImportJson={handleImportJson}
            onClearHistory={() => {
              setHistory([]);
              pushToast('History cleared', 'info');
            }}
            onOpenAddToPlaylist={(track) => setPlaylistTargetTrack(track)}
            onClose={() => setPanelOpen(false)}
          />
          </>
        )}
      </div>


      {showEq && (
        <EqualizerPanel eq={eq} supported={eqSupported} onChange={setEq} onClose={() => setShowEq(false)} />
      )}

      {/* Modals */}
      {showShareModal && currentTrack && (
        <ShareModal
          track={currentTrack}
          currentTime={currentTime}
          onClose={() => setShowShareModal(false)}
          onCopy={handleCopyText}
        />
      )}

      {showDownloadModal && currentTrack && (
        <DownloadInfoModal
          track={currentTrack}
          onClose={() => setShowDownloadModal(false)}
          onCopyLink={() => {
            handleCopyText(buildShareUrl(currentTrack, currentTime, currentTime >= 2), 'Shareable link copied');
            setShowDownloadModal(false);
          }}
          onExportM3U={() => {
            const content = exportPlaylistAsM3U(currentTrack.title, [currentTrack]);
            triggerTextDownload(`${sanitizeFilename(currentTrack.title)}.m3u`, content, 'audio/x-mpegurl');
            pushToast('Saved .m3u bookmark', 'success');
            setShowDownloadModal(false);
          }}
        />
      )}

      {showSleepModal && (
        <SleepTimerModal
          timer={sleepTimer}
          remainingMs={sleepRemainingMs}
          onSetDuration={(min) => {
            setSleepTimer({ type: 'duration', endAt: Date.now() + min * 60_000, label: `${min} min` });
            pushToast(`Sleep timer set for ${min} minutes`, 'success');
          }}
          onSetEndOfTrack={() => {
            setSleepTimer({ type: 'end-of-track' });
            pushToast('Will pause at end of current track', 'success');
          }}
          onClear={() => {
            setSleepTimer({ type: 'off' });
            pushToast('Sleep timer turned off', 'info');
          }}
          onClose={() => setShowSleepModal(false)}
        />
      )}

      {showShortcutsModal && <ShortcutsModal onClose={() => setShowShortcutsModal(false)} />}

      {playlistTargetTrack && (
        <AddToPlaylistModal
          track={playlistTargetTrack}
          playlists={playlists}
          onAdd={handleAddToPlaylist}
          onCreateAndAdd={handleCreatePlaylistAndAdd}
          onClose={() => setPlaylistTargetTrack(null)}
        />
      )}

      {/* Toasts */}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
