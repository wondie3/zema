import React from 'react';
import { Info, Music2, Video } from 'lucide-react';
import type { MediaTrack } from '../types/media';
import { useLyrics } from '../hooks/useLyrics';
import { isVideoSource, sourceLabel } from '../utils/mediaParser';
import { LyricsView } from './LyricsView';
import { Visualizer } from './Visualizer';

interface AudioStageProps {
  track: MediaTrack;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  analyser: AnalyserNode | null;
  showVisualizer: boolean;
  accentHue: number;
  error?: string | null;
  /** Rendered over the stage when the track plays in a hidden frame (YouTube / video) */
  onSeek: (seconds: number) => void;
}

export const AudioStage: React.FC<AudioStageProps> = ({
  track,
  isPlaying,
  currentTime,
  duration,
  analyser,
  showVisualizer,
  accentHue,
  error,
  onSeek,
}) => {
  const lyricsEnabled = track.source !== 'vimeo' && track.source !== 'soundcloud' && track.source !== 'youtube-playlist';
  const { loading, result } = useLyrics(
    track.id + (track.providerId || ''),
    track.title,
    track.artist,
    duration,
    lyricsEnabled
  );

  const FallbackIcon = isVideoSource(track.source) && track.source !== 'youtube' ? Video : Music2;

  return (
    <div className="audio-stage">
      <div className="audio-stage-main">
        <div className={`cover-art ${isPlaying ? 'playing' : ''}`}>
          {track.thumbnail ? (
            <img src={track.thumbnail} alt={track.title} draggable={false} />
          ) : (
            <div className="cover-art-fallback">
              <FallbackIcon size={54} />
            </div>
          )}
        </div>
        <div className="audio-stage-meta">
          <div className="audio-stage-badges">
            <span className="pill-badge">
              {sourceLabel(track.source)}
              {track.playlistIndex && track.playlistLength ? ` • ${track.playlistIndex}/${track.playlistLength}` : ''}
            </span>
            {track.playbackNote && (
              <span className="status-badge" title={track.playbackNote}>
                <Info size={11} />
                {track.playbackNote}
              </span>
            )}
          </div>
          <h2 title={track.title}>{track.title}</h2>
          <p>{track.artist || 'Unknown artist'}</p>
          {error && <div className="inline-error">{error}</div>}
        </div>
        {showVisualizer && (
          <div className="audio-viz-box slim">
            <Visualizer analyser={analyser} isPlaying={isPlaying} accentHue={accentHue} />
          </div>
        )}
      </div>
      {lyricsEnabled && <LyricsView result={result} loading={loading} currentTime={currentTime} onSeek={onSeek} />}
    </div>
  );
};
