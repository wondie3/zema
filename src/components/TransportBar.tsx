import React, { useRef, useState } from 'react';
import {
  Heart,
  ListMusic,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MediaTrack, RepeatMode, SleepTimerMode } from '../types/media';
import { formatCountdown, formatTime } from '../utils/format';
import { sourceLabel } from '../utils/mediaParser';

interface TransportBarProps {
  track: MediaTrack | null;
  isPlaying: boolean;
  isFavorite: boolean;
  currentTime: number;
  duration: number;
  buffered: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  repeat: RepeatMode;
  shuffle: boolean;
  sleepTimer: SleepTimerMode;
  sleepRemainingMs: number;
  abLoop: { a: number | null; b: number | null };
  controlsEnabled: boolean;
  panelOpen: boolean;
  showVisualizer: boolean;
  onCycleAB: () => void;
  onToggleVisualizer: () => void;
  onPlayPause: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onJump: (delta: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onCycleSpeed: () => void;
  onCycleRepeat: () => void;
  onToggleShuffle: () => void;
  onToggleFavorite: () => void;
  onOpenSleepTimer: () => void;
  onTogglePanel: () => void;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  track,
  isPlaying,
  isFavorite,
  currentTime,
  duration,
  buffered,
  volume,
  muted,
  playbackRate,
  repeat,
  shuffle,
  sleepTimer,
  sleepRemainingMs,
  abLoop,
  controlsEnabled,
  panelOpen,
  onPlayPause,
  onStop,
  onPrev,
  onNext,
  onSeek,
  onJump,
  onVolumeChange,
  onToggleMute,
  onCycleSpeed,
  onCycleRepeat,
  onToggleShuffle,
  onToggleFavorite,
  onOpenSleepTimer,
  onTogglePanel,
  showVisualizer,
  onCycleAB,
  onToggleVisualizer,
}) => {
  // While the user drags the scrubber we show (and throttle-commit) a local value, so the
  // 4×/sec poll coming back from the YouTube iframe can't fight the thumb.
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const scrubRef = useRef<number | null>(null);
  const lastCommitRef = useRef(0);

  const safeDuration = duration > 0 ? duration : 0;
  const shownTime = scrubValue ?? currentTime;
  const progressPct = safeDuration > 0 ? Math.min(100, Math.max(0, (shownTime / safeDuration) * 100)) : 0;

  const handleScrubChange = (value: number) => {
    scrubRef.current = value;
    setScrubValue(value);
    const now = performance.now();
    if (now - lastCommitRef.current > 140) {
      lastCommitRef.current = now;
      onSeek(value);
    }
  };

  const endScrub = () => {
    const value = scrubRef.current;
    if (value === null) return;
    scrubRef.current = null;
    setScrubValue(null);
    onSeek(value);
  };

  const bufferedPct = Math.min(100, Math.max(0, buffered * 100));
  const aPct = safeDuration > 0 && abLoop.a !== null ? Math.min(100, (abLoop.a / safeDuration) * 100) : null;
  const bPct = safeDuration > 0 && abLoop.b !== null ? Math.min(100, (abLoop.b / safeDuration) * 100) : null;

  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const RepeatIcon = repeat === 'one' ? Repeat1 : Repeat;
  const sleepActive = sleepTimer.type !== 'off';

  return (
    <footer className="transport-bar">
      {/* Left: Now Playing Mini Info */}
      <div className="transport-left">
        {track ? (
          <>
            <div className="mini-thumb">
              {track.thumbnail ? (
                <img src={track.thumbnail} alt={track.title} />
              ) : (
                <div
                  className="mini-thumb-fallback"
                  style={{ '--accent-hue': String(track.accentHue ?? 258) } as React.CSSProperties}
                >
                  {track.title.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
            <div className="mini-info">
              <div className="mini-title" title={track.title}>
                {track.title}
              </div>
              <div className="mini-sub">
                <span className="mini-badge">{sourceLabel(track.source)}</span>
                {track.artist && <span className="mini-artist">{track.artist}</span>}
                {track.playlistIndex && track.playlistLength ? (
                  <span className="mini-position">
                    {track.playlistIndex}/{track.playlistLength}
                  </span>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              className={`icon-btn ${isFavorite ? 'active-heart' : ''}`}
              onClick={onToggleFavorite}
              title={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
              aria-label="Toggle favorite"
            >
              <Heart size={16} fill={isFavorite ? 'currentColor' : 'none'} />
            </button>
          </>
        ) : (
          <div className="mini-empty">No media loaded</div>
        )}
      </div>

      {/* Center: Scrubber + Primary Transport */}
      <div className="transport-center">
        <div className="controls-row">
          <button
            type="button"
            className={`icon-btn sm ${shuffle ? 'active' : ''}`}
            onClick={onToggleShuffle}
            title="Shuffle Queue"
            aria-label="Toggle shuffle"
          >
            <Shuffle size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onPrev}
            disabled={!track}
            title="Previous (P)"
            aria-label="Previous track"
          >
            <SkipBack size={18} fill="currentColor" />
          </button>
          <button
            type="button"
            className="icon-btn sm"
            onClick={() => onJump(-10)}
            disabled={!track || !controlsEnabled}
            title="Rewind 10s (J)"
            aria-label="Rewind 10 seconds"
          >
            <RotateCcw size={16} />
          </button>

          <button
            type="button"
            className="play-primary-btn"
            onClick={onPlayPause}
            disabled={!track || !controlsEnabled}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="nudge-right" />}
          </button>

          <button
            type="button"
            className="stop-btn"
            onClick={onStop}
            disabled={!track || !controlsEnabled}
            title="Stop & Reset (S)"
            aria-label="Stop playback"
          >
            <Square size={14} fill="currentColor" />
          </button>

          <button
            type="button"
            className="icon-btn sm"
            onClick={() => onJump(10)}
            disabled={!track || !controlsEnabled}
            title="Forward 10s (L)"
            aria-label="Forward 10 seconds"
          >
            <RotateCw size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onNext}
            disabled={!track}
            title="Next (N)"
            aria-label="Next track"
          >
            <SkipForward size={18} fill="currentColor" />
          </button>
          <button
            type="button"
            className={`icon-btn sm ${repeat !== 'off' ? 'active' : ''}`}
            onClick={onCycleRepeat}
            title={`Repeat: ${repeat}`}
            aria-label="Cycle repeat mode"
          >
            <RepeatIcon size={15} />
          </button>
        </div>

        <div className="scrubber-row">
          <span className={`time-label ${scrubValue !== null ? 'scrubbing' : ''}`}>{formatTime(shownTime)}</span>
          <div className={`scrubber-track-wrap ${scrubValue !== null ? 'scrubbing' : ''}`}>
            <div className="scrubber-track">
              <div className="scrubber-buffered" style={{ width: `${bufferedPct}%` }} />
              {aPct !== null && bPct !== null && bPct > aPct && (
                <div className="scrubber-ab" style={{ left: `${aPct}%`, width: `${bPct - aPct}%` }} />
              )}
              <div className="scrubber-progress" style={{ width: `${progressPct}%` }} />
            </div>
            <div className="scrubber-thumb" style={{ left: `${progressPct}%` }} aria-hidden="true" />
            <input
              type="range"
              className="scrubber-input"
              min={0}
              max={safeDuration || 100}
              step={0.1}
              value={safeDuration > 0 ? Math.min(shownTime, safeDuration) : 0}
              disabled={!track || !controlsEnabled || safeDuration <= 0}
              onChange={(e) => handleScrubChange(Number(e.target.value))}
              onPointerUp={endScrub}
              onPointerCancel={endScrub}
              onKeyUp={endScrub}
              onBlur={endScrub}
              aria-label="Seek timeline"
              aria-valuetext={`${formatTime(shownTime)} of ${safeDuration > 0 ? formatTime(safeDuration) : 'unknown'}`}
            />
          </div>
          <span className="time-label">{safeDuration > 0 ? formatTime(safeDuration) : '--:--'}</span>
        </div>
      </div>

      {/* Right: Speed, A-B loop, Visualizer, Sleep Timer, Volume, Queue */}
      <div className="transport-right">
        <button
          type="button"
          className="pill-btn"
          onClick={onCycleSpeed}
          disabled={!track || !controlsEnabled}
          title="Cycle playback speed"
        >
          {Number.isInteger(playbackRate) ? playbackRate.toFixed(1) : playbackRate}x
        </button>

        <button
          type="button"
          className={`pill-btn ab-btn ${abLoop.a !== null ? 'active' : ''}`}
          onClick={onCycleAB}
          disabled={!track || !controlsEnabled}
          title={
            abLoop.a === null
              ? 'A-B loop: click to set start (A)'
              : abLoop.b === null
                ? `A set at ${formatTime(abLoop.a)} — click to set end (B)`
                : `Looping ${formatTime(abLoop.a)} → ${formatTime(abLoop.b)} — click to clear`
          }
          aria-label="A-B loop"
        >
          {abLoop.a === null ? 'A-B' : abLoop.b === null ? 'A→' : 'A↔B'}
        </button>

        <button
          type="button"
          className={`icon-btn ${showVisualizer ? 'active' : ''}`}
          onClick={onToggleVisualizer}
          title={showVisualizer ? 'Hide visualizer' : 'Show visualizer'}
          aria-label="Toggle visualizer"
          aria-pressed={showVisualizer}
        >
          <Sparkles size={16} />
        </button>

        <button
          type="button"
          className={`icon-btn ${sleepActive ? 'active' : ''}`}
          onClick={onOpenSleepTimer}
          title={
            sleepTimer.type === 'duration'
              ? `Sleep in ${formatCountdown(sleepRemainingMs)}`
              : sleepTimer.type === 'end-of-track'
                ? 'Sleep at end of track'
                : 'Sleep timer'
          }
          aria-label="Sleep timer"
        >
          <Moon size={16} />
        </button>

        <div className="volume-group">
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleMute}
            title="Mute / Unmute (M)"
            aria-label="Toggle mute"
          >
            <VolumeIcon size={17} />
          </button>
          <input
            type="range"
            className="volume-slider"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            style={{ '--fill': `${(muted ? 0 : volume) * 100}%` } as React.CSSProperties}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Volume"
          />
        </div>

        <button
          type="button"
          className={`icon-btn ${panelOpen ? 'active' : ''}`}
          onClick={onTogglePanel}
          title="Toggle Queue & Library"
          aria-label="Toggle side panel"
        >
          <ListMusic size={17} />
        </button>
      </div>
    </footer>
  );
};
