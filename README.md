# Zema — Smart Media Player

<p align="center">
  <img src="public/zema-icon.jpg" alt="Zema Logo" width="110" />
</p>

<p align="center">
  <strong>Live Demo:</strong> <a href="https://zema-chi.vercel.app">https://zema-chi.vercel.app</a>
</p>

A glassmorphic, audio-first web media player and installable PWA built with **React + TypeScript + Vite**. Paste a link, drop a file, or launch audio/video directly from your OS **"Open with"** menu—Zema plays it with a real-time synced-lyrics stage, docked queue, playlists, and an 8-band equalizer, all in the browser with no backend.

> **UI Theme:** **Blossom Glass** — dark obsidian & amber-gold by default, with a warm cream light variant (toggle in the header).

## Features

- **Many sources, one player**
  - YouTube videos and full playlists (`list=PL…`, `list=RD…` Radio Mix) via the YouTube IFrame Player API
  - **Spotify links** (oEmbed metadata + YouTube matching with official embed fallback)
  - Vimeo and SoundCloud embeds
  - Direct `.mp3` / `.mp4` URLs, local files (drag & drop or upload), and offline-ready Studio Demo tracks
- **Installable Offline PWA & OS File Handling** — installable on desktop and mobile with service worker offline caching (`vite-plugin-pwa`) and native **"Open with Zema"** support (`file_handlers` + `launchQueue`) for local audio and video files.
- **Audio-first stage & background playback** — cover art, live visualizer, and lyrics by default. The player stays active so audio and controls keep working even when switching browser tabs. Switch anytime with **Show Video / Audio Only**.
- **Time-synced lyrics** from [LRCLIB](https://lrclib.net): the active line highlights and auto-scrolls, clicking any line seeks to that timestamp, and tracks without timestamps fall back to plain lyrics.
- **Queue & Playlists** — docked side-by-side on desktop (= 1200 px), slide-over drawer on smaller screens. Includes Favorites, custom Playlists, History, and an **Autoplay Similar** switch (off by default) that continues with YouTube Radio Mix when the queue ends.
- **Integrated track actions** inside the stage footer: Favorite, Add to Playlist, Share, and Download (direct file download for local/open media; source link + `.m3u` export for DRM streams).
- **8-band equalizer** with presets (applies to local and same-origin audio; browsers block it on cross-origin streams).
- **Playback tools** — speed (`0.5x–2x`), A-B loop, sleep timer, shuffle/repeat, visualizer toggle, Cinema mode, Picture-in-Picture (direct video), and Media Session OS media keys.

## Spotify support

Spotify does not allow full-track playback outside its own player, so Zema resolves links in three steps:

1. Fetches the title and cover art through Spotify's public oEmbed endpoint.
2. Searches YouTube for the matching song and plays it with the full transport bar, visualizer, and synced lyrics.
3. Automatically falls back to Spotify's official embed player (with a status badge) if no match is found, if YouTube playback fails, or for albums, playlists, and episodes.

Spotify oEmbed returns no artist field, so the YouTube search uses the title. For reliable matching, add a YouTube Data API v3 key (below). Without one, the app tries public Piped/Invidious servers before falling back to the Spotify embed. `spotify.link` short links aren't supported.

## Getting started

Requires **Node.js 18+**.

```bash
git clone https://github.com
cd zema
npm install
npm run dev        # http://localhost:5173
```

Production build:

```bash
npm run build
npm run preview
```

### Optional configuration

Create a `.env` file (see `.env.example`):

```env
VITE_YOUTUBE_API_KEY=your_youtube_data_api_v3_key
```

The key is bundled into client code, so restrict it to your domain in Google Cloud Console.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` / `K` | Play / pause |
| `?` / `?` | Seek back / forward |
| `?` / `?` | Volume up / down |
| `J` / `L` | Jump back / forward |
| `N` / `P` | Next / previous |
| `M` | Mute |
| `S` | Shuffle |
| `[` / `]` / `\` | Set A / set B / clear A-B loop |
| `?` | Show all shortcuts |
| `Esc` | Close dialogs and drawers |

## Project structure

```text
src/
+-- App.tsx                  # app state, queue, playback orchestration, PWA launchQueue
+-- main.tsx
+-- glass.css                # design tokens + glass surfaces
+-- index.css                # responsive layout + components
+-- components/
¦   +-- StageViewport.tsx    # YouTube IFrame API / HTML5 / embed engines
¦   +-- AudioStage.tsx       # cover, visualizer, lyrics stage
¦   +-- LyricsView.tsx       # synced / plain lyrics
¦   +-- TransportBar.tsx
¦   +-- TrackActions.tsx
¦   +-- SidePanel.tsx        # queue, library, history
¦   +-- EqualizerPanel.tsx
¦   +-- Visualizer.tsx
¦   +-- Modals.tsx
+-- hooks/useLyrics.ts
+-- types/media.ts
+-- utils/
    +-- mediaParser.ts       # URL parsing + metadata
    +-- lyricsService.ts     # LRCLIB client + LRC parser
    +-- spotifyService.ts    # Spotify ? YouTube resolver
    +-- youtubeApi.ts        # YT IFrame API loader
    +-- equalizer.ts  storage.ts  format.ts  demoTracks.ts
```

## Tech stack

React 18 · TypeScript · Vite · vite-plugin-pwa · lucide-react · Web Audio API · YouTube IFrame Player API · LRCLIB

## Known limitations

- Vimeo, SoundCloud, and Spotify embeds are controlled by their own players, so the custom transport bar, A-B loop, and EQ don't apply to them.
- Third-party services (LRCLIB, Spotify oEmbed, Piped/Invidious) are called directly from the browser and depend on their availability and CORS policies.
- On mobile (`= 760px`), the View/Smart strip sits directly below the stage card; on desktop, Cinema, A-B loop, and Visualizer controls live in the stage header and transport bar.

## Disclaimer

Zema is a personal player. Respect the terms of service of YouTube, Spotify, Vimeo, and SoundCloud and the rights of content owners. It does not download or re-host copyrighted media.

## License

MIT
