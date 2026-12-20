import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Download,
  FolderPlus,
  Heart,
  ListMusic,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MediaTrack, Playlist, RightPanelTab } from '../types/media';
import { formatRelativeTime } from '../utils/format';
import { sourceLabel } from '../utils/mediaParser';

interface SidePanelProps {
  activeTab: RightPanelTab;
  onTabChange: (tab: RightPanelTab) => void;
  queue: MediaTrack[];
  currentTrackId: string | null;
  favorites: MediaTrack[];
  playlists: Playlist[];
  history: MediaTrack[];
  onPlayTrack: (track: MediaTrack, addToQueueIfMissing?: boolean) => void;
  onMoveQueueItem: (index: number, direction: -1 | 1) => void;
  onRemoveQueueItem: (index: number) => void;
  onClearQueue: () => void;
  onRemoveFavorite: (trackId: string) => void;
  onPlayAll: (tracks: MediaTrack[], label: string) => void;
  onCreatePlaylist: (name: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onRemoveFromPlaylist: (playlistId: string, trackId: string) => void;
  onExportPlaylistM3U: (playlist: Playlist) => void;
  onExportAllJson: () => void;
  onImportJson: (file: File) => void;
  onClearHistory: () => void;
  onOpenAddToPlaylist: (track: MediaTrack) => void;
  onClose: () => void;
  autoplaySimilar: boolean;
  onToggleAutoplaySimilar: (on: boolean) => void;
}

export const SidePanel: React.FC<SidePanelProps> = ({
  activeTab,
  onTabChange,
  queue,
  currentTrackId,
  favorites,
  playlists,
  history,
  onPlayTrack,
  onMoveQueueItem,
  onRemoveQueueItem,
  onClearQueue,
  onRemoveFavorite,
  onPlayAll,
  onCreatePlaylist,
  onDeletePlaylist,
  onRemoveFromPlaylist,
  onExportPlaylistM3U,
  onExportAllJson,
  onImportJson,
  onClearHistory,
  onOpenAddToPlaylist,
  onClose,
  autoplaySimilar,
  onToggleAutoplaySimilar,
}) => {
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed);
    setNewPlaylistName('');
  };

  return (
    <aside className="side-panel" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
      <header className="drawer-header">
        <div className="drawer-heading">
          <h2 id="drawer-title">Queue &amp; Playlists</h2>
          <span>
            {queue.length} {queue.length === 1 ? 'track' : 'tracks'} • {playlists.length}{' '}
            {playlists.length === 1 ? 'playlist' : 'playlists'}
          </span>
        </div>
        <button type="button" className="icon-btn sm bordered" onClick={onClose} aria-label="Close drawer">
          <X size={16} />
        </button>
      </header>

      <div className="panel-tabs" role="tablist">
        <button
          type="button"
          className={`panel-tab ${activeTab === 'queue' ? 'active' : ''}`}
          onClick={() => onTabChange('queue')}
        >
          <ListMusic size={15} />
          Queue
          <span className="tab-count">{queue.length}</span>
        </button>
        <button
          type="button"
          className={`panel-tab ${activeTab === 'library' ? 'active' : ''}`}
          onClick={() => onTabChange('library')}
        >
          <Heart size={15} />
          Library
          <span className="tab-count">{favorites.length + playlists.length}</span>
        </button>
        <button
          type="button"
          className={`panel-tab ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => onTabChange('history')}
        >
          <Clock size={15} />
          History
        </button>
      </div>

      <div className="panel-body">
        {/* QUEUE TAB */}
        {activeTab === 'queue' && (
          <div className="panel-section">
            <div className="queue-autoplay">
              <label className="switch-row" htmlFor="autoplay-similar">
                <input
                  id="autoplay-similar"
                  type="checkbox"
                  role="switch"
                  checked={autoplaySimilar}
                  onChange={(e) => onToggleAutoplaySimilar(e.target.checked)}
                />
                <span className="switch" aria-hidden="true" />
                <span>
                  Autoplay Similar
                  <small>{autoplaySimilar ? 'Radio Mix plays when the queue ends' : 'Playback stops when the queue ends'}</small>
                </span>
              </label>
            </div>
            <div className="section-header">
              <span>Up Next</span>
              {queue.length > 0 && (
                <button type="button" className="text-btn danger" onClick={onClearQueue}>
                  <Trash2 size={13} />
                  Clear
                </button>
              )}
            </div>

            {queue.length === 0 ? (
              <div className="panel-empty">
                <ListMusic size={28} />
                <p>Your queue is empty.</p>
                <span>Paste a link above or drop local files to build a session.</span>
              </div>
            ) : (
              <ul className="track-list">
                {queue.map((item, idx) => {
                  const isCurrent = item.id === currentTrackId;
                  return (
                    <li key={`${item.id}_${idx}`} className={`track-row ${isCurrent ? 'current' : ''}`}>
                      <button
                        type="button"
                        className="track-row-main"
                        onClick={() => onPlayTrack(item)}
                      >
                        <div className="track-thumb-sm">
                          {item.thumbnail ? (
                            <img src={item.thumbnail} alt="" />
                          ) : (
                            <div
                              className="mini-thumb-fallback"
                              style={{ '--accent-hue': String(item.accentHue ?? 258) } as React.CSSProperties}
                            >
                              {isCurrent ? <Play size={12} fill="currentColor" /> : item.title.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                        </div>
                        <div className="track-row-text">
                          <div className="track-row-title">{item.title}</div>
                          <div className="track-row-meta">
                            <span>{sourceLabel(item.source)}</span>
                            {item.artist && <span>• {item.artist}</span>}
                          </div>
                        </div>
                      </button>
                      <div className="track-row-actions">
                        <button
                          type="button"
                          className="row-icon-btn"
                          disabled={idx === 0}
                          onClick={() => onMoveQueueItem(idx, -1)}
                          title="Move up"
                          aria-label="Move up"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="row-icon-btn"
                          disabled={idx === queue.length - 1}
                          onClick={() => onMoveQueueItem(idx, 1)}
                          title="Move down"
                          aria-label="Move down"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          className="row-icon-btn"
                          onClick={() => onOpenAddToPlaylist(item)}
                          title="Save to playlist"
                          aria-label="Save to playlist"
                        >
                          <Plus size={13} />
                        </button>
                        <button
                          type="button"
                          className="row-icon-btn danger"
                          onClick={() => onRemoveQueueItem(idx)}
                          title="Remove"
                          aria-label="Remove from queue"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* LIBRARY TAB */}
        {activeTab === 'library' && (
          <div className="panel-section">
            <div className="library-tools">
              <button type="button" className="chip-btn" onClick={onExportAllJson}>
                <Download size={13} />
                Export JSON
              </button>
              <button type="button" className="chip-btn" onClick={() => importRef.current?.click()}>
                <Upload size={13} />
                Import JSON
              </button>
              <input
                ref={importRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportJson(file);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="section-header">
              <span>Favorites ({favorites.length})</span>
              {favorites.length > 0 && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => onPlayAll(favorites, 'Favorites')}
                >
                  <Play size={12} fill="currentColor" />
                  Play all
                </button>
              )}
            </div>

            {favorites.length === 0 ? (
              <div className="panel-hint">Tap the heart on any track to save it here.</div>
            ) : (
              <ul className="track-list compact">
                {favorites.map((item) => (
                  <li key={item.id} className="track-row">
                    <button
                      type="button"
                      className="track-row-main"
                      onClick={() => onPlayTrack(item, true)}
                    >
                      <div className="track-row-text">
                        <div className="track-row-title">{item.title}</div>
                        <div className="track-row-meta">{sourceLabel(item.source)}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="row-icon-btn danger"
                      onClick={() => onRemoveFavorite(item.id)}
                      title="Remove favorite"
                    >
                      <X size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="section-header spaced">
              <span>Playlists ({playlists.length})</span>
            </div>

            <form className="playlist-create-form" onSubmit={handleCreate}>
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="New playlist name…"
              />
              <button type="submit" className="btn-inline" title="Create playlist">
                <FolderPlus size={15} />
              </button>
            </form>

            {playlists.length === 0 ? (
              <div className="panel-hint">Create custom playlists to organize your streams.</div>
            ) : (
              <div className="playlist-cards">
                {playlists.map((pl) => {
                  const isOpen = expandedPlaylistId === pl.id;
                  return (
                    <div key={pl.id} className="playlist-card">
                      <div className="playlist-card-head">
                        <button
                          type="button"
                          className="playlist-card-title"
                          onClick={() => setExpandedPlaylistId(isOpen ? null : pl.id)}
                        >
                          <strong>{pl.name}</strong>
                          <span>{pl.tracks.length} tracks</span>
                        </button>
                        <div className="playlist-card-actions">
                          {pl.tracks.length > 0 && (
                            <button
                              type="button"
                              className="row-icon-btn"
                              onClick={() => onPlayAll(pl.tracks, pl.name)}
                              title="Play playlist"
                            >
                              <Play size={13} fill="currentColor" />
                            </button>
                          )}
                          <button
                            type="button"
                            className="row-icon-btn"
                            onClick={() => onExportPlaylistM3U(pl)}
                            title="Export M3U playlist"
                          >
                            <Download size={13} />
                          </button>
                          <button
                            type="button"
                            className="row-icon-btn danger"
                            onClick={() => onDeletePlaylist(pl.id)}
                            title="Delete playlist"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      {isOpen && (
                        <div className="playlist-card-body">
                          {pl.tracks.length === 0 ? (
                            <div className="panel-hint">No tracks yet — click + on any queued item.</div>
                          ) : (
                            <ul className="track-list compact">
                              {pl.tracks.map((t) => (
                                <li key={t.id} className="track-row">
                                  <button
                                    type="button"
                                    className="track-row-main"
                                    onClick={() => onPlayTrack(t, true)}
                                  >
                                    <div className="track-row-text">
                                      <div className="track-row-title">{t.title}</div>
                                      <div className="track-row-meta">{sourceLabel(t.source)}</div>
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    className="row-icon-btn danger"
                                    onClick={() => onRemoveFromPlaylist(pl.id, t.id)}
                                    title="Remove from playlist"
                                  >
                                    <X size={13} />
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* HISTORY TAB */}
        {activeTab === 'history' && (
          <div className="panel-section">
            <div className="section-header">
              <span>Recently Played</span>
              {history.length > 0 && (
                <button type="button" className="text-btn danger" onClick={onClearHistory}>
                  <Trash2 size={13} />
                  Clear
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="panel-empty">
                <Clock size={28} />
                <p>No playback history yet.</p>
                <span>Played tracks appear here for quick replay.</span>
              </div>
            ) : (
              <ul className="track-list">
                {history.map((item, idx) => (
                  <li key={`${item.id}_h_${idx}`} className="track-row">
                    <button
                      type="button"
                      className="track-row-main"
                      onClick={() => onPlayTrack(item, true)}
                    >
                      <div className="track-row-text">
                        <div className="track-row-title">{item.title}</div>
                        <div className="track-row-meta">
                          <span>{sourceLabel(item.source)}</span>
                          {item.lastPlayedAt && <span>• {formatRelativeTime(item.lastPlayedAt)}</span>}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="row-icon-btn"
                      onClick={() => onOpenAddToPlaylist(item)}
                      title="Save to playlist"
                    >
                      <Plus size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
