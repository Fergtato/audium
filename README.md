# Audium

A music player for Navidrome that looks and works like Cortex's Music app. It is a web app: add it to an iPhone's Home Screen and it opens full screen, with lock screen controls.

It has no server or database of its own. One nginx container serves the page and passes `/rest` and `/auth` through to Navidrome, so accounts, likes, playlists, ratings and play counts all live in Navidrome.

## Put it on TrueNAS

1. Copy `.env.example` to `.env` and fill in your Navidrome address, the NAS's SSH login and the folder to use. `.env` is never committed.
2. Run:

   ```bash
   tools/deploy.sh
   ```

   It builds the app, copies it over and creates the `audium` custom app from `compose.yaml`, on port 30268. Run it again to update. If the folder doesn't exist yet, it prints the one command that makes it.

`Dockerfile` builds the same thing as one image, if you would rather run it that way (`NAVIDROME_URL` is the only setting).

## On the iPhone

Open the address in Safari, then Share, Add to Home Screen.

- **https**: over plain http everything works, but the app needs to reach the NAS to open, even to play downloads. Over https a service worker is allowed, so the app also opens with no connection.
- **Not possible in an iPhone web app**: crossfade, volume levelling, the equaliser and a volume slider. iOS ignores volume set by a page and pauses audio processing in the background. These work on a computer and are hidden on the iPhone.
- iOS can clear a web app's storage if the phone runs low on space, downloads included.

## Work on it

```bash
npm install
npm run dev   # reads NAVIDROME_URL from .env
```

- `src/player/engine.ts`: queue, playback, lock screen. One `<audio>` element, and the next song's address is ready before the current one ends, because iOS won't wait for a request while the phone is locked.
- `src/lib/`: Navidrome client, library index, downloads, settings.
- `src/views/`: pages. `src/ui.tsx`: rows, cards, covers. `src/menu.tsx`: song menus.
- `vendor/ui`: a copy of Cortex's `@cortex/ui`, with player icons added to `Icon.tsx`. `src/music.css` is Cortex's too. To take in later Cortex changes, copy them again and keep the icons.
- `tools/test/e2e.mjs`: drives the whole app in Chromium or WebKit. It likes songs and makes playlists, so point it only at a throwaway Navidrome.
