# Dashboard API

The server side of the teacher dashboard (`/admin/` on the site): a Cloudflare Worker.
It checks "Sign in with Google" against the school domain and the teacher list, hands
out 8-hour dashboard sessions, and reads (and later saves) projects in the private
`cs-student-work` repo through the "Punahou CS Work Dashboard" GitHub App.

| Route | What |
|---|---|
| `POST /session` | Google sign-in in, dashboard session out |
| `GET /me` | Who is signed in |
| `GET /projects` | Every project, shown or hidden, plus sketch folders with no `project.yml` yet. Each has `issues` (things to fix: no student names, a missing file, no cover for a link…) and `tips` (nice to add: a description, "Try it" steps). Same rules as the work repo's `build_manifest.py` |
| `GET /file?path=` | A cover picture or video from the repo, for thumbnails |
| `POST /projects` | Add a project (a sketch, a link, pictures, or a presentation: a PDF saved as `slides.pdf`, or an HTML deck in `deck/`): details and files in, checked, then saved as one commit under the teacher's name, with `project.yml` (and `assignment.yml` for a new assignment) written for them |
| `GET /status?commit=` | Whether that save is live yet (the work repo's Action run for it) |
| `GET /project?path=` | One project, for the edit form (details, files, cover, and its `project.yml` version) |
| `POST /project` | Save edits: details, Show/Hide, replaced files, a new or removed cover; or set up a sketch folder that has no `project.yml`. Keeps the rest of `project.yml` (comments included). Refused if someone else changed the project since the form was opened |
| `POST /assignment` | An assignment's title, description and order (`assignment.yml`), and with `show: true/false` whether the whole assignment is on the site; returns the file's new `ymlSha`. With `create: true`, a new assignment folder in a course, before any work is added |
| `POST /assignment/projects` | Change every project in an assignment at once: `set` any of `year`, `semester`, `show` (with `consent: true` to show), `code`. One commit; projects whose `project.yml` has a mistake, or that use `project.json`, are skipped and listed |
| `POST /move` | Rename or move folders, as one commit with every file kept as it is: `kind: 'project'` with up to 100 `{ from, to }` (rename a project, or move projects to another assignment or course), or `kind: 'assignment'` with one (rename an assignment, or move it to another course). Refused if the new place is taken |
| `POST /delete` | Delete a project or a whole assignment (`kind`, `path`), with `confirm` set to its folder name. One commit; git history keeps the files |
| `GET /courses` | The course descriptions from the site repo's `data/courses.json`, and the file's version |
| `POST /course` | Save one course's name, short name, tagline, about, highlights and prerequisites to `data/courses.json` in the site repo. Everything else in the file is kept; refused if the file changed since it was read |
| `GET /activities` | The Activities page's entries and kinds from the site repo's `data/activities.json`, and the file's version |
| `POST /activity` | One change to `data/activities.json`, as one commit: `action: 'save'` (no `slug`: add one, its slug made from the name and refused if an activity or course has it; with `slug`: edit it), `'delete'`, or `'move'` with `by: -1 \| 1`. The page's meta and any unknown fields are kept; refused if the file changed since it was read |
| `POST /blobs/check` | Which of these file ids (git blob SHA-1s, worked out in the browser) the repo doesn't have yet |
| `POST /blobs?sha=` | Upload one of those files. The body is its base64, streamed on to GitHub without the Worker holding or reading it; refused if GitHub's id for it doesn't match |

**Big files never travel inside a save.** On Cloudflare's free plan a Worker that spends
more than a sliver of CPU or memory on one request is stopped (error 1102), and its error
page has no CORS header, so the dashboard can only say "the server didn't answer". A
request carrying a 12 MB file did that, so every page (Add project, Edit, Add several)
uploads each file bigger than 64 KB, or not text, through `POST /blobs` first, and the save
names it by id (`{ path, sha }`); small text files come in the save as `{ path, content }`.
Files the repo already has, like the same p5.js, are never sent again. Tested on
Cloudflare with a 24 MB PDF. (`{ path, data }` base64 is still accepted, for small files.)

**One file can be up to 35 MB** (`FILE_MAX`). Cloudflare passed a 61 MB file (86 MB as
base64), but GitHub's blob API refuses anything around 40 MB or more ("Sorry, your input
was too large to process"; 35 MB went through, 45 MB didn't). A bigger file has to be added
with git (see the work repo's README). A presentation can be up to 100 MB in all.
| `POST /projects/batch` | Add a class set (up to 40 sketches) as one commit: shared course, assignment and term, per-sketch title, students and Show. Small text files come inline; bigger ones (p5.js, pictures) by id, so a p5.js the repo already has is never sent again |

One dependency, `yaml` (run `npm install` once). Node runs it locally; `npx wrangler`
deploys it.

## Settings

| Name | Where | What |
|---|---|---|
| `GOOGLE_CLIENT_ID` | `wrangler.toml` | The Google sign-in client from the school's Google Cloud project |
| `ALLOWED_DOMAIN` | `wrangler.toml` | `punahou.edu`: other accounts are refused |
| `ALLOWED_ORIGINS` | `wrangler.toml` | Pages allowed to call the API (the live site, and localhost for testing) |
| `ALLOWED_EMAILS` | secret | The teacher list, comma-separated. A secret so it isn't in this public repo |
| `SESSION_SECRET` | secret | A long random string that signs dashboard sessions |
| `GITHUB_APP_ID`, `GITHUB_INSTALLATION_ID` | `wrangler.toml` | The GitHub App and its installation on the work repo |
| `GITHUB_REPO`, `GITHUB_BRANCH` | `wrangler.toml` | `drichardi/cs-student-work`, `main` |
| `SITE_REPO`, `SITE_BRANCH` | `wrangler.toml` | `drichardi/cs-showcase`, `main`: for the course descriptions and the Activities page. The app must be installed on this repo too (GitHub → Settings → Applications → Configure → Repository access); the Worker only ever reads and writes `data/courses.json` and `data/activities.json` there |
| `GITHUB_APP_KEY` | secret | The app's private key as base64 PKCS#8 (see below) |

The GitHub App has Contents (read and write) and Actions (read) on `cs-student-work`
only. Read-only work asks GitHub for a read-only token.

GitHub hands out the key as a `.pem` file in an older format. To convert it and store it
without it appearing on screen:

```
node -e "process.stdout.write(require('crypto').createPrivateKey(require('fs').readFileSync('KEY.pem')).export({type:'pkcs8',format:'der'}).toString('base64'))" | npx wrangler secret put GITHUB_APP_KEY
```

Changing the teacher list: `npx wrangler secret put ALLOWED_EMAILS` and type the whole
list again. Someone taken off the list is locked out at their next click.

## Run it locally

```
npm install
cp .dev.vars.example .dev.vars     # then fill in SESSION_SECRET, ALLOWED_EMAILS, GITHUB_APP_KEY
node dev.mjs                       # http://localhost:8787
```

With the site served on http://localhost:8123, `/admin/` uses this local API
automatically.

**Testing saves without touching real work:** create a branch in `cs-student-work`
(for example `dashboard-test`, from `main`), add `GITHUB_BRANCH=dashboard-test` to
`.dev.vars`, and restart `node dev.mjs`. The dashboard shows "Test mode" and saves go to
that branch; the site only builds from `main`. Delete the branch and the line afterwards.

## Test

```
node --test test/*.test.mjs
```

The sign-in tests play Google's part with their own key and check every rule: the
teacher list, the school domain, tokens for other apps, expired, forged or tampered
sign-ins, removed teachers, and which pages may call the API. The project tests check
the folder rules against a made-up repo: assignment folders, skipped folders, depth,
sketches without a `project.yml`, broken files, missing covers, and `assignment.yml`.
The save tests check folder names, the checks on what's sent (named by field), consent,
file paths and sizes, and that the `project.yml` written reads back as the builder expects.

## Deploy (first time)

```
npx wrangler login                    # opens Cloudflare in the browser
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ALLOWED_EMAILS
npx wrangler secret put GITHUB_APP_KEY   # see the conversion command above
npx wrangler deploy                   # prints the API's address
```

Put the printed address in `admin/config.js` as `API_BASE`, then push the site.
