import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Play,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { EqSettings, MediaTrack, RepeatMode, ViewMode } from '../types/media';
import { SAMPLE_YOUTUBE_LINKS } from '../utils/demoTracks';
import { EQ_BANDS } from '../utils/equalizer';
import { isHtml5Source, sourceLabel } from '../utils/mediaParser';
import { describeYouTubeError, loadYouTubeIframeApi, type YTPlayer, type YTPlayerOptions } from '../utils/youtubeApi';
import { AudioStage } from './AudioStage';

export interface TrackMetaSyncPayload {
  title?: string;
  artist?: string;
  thumbnail?: string;
  videoId?: string;
  playlistIndex?: number;
  playlistLength?: number;
}

export interface MediaEngineHandle {
  play: () => void;
  pause: () => void;
  stop: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  setMuted: (muted: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  next?: () => boolean;
  prev?: () => boolean;
  setLoop?: (loop: boolean) => void;
  setShuffle?: (shuffle: boolean) => void;
  togglePiP: () => Promise<void>;
  supportsExternalControl: boolean;
}

interface StageViewportProps {
  track: MediaTrack | null;
  volume: number;
  muted: boolean;
  playbackRate: number;
  repeat: RepeatMode;
  shuffle: boolean;
  showVisualizer: boolean;
  viewMode: ViewMode;
  /** false (default) = audio-first stage; true = show the video frame */
  showVideo: boolean;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  abLoop: { a: number | null; b: number | null };
  eq: EqSettings;
  engineRef: React.MutableRefObject<MediaEngineHandle | null>;
  onTimeUpdate: (current: number, duration: number, buffered: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onVolumeSync: (volume: number, muted: boolean) => void;
  onTrackMetaSync: (meta: TrackMetaSyncPayload) => void;
  onEnded: () => void;
  onLoadDemo: () => void;
  onLoadSampleUrl: (url: string, label: string) => void;
  onPickLocalFiles: () => void;
  onFileDrop: (files: FileList) => void;
  onError: (message: string) => void;
  /** YouTube failed for a track resolved from Spotify — caller swaps in the Spotify embed */
  onPlaybackFailed?: (track: MediaTrack) => void;
}

export const StageViewport: React.FC<StageViewportProps> = ({
  track,
  volume,
  muted,
  playbackRate,
  repeat,
  shuffle,
  showVisualizer,
  viewMode,
  showVideo,
  currentTime,
  duration,
  isPlaying,
  abLoop,
  eq,
  engineRef,
  onTimeUpdate,
  onPlayStateChange,
  onVolumeSync,
  onTrackMetaSync,
  onEnded,
  onLoadDemo,
  onLoadSampleUrl,
  onPickLocalFiles,
  onFileDrop,
  onError,
  onPlaybackFailed,
}) => {
  const html5Ref = useRef<HTMLMediaElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const eqNodesRef = useRef<{ preamp: GainNode; filters: BiquadFilterNode[]; tail: AudioNode } | null>(null);
  const mediaSourceMapRef = useRef<WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>>(new WeakMap());
  const seekLockUntilRef = useRef(0);
  const volumeWriteLockUntilRef = useRef(0);
  const lastYtVideoIdRef = useRef<string | undefined>(undefined);
  const lastYtMetaKeyRef = useRef<string>('');

  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytLoading, setYtLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Keep latest callbacks in refs to avoid re-creating YouTube players
  const callbacksRef = useRef({
    onTimeUpdate,
    onPlayStateChange,
    onVolumeSync,
    onTrackMetaSync,
    onEnded,
    onError,
    onPlaybackFailed,
    abLoop,
  });
  callbacksRef.current = {
    onTimeUpdate,
    onPlayStateChange,
    onVolumeSync,
    onTrackMetaSync,
    onEnded,
    onError,
    onPlaybackFailed,
    abLoop,
  };

  const settingsRef = useRef({ volume, muted, playbackRate, repeat, shuffle });
  settingsRef.current = { volume, muted, playbackRate, repeat, shuffle };

  // Reset errors when track changes
  useEffect(() => {
    setYtError(null);
    setMediaError(null);
  }, [track?.id]);

  // Attach Web Audio API analyser safely ONLY for same-origin/blob tracks (avoids CORS silencing)
  useEffect(() => {
    if (!track || !isHtml5Source(track.source)) {
      setAnalyser(null);
      return;
    }
    const isSafeForAnalyser = track.url.startsWith('blob:') || track.source === 'demo';
    if (!isSafeForAnalyser) {
      setAnalyser(null);
      return;
    }

    const el = html5Ref.current;
    if (!el) return;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      let sourceNode = mediaSourceMapRef.current.get(el);
      if (!sourceNode) {
        sourceNode = ctx.createMediaElementSource(el);
        mediaSourceMapRef.current.set(el, sourceNode);
      }
      if (!analyserRef.current) {
        const node = ctx.createAnalyser();
        node.fftSize = 256;
        node.smoothingTimeConstant = 0.78;
        analyserRef.current = node;
      }
      // Graphic EQ chain: preamp -> 8 biquad bands (built once per AudioContext)
      if (!eqNodesRef.current) {
        const preamp = ctx.createGain();
        const filters = EQ_BANDS.map((band, i) => {
          const f = ctx.createBiquadFilter();
          f.type = i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
          f.frequency.value = band.freq;
          f.Q.value = 1;
          f.gain.value = 0;
          return f;
        });
        let tail: AudioNode = preamp;
        filters.forEach((f) => {
          tail.connect(f);
          tail = f;
        });
        eqNodesRef.current = { preamp, filters, tail };
      }
      try {
        sourceNode.disconnect();
      } catch {
        // Not connected
      }
      sourceNode.connect(eqNodesRef.current.preamp);
      eqNodesRef.current.tail.connect(analyserRef.current);
      analyserRef.current.connect(ctx.destination);
      setAnalyser(analyserRef.current);
    } catch {
      setAnalyser(null);
    }
  }, [track?.id, track?.url, track?.source, viewMode]);

