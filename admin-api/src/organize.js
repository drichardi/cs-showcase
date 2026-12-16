/* Reorganizing the student-work repo, and the course descriptions.

     POST /move     rename a project's folder, move projects to another assignment, or
                    rename / move a whole assignment (to another course)
     POST /delete   delete a project or a whole assignment (the teacher types its folder
                    name to confirm; git history keeps a copy)
     POST /assignment/projects  change every project in an assignment at once: year,
                    semester, on the site or hidden, View code
     GET  /courses  the course descriptions, from the site repo's data/courses.json
     POST /course   save one course's description

   Each change is one commit. The plan (which files go where) is worked out from the
   repo's file list at the moment of saving; if a colleague's save lands first, it's
   worked out again on top of theirs, so nothing they did is undone. */
import { parseDocument } from 'yaml';
import { gh, SITE_FILE } from './github.js';
import { HttpError } from './http.js';
import { SLUG, isSketch } from './write.js';
import { assignmentOf, blobTexts } from './projects.js';

const META = ['project.yml', 'project.yaml', 'project.json'];
const SEG = /^[\w\-. ()+@,]+$/;
const write = { access: 'write' };
const bad = (field, message) => new HttpError(400, 'invalid', message, { field });
const str = v => (typeof v === 'string' ? v.trim() : '');
const leaf = p => p.slice(p.lastIndexOf('/') + 1);
const parent = p => p.slice(0, p.lastIndexOf('/'));
const by = user => `Edited with the CS teacher dashboard by ${user.name} <${user.email}>.`;

/* A folder path from the dashboard: course/…, 2 to 5 parts, nothing odd in it. */
function folderPath(raw, field = 'path') {
  const p = str(raw);
  const parts = p.split('/');
  if (parts.length < 2 || parts.length > 5 || parts.some(x => !x || x.startsWith('.') || !SEG.test(x))) {
    throw bad(field, "That isn't a folder in the repo.");
  }
  return p;
}

/* ---------- planning: which files go where (no GitHub here, so it can be tested) ---------- */
const under = (blobs, dir) => blobs.filter(b => b.path.startsWith(dir + '/'));
const exists = (blobs, path) => blobs.some(b => b.path === path || b.path.startsWith(path + '/'));
const filesIn = (blobs, dir) => under(blobs, dir).filter(b => !b.path.slice(dir.length + 1).includes('/')).map(b => leaf(b.path));
export const isProject = (blobs, dir) => {
  const names = filesIn(blobs, dir);
  return names.some(n => META.includes(n)) || isSketch(names);
};
export const isAssignment = (blobs, dir) =>
  dir.split('/').length === 2 && (blobs.some(b => b.path === `${dir}/assignment.yml`) || under(blobs, dir).length > 0);

/* Moves -> tree entries: every file under each `from` goes to the same place under `to`. */
export function planMoves(blobs, moves) {
  const entries = [], targets = new Set();
  const overlap = (a, b) => a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
  moves.forEach((m, i) => moves.slice(i + 1).forEach(o => {
    if (overlap(m.from, o.from)) throw bad('moves', 'The same folder was picked twice.');
  }));
  for (const { from, to } of moves) {
    if (from === to) throw bad('to', 'That is where it already is.');
    if (to.startsWith(from + '/')) throw bad('to', "A folder can't go inside itself.");
    const files = under(blobs, from);
    if (!files.length) throw new HttpError(404, 'not_found', `"${from}" isn't in the repo any more. Refresh the list.`);
    if (exists(blobs, to) || targets.has(to)) throw new HttpError(409, 'exists', `There's already a folder at "${to}". Pick another name.`);
    targets.add(to);
    for (const b of files) {
      entries.push({ path: to + b.path.slice(from.length), mode: b.mode || '100644', type: 'blob', sha: b.sha });
      entries.push({ path: b.path, mode: b.mode || '100644', type: 'blob', sha: null });
    }
  }
  return entries;
}

/* Deleting folders -> tree entries that remove every file in them. */
export function planDelete(blobs, dirs) {
  const entries = [];
  for (const dir of dirs) {
    const files = under(blobs, dir);
    if (!files.length) throw new HttpError(404, 'not_found', `"${dir}" isn't in the repo any more. Refresh the list.`);
    for (const b of files) entries.push({ path: b.path, mode: b.mode || '100644', type: 'blob', sha: null });
  }
  return entries;
}

