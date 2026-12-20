import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import type { LyricsResult } from '../utils/lyricsService';

interface LyricsViewProps {
  result: LyricsResult | null;
  loading: boolean;
  currentTime: number;
  onSeek: (seconds: number) => void;
}

function findActiveIndex(times: number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export const LyricsView: React.FC<LyricsViewProps> = ({ result, loading, currentTime, onSeek }) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const userScrollUntil = useRef(0);
  const programmaticUntil = useRef(0);

  const lines = result?.status === 'synced' ? result.lines : [];
  const times = useMemo(() => lines.map((l) => l.time), [lines]);
  const active = lines.length > 0 ? findActiveIndex(times, currentTime + 0.2) : -1;

  // Auto-scroll the active line to the middle, unless the user is browsing manually
  useEffect(() => {
    if (active < 0) return;
    if (Date.now() < userScrollUntil.current) return;
    const scroller = scrollerRef.current;
    const el = lineRefs.current[active];
    if (!scroller || !el) return;
    const target = el.offsetTop - scroller.clientHeight / 2 + el.offsetHeight / 2;
    programmaticUntil.current = Date.now() + 700;
    scroller.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
  }, [active]);

  // Reset scroll position when lyrics change
  const [resetKey, setResetKey] = useState(0);
  useEffect(() => {
    setResetKey((k) => k + 1);
    lineRefs.current = [];
    userScrollUntil.current = 0;
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [result]);

  const markUserScroll = () => {
    if (Date.now() < programmaticUntil.current) return;
    userScrollUntil.current = Date.now() + 4000;
  };

  let body: React.ReactNode;
  if (loading && !result) {
    body = (
      <div className="lyrics-empty">
        <div className="spinner" />
        <span>Finding lyrics…</span>
      </div>
    );
  } else if (!result || result.status === 'none') {
    body = (
      <div className="lyrics-empty">
        <Mic size={22} />
        <span>No lyrics found for this track</span>
      </div>
    );
  } else if (result.status === 'instrumental') {
    body = (
      <div className="lyrics-empty">
        <Mic size={22} />
        <span>Instrumental</span>
      </div>
    );
  } else if (result.status === 'synced') {
    body = (
      <div className="lyrics-lines" key={resetKey}>
        <div className="lyrics-pad" />
        {lines.map((l, i) => {
          const dist = active < 0 ? 3 : Math.abs(i - active);
          return (
            <button
              key={i}
              ref={(el) => {
                lineRefs.current[i] = el;
              }}
              type="button"
              className={`lyric-line ${i === active ? 'active' : i < active ? 'past' : ''} ${l.text ? '' : 'gap'}`}
              data-dist={Math.min(dist, 4)}
              onClick={() => {
                userScrollUntil.current = 0;
                onSeek(l.time);
              }}
              title="Jump to this line"
            >
              {l.text || '♪'}
            </button>
          );
        })}
        <div className="lyrics-pad" />
      </div>
    );
  } else {
    body = (
      <div className="lyrics-plain" key={resetKey}>
        {result.plain.split(/\r?\n/).map((line, i) => (
          <p key={i}>{line || '\u00A0'}</p>
        ))}
      </div>
    );
  }

  return (
    <div className="lyrics-panel glass-lyrics">
      <div className="lyrics-head">
        <span className="lyrics-title">
          <Mic size={13} />
          Lyrics
        </span>
        {result && (result.status === 'synced' || result.status === 'plain') && (
          <span className="lyrics-tag">{result.status === 'synced' ? 'Synced' : 'Static'}</span>
        )}
      </div>
      <div
        className="lyrics-scroller"
        ref={scrollerRef}
        onWheel={markUserScroll}
        onTouchMove={markUserScroll}
        onPointerDown={markUserScroll}
      >
        {body}
      </div>
    </div>
  );
};
