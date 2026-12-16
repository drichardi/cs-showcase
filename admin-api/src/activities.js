/* ============================================================
   The Activities page's content: the site repo's data/activities.json
   (events, clubs, exploratory sessions; see activities.html).

     GET  /activities   every activity, the kinds, and the file's version (sha)
     POST /activity     one change, saved as one commit:
                          { action: 'save',   sha, slug?, activity }  add one (no slug) or edit one
                          { action: 'delete', sha, slug }
                          { action: 'move',   sha, slug, by: -1 | 1 }  earlier or later on the page

   Every change sends the version it was made from; if the file changed since (another
   teacher saved), it's refused with 409 and nothing is overwritten. The page's heading,
   intro and kinds (meta) are left as they are.
   ============================================================ */
import { gh, SITE_FILE, ACTIVITIES_FILE } from './github.js';
import { HttpError } from './http.js';
import { SLUG, slugify } from './write.js';

const bad = (field, message) => new HttpError(400, 'invalid', message, { field });
const str = v => (typeof v === 'string' ? v.trim() : '');
const by = user => `Edited with the CS teacher dashboard by ${user.name} <${user.email}>.`;

export const ACTIVITY_FIELDS = { name: 80, when: 60, tagline: 200, about: 2000 };
const LIMITS = { highlights: 8, highlight: 200, links: 6, label: 40, url: 500 };

async function readSite(env, file) {
  const ref = encodeURIComponent(env.SITE_BRANCH || 'main');
  const res = await gh(env, `/contents/${file}?ref=${ref}`, { repo: 'site' });
  const bytes = Uint8Array.from(atob(res.content.replace(/\s/g, '')), c => c.charCodeAt(0));
  const text = new TextDecoder().decode(bytes);
  return { sha: res.sha, text, data: JSON.parse(text) };
}

const pick = a => ({
  slug: str(a.slug), kind: str(a.kind),
  ...Object.fromEntries(Object.keys(ACTIVITY_FIELDS).map(k => [k, typeof a[k] === 'string' ? a[k] : ''])),
  highlights: Array.isArray(a.highlights) ? a.highlights.filter(h => typeof h === 'string') : [],
  links: (Array.isArray(a.links) ? a.links : []).filter(l => l && typeof l === 'object')
    .map(l => ({ label: str(l.label), url: str(l.url) })),
  show: a.show !== false
});

/* GET /activities */
export async function listActivities(env) {
  const { sha, data } = await readSite(env, ACTIVITIES_FILE);
  const kinds = Object.entries((data.meta && data.meta.kinds) || {}).map(([id, k]) => ({ id, label: str(k && k.label) || id }));
  return { sha, kinds, activities: (data.activities || []).filter(a => a && typeof a === 'object').map(pick) };
}

/* One activity from the form, checked. kinds: the ids in meta.kinds. */
export function validateActivity(a, kinds) {
  if (!a || typeof a !== 'object') throw bad('activity', 'Nothing was sent.');
  const out = {};
  for (const [k, max] of Object.entries(ACTIVITY_FIELDS)) {
    const v = str(a[k]);
    if (v.length > max) throw bad(k, `Keep the ${k === 'when' ? '"When"' : k} under ${max} characters.`);
    out[k] = v;
  }
  if (!out.name) throw bad('name', 'The activity needs a name.');
  const kind = str(a.kind);
  if (!kinds.includes(kind)) throw bad('kind', 'Pick what kind of activity it is.');
  const hl = (Array.isArray(a.highlights) ? a.highlights : []).map(str).filter(Boolean);
  if (hl.length > LIMITS.highlights) throw bad('highlights', `Up to ${LIMITS.highlights} highlights.`);
  if (hl.some(h => h.length > LIMITS.highlight)) throw bad('highlights', `Keep each highlight under ${LIMITS.highlight} characters.`);
  const links = (Array.isArray(a.links) ? a.links : []).map(l => ({ label: str(l && l.label), url: str(l && l.url) }))
    .filter(l => l.label || l.url);
  if (links.length > LIMITS.links) throw bad('links', `Up to ${LIMITS.links} links.`);
  for (const l of links) {
    if (!l.label || l.label.length > LIMITS.label) throw bad('links', 'Each link needs a short label.');
    if (!/^https?:\/\/\S+$/i.test(l.url) || l.url.length > LIMITS.url) throw bad('links', `"${l.label}" needs a full web address (https://…).`);
  }
  // Written in the same order as the file's other entries.
  return { kind, name: out.name, when: out.when, tagline: out.tagline, about: out.about, highlights: hl, links, show: a.show !== false };
}