  // Push EQ settings into the Web Audio chain (no-op until a blob / demo source is attached)
  useEffect(() => {
    const nodes = eqNodesRef.current;
    const ctx = audioCtxRef.current;
    if (!nodes || !ctx) return;
    const t = ctx.currentTime;
    const on = eq.enabled;
    nodes.preamp.gain.setTargetAtTime(on ? Math.pow(10, eq.preamp / 20) : 1, t, 0.02);
    nodes.filters.forEach((f, i) => {
      f.gain.setTargetAtTime(on ? (eq.bands[i] ?? 0) : 0, t, 0.02);
    });
  }, [eq, analyser]);

  // Mount / manage YouTube IFrame Player API for BOTH videos and playlists
  useEffect(() => {
    const isYouTube = track?.source === 'youtube' || track?.source === 'youtube-playlist';
    const isPlaylist = track?.source === 'youtube-playlist';
    const playlistId = isPlaylist ? track?.providerId : track?.playlistId;
    const hasValidId = isPlaylist ? Boolean(playlistId) : Boolean(track?.providerId);

    if (!track || !isYouTube || !hasValidId) {
      const nextIsYt = track?.source === 'youtube' || track?.source === 'youtube-playlist';
      if (!nextIsYt && ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let pollTimer = 0;
    const videoId = isPlaylist ? undefined : track.providerId;
    const startSeconds = track.startAt ? Math.floor(track.startAt) : 0;

    lastYtVideoIdRef.current = videoId;
    lastYtMetaKeyRef.current = '';
    setYtLoading(true);
    setYtError(null);

    const syncFromPlayer = (player: YTPlayer, forceMeta = false) => {
      try {
        const now = Date.now();

        // Sync metadata & playlist position
        const data = typeof player.getVideoData === 'function' ? player.getVideoData() : undefined;
        const playlist = typeof player.getPlaylist === 'function' ? player.getPlaylist() : null;
        const rawIdx = typeof player.getPlaylistIndex === 'function' ? player.getPlaylistIndex() : -1;
        const playlistLength = Array.isArray(playlist) && playlist.length > 0 ? playlist.length : undefined;
        const playlistIndex = playlistLength && rawIdx >= 0 ? rawIdx + 1 : undefined;
        const activeVideoId = data?.video_id || undefined;
        const title = data?.title?.trim() || undefined;
        const author = data?.author?.trim() || undefined;

        const videoChanged = Boolean(activeVideoId && activeVideoId !== lastYtVideoIdRef.current);
        if (videoChanged) {
          lastYtVideoIdRef.current = activeVideoId;
        }

        const metaKey = `${activeVideoId || ''}|${title || ''}|${author || ''}|${playlistIndex || ''}|${playlistLength || ''}`;
        if ((forceMeta || videoChanged || metaKey !== lastYtMetaKeyRef.current) && (title || activeVideoId || playlistLength)) {
          lastYtMetaKeyRef.current = metaKey;
          callbacksRef.current.onTrackMetaSync({
            title,
            artist: author,
            videoId: activeVideoId,
            thumbnail: activeVideoId ? `https://i.ytimg.com/vi/${activeVideoId}/hqdefault.jpg` : undefined,
            playlistIndex,
            playlistLength,
          });
        }

        // Keep the transport bar's play/pause state locked to the real player state
        // (covers clicks inside the iframe, re-selecting the same track, autoplay blocks, etc.)
        const playerState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -2;
        if (playerState === 1) {
          callbacksRef.current.onPlayStateChange(true);
        } else if (playerState === 0 || playerState === 2 || playerState === 5) {
          callbacksRef.current.onPlayStateChange(false);
        }

        // Sync timeline scrubber & duration (skip momentarily during active seek to avoid jitter)
        if (now >= seekLockUntilRef.current) {
          const cur = typeof player.getCurrentTime === 'function' ? player.getCurrentTime() || 0 : 0;
          const dur = typeof player.getDuration === 'function' ? player.getDuration() || 0 : 0;
          const buf = typeof player.getVideoLoadedFraction === 'function' ? player.getVideoLoadedFraction() || 0 : 0;
          callbacksRef.current.onTimeUpdate(cur, dur, buf);

          const { a, b } = callbacksRef.current.abLoop;
          if (a !== null && b !== null && b > a && cur >= b) {
            seekLockUntilRef.current = Date.now() + 450;
            player.seekTo(a, true);
          }
        }

        // Two-way volume & mute sync (reflects changes made directly inside the YouTube iframe)
        if (now >= volumeWriteLockUntilRef.current) {
          const ytMuted = typeof player.isMuted === 'function' ? player.isMuted() : settingsRef.current.muted;
          const ytVol = typeof player.getVolume === 'function' ? Math.max(0, Math.min(1, player.getVolume() / 100)) : settingsRef.current.volume;
          const volDiff = Math.abs(ytVol - settingsRef.current.volume);
          if (ytMuted !== settingsRef.current.muted || (!ytMuted && volDiff >= 0.02)) {
            callbacksRef.current.onVolumeSync(ytVol, ytMuted);
          }
        }
      } catch {
        // Player may be transitioning or destroyed
      }
    };

    const bindEngine = (player: YTPlayer) => {
      const hasEmbeddedPlaylist = () => {
        try {
          const list = player.getPlaylist?.();
          return Array.isArray(list) && list.length > 1;
        } catch {
          return false;
        }
      };

      engineRef.current = {
        play: () => {
          try {
            player.playVideo();
          } catch {
            // ignore
          }
        },
        pause: () => {
          try {
            player.pauseVideo();
          } catch {
            // ignore
          }
        },
        stop: () => {
          try {
            seekLockUntilRef.current = Date.now() + 500;
            player.pauseVideo();
            player.seekTo(0, true);
            callbacksRef.current.onTimeUpdate(0, player.getDuration() || 0, player.getVideoLoadedFraction() || 0);
            callbacksRef.current.onPlayStateChange(false);
          } catch {
            // ignore
          }
        },
        seekTo: (seconds: number) => {
          try {
            const clamped = Math.max(0, seconds);
            seekLockUntilRef.current = Date.now() + 500;
            player.seekTo(clamped, true);
            callbacksRef.current.onTimeUpdate(clamped, player.getDuration() || 0, player.getVideoLoadedFraction() || 0);
          } catch {
            // ignore
          }
        },
        setVolume: (vol: number) => {
          try {
            volumeWriteLockUntilRef.current = Date.now() + 450;
            player.setVolume(Math.round(Math.max(0, Math.min(1, vol)) * 100));
          } catch {
            // ignore
          }
        },
        setMuted: (m: boolean) => {
          try {
            volumeWriteLockUntilRef.current = Date.now() + 450;
            if (m) player.mute();
            else player.unMute();
          } catch {
            // ignore
          }
        },
        setPlaybackRate: (rate: number) => {
          try {
            player.setPlaybackRate(rate);
          } catch {
            // ignore
          }
        },
        next: () => {
          if (!hasEmbeddedPlaylist()) return false;
          try {
            const list = player.getPlaylist();
            const idx = player.getPlaylistIndex();
            const len = list?.length || 0;
            if (len > 1 && (settingsRef.current.repeat === 'all' || settingsRef.current.shuffle || idx < len - 1)) {
              seekLockUntilRef.current = Date.now() + 400;
              player.nextVideo();
              return true;
            }
          } catch {
            // fall back to Zema queue
          }
          return false;
        },
        prev: () => {
          if (!hasEmbeddedPlaylist()) return false;
          try {
            const cur = player.getCurrentTime() || 0;
            if (cur > 4) {
              seekLockUntilRef.current = Date.now() + 500;
              player.seekTo(0, true);
              callbacksRef.current.onTimeUpdate(0, player.getDuration() || 0, player.getVideoLoadedFraction() || 0);
              return true;
            }
            const list = player.getPlaylist();
            const idx = player.getPlaylistIndex();
            const len = list?.length || 0;
            if (len > 1 && (settingsRef.current.repeat === 'all' || settingsRef.current.shuffle || idx > 0)) {
              seekLockUntilRef.current = Date.now() + 400;
              player.previousVideo();
              return true;
            }
          } catch {
            // fall back to Zema queue
          }
          return false;
        },
        setLoop: (loop: boolean) => {
          try {
            if (hasEmbeddedPlaylist()) player.setLoop(loop);
          } catch {
            // ignore
          }
        },
        setShuffle: (shuf: boolean) => {
          try {
            if (hasEmbeddedPlaylist()) player.setShuffle(shuf);
          } catch {
            // ignore
          }
        },
        togglePiP: async () => {
          // Not supported for cross-origin YouTube iframes
        },
        supportsExternalControl: true,
      };
    };

    const startPolling = (player: YTPlayer) => {
      window.clearInterval(pollTimer);
      pollTimer = window.setInterval(() => {
        if (cancelled) return;
        syncFromPlayer(player);
      }, 250);
    };

        // Reuse existing YT.Player when switching between single YouTube videos so background tabs keep playing
    const existingPlayer = ytPlayerRef.current;
    if (existingPlayer && typeof existingPlayer.loadVideoById === 'function' && !isPlaylist && !playlistId && videoId) {
      setYtError(null);
      setYtLoading(false);
      bindEngine(existingPlayer);
      startPolling(existingPlayer);
      try {
        existingPlayer.loadVideoById({ videoId, startSeconds });
        existingPlayer.playVideo?.();
        return () => {
          cancelled = true;
          window.clearInterval(pollTimer);
        };
      } catch {
        // Fall through to full player creation if reuse fails
      }
    }

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytContainerRef.current) return;

        // Fresh mount target inside container
        ytContainerRef.current.innerHTML = '';

        const events: YTPlayerOptions['events'] = {
          onReady: (ev) => {
            if (cancelled) return;
            setYtLoading(false);
            const { volume: v, muted: m, playbackRate: r, repeat: rep, shuffle: shuf } = settingsRef.current;
            volumeWriteLockUntilRef.current = Date.now() + 600;
            ev.target.setVolume(Math.round(v * 100));
            if (m) ev.target.mute();
            else ev.target.unMute();
            try {
              ev.target.setPlaybackRate(r);
            } catch {
              // ignore
            }
            try {
              const list = ev.target.getPlaylist?.();
              if (Array.isArray(list) && list.length > 1) {
                ev.target.setLoop(rep === 'all');
                if (shuf) ev.target.setShuffle(true);
              }
            } catch {
              // ignore
            }
            bindEngine(ev.target);
            startPolling(ev.target);
            syncFromPlayer(ev.target, true);
          },
          onStateChange: (ev) => {
            if (cancelled) return;
            if (ev.data === YT.PlayerState.PLAYING) {
              callbacksRef.current.onPlayStateChange(true);
              syncFromPlayer(ev.target, true);
            } else if (ev.data === YT.PlayerState.PAUSED) {
              callbacksRef.current.onPlayStateChange(false);
              syncFromPlayer(ev.target, false);
            } else if (ev.data === YT.PlayerState.CUED) {
              callbacksRef.current.onPlayStateChange(false);
              syncFromPlayer(ev.target, true);
              ev.target.playVideo?.();
            } else if (ev.data === YT.PlayerState.ENDED) {
              callbacksRef.current.onPlayStateChange(false);
              // Inside a YouTube playlist, advance through all items before firing onEnded()
              if (isPlaylist || Boolean(playlistId)) {
                try {
                  const list = ev.target.getPlaylist?.();
                  const idx = ev.target.getPlaylistIndex?.();
                  if (Array.isArray(list) && list.length > 1) {
                    if (idx >= 0 && idx < list.length - 1) {
                      ev.target.nextVideo?.();
                      return;
                    }
                    if (settingsRef.current.repeat === 'all') {
                      ev.target.playVideoAt?.(0);
                      return;
                    }
                  } else if (playlistId && !playlistId.startsWith('RD')) {
                    // videoseries playlist before getPlaylist() populates: let YouTube advance natively
                    return;
                  }
                } catch {
                  // fall through to onEnded
                }
              }
              callbacksRef.current.onEnded();
            }
          },
          onError: (ev) => {
            if (cancelled) return;
            setYtLoading(false);

            // Inside a playlist, an unavailable / non-embeddable item should not kill the whole queue:
            // tell the user and hop to the next item.
            const skippable = ev.data === 5 || ev.data === 100 || ev.data === 101 || ev.data === 150;
            try {
              const list = ev.target.getPlaylist?.();
              const idx = ev.target.getPlaylistIndex?.() ?? -1;
              if (skippable && Array.isArray(list) && list.length > 1 && idx >= 0 && idx < list.length - 1) {
                callbacksRef.current.onError(`${describeYouTubeError(ev.data)} Skipping to the next item.`);
                window.setTimeout(() => {
                  if (cancelled) return;
                  try {
                    ev.target.nextVideo();
                  } catch {
                    // ignore
                  }
                }, 900);
                return;
              }
            } catch {
              // fall through to the visible error state
            }

            const msg = describeYouTubeError(ev.data);
            if (track?.resolvedFromSpotify && track.spotifyEmbedUrl && callbacksRef.current.onPlaybackFailed) {
              callbacksRef.current.onPlaybackFailed(track);
              return;
            }
            setYtError(msg);
            callbacksRef.current.onPlayStateChange(false);
            callbacksRef.current.onError(msg);
          },
        };

        let player: YTPlayer;

        if (isPlaylist && playlistId) {
          // Initialize YT.Player over an explicit videoseries iframe for reliable playlist loading
          const params = new URLSearchParams({
            list: playlistId,
            enablejsapi: '1',
            autoplay: '1',
            ...(playlistId.startsWith('RD') ? { index: String(new URL(track.url).searchParams.get('index') || '1') } : {}),
            modestbranding: '1',
            rel: '0',
            playsinline: '1',
          });
          if (window.location.origin.startsWith('http')) {
            params.set('origin', window.location.origin);
          }
          const iframeEl = document.createElement('iframe');
          iframeEl.id = `yt-playlist-${track.id}`;
          iframeEl.title = track.title || 'YouTube Playlist';
          iframeEl.src = `https://www.youtube.com/embed/videoseries?${params.toString()}`;
          iframeEl.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media; gyroscope; accelerometer';
          iframeEl.allowFullscreen = true;
          iframeEl.style.width = '100%';
          iframeEl.style.height = '100%';
          iframeEl.style.border = 'none';
          ytContainerRef.current.appendChild(iframeEl);

          player = new YT.Player(iframeEl, { events });
        } else {
          const mountEl = document.createElement('div');
          ytContainerRef.current.appendChild(mountEl);

          const playerVars: Record<string, string | number> = {
            autoplay: 1,
            enablejsapi: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            start: startSeconds,
          };
          if (window.location.origin.startsWith('http')) {
            playerVars.origin = window.location.origin;
          }
          if (playlistId) {
            playerVars.list = playlistId;
          }

          const options: YTPlayerOptions = {
            width: '100%',
            height: '100%',
            playerVars,
            events,
          };
          if (videoId) {
            options.videoId = videoId;
          }

          player = new YT.Player(mountEl, options);
        }

        ytPlayerRef.current = player;
        bindEngine(player);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setYtLoading(false);
        console.error('YouTube IFrame Player API initialization failed:', err);
        const msg = 'Could not connect to YouTube Player API. Check your internet connection or ad blocker.';
        if (track?.resolvedFromSpotify && track.spotifyEmbedUrl && callbacksRef.current.onPlaybackFailed) {
          callbacksRef.current.onPlaybackFailed(track);
          return;
        }
        setYtError(msg);
        callbacksRef.current.onError(msg);
      });

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      const nextIsYt = track?.source === 'youtube' || track?.source === 'youtube-playlist';
      if (!nextIsYt && ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
      }
      if (engineRef.current) {
        engineRef.current = null;
      }
    };
  }, [track?.id, track?.source, track?.providerId, track?.playlistId, track?.startAt, engineRef]);

  // Bind HTML5 media element engine
  useEffect(() => {
    if (!track || !isHtml5Source(track.source)) return;
    const el = html5Ref.current;
    if (!el) return;

    el.volume = settingsRef.current.volume;
    el.muted = settingsRef.current.muted;
    el.playbackRate = settingsRef.current.playbackRate;

    const resumeAudioCtx = () => {
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => undefined);
      }
    };

    engineRef.current = {
      play: () => {
        resumeAudioCtx();
        el.play().catch(() => {
          callbacksRef.current.onPlayStateChange(false);
        });
      },
      pause: () => {
        el.pause();
      },
      stop: () => {
        el.pause();
        el.currentTime = 0;
        callbacksRef.current.onTimeUpdate(0, Number.isFinite(el.duration) ? el.duration : 0, 0);
        callbacksRef.current.onPlayStateChange(false);
      },
      seekTo: (seconds: number) => {
        if (Number.isFinite(seconds)) {
          el.currentTime = Math.max(0, seconds);
          callbacksRef.current.onTimeUpdate(el.currentTime, Number.isFinite(el.duration) ? el.duration : 0, 0);
        }
      },
      setVolume: (vol: number) => {
        el.volume = Math.max(0, Math.min(1, vol));
      },
      setMuted: (m: boolean) => {
        el.muted = m;
      },
      setPlaybackRate: (rate: number) => {
        el.playbackRate = rate;
      },
      togglePiP: async () => {
        if (el instanceof HTMLVideoElement && document.pictureInPictureEnabled) {
          if (document.pictureInPictureElement) {
            await document.exitPictureInPicture();
          } else {
            await el.requestPictureInPicture();
          }
        }
      },
      supportsExternalControl: true,
    };

    // Attempt autoplay cleanly when loading a track
    resumeAudioCtx();
    if (track.startAt && track.startAt > 0) {
      el.currentTime = track.startAt;
    }
    el.play()
      .then(() => callbacksRef.current.onPlayStateChange(true))
      .catch(() => callbacksRef.current.onPlayStateChange(false));

    return () => {
      engineRef.current = null;
    };
  }, [track?.id, track?.url, track?.source, engineRef]);

  // For non-YT embed iframes (Vimeo / SoundCloud), mark external control unavailable
  useEffect(() => {
    if (!track) {
      engineRef.current = null;
      return;
    }
    if (track.source === 'vimeo' || track.source === 'soundcloud' || track.source === 'spotify') {
      engineRef.current = {
        play: () => undefined,
        pause: () => undefined,
        stop: () => undefined,
        seekTo: () => undefined,
        setVolume: () => undefined,
        setMuted: () => undefined,
        setPlaybackRate: () => undefined,
        togglePiP: async () => undefined,
        supportsExternalControl: false,
      };
      onTimeUpdate(0, 0, 0);
      onPlayStateChange(false);
    }
  }, [track?.id, track?.source, engineRef, onPlayStateChange, onTimeUpdate]);

  // Keep volume / mute / playback rate / loop / shuffle synced dynamically
  useEffect(() => {
    engineRef.current?.setVolume(volume);
  }, [volume, engineRef]);

  useEffect(() => {
    engineRef.current?.setMuted(muted);
  }, [muted, engineRef]);

  useEffect(() => {
    engineRef.current?.setPlaybackRate(playbackRate);
  }, [playbackRate, engineRef]);

  useEffect(() => {
    engineRef.current?.setLoop?.(repeat === 'all');
  }, [repeat, engineRef]);

  useEffect(() => {
    engineRef.current?.setShuffle?.(shuffle);
  }, [shuffle, engineRef]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => setIsDragOver(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFileDrop(e.dataTransfer.files);
    }
  };

  const handleHtml5TimeUpdate = () => {
    const el = html5Ref.current;
    if (!el) return;
    const cur = el.currentTime || 0;
    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    let buf = 0;
    if (el.buffered.length > 0 && dur > 0) {
      buf = el.buffered.end(el.buffered.length - 1) / dur;
    }
    onTimeUpdate(cur, dur, buf);
    const { a, b } = callbacksRef.current.abLoop;
    if (a !== null && b !== null && b > a && cur >= b) {
      el.currentTime = a;
    }
  };

  const accentHue = track?.accentHue ?? 258;
  const hasVideoFrame =
    track?.source === 'youtube' ||
    track?.source === 'youtube-playlist' ||
    track?.source === 'video' ||
    track?.source === 'local-video';
  // Audio-first: the video frame stays mounted (so audio + transport keep working) but is visually hidden
  const isAudioFocus = hasVideoFrame && !showVideo;
  const handleSeek = (t: number) => {
    engineRef.current?.seekTo(t);
    callbacksRef.current.onTimeUpdate(t, duration, 0);
  };
  const isAudioTrack =
    track?.source === 'audio' || track?.source === 'local-audio' || track?.source === 'demo';

  if (!track) {
    return (
      <div
        className={`stage-viewport empty ${isDragOver ? 'drag-over' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="empty-hero">
          <div className="empty-badge">
            <Sparkles size={14} />
            Paste, share, or drop any media
          </div>
          <h1>Play anything in one smart deck.</h1>
          <p>
            Drop a YouTube, Vimeo, SoundCloud, or direct MP3/MP4 link above — or drag local music &amp; video files
            right onto this stage.
          </p>
          <div className="empty-actions">
            <button type="button" className="btn-primary" onClick={onLoadDemo}>
              <Play size={16} fill="currentColor" />
              Play Studio Demo (Offline Ready)
            </button>
            <button type="button" className="btn-secondary" onClick={onPickLocalFiles}>
              <Upload size={16} />
              Open Local Media
            </button>
          </div>
          <div className="sample-links">
            <span className="sample-label">Try a YouTube link:</span>
            <div className="sample-chips">
              {SAMPLE_YOUTUBE_LINKS.map((s) => (
                <button
                  key={s.url}
                  type="button"
                  className="sample-chip"
                  onClick={() => onLoadSampleUrl(s.url, s.label)}
                >
                  <Play size={12} fill="currentColor" />
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`stage-viewport ${isAudioFocus || isAudioTrack ? 'audio-mode' : ''} ${track.source === 'spotify' ? 'spotify-mode' : ''} ${viewMode === 'cinema' ? 'cinema-mode' : ''} ${isDragOver ? 'drag-over' : ''} ${isPlaying ? 'is-playing' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{ '--accent-hue': String(accentHue) } as React.CSSProperties}
    >
      {isDragOver && (
        <div className="drop-overlay">
          <Upload size={34} />
          <span>Drop audio or video files to play</span>
        </div>
      )}

      {/* YouTube Official IFrame Player (videos & playlists) */}
      {(track.source === 'youtube' || track.source === 'youtube-playlist') && (
        <div className="yt-stage-wrap">
          <div
            ref={ytContainerRef}
            className={`yt-frame-host ${isAudioFocus ? 'yt-hidden-audio' : ''}`}
          />
          {ytLoading && !ytError && (
            <div className="stage-overlay-msg">
              <div className="spinner" />
              <span>Loading YouTube player…</span>
            </div>
          )}
          {ytError && (
            <div className="stage-overlay-msg error">
              <AlertTriangle size={28} />
              <p>{ytError}</p>
              <a href={track.url} target="_blank" rel="noreferrer" className="btn-primary sm">
                <ExternalLink size={14} />
                Open on YouTube
              </a>
            </div>
          )}
          {isAudioFocus && !ytError && (
            <div className="audio-stage-host overlay">
              <AudioStage
                track={track}
                isPlaying={isPlaying}
                currentTime={currentTime}
                duration={duration}
                analyser={null}
                showVisualizer={showVisualizer}
                accentHue={accentHue}
                onSeek={handleSeek}
              />
            </div>
          )}
        </div>
      )}

      {/* Vimeo, SoundCloud & Spotify Embeds */}
      {(track.source === 'vimeo' || track.source === 'soundcloud' || track.source === 'spotify') && (
        <div className={`embed-stage-wrap ${track.source === 'spotify' ? 'spotify' : ''}`}>
          {track.source === 'spotify' && track.playbackNote && (
            <span className="status-badge floating" title={track.playbackNote}>
              {track.playbackNote}
            </span>
          )}
          <iframe
            key={track.id}
            src={track.embedUrl}
            title={track.title}
            className="embed-iframe"
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
          />
        </div>
      )}

      {/* HTML5 Video / Local Video */}
      {(track.source === 'video' || track.source === 'local-video') && (
        <div className="html5-video-wrap">
          <video
            key={track.id}
            ref={(el) => {
              html5Ref.current = el;
            }}
            src={track.url}
            className={`html5-video ${isAudioFocus ? 'yt-hidden-audio' : ''}`}
            playsInline
            onTimeUpdate={handleHtml5TimeUpdate}
            onLoadedMetadata={handleHtml5TimeUpdate}
            onPlay={() => onPlayStateChange(true)}
            onPause={() => onPlayStateChange(false)}
            onEnded={() => {
              onPlayStateChange(false);
              onEnded();
            }}
            onError={() => {
              const msg = 'Unable to play this video format or URL. It may be blocked by CORS or unsupported by your browser.';
              setMediaError(msg);
              onError(msg);
            }}
            onClick={() => {
              const el = html5Ref.current;
              if (!el) return;
              if (el.paused) el.play().catch(() => undefined);
              else el.pause();
            }}
          />
          {!isAudioFocus && !mediaError && (
            <>
              <div className={`stage-meta-overlay ${isPlaying ? 'is-playing' : ''}`}>
                <span className="stage-dot" aria-hidden="true" />
                <div className="stage-meta-text">
                  <span className="stage-meta-title">{track.title}</span>
                  <span className="stage-meta-sub">
                    {sourceLabel(track.source)}
                    {track.artist ? ` • ${track.artist}` : ''}
                  </span>
                </div>
              </div>
              <div className={`eq-strip ${isPlaying ? '' : 'paused'}`} aria-hidden="true">
                {[0, 140, 280, 90, 210, 340].map((delay, i) => (
                  <span key={i} className="eq-strip-bar" style={{ animationDelay: `${delay}ms` }} />
                ))}
              </div>
            </>
          )}
          {isAudioFocus && (
            <div className="audio-stage-host overlay">
              <AudioStage
                track={track}
                isPlaying={isPlaying}
                currentTime={currentTime}
                duration={duration}
                analyser={analyser}
                showVisualizer={showVisualizer}
                accentHue={accentHue}
                error={mediaError}
                onSeek={handleSeek}
              />
            </div>
          )}
          {mediaError && (
            <div className="stage-overlay-msg error">
              <AlertTriangle size={28} />
              <p>{mediaError}</p>
            </div>
          )}
        </div>
      )}

      {/* HTML5 Audio / Local Audio / Studio Demo */}
      {(track.source === 'audio' || track.source === 'local-audio' || track.source === 'demo') && (
        <div className="audio-stage-host">
          <audio
            key={track.id}
            ref={(el) => {
              html5Ref.current = el;
            }}
            src={track.url}
            preload="auto"
            onTimeUpdate={handleHtml5TimeUpdate}
            onLoadedMetadata={handleHtml5TimeUpdate}
            onPlay={() => onPlayStateChange(true)}
            onPause={() => onPlayStateChange(false)}
            onEnded={() => {
              onPlayStateChange(false);
              onEnded();
            }}
            onError={() => {
              const msg = 'Unable to stream this audio URL. Check that the link points directly to a playable audio file.';
              setMediaError(msg);
              onError(msg);
            }}
          />
          <AudioStage
            track={track}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            analyser={analyser}
            showVisualizer={showVisualizer}
            accentHue={accentHue}
            error={mediaError}
            onSeek={handleSeek}
          />
        </div>
      )}
    </div>
  );
};
