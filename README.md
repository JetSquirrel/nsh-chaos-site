# nsh-chaos site

The website for [nsh-chaos](https://github.com/JetSquirrel/nsh-chaos): static HTML and CSS, no build step.

- `index.html`: the home page. Its chart is seed 2 of `examples/retry-storm`, from a real run.
- `docs/index.html`: the docs.
- `found/index.html`: the pull requests with bugs nsh-chaos found, rendered from `found/findings.json`. The home page shows the latest four.
- `assets/site.css`: shared styles.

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
| `fixes[].found` | The checks and presets that caught it, such as `corrupt-data` or `max-inflight`. |
| `fixes[].numbers` | Optional: numbers for this bug alone. |
