# Audium

A music player for Navidrome that looks and works like Cortex's Music app. It is a web app: add it to an iPhone's Home Screen and it opens full screen, with lock screen controls.

nginx serves the page and passes `/rest` and `/auth` through to Navidrome, so accounts, likes, playlists, ratings and play counts all live there. A small server beside it (`/api`) handles requests for new music.

## Get new music with Lidarr

A Navidrome admin connects Lidarr in Settings with its address and API key. Then **Get music**, search and artist pages show music you don't have: listen to 30 seconds, request one album with a tap, or add an artist and choose what to download. **Requests** shows what is downloading and what Lidarr is still looking for.

- The API key is kept in `data/audium.json` on the server, readable only by it, and is never sent to a browser.
- Every request is checked with Navidrome. Only admins can request music unless "Let everyone request music" is on. Only admins can change the connection or remove artists.
- Search, charts, pictures and previews come from Deezer; MusicBrainz matches them to Lidarr. Audium never deletes music files.
- Lidarr's folder should be the one Navidrome reads. New music shows after Navidrome's next scan.

## Put it on TrueNAS

1. Copy `.env.example` to `.env` and fill in your Navidrome address, the NAS's SSH login and the folder to use. `.env` is never committed.
2. Run:

   ```bash
   tools/deploy.sh
   ```

   It builds the app, copies it over and creates the `audium` custom app from `compose.yaml`, on port 30268. Run it again to update. If the folder doesn't exist yet, it prints the one command that makes it.

`Dockerfile` builds the same thing as one image, if you would rather run it that way (`NAVIDROME_URL` is the only setting; keep `/data` on a volume).

## On the iPhone

Open the address in Safari, then Share, Add to Home Screen.

- **https**: over plain http everything works, but the app needs to reach the NAS to open, even to play downloads. Over https a service worker is allowed, so the app also opens with no connection.
- **Not possible in an iPhone web app**: crossfade, volume levelling, the equaliser and a volume slider. iOS ignores volume set by a page and pauses audio processing in the background. These work on a computer and are hidden on the iPhone.
- iOS can clear a web app's storage if the phone runs low on space, downloads included.

## Work on it

```bash
npm install
npm run dev          # reads NAVIDROME_URL from .env
npm run dev:server   # requests for new music, in another terminal
```

- `src/player/engine.ts`: queue, playback, lock screen. One `<audio>` element, and the next song's address is ready before the current one ends, because iOS won't wait for a request while the phone is locked.
- `src/lib/`: Navidrome client, library index, downloads, settings.
- `server/`: the request server: Lidarr, Deezer and MusicBrainz clients from Cortex. `shared/music.ts` holds the types and the title matching.
- `src/views/`: pages. `src/ui.tsx`: rows, cards, covers. `src/menu.tsx`: song menus.
- `vendor/ui`: a copy of Cortex's `@cortex/ui`, with player icons added to `Icon.tsx`. `src/music.css` is Cortex's too. To take in later Cortex changes, copy them again and keep the icons.
- `tools/test/match.mjs`: title matching. `get.mjs` with `fake-lidarr.mjs`: requesting music. Never test against a real Lidarr: it would start real downloads.
- `tools/test/e2e.mjs`: drives the whole app in Chromium or WebKit. It likes songs and makes playlists, so point it only at a throwaway Navidrome.
