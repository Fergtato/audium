# Audium

A music player for Navidrome, made for iPhone first, that can also request new music through Lidarr. Self-hosted in one container (nginx plus a small Node server).

## Design

The look and behaviour come from [Hexium](https://github.com/Fergtato/hexium), shared with the other apps so they all match.

- **Read `node_modules/hexium/GUIDE.md` before building or changing any page.** It always matches the installed version.
- Use Hexium's components and tokens. Don't type colours, fonts or corner radii into this app, don't copy Hexium's code here, and don't restyle its `cx-` classes.
- **Something another app could use, or a change to the shared look, belongs in Hexium**, not here. Make it there, release it, then update this app.
- To update ("update Hexium" or "update the design system"): run `npm run hexium update`, work through every "In each app" list it prints, compare the app with the guide, then check it at 1280px and 393px wide.
- `vendor/hexium-*.tgz` is the installed copy. Commit it. Never edit it.

### Where this app differs on purpose

- The phone's bar carries a mini player on top (`au-dock`).
- Player controls and the now-playing screen are Audium's own (`au-`, in `src/audium.css`).

## Rules

- iPhones don't let web apps change volume, and stop processed sound when the screen locks. Hide volume, crossfade and equaliser there (`volumeWorks`).
- Titles match exactly, never by a shared beginning (`shared/music.ts`): a wrong match downloads the wrong record.
- Lidarr's key stays on the server and is never sent back to the browser.
- Never point `tools/test` at a real account: it likes, rates and makes playlists.

## Commands

- `npm run dev`: run it locally (`NAVIDROME_URL` in `.env`)
- `npm run build`: check types and build
- `node tools/test/match.mjs`: title matching; `tools/test/e2e.mjs`: the whole app, against a throwaway Navidrome
- `npm run hexium check`: is there a newer design?