/* The file after one change, and its commit message. taken: slugs a new activity can't
   use (the courses', since an activity's slug is also its student-work folder). */
export function applyActivity(text, body, taken = []) {
  const data = JSON.parse(text);
  const list = Array.isArray(data.activities) ? data.activities : (data.activities = []);
  const kinds = Object.keys((data.meta && data.meta.kinds) || {});
  const action = str(body.action) || 'save';
  const slug = str(body.slug);
  const at = slug ? list.findIndex(a => a && a.slug === slug) : -1;
  if (slug && at < 0) throw new HttpError(404, 'not_found', "That activity isn't on the page any more. Reload the list.");
  let message;

  if (action === 'save') {
    const fields = validateActivity(body.activity, kinds);
    if (at >= 0) {
      // Its slug stays: it's the activity's address on the page and its work folder.
      list[at] = { slug, ...fields, ...Object.fromEntries(Object.entries(list[at]).filter(([k]) => !(k in fields) && k !== 'slug')) };
      message = `Update activity: ${fields.name}`;
    } else {
      const fresh = slugify(fields.name, 40);
      if (!SLUG.test(fresh)) throw bad('name', 'Give the activity a name with some letters or numbers in it.');
      if (list.some(a => a && a.slug === fresh) || taken.includes(fresh)) {
        throw new HttpError(409, 'exists', `There's already an activity or course called "${fresh}". Give this one a different name.`);
      }
      list.push({ slug: fresh, ...fields });
      message = `Add activity: ${fields.name}`;
    }
  } else if (action === 'delete') {
    if (at < 0) throw bad('slug', 'Pick an activity.');
    const [gone] = list.splice(at, 1);
    message = `Delete activity: ${gone.name || slug}`;
  } else if (action === 'move') {
    if (at < 0) throw bad('slug', 'Pick an activity.');
    const to = at + (Number(body.by) < 0 ? -1 : 1);
    if (to < 0 || to >= list.length) throw new HttpError(409, 'unchanged', "It's already at that end.");
    [list[at], list[to]] = [list[to], list[at]];
    message = `Move activity ${Number(body.by) < 0 ? 'earlier' : 'later'}: ${list[to].name || slug}`;
  } else {
    throw bad('action', 'Unknown change.');
  }
  const out = JSON.stringify(data, null, 2) + (text.endsWith('\n') ? '\n' : '');
  return { text: out, message, slug: action === 'save' && at < 0 ? list[list.length - 1].slug : slug };
}

/* POST /activity */
export async function saveActivity(request, env, user) {
  const body = await request.json().catch(() => null) || {};
  const current = await readSite(env, ACTIVITIES_FILE);
  if (str(body.sha) !== current.sha) {
    throw new HttpError(409, 'conflict', 'Someone else changed the activities since you opened them. Reload, then try again.');
  }
  // A new activity can't take a course's slug (they'd share a student-work folder).
  let taken = [];
  if (str(body.action || 'save') === 'save' && !str(body.slug)) {
    const courses = await readSite(env, SITE_FILE);
    taken = (courses.data.courses || []).map(c => c && c.slug).filter(Boolean);
  }
  const { text, message, slug } = applyActivity(current.text, body, taken);
  if (text === current.text) throw new HttpError(409, 'unchanged', 'Nothing changed.');
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const who = { name: user.name, email: user.email };
  const res = await gh(env, `/contents/${ACTIVITIES_FILE}`, { repo: 'site', access: 'write', method: 'PUT', body: {
    message: `${message}\n\n${by(user)}`,
    content: btoa(bin), sha: current.sha, branch: env.SITE_BRANCH || 'main', author: who, committer: who
  } });
  return { slug, sha: res.content.sha, commit: res.commit.sha };
}
