# Atlantis CWRP loading screen

The page players see while joining the server. It's styled after the gamemode's title
screen (same colours, fonts, shield and screenshots) and shows Workshop progress using
the real download size of each item.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css` | The page |
| `loading.js` | The logic, plus the server name, tagline, version, slides and map names (`CONFIG` at the top) |
| `sizes.js` | Download and on-disk size of every Workshop item. Generated, don't edit by hand |
| `preview.html` | Double-click to watch a pretend join on repeat (opens `index.html?demo=1&loop=1`) |
| `img/` | Background art (the title screen's four, plus `venators`, `mustafar`, `trenches`) and `logo.png` |

## Hosting on GitHub Pages

1. Push this folder to a GitHub repository (public, on a free account).
2. In the repository: **Settings → Pages → Build and deployment → Deploy from a branch**, pick `main` and `/ (root)`.
3. In the server's `server.cfg`:

   ```
   sv_loadingurl "https://<your-user>.github.io/<repo>/"
   ```

## First join: check the game's messages

Garry's Mod doesn't document the exact text it sends for Workshop downloads. Set the URL
with `?debug=1` once, join, and screenshot the log box in the corner:

```
sv_loadingurl "https://<your-user>.github.io/<repo>/?debug=1"
```

The page recognises an item from its Workshop ID or its title anywhere in a message. If
the log shows the game naming items some other way, `findItem` and `stageFromText` in
`loading.js` are where to adjust it.

To look at the page in a normal browser, add `?demo=1` (a made-up join).

## Updating the sizes

When the collection or the server's own Workshop items change:

```
python C:\projects\workshop-sizes\workshop_sizes.py 3817352993 --extra "3821057428=SWT Content" "3833889467=Atlantis Gear" 1932352136 --js C:\projects\atlantis-loading\sizes.js
```

Then commit and push `sizes.js`. The `--extra` items are the ones the server adds with
`resource.AddWorkshop` outside the collection.

## Notes

- **Sizes:** "Up to" is the worst case. Players only download what they don't already
  have, and the page can't tell what's already on their machine.
- **Fonts:** Chakra Petch and Barlow load from Google Fonts. If that's blocked, the page
  falls back to Bahnschrift / Segoe UI.
- **Old browsers:** the code is plain ES5 with no flexbox, so it also runs in the older
  embedded browser some Garry's Mod branches use.
