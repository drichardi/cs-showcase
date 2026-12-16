import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyActivity, validateActivity } from '../src/activities.js';

const file = JSON.stringify({
  meta: { title: 'Events', kinds: { event: { label: 'Event' }, club: { label: 'Club' } } },
  activities: [
    { slug: 'cs-ed-week', name: 'CS Education Week', kind: 'event', when: 'December', tagline: 'A week.', about: '', highlights: [], links: [], show: true, color: 'keep me' },
    { slug: 'cs-clubs', name: 'Clubs', kind: 'club', when: '', tagline: '', about: '', highlights: [], links: [], show: true }
  ]
}, null, 2) + '\n';
const act = (over = {}) => ({ name: 'Hackathon', kind: 'event', when: 'March', tagline: 'Build something in a day.', about: '', highlights: [], links: [], show: true, ...over });
const parse = t => JSON.parse(t);

test('adding an activity gives it a slug from its name, at the end', () => {
  const out = applyActivity(file, { action: 'save', activity: act() });
  const list = parse(out.text).activities;
  assert.equal(list.length, 3);
  assert.equal(list[2].slug, 'hackathon');
  assert.equal(out.slug, 'hackathon');
  assert.match(out.message, /^Add activity: Hackathon/);
  assert.ok(out.text.endsWith('\n'), 'keeps the trailing newline');
  assert.equal(parse(out.text).meta.title, 'Events', 'meta untouched');
});

test("a new activity can't take an activity's or a course's slug", () => {
  assert.throws(() => applyActivity(file, { action: 'save', activity: act({ name: 'CS Clubs!' }) }), e => e.status === 409);
  assert.throws(() => applyActivity(file, { action: 'save', activity: act({ name: 'AP CSP' }) }, ['ap-csp']), e => e.status === 409);
});

test('editing keeps its slug and any fields the dashboard does not know', () => {
  const out = applyActivity(file, { action: 'save', slug: 'cs-ed-week', activity: act({ name: 'CS Ed Week', kind: 'event', show: false }) });
  const a = parse(out.text).activities[0];
  assert.equal(a.slug, 'cs-ed-week');
  assert.equal(a.name, 'CS Ed Week');
  assert.equal(a.show, false);
  assert.equal(a.color, 'keep me');
});

test('delete and move', () => {
  let out = applyActivity(file, { action: 'move', slug: 'cs-clubs', by: -1 });
  assert.deepEqual(parse(out.text).activities.map(a => a.slug), ['cs-clubs', 'cs-ed-week']);
  assert.throws(() => applyActivity(file, { action: 'move', slug: 'cs-ed-week', by: -1 }), e => e.status === 409);
  out = applyActivity(file, { action: 'delete', slug: 'cs-clubs' });
  assert.deepEqual(parse(out.text).activities.map(a => a.slug), ['cs-ed-week']);
  assert.throws(() => applyActivity(file, { action: 'delete', slug: 'nope' }), e => e.status === 404);
});

test('activities are checked', () => {
  const kinds = ['event', 'club'];
  assert.throws(() => validateActivity(act({ name: '' }), kinds), e => e.extra.field === 'name');
  assert.throws(() => validateActivity(act({ kind: 'party' }), kinds), e => e.extra.field === 'kind');
  assert.throws(() => validateActivity(act({ links: [{ label: 'Sign up', url: 'example.com' }] }), kinds), e => e.extra.field === 'links');
  assert.throws(() => validateActivity(act({ highlights: Array(9).fill('x') }), kinds), e => e.extra.field === 'highlights');
  const ok = validateActivity(act({ links: [{ label: 'Sign up', url: 'https://example.com' }, { label: '', url: '' }], highlights: [' a ', ''] }), kinds);
  assert.deepEqual(ok.links, [{ label: 'Sign up', url: 'https://example.com' }]);
  assert.deepEqual(ok.highlights, ['a']);
});
