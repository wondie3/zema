import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderPlus,
  Keyboard,
  Moon,
  Share2,
  X,
} from 'lucide-react';
import type { MediaTrack, Playlist, SleepTimerMode } from '../types/media';
import { formatCountdown, formatTime } from '../utils/format';
import { buildShareUrl, sourceLabel } from '../utils/mediaParser';

interface ShareModalProps {
  track: MediaTrack;
  currentTime: number;
  onClose: () => void;
  onCopy: (text: string, label: string) => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({ track, currentTime, onClose, onCopy }) => {
  const [includeTime, setIncludeTime] = useState(currentTime >= 2);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const playerLink = track.isEphemeral ? '' : buildShareUrl(track, currentTime, includeTime);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copyWithFeedback = (text: string, key: string, label: string) => {
    onCopy(text, label);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: track.title,
        text: `Listen to "${track.title}" on Zema`,
        url: playerLink || track.url,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Share2 size={18} />
            Share Media
          </div>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="share-track-preview">
            <strong>{track.title}</strong>
            <span>{sourceLabel(track.source)}</span>
          </div>

          {track.isEphemeral ? (
            <p className="modal-note">
              This is a local or in-browser generated file, so it doesn&apos;t have a public URL to share directly. Use
              the <strong>Download</strong> button to save and send the file!
            </p>
          ) : (
            <>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={includeTime}
                  onChange={(e) => setIncludeTime(e.target.checked)}
                />
                <span>Start at current timestamp ({formatTime(currentTime)})</span>
              </label>

              <div className="field-group">
                <label>Zema Player Link</label>
                <div className="copy-row">
                  <input type="text" readOnly value={playerLink} />
                  <button
                    type="button"
                    className="btn-primary sm"
                    onClick={() => copyWithFeedback(playerLink, 'player', 'Player share link copied')}
                  >
                    {copiedKey === 'player' ? <Check size={14} /> : <Copy size={14} />}
                    {copiedKey === 'player' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label>Original Source URL</label>
                <div className="copy-row">
                  <input type="text" readOnly value={track.url} />
                  <button
                    type="button"
                    className="btn-secondary sm"
                    onClick={() => copyWithFeedback(track.url, 'source', 'Original URL copied')}
                  >
                    {copiedKey === 'source' ? <Check size={14} /> : <Copy size={14} />}
                    {copiedKey === 'source' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              {canNativeShare && (
                <button type="button" className="btn-primary full" onClick={handleNativeShare}>
                  <Share2 size={15} />
                  Share via System Sheet
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface DownloadInfoModalProps {
  track: MediaTrack;
  onClose: () => void;
  onCopyLink: () => void;
  onExportM3U: () => void;
}

export const DownloadInfoModal: React.FC<DownloadInfoModalProps> = ({
  track,
  onClose,
  onCopyLink,
  onExportM3U,
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Download size={18} />
            Download &amp; Save
          </div>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <p className="modal-note">
            <strong>{sourceLabel(track.source)}</strong> streams are embedded directly from the provider and cannot be
            ripped inside the browser due to platform terms and CORS restrictions.
          </p>
          <p className="modal-note subtle">
            Direct audio/video URLs (<code>.mp3</code>, <code>.mp4</code>, <code>.wav</code>, <code>.webm</code>),
            local files, and Studio Demo tracks download directly with one click.
          </p>

          <div className="modal-actions-stack">
            <a href={track.url} target="_blank" rel="noreferrer" className="btn-primary full">
              <ExternalLink size={15} />
              Open on {sourceLabel(track.source)}
            </a>
            <button type="button" className="btn-secondary full" onClick={onExportM3U}>
              <Download size={15} />
              Save Playable Bookmark (.m3u)
            </button>
            <button type="button" className="btn-secondary full" onClick={onCopyLink}>
              <Copy size={15} />
              Copy Shareable Link
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SleepTimerModalProps {
  timer: SleepTimerMode;
  remainingMs: number;
  onSetDuration: (minutes: number) => void;
  onSetEndOfTrack: () => void;
  onClear: () => void;
  onClose: () => void;
}

export const SleepTimerModal: React.FC<SleepTimerModalProps> = ({
  timer,
  remainingMs,
  onSetDuration,
  onSetEndOfTrack,
  onClear,
  onClose,
}) => {
  const presets = [5, 10, 15, 30, 45, 60];
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Moon size={18} />
            Sleep Timer
          </div>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {timer.type !== 'off' && (
            <div className="sleep-status-box">
              {timer.type === 'duration'
                ? `Stopping playback in ${formatCountdown(remainingMs)}`
                : 'Will pause when the current track finishes'}
            </div>
          )}

          <div className="timer-grid">
            {presets.map((min) => (
              <button
                key={min}
                type="button"
                className="btn-secondary"
                onClick={() => {
                  onSetDuration(min);
                  onClose();
                }}
              >
                {min} min
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`btn-secondary full ${timer.type === 'end-of-track' ? 'active-border' : ''}`}
            onClick={() => {
              onSetEndOfTrack();
              onClose();
            }}
          >
            Stop at end of current track
          </button>

          {timer.type !== 'off' && (
            <button
              type="button"
              className="btn-ghost danger full"
              onClick={() => {
                onClear();
                onClose();
              }}
            >
              Turn off timer
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface ShortcutsModalProps {
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  const rows = [
    ['Space / K', 'Play or Pause'],
    ['S', 'Stop & Reset to 0:00'],
    ['← / →', 'Seek backward / forward 5s'],
    ['J / L', 'Seek backward / forward 10s'],
    ['↑ / ↓', 'Volume up / down'],
    ['M', 'Mute / Unmute'],
    ['N / P', 'Next / Previous track'],
    ['[ / ]', 'Set A / B loop markers'],
    ['\\', 'Clear A-B loop'],
    ['?', 'Toggle this shortcuts guide'],
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Keyboard size={18} />
            Keyboard Shortcuts
          </div>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="shortcut-list">
            {rows.map(([key, desc]) => (
              <div key={key} className="shortcut-row">
                <kbd>{key}</kbd>
                <span>{desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface AddToPlaylistModalProps {
  track: MediaTrack;
  playlists: Playlist[];
  onAdd: (playlistId: string, track: MediaTrack) => void;
  onCreateAndAdd: (name: string, track: MediaTrack) => void;
  onClose: () => void;
}

export const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({
  track,
  playlists,
  onAdd,
  onCreateAndAdd,
  onClose,
}) => {
  const [name, setName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onCreateAndAdd(trimmed, track);
    setName('');
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <FolderPlus size={18} />
            Save to Playlist
          </div>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="share-track-preview">
            <strong>{track.title}</strong>
            <span>{sourceLabel(track.source)}</span>
          </div>

          <form className="playlist-create-form" onSubmit={handleSubmit}>
            <input
              type="text"
              placeholder="Create new playlist…"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
            <button type="submit" className="btn-primary sm">
              Create
            </button>
          </form>

          {playlists.length > 0 && (
            <div className="modal-actions-stack">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  className="btn-secondary full between"
                  onClick={() => {
                    onAdd(pl.id, track);
                    onClose();
                  }}
                >
                  <span>{pl.name}</span>
                  <span className="muted-count">{pl.tracks.length} tracks</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
