import React, { useEffect, useRef } from 'react';

interface VisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  accentHue?: number;
  compact?: boolean;
}

export const Visualizer: React.FC<VisualizerProps> = ({
  analyser,
  isPlaying,
  accentHue = 258,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const barCount = compact ? 36 : 56;
    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const smoothed = new Float32Array(barCount);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const startTime = performance.now();

    const draw = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      if (analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
      }

      const gap = compact ? 3 : 4;
      const totalGap = gap * (barCount - 1);
      const barWidth = Math.max(2, (w - totalGap) / barCount);
      const elapsed = (now - startTime) * 0.001;

      const grad = ctx.createLinearGradient(0, h, 0, 0);
      const shift = (accentHue % 24) - 12;
      grad.addColorStop(0, `hsla(${43 + shift / 2}, 68%, 52%, 0.95)`);
      grad.addColorStop(0.55, `hsla(${12 + shift}, 70%, 62%, 0.92)`);
      grad.addColorStop(1, `hsla(${334 + shift / 2}, 66%, 62%, 0.95)`);
      ctx.fillStyle = grad;

      for (let i = 0; i < barCount; i++) {
        let target = 0.06;
        if (isPlaying) {
          if (analyser && freqData) {
            const idx = Math.floor((i / barCount) * (freqData.length * 0.72));
            const nextIdx = Math.max(idx + 1, Math.floor(((i + 1) / barCount) * (freqData.length * 0.72)));
            let sum = 0;
            for (let j = idx; j < nextIdx && j < freqData.length; j++) sum += freqData[j];
            const avg = sum / Math.max(1, nextIdx - idx);
            target = Math.max(0.08, Math.min(0.96, avg / 255));
          } else {
            // Smooth ambient reactive curve when analysing cross-origin/embedded streams
            const center = 1 - Math.abs((i - barCount / 2) / (barCount / 2));
            const waveA = Math.sin(elapsed * 3.4 + i * 0.34) * 0.25 + 0.35;
            const waveB = Math.cos(elapsed * 5.1 - i * 0.22) * 0.16 + 0.22;
            const pulse = Math.sin(elapsed * 2.2) * 0.12 + 0.88;
            target = Math.max(0.1, Math.min(0.92, (waveA + waveB) * (0.45 + center * 0.55) * pulse));
          }
        } else {
          target = 0.06 + Math.sin(elapsed * 1.4 + i * 0.25) * 0.025;
        }

        const ease = target > smoothed[i] ? 0.28 : 0.12;
        smoothed[i] += (target - smoothed[i]) * ease;

        const barH = Math.max(4, smoothed[i] * (h * 0.86));
        const x = i * (barWidth + gap);
        const y = h - barH;
        const r = Math.min(barWidth / 2, 4);

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, [r, r, 1, 1]);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [analyser, isPlaying, accentHue, compact]);

  return <canvas ref={canvasRef} className={compact ? 'viz-canvas compact' : 'viz-canvas'} aria-hidden="true" />;
};