/* What "change every project" may set, checked. Anything not sent is left alone. */
export function validateBulk(set, consent) {
  const out = {};
  if (!set || typeof set !== 'object') throw bad('set', 'Nothing to change.');
  if (set.year !== undefined) {
    if (set.year === '' || set.year === null) out.year = null;
    else {
      const y = Number(set.year);
      if (!Number.isInteger(y) || y < 2000 || y > 2100) throw bad('year', 'The year should be like 2026.');
      out.year = y;
    }
  }
  if (set.semester !== undefined) {
    const s = str(set.semester).toLowerCase();
    if (s && !['spring', 'summer', 'fall'].includes(s)) throw bad('semester', 'The term should be spring, summer or fall.');
    out.semester = s;
  }
  if (set.show !== undefined) {
    if (typeof set.show !== 'boolean') throw bad('show', 'On the site should be yes or no.');
    if (set.show && consent !== true) throw bad('consent', 'Confirm that the students agreed to have their work shown.');
    out.show = set.show;
  }
  if (set.code !== undefined) {
    if (typeof set.code !== 'boolean') throw bad('code', 'View code should be on or off.');
    out.code = set.code;
  }
  if (!Object.keys(out).length) throw bad('set', 'Pick something to change.');
  return out;
}

/* One project.yml with the bulk changes made, keeping everything else (comments too). */
export function bulkYaml(text, set) {
  const doc = parseDocument(text);
  if (doc.errors.length || (doc.contents && (typeof doc.toJSON() !== 'object' || Array.isArray(doc.toJSON())))) {
    throw new Error(doc.errors.length ? doc.errors[0].message : 'it should be a list of fields');
  }
  if ('year' in set) set.year === null ? doc.delete('year') : doc.set('year', set.year);
  if ('semester' in set) set.semester ? doc.set('semester', set.semester) : doc.delete('semester');
  if ('show' in set) { doc.set('show', set.show); doc.delete('consent'); doc.delete('draft'); }
  if ('code' in set) {
    const was = doc.get('code');
    if (!set.code) doc.set('code', false);
    else if (was === false || was === 'none') doc.delete('code');   // a code: link of its own stays
  }
  return doc.toString({ lineWidth: 0 });
}

/* ---------- saving: one commit, worked out again if someone else saved first ---------- */
async function commitPlan(env, user, plan) {
  const branch = encodeURIComponent(env.GITHUB_BRANCH);
  for (let attempt = 1; ; attempt++) {
    const head = (await gh(env, `/git/ref/heads/${branch}`, write)).object.sha;
    const base = (await gh(env, `/git/commits/${head}`, write)).tree.sha;
    const tree = await gh(env, `/git/trees/${base}?recursive=1`, write);
    if (tree.truncated) throw new HttpError(500, 'server_error', 'The repo is too big to reorganize from the dashboard. Use git.');
    const blobs = tree.tree.filter(e => e.type === 'blob');
    const { entries, message, ...info } = await plan(blobs);
    const made = await gh(env, '/git/trees', { ...write, method: 'POST', body: { base_tree: base, tree: entries } });
    const commit = await gh(env, '/git/commits', { ...write, method: 'POST', body: {
      message: `${message}\n\n${by(user)}`, tree: made.sha, parents: [head],
      author: { name: user.name, email: user.email, date: new Date().toISOString() }
    } });
    try {
      await gh(env, `/git/refs/heads/${branch}`, { ...write, method: 'PATCH', body: { sha: commit.sha, force: false } });
      return { ...info, commit: commit.sha, branch: env.GITHUB_BRANCH, published: env.GITHUB_BRANCH === 'main' };
    } catch (e) {
      if (e.githubStatus !== 422 || attempt >= 3) throw e;     // someone else saved first: go again
    }
  }
}

