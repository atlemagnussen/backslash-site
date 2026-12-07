# Backslash-site

Source for my blog.

## Layout

```
content/          # site-agnostic markdown — the actual blog
  posts/<topic>/  # published posts (frontmatter: title, date, description, tag...)
  drafts/         # unpublished, not built
  pages/          # standalone pages (privacy policy)
astro/            # site generator, reads ../content
three/            # 3D showcase of the posts (three.js + Vite), reads ../content
design/           # DESIGN.md (decisions) and the early prototype
```

Content is kept out of the generator's folder, so the generator can be swapped without touching the markdown.

## Writing

Show a command with its expected output as a `console` block. Lines starting with `$ ` are commands; the rest is output. `[copy]` copies only the commands.

````md
```console title="slash@server: ~"
$ grep "Failed pass" /var/log/auth.log
Nov 16 03:12:44 server sshd[18422]: Failed password for root from 203.0.113.42 port 50122 ssh2
```
````

For interactive tools, add the tool's prompt. Those lines then count as commands too:

````md
```console prompt="(parted)"
(parted) print
```
````

Use documentation IP ranges in example output (`192.0.2.x`, `198.51.100.x`, `203.0.113.x`), never real addresses.

## Astro

```sh
cd astro
npm install
npm start        # dev server
npm run build    # -> dist
```

After a change to the markdown config (`astro.config.mjs`), restart with `npm start -- --force`. Astro caches rendered markdown and does not see config changes.

## Three

A 3D showcase of the posts: every post is a terminal card on a timeline helix, newest at the top. A Vite plugin (`three/posts-plugin.js`) reads `../content/posts` and sends only metadata and a few code lines to the browser. Cards link to the live blog.

```sh
cd three
npm install
npm start        # dev server, reloads when content changes
npm run build    # -> dist
```

Keys: `j`/`k` or arrows or the wheel to move, `enter` or a click on the current card to open the post, `space` for autoplay, `g`/`G` first/last, `u`/`s` summon a UFO or a ship (they also come by on their own, unless the visitor prefers reduced motion). Deep link: `#linux/dms-niri`.

Deployed with the blog at `/3d/`: `npm run build:site` builds into `astro/dist/3d` (run it after `astro build`, which clears `dist`). In production, post links stay on the site; the dev server links to the live blog.

## Deploy

Google Cloud Build (`cloudbuild.yaml`) builds `astro/`, then `three/` into `astro/dist/3d`, and deploys to Firebase Hosting (`backslash-project`) on every push to `master`. Manual deploy: `cd astro && npm run deploy`.
