# nsh-chaos site

The website for [nsh-chaos](https://github.com/JetSquirrel/nsh-chaos): static HTML and CSS, no build step.

- `index.html`: the home page. It opens on 1,000 real seeds of `examples/retry-storm`, then shows one of them, seed 2, cut down to its cause.
- `assets/storm.js`: draws the opening in WebGL2, with no libraries. It moves by itself. With reduced motion it is one still frame; without WebGL2, a still picture.
- `assets/sheet.js`: draws the charts below it, from `assets/sheet.json`.
- `assets/storm.bin`, `assets/storm-poster.webp`: its data and its still picture. See [The opening's data](#the-openings-data).
- `docs/index.html`: the docs.
- `found/index.html`: the pull requests with bugs nsh-chaos found, rendered from `found/findings.json`. The home page shows the latest four.
- `assets/site.css`: shared styles.
- `assets/fonts/`: [Recursive](https://github.com/arrowtype/recursive) and its licence. See [The font](#the-font).

Preview with `python3 -m http.server` in this folder.

## Adding to the list

Add a pull request to `prs` in `found/findings.json`, with one entry in its `fixes` for each bug it fixes. No page needs editing.

| Field | What goes there |
| --- | --- |
| `id` | Unique, lowercase with dashes, such as `noop-649`. It is the link: `found/#<id>`. |
| `date` | When the pull request was opened, `YYYY-MM-DD`. |
| `project`, `repo`, `pr` | The project's name, `owner/name` on GitHub, and the pull request number. |
| `status` | `merged` or `open`. |
| `title` | What the pull request does, in one plain sentence. |
| `numbers` | Optional: seeds failing before and after it. |
| `fixes[].kind` | One of the keys of `kinds` at the top of the file. Add a kind there if none fits. |
| `fixes[].title` | What went wrong, in a sentence a user would understand. |
| `fixes[].detail` | The cause and the fix, in two or three sentences. |
| `fixes[].found` | The checks and presets that caught it, such as `corrupt-data` or `max-inflight`. `trace` if it came from reading the trace of a failing run; then say so in `detail`. |
| `fixes[].numbers` | Optional: numbers for this bug alone. |

## The font

`recursive-latin.woff2` is the Latin file Google Fonts serves for Recursive v44, cut down to what the pages use: weights 400 to 850, the `MONO` axis, and no `CASL` axis. It is 69 KB instead of 142. A character outside Latin, or a weight outside that range, needs a new file:

```python
# uvx --from "fonttools[woff]" python cut.py
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
font = instancer.instantiateVariableFont(TTFont("latin.woff2"), {"CASL": 0, "wght": (400, 850)})
font.flavor = "woff2"
font.save("recursive-latin.woff2")
```

## The opening's data

Everything in the opening comes from `nsh-chaos run examples/retry-storm -n 1000` with nsh-chaos 0.2.0 and NSH 0.10.0: 250,588 requests, 201 seeds passed, 799 failed, in 105 s on a MacBook Pro (M5). These numbers are also written in the page's text, so change them there if the data changes.

- `storm.bin` is gzip. Unpacked, it holds little-endian 16-bit numbers: version, seeds, episodes, 0; then requests per seed; then per seed `episodes * 2 + passed`; then each episode's start and end in 50 ms steps. After them comes one byte per request for its outcome (0 answered, 1 a 5xx, 2 a 429, 3 a connection error, 4 never answered), and the requests' times as steps since the one before in the same seed, 255 meaning "255 and more follows".
- `sheet.json` holds `presets`: what each preset does when seed 2 draws it, in ms (`windows` of faults, the user's `taps`, and `device` events as start and end); `checks`: a bit per seed, first seed first, in hex, set if it failed; `requests`: how many each seed made; `seed2`: the faults, taps and requests of seed 2 in ms, and `needed`, the window of 503s left after its 38 minimizing runs.
