/* Reorganizing: moves, deletes, changing every project in an assignment, course text. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'yaml';
import {
  planMoves, planDelete, isProject, isAssignment, validateBulk, bulkYaml, validateCourse, updatedCourses
} from '../src/organize.js';

const blob = (path, sha = 'x' + path.length) => ({ path, sha, mode: '100644', type: 'blob' });
const repo = [
  blob('ap-csp/tiling/assignment.yml', 'a1'),
  blob('ap-csp/tiling/ava-m-tiling-f26/ava.py', 'p1'),
  blob('ap-csp/tiling/ava-m-tiling-f26/project.yml', 'y1'),
  blob('ap-csp/tiling/ava-m-tiling-f26/cover.png', 'c1'),
  blob('ap-csp/tiling/megan-i-tiling-f26-2/tiles.py', 'p2'),
  blob('ap-csp/tiling/megan-i-tiling-f26-2/project.yml', 'y2'),
  blob('ap-csp/tiling/loose-sketch/sketch.py', 'p3'),
  blob('ap-csp/flowers/assignment.yml', 'a2'),
  blob('intro-programming/tiling/assignment.yml', 'a3'),
  blob('intro-programming/tiling/david-l-tiling-s25/index.html', 'h1'),
  blob('intro-programming/tiling/david-l-tiling-s25/project.yml', 'y3'),
  blob('scripts/build_manifest.py', 's1')
];

test('projects and assignments are recognised by their files', () => {
  assert.ok(isProject(repo, 'ap-csp/tiling/ava-m-tiling-f26'));
  assert.ok(isProject(repo, 'ap-csp/tiling/loose-sketch'), 'a sketch with no project.yml yet');
  assert.ok(!isProject(repo, 'ap-csp/tiling'));
  assert.ok(isAssignment(repo, 'ap-csp/tiling'));
  assert.ok(isAssignment(repo, 'ap-csp/flowers'), 'an empty assignment');
  assert.ok(!isAssignment(repo, 'ap-csp/tiling/ava-m-tiling-f26'));
});

test('renaming a project folder moves every file, keeping each file as it is', () => {
  const e = planMoves(repo, [{ from: 'ap-csp/tiling/megan-i-tiling-f26-2', to: 'ap-csp/tiling/megan-i-flowers-f26' }]);
  assert.deepEqual(e.filter(x => x.sha).map(x => [x.path, x.sha]).sort(), [
    ['ap-csp/tiling/megan-i-flowers-f26/project.yml', 'y2'], ['ap-csp/tiling/megan-i-flowers-f26/tiles.py', 'p2']]);
  assert.deepEqual(e.filter(x => x.sha === null).map(x => x.path).sort(), [
    'ap-csp/tiling/megan-i-tiling-f26-2/project.yml', 'ap-csp/tiling/megan-i-tiling-f26-2/tiles.py']);
});

test('moving an assignment to another course takes its assignment.yml and all its projects', () => {
  const e = planMoves(repo, [{ from: 'ap-csp/tiling', to: 'intro-programming/tiling-2' }]);
  const added = e.filter(x => x.sha).map(x => x.path);
  assert.equal(added.length, 7);
  assert.ok(added.includes('intro-programming/tiling-2/assignment.yml'));
  assert.ok(added.includes('intro-programming/tiling-2/ava-m-tiling-f26/cover.png'));
  assert.ok(!e.some(x => x.path.startsWith('ap-csp/flowers')), 'nothing else touched');
});

test('moving refuses a name that is taken, a folder into itself, a folder picked twice, or a missing folder', () => {
  assert.throws(() => planMoves(repo, [{ from: 'ap-csp/tiling', to: 'intro-programming/tiling' }]), /already a folder/);
  assert.throws(() => planMoves(repo, [{ from: 'ap-csp/tiling', to: 'ap-csp/tiling/inner' }]), /inside itself/);
  assert.throws(() => planMoves(repo, [
    { from: 'ap-csp/tiling/ava-m-tiling-f26', to: 'ap-csp/flowers/ava-m-tiling-f26' },
    { from: 'ap-csp/tiling/ava-m-tiling-f26', to: 'ap-csp/flowers/ava-2' }]), /picked twice/);
  assert.throws(() => planMoves(repo, [
    { from: 'ap-csp/tiling/ava-m-tiling-f26', to: 'ap-csp/flowers/x' },
    { from: 'ap-csp/tiling/megan-i-tiling-f26-2', to: 'ap-csp/flowers/x' }]), /already a folder/);
  assert.throws(() => planMoves(repo, [{ from: 'ap-csp/gone', to: 'ap-csp/here' }]), /isn't in the repo/);
  assert.throws(() => planMoves(repo, [{ from: 'ap-csp/tiling', to: 'ap-csp/tiling' }]), /already is/);
});

test('moving several projects into another assignment', () => {
  const e = planMoves(repo, [
    { from: 'ap-csp/tiling/ava-m-tiling-f26', to: 'ap-csp/flowers/ava-m-tiling-f26' },
    { from: 'ap-csp/tiling/megan-i-tiling-f26-2', to: 'ap-csp/flowers/megan-i-tiling-f26-2' }]);
  assert.equal(e.filter(x => x.sha).length, 5);
  assert.equal(e.filter(x => x.sha === null).length, 5);
});

test('deleting removes every file in the folder and nothing else', () => {
  const e = planDelete(repo, ['ap-csp/tiling/ava-m-tiling-f26']);
  assert.deepEqual(e.map(x => x.path).sort(), [
    'ap-csp/tiling/ava-m-tiling-f26/ava.py', 'ap-csp/tiling/ava-m-tiling-f26/cover.png', 'ap-csp/tiling/ava-m-tiling-f26/project.yml']);
  assert.ok(e.every(x => x.sha === null));
  assert.equal(planDelete(repo, ['ap-csp/tiling']).length, 7, 'a whole assignment');
  assert.throws(() => planDelete(repo, ['ap-csp/nope']), /isn't in the repo/);
});

test('"change every project" takes only what was sent, and showing needs consent', () => {
  assert.deepEqual(validateBulk({ year: '2026', semester: 'Fall' }), { year: 2026, semester: 'fall' });
  assert.deepEqual(validateBulk({ year: '', code: false }), { year: null, code: false });
  assert.deepEqual(validateBulk({ show: false }), { show: false });
  assert.throws(() => validateBulk({ show: true }), /agreed/);
  assert.deepEqual(validateBulk({ show: true }, true), { show: true });
  assert.throws(() => validateBulk({ semester: 'winter' }), /spring, summer or fall/);
  assert.throws(() => validateBulk({ year: 26 }), /like 2026/);
  assert.throws(() => validateBulk({}), /Pick something/);
});

const yml = `# Added with the CS teacher dashboard.
title: Rotating Tiles
student: Ava M.
year: 2025
semester: spring
consent: true
show: false
code: none
favorite: teal   # kept
`;

test('each project.yml keeps its comments and other fields', () => {
  const out = bulkYaml(yml, { year: 2026, semester: 'fall', show: true, code: true });
  const y = parse(out);
  assert.equal(y.year, 2026);
  assert.equal(y.semester, 'fall');
  assert.equal(y.show, true);
  assert.ok(!('consent' in y), 'replaced by show');
  assert.ok(!('code' in y), 'View code back on');
  assert.equal(y.favorite, 'teal');
  assert.match(out, /^# Added with the CS teacher dashboard\./);
  assert.match(out, /# kept/);
  const off = parse(bulkYaml(yml, { code: false, year: null, semester: '' }));
  assert.equal(off.code, false);
  assert.ok(!('year' in off) && !('semester' in off));
  assert.equal(parse(bulkYaml('title: X\ncode: https://github.com/x/y\n', { code: true })).code, 'https://github.com/x/y',
    'a code link of its own stays');
  assert.throws(() => bulkYaml('title: [oops\n', { year: 2026 }));
});

const courses = JSON.stringify({ meta: {}, courses: [
  { slug: 'ap-csp', name: 'AP CSP', short: 'CSP', tagline: 'Old', about: 'Old about', highlights: ['a'], prereqText: 'None', skills: ['python'], quote: { text: 'Q’s', placeholder: true } },
  { slug: 'intro-programming', name: 'Intro', tagline: 'Keep' }
] }, null, 2);

test('a course description replaces only that course\'s text fields', () => {
  const fields = validateCourse({ name: 'AP Computer Science Principles', short: 'CSP', tagline: 'New', about: 'New about',
    highlights: ['One', ' ', 'Two'], prereqText: 'Intro or none' });
  assert.deepEqual(fields.highlights, ['One', 'Two']);
  const out = updatedCourses(courses, 'ap-csp', fields);
  const d = JSON.parse(out);
  assert.equal(d.courses[0].tagline, 'New');
  assert.deepEqual(d.courses[0].skills, ['python'], 'other fields kept');
  assert.equal(d.courses[0].quote.text, 'Q’s', 'non-ASCII kept as is');
  assert.equal(d.courses[1].tagline, 'Keep');
  assert.equal(Object.keys(d.courses[0]).indexOf('tagline'), 3, 'field order kept');
  assert.equal(updatedCourses(courses + '\n', 'ap-csp', fields).endsWith('}\n'), true, 'a final newline is kept');
  assert.throws(() => updatedCourses(courses, 'nope', fields), /no course/);
  assert.throws(() => validateCourse({ name: '' }), /needs a name/);
  assert.throws(() => validateCourse({ name: 'X', tagline: 'x'.repeat(201) }), /under 200/);
  assert.throws(() => validateCourse({ name: 'X', highlights: Array(9).fill('h') }), /Up to 8/);
});
