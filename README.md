<p align="center">
  <img src="docs/images/hero.svg" width="100%" alt="Audium: a music player for the library you own. The logo's four towers drawn in 3D, faced with album sleeves, and a mint block with a plus in front.">
</p>

<p align="center">
  <a href="#what-you-get">What you get</a> &nbsp;&nbsp;
  <a href="#get-new-music">Get new music</a> &nbsp;&nbsp;
  <a href="#37-themes">Themes</a> &nbsp;&nbsp;
  <a href="#install">Install</a> &nbsp;&nbsp;
  <a href="#on-the-iphone">On the iPhone</a> &nbsp;&nbsp;
  <a href="#work-on-it">Work on it</a>
</p>

Audium is a web app for [Navidrome](https://www.navidrome.org) that behaves like the streaming apps you're used to: daily mixes, lyrics, a queue you can rearrange, downloads for the train. Add it to your Home Screen and it opens full screen with lock screen controls. Connect Lidarr and you can also ask for music you don't have yet.

<p align="center">
  <img src="docs/images/phones.webp" width="100%" alt="Four iPhones showing Audium: the home page, the player, synced lyrics and listening stats.">
</p>

## What you get

<table>
  <tr><td width="24%"><strong>Mixes made for you</strong></td><td>On repeat, a mix for each genre you play, new arrivals, never played, old favourites and decades. Made fresh every day from your own listening.</td></tr>
  <tr><td width="24%"><strong>A proper player</strong></td><td>Synced lyrics, shuffle, repeat, sleep timer, playback speed and a queue you drag into order. When your music ends, similar songs carry on.</td></tr>
  <tr><td width="24%"><strong>Playlists</strong></td><td>Make, edit and reorder them, with suggested songs at the bottom.</td></tr>
  <tr><td width="24%"><strong>Downloads</strong></td><td>Keep songs, albums and playlists on your device, at the quality you choose.</td></tr>
  <tr><td width="24%"><strong>Your listening</strong></td><td>Time listened, top songs, artists, albums and genres.</td></tr>
  <tr><td width="24%"><strong>Move between devices</strong></td><td>Stop on the computer, then carry on from the same song on your phone.</td></tr>
  <tr><td width="24%"><strong>Internet radio</strong></td><td>Your Navidrome stations, plus a radio of similar songs from any song or artist.</td></tr>
  <tr><td width="24%"><strong>Made for touch</strong></td><td>Hold a song for its menu, swipe it to queue it, swipe the artwork to skip, drag the player down to close it.</td></tr>
</table>

Accounts, likes, ratings, playlists and play counts all stay in Navidrome, so your other apps see them too.

### On a computer

The same app, with a sidebar, lyrics and queue beside the page, crossfade, volume levelling, an equaliser and keyboard shortcuts.

<p align="center">
  <img src="docs/images/desktop.webp" width="100%" alt="Audium's home page on a computer, with an album open on an iPhone in front of it.">
</p>

<details>
<summary><strong>Keyboard shortcuts</strong></summary>
<br>

| Key | Does | Key | Does |
| :-- | :-- | :-- | :-- |
| <kbd>Space</kbd> or <kbd>K</kbd> | Play or pause | <kbd>S</kbd> | Shuffle |
| <kbd>N</kbd> | Next song | <kbd>R</kbd> | Repeat |
| <kbd>P</kbd> | Previous song | <kbd>L</kbd> | Lyrics |
| <kbd>←</kbd> <kbd>→</kbd> | Back or forward 5 seconds | <kbd>Q</kbd> | Queue |
| <kbd>+</kbd> <kbd>-</kbd> | Volume | <kbd>/</kbd> | Search |
| <kbd>M</kbd> | Mute | | |

</details>

## Get new music

<img src="docs/images/request.webp" width="33%" align="right" alt="Requesting an album on an iPhone, then watching it download.">

Connect [Lidarr](https://lidarr.audio) and Audium shows what's missing from your library.

**Find it.** Browse new releases, popular albums and artists like the ones you play. Search and artist pages show albums you don't have next to the ones you do.

**Hear it.** Play 30 seconds of any song first.

**Ask for it.** Request one album with a tap, or add an artist and choose: everything, only new releases, or the albums you tick.

**Watch it arrive.** Requests shows what's downloading and what Lidarr is still looking for. It joins your library after Navidrome's next scan.

#### Connect it

1. Sign in as a Navidrome admin and open **Settings**, then **Lidarr: get new music**.
2. Enter Lidarr's address and its API key, found in Lidarr under Settings, General, Security.
3. Pick the folder Navidrome reads.

Only admins can request music, unless you turn on **Let everyone request music**.

<br clear="right">

> [!NOTE]
> The API key stays on your server and is never sent to a browser. Audium never deletes music files. Catalogue, pictures and previews come from Deezer, and MusicBrainz matches them to Lidarr.

## 37 themes

Dracula, Nord, Gruvbox, Rosé Pine, Catppuccin, a green phosphor terminal, a blueprint and more. Light and dark versions can follow your system, and you can change the accent colour.

<p align="center">
  <img src="docs/images/themes.webp" width="100%" alt="One Audium screen cut into eight diagonal strips, each in a different theme.">
</p>

## Install

You need a running Navidrome. Lidarr is optional.

### Docker

```yaml
# compose.yaml
services:
  audium:
    build: https://github.com/Fergtato/audium.git
    restart: unless-stopped
    ports:
      - "30268:8080"
    environment:
      NAVIDROME_URL: http://192.168.1.10:4533 # your Navidrome
    volumes:
      - audium:/data # Lidarr's address and key
volumes:
  audium:
```

```bash
docker compose up -d
```

Open `http://<your server>:30268` and sign in with your Navidrome account.

### TrueNAS

From a computer with Node, Python and SSH access to the NAS:

```bash
git clone https://github.com/Fergtato/audium.git && cd audium
cp .env.example .env   # fill in your Navidrome address, SSH login and folder
tools/deploy.sh
```

It builds the app, copies it over and creates an `audium` custom app on port 30268. Run it again to update. If the folder doesn't exist yet, it prints the one command that makes it.

### How it fits together

<p align="center">
  <img src="docs/images/how.webp" width="100%" alt="Your devices talk to Audium. Audium passes listening to Navidrome, looks music up on Deezer and MusicBrainz, and sends requests to Lidarr. Lidarr downloads into the folder Navidrome reads.">
</p>

## On the iPhone

Open the address in Safari, tap Share, then **Add to Home Screen**.

- **Use https if you can.** Over plain http everything works, but the app has to reach your server to open, even to play downloads. Over https it also opens with no connection.
- **Not possible in an iPhone web app:** crossfade, volume levelling, the equaliser and a volume slider. iOS ignores volume set by a page and pauses audio processing in the background, so these only show on a computer.
- **Downloads can be cleared by iOS** if the phone runs low on space.

## Work on it

```bash
npm install
npm run dev          # reads NAVIDROME_URL from .env
npm run dev:server   # requests for new music, in another terminal
```

<details>
<summary><strong>Where things are</strong></summary>
<br>

| Path | What's there |
| :-- | :-- |
| `src/player/engine.ts` | Queue, playback and lock screen. One `<audio>` element, with the next song's address ready before the current one ends, because iOS won't wait for a request while the phone is locked. |
| `src/lib/` | Navidrome client, library index, downloads, settings |
| `src/views/` | Pages. Rows, cards and covers are in `src/ui.tsx`, song menus in `src/menu.tsx`. |
| `server/` | The request server: Lidarr, Deezer and MusicBrainz clients |
| `shared/music.ts` | Types, and the title matching that decides which album Lidarr gets |
| `vendor/ui`, `src/music.css` | Copied from Cortex, whose Music app Audium takes its look from. To take in later changes, copy them again and keep the player icons in `Icon.tsx`. |

</details>

<details>
<summary><strong>Tests</strong></summary>
<br>

- `node tools/test/match.mjs` checks the title matching.
- `tools/test/e2e.mjs` drives the whole app in Chromium or WebKit. It likes songs and makes playlists, so point it only at a throwaway Navidrome.
- `tools/test/get.mjs` checks requesting music, with `fake-lidarr.mjs` standing in for Lidarr. Never test against a real Lidarr: it would start real downloads.

</details>

<details>
<summary><strong>The pictures on this page</strong></summary>
<br>

They show the real app playing a made-up library. The artists, albums and sleeves are invented and drawn by `tools/readme/demo.mjs`. After changing how the app looks, `tools/readme/make.sh` takes them all again.

</details>

## Licence

Audium is open source under the [MIT License](LICENSE). Use it, change it and share it; just keep the copyright notice.