/* ---------- POST /move ---------- */
export async function moveFolders(request, env, user) {
  const body = await request.json().catch(() => null) || {};
  const kind = body.kind === 'assignment' ? 'assignment' : 'project';
  const raw = Array.isArray(body.moves) ? body.moves : [];
  if (!raw.length) throw bad('moves', 'Nothing to move.');
  if (raw.length > (kind === 'assignment' ? 1 : 100)) throw bad('moves', 'Too many at once.');
  const moves = raw.map(m => ({ from: folderPath(m && m.from, 'from'), to: folderPath(m && m.to, 'to') }));
  for (const m of moves) {
    // Where it goes gets a tidy name: lowercase, numbers and dashes.
    const parts = m.to.split('/');
    if (kind === 'assignment') {
      if (parts.length !== 2 || !parts.every(x => SLUG.test(x))) throw bad('to', 'Use lowercase letters, numbers and dashes for the folder name, like generative-art.');
    } else {
      if (parts.length > 3 || !SLUG.test(leaf(m.to)) || !SLUG.test(parts[0])) throw bad('to', 'Use lowercase letters, numbers and dashes for the folder name, like noa-p-tiling-f26.');
    }
  }
  return commitPlan(env, user, async blobs => {
    for (const m of moves) {
      if (kind === 'assignment' && !isAssignment(blobs, m.from)) throw new HttpError(404, 'not_found', `"${m.from}" isn't an assignment folder.`);
      if (kind === 'project' && !isProject(blobs, m.from)) throw new HttpError(404, 'not_found', `"${m.from}" isn't a project folder any more. Refresh the list.`);
      // A project goes into an assignment (or a course) that's already there.
      if (kind === 'project' && parent(m.to) !== parent(m.from) && !exists(blobs, parent(m.to))) {
        throw bad('to', `There's no "${parent(m.to)}" folder to move it into.`);
      }
    }
    const entries = planMoves(blobs, moves);
    let message;
    if (kind === 'assignment') {
      const [m] = moves;
      message = m.from.split('/')[0] === m.to.split('/')[0]
        ? `Rename assignment folder: ${m.from} → ${m.to}` : `Move assignment: ${m.from} → ${m.to}`;
    } else if (moves.length === 1) {
      const [m] = moves;
      message = parent(m.from) === parent(m.to) ? `Rename project folder: ${m.from} → ${leaf(m.to)}` : `Move project: ${m.from} → ${m.to}`;
    } else {
      message = `Move ${moves.length} projects to ${parent(moves[0].to)}\n\n` + moves.map(m => `${m.from} → ${m.to}`).join('\n');
    }
    return { entries, message, moves };
  });
}

/* ---------- POST /delete ---------- */
export async function deleteFolder(request, env, user) {
  const body = await request.json().catch(() => null) || {};
  const kind = body.kind === 'assignment' ? 'assignment' : 'project';
  const path = folderPath(body.path);
  // The teacher typed the folder's name to confirm: checked here too.
  if (str(body.confirm) !== leaf(path)) throw bad('confirm', `Type ${leaf(path)} to confirm.`);
  return commitPlan(env, user, async blobs => {
    if (kind === 'assignment' && !isAssignment(blobs, path)) throw new HttpError(404, 'not_found', `"${path}" isn't an assignment folder.`);
    if (kind === 'project' && !isProject(blobs, path)) throw new HttpError(404, 'not_found', `"${path}" isn't a project folder any more. Refresh the list.`);
    const entries = planDelete(blobs, [path]);
    const projects = kind === 'assignment'
      ? new Set(under(blobs, path).map(b => parent(b.path)).filter(d => isProject(blobs, d))).size : 1;
    const message = kind === 'assignment'
      ? `Delete assignment: ${path} (${projects} project${projects === 1 ? '' : 's'}, ${entries.length} files)`
      : `Delete project: ${path} (${entries.length} files)`;
    return { entries, message: `${message}\n\nGit history keeps a copy: restore it from the commit before this one.`, path, projects };
  });
}

/* ---------- POST /assignment/projects ---------- */
export async function editAssignmentProjects(request, env, user) {
  const body = await request.json().catch(() => null) || {};
  const course = str(body.course), id = str(body.id);
  if (!SLUG.test(course) || !SEG.test(id)) throw bad('assignment', "That isn't an assignment folder.");
  const set = validateBulk(body.set, body.consent);
  const dir = `${course}/${id}`;
  return commitPlan(env, user, async blobs => {
    if (!isAssignment(blobs, dir)) throw new HttpError(404, 'not_found', `"${dir}" isn't an assignment folder.`);
    // Its projects: each folder below it with a project.yml (the nearest one wins).
    const metas = under(blobs, dir).filter(b => META.includes(leaf(b.path)))
      .filter((b, _, all) => !all.some(o => parent(b.path).startsWith(parent(o.path) + '/')))   // not inside another project
      .filter((b, _, all) => META.indexOf(leaf(b.path)) === Math.min(...all.filter(o => parent(o.path) === parent(b.path)).map(o => META.indexOf(leaf(o.path)))));
    const yml = metas.filter(b => !b.path.endsWith('.json'));
    const texts = await blobTexts(env, [...new Set(yml.map(b => b.sha))]);
    const entries = [], changed = [], skipped = [];
    for (const b of yml) {
      const before = texts.get(b.sha) ?? '';
      let after;
      try { after = bulkYaml(before, set); } catch (e) { skipped.push({ path: parent(b.path), why: `its project.yml has a mistake` }); continue; }
      if (after !== before) { entries.push({ path: b.path, mode: '100644', type: 'blob', content: after }); changed.push(parent(b.path)); }
    }
    for (const b of metas.filter(b => b.path.endsWith('.json'))) skipped.push({ path: parent(b.path), why: 'it uses project.json; edit it on its own' });
    if (!entries.length) throw new HttpError(409, 'unchanged', skipped.length
      ? `Nothing changed. Skipped: ${skipped.map(s => `${leaf(s.path)} (${s.why})`).join(', ')}.`
      : 'Every project already has those settings.');
    const what = Object.entries(set).map(([k, v]) =>
      k === 'show' ? (v ? 'on the site (the teacher confirmed the students agreed)' : 'hidden')
      : k === 'code' ? (v ? 'View code on' : 'View code off') : `${k} ${v || 'cleared'}`).join(', ');
    const message = `Update ${changed.length} project${changed.length === 1 ? '' : 's'} in ${dir}: ${what}`;
    return { entries, message, changed, skipped };
  });
}

