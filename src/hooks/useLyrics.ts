import { useEffect, useState } from 'react';
import { fetchLyrics, type LyricsResult } from '../utils/lyricsService';

export interface UseLyricsState {
  loading: boolean;
  result: LyricsResult | null;
}

/** Fetch lyrics for the current track; re-runs when the track (or a late-arriving duration) changes. */
export function useLyrics(
  trackKey: string | undefined,
  title: string | undefined,
  artist: string | undefined,
  duration: number,
  enabled: boolean
): UseLyricsState {
  const [state, setState] = useState<UseLyricsState>({ loading: false, result: null });
  // Round duration to avoid refetching on tiny changes; only the first real value matters
  const durKey = duration > 0 ? Math.round(duration) : 0;

  useEffect(() => {
    if (!enabled || !trackKey || !title) {
      setState({ loading: false, result: null });
      return;
    }
    const ctrl = new AbortController();
    setState((s) => ({ loading: true, result: s.result }));
    // Small debounce so metadata enrichment (title/artist) settles before we query
    const t = window.setTimeout(() => {
      fetchLyrics({ title, artist, duration: durKey || undefined }, ctrl.signal).then((result) => {
        if (!ctrl.signal.aborted) setState({ loading: false, result });
      });
    }, 350);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [trackKey, title, artist, durKey, enabled]);

  return state;
}
