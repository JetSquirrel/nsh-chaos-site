# nsh-chaos site

The website for [nsh-chaos](https://github.com/JetSquirrel/nsh-chaos): static HTML and CSS, no build step.

- `index.html`: the home page. Its chart is seed 2 of `examples/retry-storm`, from a real run.
- `docs/index.html`: the docs.
- `found/index.html`: the bugs nsh-chaos found, rendered from `found/findings.json`. The home page shows the latest four.
- `assets/site.css`: shared styles.

Preview with `python3 -m http.server` in this folder.

## Adding a bug to the list

Add an entry to `found/findings.json`. No page needs editing.

| Field | What goes there |
| --- | --- |
| `id` | Unique, lowercase with dashes. It is the bug's link: `found/#<id>`. |
| `date` | When it was found or reported, `YYYY-MM-DD`. |
| `project`, `repo`, `pr` | The project's name, `owner/name` on GitHub, and the pull request number. |
| `status` | `fixed` or `open`. |
| `kind` | One of the keys of `kinds` at the top of the file. Add a kind there if none fits. |
| `title` | What went wrong, in one sentence a user would understand. |
| `detail` | The cause and the fix, in two or three sentences. |
| `found` | The checks and presets that caught it, such as `corrupt-data` or `max-inflight`. |
| `numbers` | Optional: seeds failing before and after the fix. |
