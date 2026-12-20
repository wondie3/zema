# WaveDeck — Smart Media Player

A modern, responsive web media player built with React, TypeScript, and Vite. Paste or share any YouTube, Vimeo, SoundCloud, or direct audio/video URL — or drop local files directly onto the stage — and control playback from one sleek dark-studio deck.

## Features

- **Paste or Share Anything**
  - **YouTube** (`youtube.com/watch`, `youtu.be`, `music.youtube.com`, Shorts, live links, playlists) via the official YouTube IFrame Player API
  - **Vimeo** & **SoundCloud** responsive embeds
  - **Direct audio/video URLs** (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`, `.mp4`, `.webm`, `.mov`, etc.)
  - **Local media files** (drag & drop onto the stage or use the Upload button)
  - **Offline-ready Studio Demo** tracks synthesized directly in-browser as playable, downloadable WAV audio
  - **PWA Share Target** (`manifest.webmanifest`) + deep-link query params (`?v=`, `?src=`, `?url=`, `?text=`, `?title=`, `?t=`)
- **Smart Transport & Player Controls**
  - Play, Pause, **Stop** (reset to 0:00), Previous, Next, Rewind/Forward 10s, Seek bar with buffered preview
  - Volume slider, Mute, Playback speed (`0.5x` – `2x`), Shuffle, Repeat (`off` / `all` / `one`)
  - **A-B Loop** markers (`[` / `]` / `\`) highlighted directly on the scrubber
  - **Sleep Timer** (5 / 10 / 15 / 30 / 45 / 60 min or end of track with live countdown)
  - **View Modes**: Stage, Audio Focus (with reactive equalizer visualizer), Cinema mode, and Picture-in-Picture (for HTML5 video)
  - **Media Session API** support for OS media keys and lock-screen controls
  - **Keyboard Shortcuts** (`?` to open the cheat sheet)
- **Queue, Library & Sharing**
  - Up Next queue with reorder, remove, clear, and one-click play
  - Favorites, custom Playlists, M3U export, and JSON library backup/restore
  - Playback History with relative timestamps
  - **Share Modal** with optional current timestamp (`&t=`) and native Web Share API support
  - **Download**: Direct one-click downloads for direct URLs, local files, and Studio Demo WAVs. For embedded streams (YouTube / Vimeo / SoundCloud), WaveDeck displays a transparent modal with direct source links and `.m3u` bookmark export.

## Getting Started

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Note on YouTube Downloads

Embedded YouTube, Vimeo, and SoundCloud streams are played directly from their official providers. In-browser ripping/downloading of those streams is intentionally omitted to respect platform Terms of Service and CORS protections. Direct media URLs, local files, and Studio Demo tracks support full one-click downloading.
