/* Talking to GitHub as the "Punahou CS Work Dashboard" app.

   The app's private key (GITHUB_APP_KEY, base64 PKCS#8) signs a short JWT that
   proves we are the app; GitHub trades it for an installation token that works on
   one repo, for an hour. Read-only work asks for a read-only token.

   Almost everything is the student-work repo (GITHUB_REPO). The site repo (SITE_REPO,
   cs-showcase) is used for two files only, data/courses.json and data/activities.json, so
   a teacher can edit the course descriptions and the Activities page:
   gh(..., { repo: 'site' }) refuses any other path there. */
import { HttpError, requireSettings, utf8, b64url, b64urlJson } from './http.js';

const API = 'https://api.github.com';
const tokens = {};                  // { "work:read": { token, expires }, ... }, reused for ~55 min
export const SITE_FILE = 'data/courses.json';
export const ACTIVITIES_FILE = 'data/activities.json';
// The only files the dashboard may read or change in the site repo.
const SITE_FILES = [SITE_FILE, ACTIVITIES_FILE];

const repoOf = (env, repo) => repo === 'site' ? env.SITE_REPO : env.GITHUB_REPO;
export function repoParts(env, repo = 'work') {
  const [owner, name] = String(repoOf(env, repo) || '').split('/');
  return { owner, name };
}

async function appJwt(env) {
  // base64 of the PKCS#8 key (PEM armour and line breaks tolerated)
  const der = Uint8Array.from(atob(env.GITHUB_APP_KEY.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const signed = `${b64urlJson({ alg: 'RS256', typ: 'JWT' })}.${b64urlJson({ iat: now - 60, exp: now + 540, iss: env.GITHUB_APP_ID })}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, utf8(signed));
  return `${signed}.${b64url(new Uint8Array(sig))}`;
}

export async function installationToken(env, access = 'read', repo = 'work') {
  requireSettings(env, ['GITHUB_APP_ID', 'GITHUB_INSTALLATION_ID', 'GITHUB_REPO', 'GITHUB_APP_KEY', ...(repo === 'site' ? ['SITE_REPO'] : [])]);
  const key = `${repo}:${access}`, cached = tokens[key];
  if (cached && cached.expires - Date.now() > 5 * 60 * 1000) return cached.token;
  const res = await fetch(`${API}/app/installations/${env.GITHUB_INSTALLATION_ID}/access_tokens`, {
    method: 'POST',
    headers: headers(await appJwt(env)),
    body: JSON.stringify({
      repositories: [repoParts(env, repo).name],
      permissions: repo === 'site' ? { contents: access === 'write' ? 'write' : 'read' }
        : access === 'write' ? { contents: 'write', actions: 'read' } : { contents: 'read', actions: 'read' }
    })
  });
  if (!res.ok) {
    const detail = await res.text();
    // The app isn't installed on the site repo (yet): say what to do about it.
    if (repo === 'site' && (res.status === 422 || res.status === 404)) {
      console.error('GitHub', res.status, detail.slice(0, 300));
      throw new HttpError(503, 'no_site_access',
        `The dashboard can't edit the site repo (${env.SITE_REPO}) yet. Add it to the "Punahou CS Work Dashboard" app in GitHub: Settings → Applications → Configure → Repository access.`);
    }
    throw githubError(res.status, detail);
  }
  const body = await res.json();
  tokens[key] = { token: body.token, expires: Date.parse(body.expires_at) };
  return body.token;
}

/* REST call on a repo's API. path is relative to /repos/<owner>/<name>. repo: 'work'
   (the student-work repo, the default) or 'site' (data/courses.json and
   data/activities.json only). */
export async function gh(env, path, { method = 'GET', body, access = 'read', accept, raw = false, repo = 'work' } = {}) {
  if (repo === 'site' && !SITE_FILES.some(f => path === `/contents/${f}` || path.startsWith(`/contents/${f}?`))) {
    throw new HttpError(500, 'server_error', 'The dashboard only edits the course descriptions and activities in the site repo.');
  }
  const res = await fetch(`${API}/repos/${repoOf(env, repo)}${path}`, {
    method,
    headers: { ...headers(await installationToken(env, access, repo)), ...(accept ? { Accept: accept } : {}) },
    // A Blob or a stream goes as is (a file passed straight through); anything else is JSON.
    body: body instanceof Blob || (typeof ReadableStream === 'function' && body instanceof ReadableStream) ? body : body && JSON.stringify(body)
  });
  if (!res.ok) throw githubError(res.status, await res.text());
  return raw ? res : res.json();
}

export async function graphql(env, query, variables = {}) {
  const res = await fetch(`${API}/graphql`, {
    method: 'POST',
    headers: headers(await installationToken(env, 'read')),
    body: JSON.stringify({ query, variables })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.errors) throw githubError(res.status, JSON.stringify(body.errors || body));
  return body.data;
}

function headers(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'cs-work-dashboard'
  };
}

function githubError(status, detail) {
  console.error('GitHub', status, String(detail).slice(0, 500));
  const e = new HttpError(502, 'github_error', status === 404
    ? "The student-work repo couldn't be found. Is the dashboard app still installed on it?"
    : `GitHub didn't answer as expected (${status}). Try again in a minute.`);
  e.githubStatus = status;           // callers can treat a missing file as their own 404
  return e;
}