/* ---------- course descriptions (site repo, data/courses.json) ---------- */
export const COURSE_FIELDS = { name: 80, short: 30, tagline: 200, about: 2000, prereqText: 300 };
const HIGHLIGHTS = { count: 8, length: 200 };

async function readCourses(env) {
  const ref = encodeURIComponent(env.SITE_BRANCH || 'main');
  const file = await gh(env, `/contents/${SITE_FILE}?ref=${ref}`, { repo: 'site' });
  const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, '')), c => c.charCodeAt(0));
  const text = new TextDecoder().decode(bytes);
  return { sha: file.sha, text, data: JSON.parse(text) };
}

const pick = c => ({
  slug: c.slug, ...Object.fromEntries(Object.keys(COURSE_FIELDS).map(k => [k, typeof c[k] === 'string' ? c[k] : ''])),
  highlights: Array.isArray(c.highlights) ? c.highlights.filter(h => typeof h === 'string') : []
});

/* GET /courses */
export async function listCourses(env) {
  const { sha, data } = await readCourses(env);
  return { sha, courses: (data.courses || []).map(pick) };
}

/* The course's description fields from the form, checked. */
export function validateCourse(c) {
  if (!c || typeof c !== 'object') throw bad('course', 'Nothing was sent.');
  const out = {};
  for (const [k, max] of Object.entries(COURSE_FIELDS)) {
    const v = str(c[k]);
    if (v.length > max) throw bad(k, `Keep the ${k === 'prereqText' ? 'prerequisites' : k} under ${max} characters.`);
    out[k] = v;
  }
  if (!out.name) throw bad('name', 'The course needs a name.');
  const hl = Array.isArray(c.highlights) ? c.highlights.map(str).filter(Boolean) : [];
  if (hl.length > HIGHLIGHTS.count) throw bad('highlights', `Up to ${HIGHLIGHTS.count} highlights.`);
  if (hl.some(h => h.length > HIGHLIGHTS.length)) throw bad('highlights', `Keep each highlight under ${HIGHLIGHTS.length} characters.`);
  out.highlights = hl;
  return out;
}

/* courses.json with one course's description replaced, everything else as it was.
   (The file is written the way editor.html writes it: two-space JSON.) */
export function updatedCourses(text, slug, fields) {
  const data = JSON.parse(text);
  const course = (data.courses || []).find(c => c.slug === slug);
  if (!course) throw new HttpError(404, 'not_found', `There's no course "${slug}" in courses.json.`);
  for (const [k, v] of Object.entries(fields)) course[k] = v;
  return JSON.stringify(data, null, 2) + (text.endsWith('\n') ? '\n' : '');
}

/* POST /course */
export async function saveCourse(request, env, user) {
  const body = await request.json().catch(() => null) || {};
  const slug = str(body.slug);
  if (!SLUG.test(slug)) throw bad('slug', 'Pick a course.');
  const fields = validateCourse(body.course);
  const current = await readCourses(env);
  if (str(body.sha) !== current.sha) {
    throw new HttpError(409, 'conflict', 'Someone else changed the course descriptions since you opened them. Reload, then edit again.');
  }
  const text = updatedCourses(current.text, slug, fields);
  if (text === current.text) throw new HttpError(409, 'unchanged', 'Nothing changed.');
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const who = { name: user.name, email: user.email };
  const res = await gh(env, `/contents/${SITE_FILE}`, { repo: 'site', access: 'write', method: 'PUT', body: {
    message: `Update course description: ${fields.name} (${slug})\n\n${by(user)}`,
    content: btoa(bin), sha: current.sha, branch: env.SITE_BRANCH || 'main', author: who, committer: who
  } });
  return { slug, sha: res.content.sha, commit: res.commit.sha };
}
