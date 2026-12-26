# Doris, day 1: does the rewind work?

A go or no-go test. Doris logs in to a tiny shop, puts a jumper in her basket and closes her browser. The Sprite is saved. Then she empties the basket and logs out, and the Sprite is put back to the save.

It passes only if she is still logged in, the jumper is back, and her recorded steps replay. Three runs.

| File | Runs on | What it does |
| - | - | - |
| `run.mjs` | your computer | Drives every step through Fly.io's `fly` command, times it and saves the output |
| `doris.sh` | the Sprite | Installs the browser, starts the shop, runs one stage |
| `visit.js` | the Sprite | The stages `before`, `change` and `after`. Prints what the browser really shows |
| `site.js` | the Sprite | The two-page shop. It remembers nothing about visitors, so a pass can only come from Doris's own browser |
| `rewinder.js` | the Sprite | Tests whether the Sprite can save and rewind itself |
| `logs/` | your computer | Raw output of every real run, and `summary.json` |

    node run.mjs check
    node run.mjs setup
    node run.mjs run 1
    node run.mjs run 2
    node run.mjs run 3
    node run.mjs inside
    node run.mjs finish
