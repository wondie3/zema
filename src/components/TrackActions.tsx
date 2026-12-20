import React from 'react';
import { Download, FolderPlus, Heart, Share2 } from 'lucide-react';

interface TrackActionsProps {
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onAddToPlaylist: () => void;
  onShare: () => void;
  onDownload: () => void;
  className?: string;
}

/** Centered icon + label pill row: Favorite, Add to Playlist, Share, Download. */
export const TrackActions: React.FC<TrackActionsProps> = ({
  isFavorite,
  onToggleFavorite,
  onAddToPlaylist,
  onShare,
  onDownload,
  className = '',
}) => (
  <div className={`track-actions ${className}`} role="group" aria-label="Track actions">
    <button
      type="button"
      className={`track-action ${isFavorite ? 'is-fav' : ''}`}
      onClick={onToggleFavorite}
      aria-pressed={isFavorite}
    >
      <Heart size={15} fill={isFavorite ? 'currentColor' : 'none'} />
      <span>{isFavorite ? 'Favorited' : 'Favorite'}</span>
    </button>
    <button type="button" className="track-action" onClick={onAddToPlaylist}>
      <FolderPlus size={15} />
      <span>
        <span className="lbl-extra">Add to </span>Playlist
      </span>
    </button>
    <button type="button" className="track-action" onClick={onShare}>
      <Share2 size={15} />
      <span>Share</span>
    </button>
    <button type="button" className="track-action primary" onClick={onDownload}>
      <Download size={15} />
      <span>Download</span>
    </button>
  </div>
);
