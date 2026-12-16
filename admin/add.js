/* ============================================================
   Teacher dashboard. Step 3: adding a project.

   One page, four parts: where it goes, the work itself (a p5 zip or folder,
   a link, pictures, or a presentation), the details, and publishing. A sketch plays in a
   preview before anything is saved. Publishing sends everything to the
   server program, which saves it to the repo as one change.
   ============================================================ */
window.AdminAdd = (function () {
  const esc = window.esc;
  const JSZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
  // pdf.js, only to preview a presentation's PDF here; the site shows slide pictures.
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const JUNK = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)(\/|$)/i;
  const PICTURE = /\.(png|jpe?g|webp|gif|svg|avif|mp4|webm|mov)$/i;
  const MAX_BYTES = 25 * 1024 * 1024;
  // A presentation can be bigger: up to 100 MB in all. Any one file can be up to 35 MB, the
  // most GitHub's API will store (it refused 45 MB); a bigger file has to be added with git.
  const DECK_MAX = 100 * 1024 * 1024, FILE_MAX = 35 * 1024 * 1024, PREVIEW_MAX = 20 * 1024 * 1024;
  const MAX_ZOOM = 1.25;
  let el, ctx, d;

  /* ---------- state ---------- */
  function fresh(keep = {}) {
    const now = new Date();
    return {
      course: keep.course || '', assignment: keep.assignment || '', newAssignment: { title: '', blurb: '' },
      semester: keep.semester || (now.getMonth() < 6 ? 'spring' : 'fall'), year: keep.year || now.getFullYear(),
      kind: 'sketch', files: [], sketchName: '', canvas: '', workError: '',
      deck: null, deckAt: 1,              // a presentation: { type: 'pdf', name, bytes } or { type: 'html', name, files }
      link: { url: '', size: '' }, pictures: [], mediaCover: '', coverMode: 'auto', coverFile: null,
      title: '', students: [], blurb: '', instructions: '', links: [],
      play: true, codeMode: '', codeUrl: '', live: '', note: '',      // "On the site"
      show: false, consent: false, folder: '', folderEdited: false, save: null
    };
  }

  /* context.edit: a project from GET /project, to edit (or to set up, when its
     folder has no project.yml yet). Otherwise it's a new project. */
  function open(host, context) {
    el = host; ctx = context;
    d = context.edit ? fromProject(context.edit) : fresh(context.keep || {});
    render();
    // Anything changed since the page opened, and not yet saved? (Asked before leaving.)
    const start = snapshot();
    window.AdminDirty = () => !(d.save && d.save.res) && snapshot() !== start;
    el.scrollIntoView({ block: 'start' });
    if (d.edit && d.edit.cover) {
      ctx.api.file(`${d.edit.path}/${d.edit.cover}`).then(url => { d.currentCoverUrl = url; renderCover(); renderCard(); }).catch(() => {});
    }
  }

  const snapshot = () => JSON.stringify([d.course, d.assignment, d.newAssignment, d.semester, d.year, d.kind, d.files.length,
    d.sketchName, d.link, d.pictures.map(p => p.path), d.mediaCover, d.coverMode, !!d.coverFile, d.title, d.students, d.blurb,
    d.instructions, d.links, d.play, d.codeMode, d.codeUrl, d.live, d.note, d.show, d.consent, d.folder, d.replacing, d.deck && d.deck.name]);

  function fromProject(p) {
    return Object.assign(fresh(), {
      edit: p, course: p.course, assignment: p.assignment, kind: p.kind, folder: p.folder,
      semester: p.meta.semester || (p.ymlSha ? '' : fresh().semester), year: p.meta.year || (p.ymlSha ? '' : fresh().year),
      title: p.meta.title, students: p.meta.students.length ? p.meta.students.slice() : guessStudents(p),
      blurb: p.meta.blurb, instructions: p.meta.instructions.join('\n'), links: p.meta.links.map(l => ({ ...l })),
      play: p.meta.play !== false, live: p.meta.live || '', note: p.meta.note || '',
      codeMode: p.meta.code === 'none' ? 'none' : p.meta.code ? 'url' : '', codeUrl: p.meta.code && p.meta.code !== 'none' ? p.meta.code : '',
      show: p.meta.show, consent: p.meta.show,           // already shown: consent was given when it went up
      link: p.embed ? { url: p.embed.src, size: p.embed.size } : { url: '', size: '' },
      coverMode: p.cover ? 'keep' : p.kind === 'sketch' || p.kind === 'presentation' ? 'auto' : 'upload', replacing: false
    });
  }

  /* A folder named in the repo's pattern ("anna-f-tiling-f26") suggests its students. */
  function guessStudents(p) {
    const who = p.assignment ? p.folder.split(`-${p.assignment}`)[0] : '';
    const t = who.split('-');
    if (!who || t.length % 2 || t.some((w, i) => (i % 2 ? w.length !== 1 : w.length < 2))) return [];
    const names = [];
    for (let i = 0; i < t.length; i += 2) names.push(`${t[i][0].toUpperCase()}${t[i].slice(1)} ${t[i + 1].toUpperCase()}.`);
    return names;
  }

  const courseName = slug => (ctx.courses.find(c => c.slug === slug) || {}).name || slug;
  const assignmentsFor = slug => ctx.data.assignments[slug] || [];

  /* ---------- page ---------- */
  function render() {
    const testMode = ctx.data.branch && ctx.data.branch !== 'main';
    const e = d.edit;
    const heading = !e ? 'Add a project' : e.ymlSha && !e.problem ? `Edit: ${esc(e.meta.title || e.folder)}` : `Set up: ${esc(e.folder)}`;
    el.innerHTML = `
      <div class="add-head">
        <button class="btn btn-ghost" id="back">← Projects</button>
        <h2>${heading}</h2>
      </div>
      ${testMode ? `<p class="add-test">Test mode: saves go to the <b>${esc(ctx.data.branch)}</b> branch, not the site.</p>` : ''}
      ${e && e.problem ? `<p class="add-test">${esc(e.problem)}. Saving writes a fresh project.yml from this form.</p>` : ''}
      ${e && !e.ymlSha ? `<p class="add-test">This sketch is in the repo but has no project.yml yet, so it isn't on the site. Fill this in to set it up.</p>` : ''}

      <section class="add-sec" id="secWhere">
        <h3><span>1</span> Where it goes</h3>
        ${e ? `<p class="add-where">${esc(courseName(e.course))}${e.assignment ? ` · ${esc(((assignmentsFor(e.course).find(a => a.id === e.assignment)) || {}).title || e.assignment)}` : ''}
          <span class="hint">in <code>${esc(e.path)}</code>${window.repoFolderUrl(e.path, ctx.data.branch)
            ? ` · <a href="${esc(window.repoFolderUrl(e.path, ctx.data.branch))}" target="_blank" rel="noopener">Folder on GitHub ↗</a>` : ''}</span></p>` : ''}
        <div class="add-row"${e ? ' hidden' : ''}>
          <label>Course
            <select id="course"><option value="">Pick a course…</option>${ctx.courses.map(c =>
              `<option value="${esc(c.slug)}"${d.course === c.slug ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
          </label>
          <label>Assignment
            <select id="assignment"${d.course ? '' : ' disabled'}>${assignmentOptions()}</select>
          </label>
        </div>
        <div class="add-row">
          <label>Term
            <span class="add-term">
              <select id="semester"><option value="">No term</option>${['spring', 'summer', 'fall'].map(s =>
                `<option value="${s}"${d.semester === s ? ' selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select>
              <input id="year" type="number" min="2000" max="2100" value="${esc(d.year)}" aria-label="Year">
            </span>
          </label>
        </div>
        <div id="newAssignment" class="add-row"${d.assignment === '__new' ? '' : ' hidden'}>
          <label>New assignment's name <input id="naTitle" maxlength="60" value="${esc(d.newAssignment.title)}" placeholder="Generative Art"></label>
          <label class="wide">One-line description <span class="opt">optional</span>
            <input id="naBlurb" maxlength="300" value="${esc(d.newAssignment.blurb)}" placeholder="Make a piece of art that changes every time it runs."></label>
        </div>
      </section>

      <section class="add-sec" id="secWork">
        <h3><span>2</span> The work</h3>
        ${e ? '' : `<div class="add-kinds" role="radiogroup" aria-label="What kind of work">
          ${[['sketch', 'Sketch (p5 or py5)'], ['link', 'Link'], ['media', 'Pictures or video'], ['presentation', 'Presentation']].map(([k, label]) =>
            `<button type="button" role="radio" data-kind="${k}" aria-checked="${d.kind === k}">${label}</button>`).join('')}
        </div>`}
        <div id="workBody"></div>
      </section>

      <section class="add-sec" id="secDetails">
        <h3><span>3</span> Details</h3>
        <div class="add-row">
          <label class="wide">Title <input id="title" maxlength="100" value="${esc(d.title)}" placeholder="Tiled Gears"></label>
        </div>
        <label>Students <span class="opt">first name and last initial, like Noa P. Press Enter after each.</span>
          <div class="chips" id="chips">${chipsHtml()}<input id="studentInput" placeholder="${d.students.length ? 'Add another…' : 'Noa P.'}" aria-label="Add a student"></div>
          <span class="hint" id="studentHint"></span>
        </label>
        <label>What it is <span class="opt">a sentence or two</span>
          <textarea id="blurb" maxlength="400" rows="2" placeholder="2D gears turn in the background while 3D shapes spin in the foreground.">${esc(d.blurb)}</textarea>
          <span class="hint" id="blurbCount"></span>
        </label>
        <label id="howLabel">How to use it <span class="opt">optional, one step per line. Shown as "Try it" beside the project.</span>
          <textarea id="instructions" rows="3" placeholder="Move the mouse to steer&#10;Click to jump">${esc(d.instructions)}</textarea>
        </label>
        <div class="add-links" id="links"></div>
        <div class="add-onsite" id="onsite"></div>
      </section>

      <section class="add-sec" id="secPublish">
        <h3><span>4</span> Publish</h3>
        <div id="coverBody"></div>
        <label class="add-check"><input type="checkbox" id="show"${d.show ? ' checked' : ''}> Show it on the site</label>
        <label class="add-check add-consent" id="consentRow"${d.show ? '' : ' hidden'}>
          <input type="checkbox" id="consent"${d.consent ? ' checked' : ''}> The student(s) agreed to have this shown publicly</label>
        <p class="hint">Left unticked, it's saved to the repo but stays off the site.</p>
        <p class="add-err" id="assignOff" hidden>Its assignment is switched off, so nothing in it is on the site. Tick the
          assignment's "On the site" box in the Projects list to bring it back.</p>
        ${e ? '' : `<details class="add-adv"><summary>Advanced</summary>
          <label>Folder name <input id="folder" value="${esc(d.folder)}" pattern="[a-z0-9-]+"></label>
          <p class="hint" id="folderPath"></p>
        </details>`}
        <div class="add-preview">
          <p class="mono">How it'll look in its row</p>
          <div id="cardPreview"></div>
        </div>
        <div class="add-go">
          <ul id="missing" class="add-missing"></ul>
          <button class="btn btn-primary" id="publish">${e ? 'Save changes' : 'Publish'}</button>
        </div>
        <div id="saveStatus" aria-live="polite"></div>
      </section>
      ${e ? `<section class="add-sec" id="secOrganize">
        <h3><span>5</span> Move, rename or delete</h3>
        <div id="orgBody"></div>
      </section>` : ''}`;

    bind();
    if (e) window.AdminOrganize.project($('orgBody'), { api: ctx.api, data: ctx.data, courses: ctx.courses, project: e,
      dirty: () => !!(window.AdminDirty && window.AdminDirty()),
      done: info => { window.AdminDirty = null; ctx.onClose(true, info); } });
    renderWork(); renderLinks(); renderOnsite(); renderCover(); updateDerived();
  }

  function assignmentOptions() {
    if (!d.course) return '<option value="">Pick a course first</option>';
    return `<option value=""${d.assignment === '' ? ' selected' : ''}>No assignment (straight in the course)</option>` +
      assignmentsFor(d.course).map(a => `<option value="${esc(a.id)}"${d.assignment === a.id ? ' selected' : ''}>${esc(a.title)}</option>`).join('') +
      `<option value="__new"${d.assignment === '__new' ? ' selected' : ''}>New assignment…</option>`;
  }

  /* ---------- wiring ---------- */
  const $ = id => el.querySelector('#' + id);
  function bind() {
    $('back').addEventListener('click', () => {
      if (window.AdminDirty && window.AdminDirty() && !confirm('Leave without saving? What you\'ve entered here will be lost.')) return;
      ctx.onClose(false);
    });
    $('course').addEventListener('change', e => {
      d.course = e.target.value; d.assignment = '';
      $('assignment').innerHTML = assignmentOptions(); $('assignment').disabled = !d.course;
      $('newAssignment').hidden = true; updateDerived();
    });
    $('assignment').addEventListener('change', e => { d.assignment = e.target.value; $('newAssignment').hidden = d.assignment !== '__new'; renderOnsite(); updateDerived(); });
    $('naTitle').addEventListener('input', e => { d.newAssignment.title = e.target.value; updateDerived(); });
    $('naBlurb').addEventListener('input', e => { d.newAssignment.blurb = e.target.value; });
    $('semester').addEventListener('change', e => { d.semester = e.target.value; updateDerived(); });
    $('year').addEventListener('input', e => { d.year = Number(e.target.value) || ''; updateDerived(); });
    el.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', () => {
      d.kind = b.dataset.kind;
      el.querySelectorAll('[data-kind]').forEach(x => x.setAttribute('aria-checked', x === b));
      renderWork(); renderOnsite(); renderCover(); updateDerived();
    }));
    $('title').addEventListener('input', e => { d.title = e.target.value; updateDerived(); });
    const si = $('studentInput');
    si.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ',') && si.value.trim()) { e.preventDefault(); addStudent(si.value); si.value = ''; }
      else if (e.key === 'Backspace' && !si.value && d.students.length) { d.students.pop(); renderChips(); }
    });
    si.addEventListener('blur', () => { if (si.value.trim()) { addStudent(si.value); si.value = ''; } });
    $('chips').addEventListener('click', e => {
      const x = e.target.closest('[data-remove]');
      if (x) { d.students.splice(+x.dataset.remove, 1); renderChips(); } else si.focus();
    });
    $('blurb').addEventListener('input', e => { d.blurb = e.target.value; updateDerived(); });
    $('instructions').addEventListener('input', e => { d.instructions = e.target.value; updateDerived(); });
    $('show').addEventListener('change', e => { d.show = e.target.checked; $('consentRow').hidden = !d.show; updateDerived(); });
    $('consent').addEventListener('change', e => { d.consent = e.target.checked; updateDerived(); });
    if ($('folder')) $('folder').addEventListener('input', e => { d.folder = e.target.value.trim(); d.folderEdited = !!d.folder; updateDerived(); });
    $('publish').addEventListener('click', publish);
  }

  /* ---------- students ---------- */
  /* "noa p" -> "Noa P."; leaves anything else as typed, with a gentle hint. */
  function tidyName(raw) {
    const words = raw.trim().replace(/\s+/g, ' ').split(' ');
    const fixed = words.map(w => w.length === 1 || /^[a-z]\.$/i.test(w)
      ? w[0].toUpperCase() + '.' : w[0].toUpperCase() + w.slice(1));
    return fixed.join(' ');
  }
  function addStudent(raw) {
    raw.split(/,| and /).map(s => s.trim()).filter(Boolean).forEach(s => {
      if (d.students.length < 8) d.students.push(tidyName(s));
    });
    renderChips();
  }
  const chipsHtml = () => d.students.map((s, i) =>
    `<span class="chip">${esc(s)}<button type="button" data-remove="${i}" aria-label="Remove ${esc(s)}">×</button></span>`).join('');
  function renderChips() {
    $('chips').querySelectorAll('.chip').forEach(c => c.remove());
    $('studentInput').insertAdjacentHTML('beforebegin', chipsHtml());
    $('studentInput').placeholder = d.students.length ? 'Add another…' : 'Noa P.';
    const odd = d.students.filter(s => !/^\S+ [A-Z]\.?$/.test(s));
    $('studentHint').textContent = odd.length ? `Usually first name and last initial: check ${odd.join(', ')}.` : '';
    updateDerived();
  }

  /* ---------- links ---------- */
  function renderLinks() {
    $('links').innerHTML = `<p class="add-label">Links <span class="opt">optional: a write-up, a video, slides</span></p>` +
      d.links.map((l, i) => `<div class="add-link">
        <input data-l="${i}" data-k="label" maxlength="40" placeholder="Label" value="${esc(l.label)}">
        <input data-l="${i}" data-k="url" placeholder="https://…" value="${esc(l.url)}">
        <button type="button" class="btn btn-ghost" data-drop="${i}" aria-label="Remove link">×</button></div>`).join('') +
      (d.links.length < 6 ? `<button type="button" class="btn btn-ghost add-small" id="addLink">+ Add a link</button>` : '');
    $('links').querySelectorAll('[data-l]').forEach(i => i.addEventListener('input', e => {
      d.links[+e.target.dataset.l][e.target.dataset.k] = e.target.value; updateDerived();
    }));
    $('links').querySelectorAll('[data-drop]').forEach(b => b.addEventListener('click', () => { d.links.splice(+b.dataset.drop, 1); renderLinks(); updateDerived(); }));
    const add = $('addLink');
    if (add) add.addEventListener('click', () => { d.links.push({ label: '', url: '' }); renderLinks(); });
  }

  /* ---------- on the site: playable here, the code link, "See it in action" ---------- */
  function renderOnsite() {
    const box = $('onsite');
    const canPlay = d.kind === 'sketch' || d.kind === 'link';
    const auto = d.kind === 'sketch' ? "Automatic: the sketch's own code"
      : d.kind === 'link' ? 'Automatic: the p5 editor, for a p5 editor link' : 'Automatic: none';
    box.innerHTML = `<p class="add-label">On the site</p>
      ${canPlay ? `<label class="add-check"><input type="checkbox" id="play"${d.play ? ' checked' : ''}> Visitors can play it here</label>
        <p class="hint" style="margin:-4px 0 12px 24px">${d.play ? 'With a Play button and the "Try it" steps.'
          : 'Shown as its cover, with the links below. No Play button or "Try it" steps.'}</p>` : ''}
      <label>Code link <span class="opt">"View code" beside the project</span>
        <span class="add-code">
          <select id="codeMode">
            <option value=""${d.codeMode === '' ? ' selected' : ''}>${auto}</option>
            <option value="url"${d.codeMode === 'url' ? ' selected' : ''}>Link to…</option>
            <option value="none"${d.codeMode === 'none' ? ' selected' : ''}>No code link</option>
          </select>
          ${d.codeMode === 'url' ? `<input id="codeUrl" value="${esc(d.codeUrl)}" placeholder="https://github.com/… or https://editor.p5js.org/…" aria-label="Code link address">` : ''}
        </span></label>
      <label>See it in action <span class="opt">${d.kind === 'presentation'
        ? "optional: the finished project, if it runs online. A student's own link may stop working after they leave; the slides won't."
        : 'optional: a page where it runs, like itch.io or the p5 editor'}</span>
        <input id="liveUrl" value="${esc(d.live)}" placeholder="https://…"></label>
      ${canPlay ? `<label>Note under the sketch <span class="opt">optional: one line under it while it plays. Blank: ${
          inherited() ? 'the assignment\'s note' : isPython() ? 'the usual note for Python sketches' : 'no note'}</span>
        <input id="noteText" maxlength="200" value="${esc(d.note)}" placeholder="${esc(inherited() || (isPython() ? PY5_NOTE : ''))}"></label>` : ''}`;
    const play = $('play');
    if (play) play.addEventListener('change', e => { d.play = e.target.checked; renderOnsite(); updateDerived(); });
    $('codeMode').addEventListener('change', e => { d.codeMode = e.target.value; renderOnsite(); updateDerived(); if ($('codeUrl')) $('codeUrl').focus(); });
    if ($('codeUrl')) $('codeUrl').addEventListener('input', e => { d.codeUrl = e.target.value; updateDerived(); });
    $('liveUrl').addEventListener('input', e => { d.live = e.target.value; updateDerived(); });
    if ($('noteText')) $('noteText').addEventListener('input', e => { d.note = e.target.value; updateDerived(); });
    // The "Try it" steps only show on a playable project.
    $('howLabel').classList.toggle('add-dim', (canPlay && !d.play) || d.kind === 'presentation');
  }
  // The note under the player: this project's, else its assignment's, else (for a Python
  // sketch) the site's default, the same as PY5_NOTE in assets/js/stage.js.
  const PY5_NOTE = 'Written in Python (py5). It takes a few seconds to start the first time.';
  const inherited = () => ((assignmentsFor(d.course).find(a => a.id === d.assignment) || {}).note || '');
  const isPython = () => d.kind === 'sketch' && (d.edit && !d.replacing ? d.edit.files : d.files).some(f => /\.py$/i.test(f.path || ''));
  const onsiteMeta = () => ({
    play: d.kind === 'media' ? true : d.play,
    code: d.codeMode === 'none' ? 'none' : d.codeMode === 'url' ? d.codeUrl.trim() : '',
    live: d.live.trim(),
    note: d.kind === 'sketch' || d.kind === 'link' ? d.note.trim() : undefined
  });

  /* ---------- the work ---------- */
  function renderWork() {
    const body = $('workBody');
    // Editing: show what's there now; replacing it brings back the upload area.
    if (d.edit && !d.replacing && d.kind !== 'link') {
      const files = d.edit.files.filter(f => !/^project\.(ya?ml|json)$/i.test(f.path));
      const bytes = files.reduce((n, f) => n + (f.size || 0), 0);
      const live = d.edit.meta.show ? `../course.html?c=${encodeURIComponent(d.edit.course)}#${
        d.edit.assignment ? 'a=' + encodeURIComponent(d.edit.assignment) + '&' : ''}p=${encodeURIComponent(d.edit.folder)}` : '';
      body.innerHTML = `<div class="add-loaded">
        <p><b>${{ sketch: 'Sketch', presentation: 'Presentation' }[d.kind] || 'Pictures'} in the repo</b> · ${files.length} files · ${mb(bytes)}
          ${live ? `· <a href="${live}" target="_blank" rel="noopener">See it on the site ↗</a>` : ''}</p>
        <p class="hint">${files.slice(0, 8).map(f => esc(f.path)).join(', ')}${files.length > 8 ? `, and ${files.length - 8} more` : ''}</p>
        <p><button type="button" class="btn btn-ghost add-small" id="replaceWork">Replace with ${{ sketch: 'a new version of the sketch', presentation: 'a new version of the presentation' }[d.kind] || 'new pictures'}…</button></p>
      </div>`;
      $('replaceWork').addEventListener('click', () => { d.replacing = true; renderWork(); renderOnsite(); updateDerived(); });
      return;
    }
    renderUpload(body);
    if (d.edit && d.replacing && d.kind !== 'link') {
      body.insertAdjacentHTML('beforeend', '<p><button type="button" class="btn btn-ghost add-small" id="keepWork">Keep the files that are there now</button></p>');
      $('keepWork').addEventListener('click', () => { d.replacing = false; d.files = []; d.pictures = []; d.deck = null; renderWork(); renderOnsite(); updateDerived(); });
    }
  }

  function renderUpload(body) {
    if (d.kind === 'sketch') {
      body.innerHTML = d.files.length ? `
        <div class="add-loaded">
          <p><b>${esc(d.sketchName || 'Sketch')}</b> · ${d.files.length} files · ${mb(totalBytes())}${d.canvas ? ` · canvas ${esc(d.canvas)}` : ''}
            <button type="button" class="btn btn-ghost add-small" id="clearWork">Use a different sketch</button></p>
          ${totalBytes() > MAX_BYTES ? `<p class="add-err">That's over the 25 MB limit. A big game belongs on itch.io, added as a Link.</p>` : ''}
          <div class="add-stage" id="previewBox"></div>
          <p class="hint">This is the sketch running, as it will on the site. Click it to try it out.</p>
        </div>` : `
        <div class="drop" id="drop" tabindex="0">
          <p><b>Drop the sketch's zip here</b></p>
          <p class="hint">p5.js: in the p5 editor, File → Download. py5 (Python): zip the sketch's folder, with its .py files and any data folder. Or choose the zip, or the sketch's folder:</p>
          <p><label class="btn btn-ghost">Choose a zip<input type="file" id="zipInput" accept=".zip" hidden></label>
             <label class="btn btn-ghost">Choose a folder<input type="file" id="folderInput" webkitdirectory multiple hidden></label></p>
          ${d.workError ? `<p class="add-err">${esc(d.workError)}</p>` : ''}
        </div>`;
      if (d.files.length) {
        $('clearWork').addEventListener('click', () => { d.files = []; d.canvas = ''; d.sketchName = ''; renderWork(); renderOnsite(); updateDerived(); });
        showSketchPreview();
      } else {
        const drop = $('drop');
        drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
        drop.addEventListener('dragleave', () => drop.classList.remove('over'));
        drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) loadZip(f); });
        $('zipInput').addEventListener('change', e => e.target.files[0] && loadZip(e.target.files[0]));
        $('folderInput').addEventListener('change', e => loadFolder([...e.target.files]));
      }
    } else if (d.kind === 'presentation') {
      renderDeckUpload(body);
    } else if (d.kind === 'link') {
      const emb = embedFor(d.link.url);
      body.innerHTML = `
        <div class="add-row">
          <label class="wide">Link to the project
            <input id="linkUrl" value="${esc(d.link.url)}" placeholder="https://editor.p5js.org/you/sketches/AbC123, a Scratch project, an itch.io embed…"></label>
          <label>Canvas size <span class="opt">optional</span>
            <input id="linkSize" value="${esc(d.link.size)}" placeholder="400x400" pattern="\\d+x\\d+"></label>
        </div>
        ${emb && emb.note ? `<p class="add-err">${esc(emb.note)}</p>` : ''}
        ${emb ? `<p class="hint">Shown on the site from: ${esc(emb.src)}</p><div class="add-stage" id="previewBox"></div>` : ''}`;
      $('linkUrl').addEventListener('change', e => { d.link.url = e.target.value.trim(); renderWork(); renderOnsite(); updateDerived(); });
      $('linkSize').addEventListener('change', e => { d.link.size = e.target.value.trim().toLowerCase().replace(/\s/g, ''); renderWork(); });
      if (emb) showFrame({ src: emb.src }, sizeOf(d.link.size));
    } else {
      body.innerHTML = `
        <div class="drop" id="drop">
          <p><b>Add pictures or a video</b> <span class="hint">PNG, JPG, GIF, WebP, MP4</span></p>
          <p><label class="btn btn-ghost">Choose files<input type="file" id="mediaInput" accept="image/*,video/mp4,video/webm" multiple hidden></label></p>
        </div>
        ${d.pictures.length ? `<p class="add-label">Pick the cover</p><div class="add-pics">${d.pictures.map((p, i) => `
          <label class="add-pic${d.mediaCover === p.path ? ' is-cover' : ''}">
            <input type="radio" name="mediaCover" value="${esc(p.path)}"${d.mediaCover === p.path ? ' checked' : ''}>
            ${/\.(mp4|webm|mov)$/i.test(p.path) ? `<video src="${p.url}" muted></video>` : `<img src="${p.url}" alt="">`}
            <span>${esc(p.path)}</span>
            <button type="button" data-unpic="${i}" aria-label="Remove ${esc(p.path)}">×</button></label>`).join('')}</div>` : ''}`;
      $('mediaInput').addEventListener('change', e => { addPictures([...e.target.files]); e.target.value = ''; });
      body.querySelectorAll('input[name=mediaCover]').forEach(r => r.addEventListener('change', e => { d.mediaCover = e.target.value; renderWork(); renderOnsite(); updateDerived(); }));
      body.querySelectorAll('[data-unpic]').forEach(b => b.addEventListener('click', e => {
        e.preventDefault();
        const [gone] = d.pictures.splice(+b.dataset.unpic, 1);
        if (d.mediaCover === gone.path) d.mediaCover = (d.pictures[0] || {}).path || '';
        renderWork(); renderOnsite(); updateDerived();
      }));
    }
  }

  async function loadZip(file) {
    if (!/\.zip$/i.test(file.name)) { d.workError = 'That isn\'t a zip. Use File → Download in the p5 editor, or choose the sketch\'s folder.'; return renderWork(); }
    try {
      await script(JSZIP);
      const zip = await JSZip.loadAsync(file);
      const entries = Object.values(zip.files).filter(f => !f.dir && !JUNK.test(f.name));
      const files = await Promise.all(entries.map(async f => ({ path: f.name, bytes: await f.async('uint8array') })));
      useSketch(files, file.name.replace(/\.zip$/i, ''));
    } catch (e) {
      d.workError = 'That zip couldn\'t be opened. Try downloading it again.';
      renderWork();
    }
  }

  async function loadFolder(list) {
    const files = await Promise.all(list.filter(f => !JUNK.test(f.webkitRelativePath))
      .map(async f => ({ path: f.webkitRelativePath, bytes: new Uint8Array(await f.arrayBuffer()) })));
    useSketch(files, (list[0] && list[0].webkitRelativePath.split('/')[0]) || '');
  }

  /* Re-root at the sketch's folder: the shallowest index.html (a p5 download has one
     folder inside), or else a py5 sketch's Python file (AP CSP). */
  function useSketch(files, name) {
    const root = sketchRoots(files)[0];
    if (root === undefined) { d.workError = 'There\'s no index.html (p5.js) or py5 .py file in there. Is it a sketch? (Pictures go under "Pictures or video".)'; return renderWork(); }
    d.files = files.filter(f => f.path.startsWith(root)).map(f => ({ path: f.path.slice(root.length), bytes: f.bytes }))
      .filter(f => f.path && !f.path.split('/').some(p => p.startsWith('.')));
    const folderName = root.replace(/\/$/, '').split('/').pop();
    d.sketchName = folderName || name;
    d.canvas = canvasOf(d.files);
    d.workError = '';
    if (!d.title.trim() && d.sketchName) {
      d.title = d.sketchName.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();
      $('title').value = d.title;
    }
    renderWork(); renderCover(); updateDerived();
  }

  function canvasOf(files) {
    for (const f of files) {
      if (!/\.js$/i.test(f.path) || /(^|\/)p5[^/]*\.js$/i.test(f.path)) continue;
      const m = text(f.bytes).match(/createCanvas\s*\(\s*(\d+)\s*,\s*(\d+)/);
      if (m) return `${m[1]}x${m[2]}`;
    }
    // py5: size(600, 400), not text_size(...), and not in a comment.
    const main = py5Main(files);
    for (const f of files.filter(f => /\.py$/i.test(f.path)).sort((a, b) => (b.path === main) - (a.path === main))) {
      const m = text(f.bytes).replace(/#.*$/gm, '').match(/(?<![\w])(?:py5\.|self\.)?size\s*\(\s*(\d+)\s*,\s*(\d+)/);
      if (m) return `${m[1]}x${m[2]}`;
    }
    return '';
  }

  /* ---------- py5 (Python) sketches ----------
     AP CSP writes py5: Python with setup() and draw(). Its folder holds .py files (and
     maybe a data folder), no index.html; the work repo's site build writes the page that
     runs it. The same rules as build_manifest.py's py5_main(). */
  const PY5_HINT = /^\s*def\s+(setup|draw|settings)\s*\(|^\s*(import\s+py5|from\s+py5\s+import)\b|run_sketch\s*\(/m;
  function py5Main(files) {
    if (files.some(f => f.path === 'index.html')) return '';
    const top = files.filter(f => /^[^/]+\.py$/.test(f.path));
    const looks = f => PY5_HINT.test(text(f.bytes));
    const named = top.find(f => (f.path === 'sketch.py' || f.path === 'main.py') && looks(f));
    return (named || top.find(looks) || {}).path || '';
  }

  /* Where the sketches are in a set of files: each folder with an index.html, or with a
     py5 Python file, unless it sits inside another sketch. Shallowest first. */
  function sketchRoots(files) {
    const roots = new Set();
    for (const f of files) {
      const m = f.path.match(/^(.*\/)?([^/]+)$/), dir = m[1] || '', leaf = m[2];
      if (/^index\.html$/i.test(leaf)) roots.add(dir);
      else if (/\.py$/i.test(leaf) && PY5_HINT.test(text(f.bytes))) roots.add(dir);
    }
    return [...roots]
      .sort((x, y) => x.split('/').length - y.split('/').length || x.localeCompare(y))
      .filter((r, i, list) => !list.slice(0, i).some(o => r !== o && r.startsWith(o)));
  }

  /* A py5 sketch as one page for the preview: the work site's runtime (Python in the
     browser, and p5.js), with the sketch's own files handed over from memory. */
  function py5Document(files) {
    const W = String(window.ADMIN_CONFIG.WORK_BASE || '').replace(/\/?$/, '/');
    const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const given = {};
    for (const f of files) given[f.path] = `data:${mimeOf(f.path)};base64,${base64(f.bytes)}`;
    const list = files.map(f => f.path).filter(p => !/^(project\.(ya?ml|json)|cover\.[^/]+)$/i.test(p));
    return `<!DOCTYPE html><html><head><meta charset="utf-8">
<script>window.PY5_FILES = ${JSON.stringify(given).replace(/</g, '\\u003c')};</script>
<script src="${attr(W)}runtime/touch.js"></script>
<script src="${attr(W)}runtime/p5/p5.js"></script></head><body>
<script src="${attr(W)}runtime/py5/py5.js" data-main="${attr(py5Main(files))}" data-files="${attr(JSON.stringify(list))}"></script>
</body></html>`;
  }

  function addPictures(list) {
    for (const f of list) {
      if (!PICTURE.test(f.name) || d.pictures.some(p => p.path === f.name)) continue;
      d.pictures.push({ path: f.name.replace(/[^\w\-. ()]/g, '-'), file: f, url: URL.createObjectURL(f) });
    }
    if (!d.mediaCover && d.pictures[0]) d.mediaCover = d.pictures[0].path;
    renderWork(); renderOnsite(); updateDerived();
  }

  /* ---------- a presentation ----------
     A copy is kept in the repo, never a link: Google Slides and Canva links belong to
     the student's account and stop working when it closes. A PDF (all of them export
     one) becomes slide pictures on the site; an HTML presentation runs like a sketch. */
  function renderDeckUpload(body) {
    const k = d.deck;
    body.innerHTML = k ? `
      <div class="add-loaded">
        <p><b>${esc(k.name)}</b> <span id="deckInfo">· ${k.type === 'pdf' ? `PDF${k.pages ? ` · ${k.pages} slides` : ''}` : `HTML presentation · ${k.files.length} files`} · ${mb(deckBytes())}</span>
          <button type="button" class="btn btn-ghost add-small" id="clearDeck">Use a different file</button></p>
        ${deckBiggestFile() > FILE_MAX ? `<p class="add-err">${k.type === 'pdf' ? 'This PDF' : 'One file in this presentation'} is ${mb(deckBiggestFile())}, and GitHub won't take a file over 35 MB from the dashboard.
            ${k.type === 'pdf' ? 'From Canva, download "PDF Standard" rather than "PDF Print", which is much smaller.' : ''}
            ${k.type === 'pdf' ? 'Otherwise, w' : 'W'}hoever manages the student-work repo can add it with git, which allows up to 100 MB (its README says how); you can then fill in its details here with Edit.</p>`
          : deckBytes() > DECK_MAX ? `<p class="add-err">That's over 100 MB, the most for one presentation.</p>`
          : deckBytes() > MAX_BYTES ? `<p class="hint">A big presentation: ${mb(deckBytes())}. That's fine, but the whole site holds 1 GB, so smaller is kinder. On the site it waits for a click before loading.</p>` : ''}
        ${k.type === 'html' && d.coverMode === 'auto' && deckBytes() > MAX_BYTES ? `<p class="hint">A big presentation can take a while to start, so its automatic cover may come out as its loading screen. If you have a picture of its title slide, upload it under "Cover" below.</p>` : ''}
        ${k.external && k.external.length ? `<p class="add-err">This presentation loads files from other websites (${esc(k.external.join(', '))}).
          It works now, but those parts will break if the sites change. Its PDF would last longer.</p>` : ''}
        <div class="add-stage add-deck" id="previewBox"></div>
        ${k.type === 'pdf' ? `<p class="add-deckctl"><button type="button" class="btn btn-ghost add-small" id="deckPrev">‹ Previous</button>
          <span id="deckAt" aria-live="polite"></span>
          <button type="button" class="btn btn-ghost add-small" id="deckNext">Next ›</button></p>`
          : deckBytes() > PREVIEW_MAX ? '' : '<p class="hint">The presentation running, as it will on the site. Click it, then use the arrow keys.</p>'}
      </div>` : `
      <div class="drop" id="drop" tabindex="0">
        <p><b>Drop the presentation here:</b> a PDF, an HTML file, or an HTML presentation's zip or folder</p>
        <p class="hint">Google Slides: File → Download → PDF document. Canva: Share → Download → PDF Standard.
          PowerPoint or Keynote: export or save as PDF.</p>
        <p class="hint">A copy is kept here rather than a link: links to Google Slides and Canva stop working when the
          student's school account closes.</p>
        <p><label class="btn btn-ghost">Choose a PDF or HTML file<input type="file" id="pdfInput" accept=".pdf,application/pdf,.html,.htm,text/html" hidden></label>
           <label class="btn btn-ghost">Choose a zip<input type="file" id="deckZip" accept=".zip" hidden></label>
           <label class="btn btn-ghost">Choose a folder<input type="file" id="deckFolder" webkitdirectory multiple hidden></label></p>
        ${d.workError ? `<p class="add-err">${esc(d.workError)}</p>` : ''}
      </div>`;
    if (k) {
      $('clearDeck').addEventListener('click', () => { d.deck = null; renderWork(); renderOnsite(); updateDerived(); });
      if ($('deckPrev')) {
        $('deckPrev').addEventListener('click', () => { d.deckAt = Math.max(1, d.deckAt - 1); showDeckPreview(); });
        $('deckNext').addEventListener('click', () => { d.deckAt = Math.min(k.pages || 1, d.deckAt + 1); showDeckPreview(); });
      }
      showDeckPreview();
      return;
    }
    const drop = $('drop');
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) loadDeckFile(f); });
    $('pdfInput').addEventListener('change', e => e.target.files[0] && loadDeckFile(e.target.files[0]));
    $('deckZip').addEventListener('change', e => e.target.files[0] && loadDeckFile(e.target.files[0]));
    $('deckFolder').addEventListener('change', e => {
      const list = [...e.target.files].filter(f => !JUNK.test(f.webkitRelativePath));
      Promise.all(list.map(async f => ({ path: f.webkitRelativePath, bytes: new Uint8Array(await f.arrayBuffer()) })))
        .then(files => useDeck(files, (list[0] && list[0].webkitRelativePath.split('/')[0]) || 'Presentation'));
    });
  }

  async function loadDeckFile(file) {
    const ext = ((file.name.match(/\.([^.]+)$/) || [])[1] || '').toLowerCase();
    d.workError = '';
    if (ext === 'pdf') {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (text(bytes.subarray(0, 5)) !== '%PDF-') { d.workError = 'That file isn\'t a PDF. Try downloading it again.'; return renderWork(); }
      return usePdf(bytes, file.name);
    }
    if (ext === 'html' || ext === 'htm') {             // a presentation that's all one page
      return useDeck([{ path: 'index.html', bytes: new Uint8Array(await file.arrayBuffer()) }], file.name.replace(/\.html?$/i, ''));
    }
    if (ext === 'zip') {
      try {
        await script(JSZIP);
        const zip = await JSZip.loadAsync(file);
        const entries = Object.values(zip.files).filter(f => !f.dir && !JUNK.test(f.name));
        return useDeck(await Promise.all(entries.map(async f => ({ path: f.name, bytes: await f.async('uint8array') }))), file.name.replace(/\.zip$/i, ''));
      } catch (e) { d.workError = 'That zip couldn\'t be opened. Try downloading it again.'; return renderWork(); }
    }
    d.workError = ['pptx', 'ppt', 'key', 'odp'].includes(ext)
      ? 'That\'s a PowerPoint or Keynote file. Save or export it as a PDF first, then add the PDF.'
      : 'Add a PDF, an HTML file, or an HTML presentation\'s zip or folder.';
    renderWork();
  }

  function usePdf(bytes, name) {
    d.deck = { type: 'pdf', name, bytes, pages: 0 };
    d.deckAt = 1;
    titleFromFile(name);
    renderWork(); renderCover(); updateDerived();
  }

  /* A zip or folder: an HTML presentation (re-rooted at its shallowest index.html, as
     for a sketch), or else a PDF inside it. */
  function useDeck(files, name) {
    const index = files.filter(f => /(^|\/)index\.html?$/i.test(f.path)).sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0];
    if (!index) {
      const pdf = files.find(f => /\.pdf$/i.test(f.path));
      if (pdf) return usePdf(pdf.bytes, pdf.path.split('/').pop());
      d.workError = 'There\'s no index.html or PDF in there. Add the presentation\'s PDF, or its HTML folder.';
      return renderWork();
    }
    const root = index.path.slice(0, index.path.lastIndexOf('/') + 1);
    const deckFilesNow = files.filter(f => f.path.startsWith(root)).map(f => ({ path: f.path.slice(root.length), bytes: f.bytes }))
      .filter(f => f.path && !f.path.split('/').some(p => p.startsWith('.')))
      .map(f => (/^index\.html?$/i.test(f.path) ? { ...f, path: 'index.html' } : f));
    d.deck = { type: 'html', name: root.replace(/\/$/, '').split('/').pop() || name, files: deckFilesNow, external: externalHosts(deckFilesNow) };
    titleFromFile(d.deck.name);
    renderWork(); renderCover(); updateDerived();
  }

  /* Other websites an HTML presentation loads things from (scripts, styles, fonts, pictures). */
  function externalHosts(files) {
    const hosts = new Set();
    for (const f of files) {
      if (!/\.(html?|css)$/i.test(f.path)) continue;
      const t = text(f.bytes);
      for (const m of t.matchAll(/<(?:script|link|img|iframe|video|audio|source)\b[^>]*?\s(?:src|href)\s*=\s*["'](?:https?:)?\/\/([^/"'?#\s]+)/gi)) hosts.add(m[1].toLowerCase());
      for (const m of t.matchAll(/(?:url\(\s*["']?|@import\s+["'])(?:https?:)?\/\/([^/"')\s]+)/gi)) hosts.add(m[1].toLowerCase());
    }
    return [...hosts];
  }

  function titleFromFile(name) {
    if (d.title.trim() || !name) return;
    d.title = name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if ($('title')) $('title').value = d.title;
  }

  async function showDeckPreview() {
    const box = $('previewBox'), k = d.deck;
    if (!box || !k) return;
    if (k.type === 'html' && deckBytes() > PREVIEW_MAX) {
      box.style.height = '';
      box.innerHTML = `<p class="hint" style="padding:14px 16px;color:#ddd">Too big to preview here (${mb(deckBytes())}). It plays on the site once it's published.</p>`;
      return;
    }
    if (k.type === 'html') return showFrame({ srcdoc: sketchDocument(k.files) }, [1280, 720], box);
    const ticket = k.ticket = (k.ticket || 0) + 1;     // quick clicks: only the latest page is drawn
    try {
      await loadPdfJs();
      if (!k.doc) {
        k.doc = await window.pdfjsLib.getDocument({ data: k.bytes.slice() }).promise;   // pdf.js keeps what it's given: pass a copy
        k.pages = k.doc.numPages;
        if ($('deckInfo')) $('deckInfo').textContent = `· PDF · ${k.pages} slides · ${mb(deckBytes())}`;
      }
      const page = await k.doc.getPage(d.deckAt);
      const vp = page.getViewport({ scale: 1 });
      const w = box.clientWidth || 640, scale = (w / vp.width) * (window.devicePixelRatio || 1);
      const canvas = document.createElement('canvas');
      const view = page.getViewport({ scale });
      canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
      canvas.className = 'add-deckpage';
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: view }).promise;
      if (ticket !== k.ticket || !box.isConnected) return;
      box.style.height = '';
      box.replaceChildren(canvas);
      if ($('deckAt')) $('deckAt').textContent = `Slide ${d.deckAt} of ${k.pages}`;
      if ($('deckPrev')) { $('deckPrev').disabled = d.deckAt <= 1; $('deckNext').disabled = d.deckAt >= k.pages; }
    } catch (e) {
      box.innerHTML = '<p class="add-err" style="padding:12px">That PDF couldn\'t be opened here. It may be damaged or locked with a password; try downloading it again.</p>';
    }
  }

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = PDFJS;
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; res(); };
      s.onerror = () => rej(new Error('pdf.js'));
      document.head.appendChild(s);
    });
  }

  const deckBiggestFile = () => !d.deck ? 0 : d.deck.type === 'pdf' ? d.deck.bytes.length : Math.max(0, ...d.deck.files.map(f => f.bytes.length));
  const deckBytes = () => !d.deck ? 0 : d.deck.type === 'pdf' ? d.deck.bytes.length : d.deck.files.reduce((n, f) => n + f.bytes.length, 0);
  // What's saved: the PDF as slides.pdf, or the HTML presentation in deck/.
  const deckFiles = () => d.deck.type === 'pdf'
    ? [{ path: 'slides.pdf', bytes: d.deck.bytes }]
    : d.deck.files.map(f => ({ path: 'deck/' + f.path, bytes: f.bytes }));

  /* ---------- previews ---------- */
  function showSketchPreview() {
    showFrame({ srcdoc: sketchDocument(d.files) }, sizeOf(d.canvas));
  }

  /* A frame sized to the canvas, scaled to fit the preview box like the site's stage. */
  function showFrame(source, size, box = $('previewBox')) {
    if (!box) return;
    const f = document.createElement('iframe');
    // An uploaded sketch runs walled off, so student code can't reach the dashboard.
    // Links (p5 editor, Scratch…) are other sites already, and need their usual permissions.
    // allow-modals: a py5 sketch's input() can fall back to the browser's question box.
    if (source.srcdoc) f.setAttribute('sandbox', 'allow-scripts allow-pointer-lock allow-modals');
    else f.allowFullscreen = true;
    f.setAttribute('scrolling', 'no');
    f.title = 'Preview';
    if (source.srcdoc) f.srcdoc = source.srcdoc; else f.src = source.src;
    box.replaceChildren(f);
    const fit = () => {
      const w = box.clientWidth, maxH = Math.min(520, window.innerHeight * 0.6);
      if (size) {
        const k = Math.min(w / size[0], maxH / size[1], MAX_ZOOM);
        Object.assign(f.style, { width: size[0] + 'px', height: size[1] + 'px', transform: `scale(${k})` });
        box.style.height = Math.round(size[1] * k) + 'px';
        f.parentElement.style.setProperty('--fw', Math.round(size[0] * k) + 'px');
      } else {
        Object.assign(f.style, { width: '100%', height: '100%', transform: '' });
        box.style.height = Math.round(Math.min(maxH, w / 1.6)) + 'px';
        f.parentElement.style.setProperty('--fw', '100%');
      }
    };
    fit();
    new ResizeObserver(fit).observe(box);
  }

  /* The sketch as one self-contained page: its scripts and styles inlined, and its
     other files (images, sounds, data) answered from memory when the sketch asks
     for them, so it runs here exactly as it will once it's saved. */
  function sketchDocument(files) {
    if (py5Main(files)) return py5Document(files);
    const byPath = new Map(files.map(f => [f.path.toLowerCase(), f]));
    const local = ref => {
      if (/^(https?:|data:|blob:|\/\/)/i.test(ref)) return null;
      try { return byPath.get(decodeURIComponent(new URL(ref, 'https://x/').pathname.slice(1)).toLowerCase()) || null; }
      catch (e) { return null; }
    };
    let html = text(byPath.get('index.html').bytes);
    html = html.replace(/<script\b([^>]*?)\ssrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (m, a, src, b) => {
      const f = local(src);
      return f ? `<script${a}${b}>${text(f.bytes).replace(/<\/script/gi, '<\\/script')}</script>` : m;
    });
    html = html.replace(/<link\b([^>]*?)\shref\s*=\s*["']([^"']+)["']([^>]*)>/gi, (m, a, href, b) => {
      const f = /stylesheet/i.test(a + b) && local(href);
      return f ? `<style>${text(f.bytes)}</style>` : m;
    });
    const assets = {};
    for (const f of files) if (!/\.(html?|js|css)$/i.test(f.path)) assets[f.path.toLowerCase()] = `data:${mimeOf(f.path)};base64,${base64(f.bytes)}`;
    const shim = `<script>(${assetShim.toString()})(${JSON.stringify(assets)});</script>`;
    return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, h => h + shim) : shim + html;
  }

  /* Runs inside the preview: point the sketch's own file loads at the copies in memory. */
  function assetShim(A) {
    const look = u => {
      try {
        u = typeof u === 'string' ? u : String((u && u.url) || u);
        if (/^(https?:|data:|blob:|\/\/)/i.test(u)) return null;
        return A[decodeURIComponent(new URL(u, 'https://x/').pathname.slice(1)).toLowerCase()] || null;
      } catch (e) { return null; }
    };
    const f0 = window.fetch;
    window.fetch = function (u, o) { return f0.call(this, look(u) || u, o); };
    const x0 = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, u, ...r) { return x0.call(this, m, look(u) || u, ...r); };
    [HTMLImageElement, HTMLMediaElement, HTMLSourceElement].forEach(C => {
      const p = Object.getOwnPropertyDescriptor(C.prototype, 'src');
      if (p && p.set) Object.defineProperty(C.prototype, 'src', { ...p, set(v) { p.set.call(this, look(v) || v); } });
    });
  }

  /* p5 editor, Scratch and CodePen links become their embeddable versions. */
  function embedFor(url) {
    let u;
    try { u = new URL(url); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    let m = u.href.match(/^https?:\/\/editor\.p5js\.org\/([^/]+)\/(?:sketches|full|embed)\/([\w-]+)/i);
    if (m) return { src: `https://editor.p5js.org/${m[1]}/full/${m[2]}` };
    m = u.href.match(/scratch\.mit\.edu\/projects\/(\d+)/i);
    if (m) return { src: `https://scratch.mit.edu/projects/${m[1]}/embed` };
    m = u.href.match(/codepen\.io\/([^/]+)\/(?:pen|full|embed)\/(\w+)/i);
    if (m) return { src: `https://codepen.io/${m[1]}/embed/${m[2]}?default-tab=result` };
    const src = u.href.replace(/^http:/i, 'https:');
    if (/(^|\.)itch\.io$/i.test(u.hostname) && !/^\/embed/.test(u.pathname)) {
      return { src, note: 'For itch.io, use the address from the game\'s "Embed game" settings, not its page. Its page won\'t play inside another site.' };
    }
    return { src };
  }

  /* ---------- cover ---------- */
  function renderCover() {
    const body = $('coverBody');
    if (d.kind === 'media' && (!d.edit || d.replacing)) { body.innerHTML = `<p class="hint">Cover: the picture you picked above.</p>`; return; }
    const auto = d.kind === 'sketch' || d.kind === 'presentation', has = d.edit && d.edit.cover;
    const made = d.kind === 'presentation' ? 'its first slide' : 'a screenshot of the sketch';
    if (!auto && d.coverMode === 'auto') d.coverMode = 'upload';
    if (!has && d.coverMode === 'keep') d.coverMode = auto ? 'auto' : 'upload';
    body.innerHTML = `<p class="add-label">Cover <span class="opt">the picture in the rows</span></p>
      ${has ? `<label class="add-check"><input type="radio" name="coverMode" value="keep"${d.coverMode === 'keep' ? ' checked' : ''}>
        Keep this one ${d.currentCoverUrl ? `<img class="add-coverthumb" src="${d.currentCoverUrl}" alt="">` : ''}
        <span class="hint">${esc(d.edit.cover)}</span></label>` : ''}
      ${auto ? `<label class="add-check"><input type="radio" name="coverMode" value="auto"${d.coverMode === 'auto' ? ' checked' : ''}>
        ${has ? `Remove it: a new cover is made from ${made} when it's saved` : `Automatic: ${made}, made when it's published`}</label>` : ''}
      <label class="add-check"><input type="radio" name="coverMode" value="upload"${d.coverMode === 'upload' ? ' checked' : ''}>
        ${auto ? 'Upload a picture instead' : 'Upload a picture (recommended: a link can\'t be screenshotted automatically)'}</label>
      ${d.coverMode === 'upload' ? `<p><label class="btn btn-ghost add-small">${d.coverFile ? 'Replace picture' : 'Choose a picture'}
        <input type="file" id="coverInput" accept="image/*,video/mp4" hidden></label>
        ${d.coverFile ? `<img class="add-coverthumb" src="${d.coverFile.url}" alt=""> ${esc(d.coverFile.file.name)}` : ''}</p>` : ''}`;
    body.querySelectorAll('input[name=coverMode]').forEach(r => r.addEventListener('change', e => { d.coverMode = e.target.value; renderCover(); updateDerived(); }));
    const ci = $('coverInput');
    if (ci) ci.addEventListener('change', e => {
      const f = e.target.files[0];
      if (f) { d.coverFile = { file: f, url: URL.createObjectURL(f) }; renderCover(); updateDerived(); }
    });
  }

  /* ---------- derived: folder, preview card, what's missing ---------- */
  function slugify(s, max = 60) {
    return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
  }
  const assignmentId = () => d.assignment === '__new' ? slugify(d.newAssignment.title, 40) : d.assignment;
  const assignmentTitle = () => d.assignment === '__new' ? d.newAssignment.title.trim()
    : (assignmentsFor(d.course).find(a => a.id === d.assignment) || {}).title || '';
  function autoFolder() {
    const term = ({ spring: 's', summer: 'su', fall: 'f' }[d.semester] || '') + String(d.year || '').slice(-2);
    return slugify([d.students.map(s => slugify(s)).join('-'), assignmentId() || slugify(d.title, 30), term].filter(Boolean).join('-'), 80);
  }

  function updateDerived() {
    if (!d.folderEdited) { d.folder = autoFolder(); if ($('folder')) $('folder').value = d.folder; }
    const dir = [d.course, assignmentId()].filter(Boolean).join('/');
    if ($('folderPath')) $('folderPath').textContent = d.course ? `Saved in the repo at ${dir}/${d.folder || '…'} (a number is added if that's taken)` : '';
    $('blurbCount').textContent = d.blurb ? `${d.blurb.length} / 400` : '';
    renderCard();
    const missing = problems();
    $('missing').innerHTML = missing.map(m => `<li>${esc(m)}</li>`).join('');
    $('assignOff').hidden = (assignmentsFor(d.course).find(a => a.id === assignmentId()) || {}).show !== false;
    $('publish').disabled = !!missing.length || (d.save && d.save.state === 'saving');
  }

  function problems() {
    const p = [];
    const uploading = !d.edit || d.replacing;      // editing keeps the files unless replaced
    if (!d.course) p.push('Pick a course');
    if (d.assignment === '__new' && !slugify(d.newAssignment.title)) p.push('Name the new assignment');
    if (uploading && d.kind === 'sketch' && !d.files.length) p.push(d.edit ? 'Add the new version of the sketch, or keep the files that are there' : 'Add the sketch');
    if (uploading && d.kind === 'sketch' && totalBytes() > MAX_BYTES) p.push('Make the sketch smaller than 25 MB');
    if (d.kind === 'link' && !embedFor(d.link.url)) p.push('Add the link');
    if (d.kind === 'link' && d.link.size && !/^\d+x\d+$/.test(d.link.size)) p.push('Write the canvas size like 400x400');
    if (uploading && d.kind === 'media' && !d.pictures.length) p.push(d.edit ? 'Add the new pictures, or keep the ones that are there' : 'Add a picture or video');
    if (uploading && d.kind === 'presentation' && !d.deck) p.push(d.edit ? 'Add the new version of the presentation, or keep the one that\'s there' : 'Add the presentation');
    if (uploading && d.kind === 'presentation' && d.deck && deckBytes() > DECK_MAX) p.push('Make the presentation smaller than 100 MB');
    if (uploading && d.kind === 'presentation' && d.deck && deckBiggestFile() > FILE_MAX) p.push('A file in it is over 35 MB (see the note above)');
    if (d.edit && d.edit.cover && d.coverMode === 'upload' && !d.coverFile && !(d.kind === 'media' && d.replacing)) {
      p.push('Choose the new cover picture, or keep the current cover');
    }
    if (!d.title.trim()) p.push('Add a title');
    if (!d.students.length) p.push('Add the student(s)');
    if (d.links.some(l => (l.label || l.url) && (!l.label.trim() || !/^https?:\/\/\S+$/i.test(l.url.trim())))) p.push('Finish or remove the half-filled link');
    if (d.codeMode === 'url' && !/^https?:\/\/\S+$/i.test(d.codeUrl.trim())) p.push('Add the code link (https://…), or pick Automatic');
    if (d.live.trim() && !/^https?:\/\/\S+$/i.test(d.live.trim())) p.push('Write the "See it in action" link as a full address (https://…)');
    if (d.show && !d.consent) p.push('Confirm the students agreed, or untick "Show it on the site"');
    if (d.folderEdited && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.folder)) p.push('Fix the folder name (lowercase letters, numbers and dashes)');
    return p;
  }

  function renderCard() {
    const cover = d.kind === 'media' && (!d.edit || d.replacing) ? (d.pictures.find(p => p.path === d.mediaCover) || {}).url
      : d.coverMode === 'upload' && d.coverFile ? d.coverFile.url
      : (d.coverMode === 'keep' || d.kind === 'media') && d.currentCoverUrl ? d.currentCoverUrl : '';
    const term = [d.semester ? d.semester[0].toUpperCase() + d.semester.slice(1) : '', d.year].filter(Boolean).join(' ');
    const by = [joinNames(d.students) || 'Student names', assignmentTitle(), term].filter(Boolean).join(' · ');
    const playable = (d.kind === 'sketch' || d.kind === 'link') && d.play;
    $('cardPreview').innerHTML = `<article class="work-card">
      <div class="work-thumb">${cover ? `<img class="work-media" src="${cover}" alt="">`
        : `<span class="work-media work-media-blank"><span>${esc(d.title || 'Title')}</span></span>`}
        ${playable ? '<span class="play-chip">Play</span>' : d.kind === 'presentation' ? '<span class="play-chip is-slides">Slides</span>' : ''}</div>
      <div class="work-body"><h5>${esc(d.title || 'Title')}</h5><span class="by">${esc(by)}</span></div>
    </article>
    ${d.kind === 'sketch' && d.coverMode === 'auto' ? '<p class="hint">The screenshot replaces the title once it\'s published.</p>' : ''}`;
  }

  function joinNames(n) {
    return n.length <= 2 ? n.join(' and ') : `${n.slice(0, -1).join(', ')}, and ${n[n.length - 1]}`;
  }

  /* ---------- publishing ---------- */
  async function publish() {
    if (problems().length) return;
    d.save = { state: 'saving' };
    renderSave(); updateDerived();
    try {
      const body = await payload();
      const res = await ctx.api.api(d.edit ? '/project' : '/projects', { method: 'POST', body: JSON.stringify(body) });
      d.save = { state: 'saved', res };
      // Saved: back to the list, which highlights it and follows its publishing.
      ctx.onClose(true, {
        what: d.edit ? 'edit' : 'add', title: d.title.trim(), kind: d.kind,
        course: d.course, assignment: assignmentId(), semester: d.semester, year: d.year,
        paths: [res.path || d.edit.path], show: d.show, commit: res.commit, published: res.published, branch: res.branch
      });
    } catch (e) {
      d.save = { state: 'error', e };
      renderSave(); updateDerived();
    }
  }

  async function payload() {
    if (d.edit) return editPayload();
    const body = {
      course: d.course,
      assignment: d.assignment === '__new' ? { title: d.newAssignment.title.trim(), blurb: d.newAssignment.blurb.trim() }
        : { id: d.assignment },
      kind: d.kind,
      folder: d.folderEdited ? d.folder : '',
      meta: {
        title: d.title.trim(), students: d.students, year: d.year || null, semester: d.semester,
        blurb: d.blurb.trim(), instructions: d.instructions.split('\n').map(s => s.trim()).filter(Boolean),
        links: d.links.filter(l => l.label.trim() || l.url.trim()).map(l => ({ label: l.label.trim(), url: l.url.trim() })),
        show: d.show, consent: d.consent, ...onsiteMeta()
      },
      files: []
    };
    if (d.kind === 'sketch') body.files = await sendFiles(d.files);
    if (d.kind === 'presentation') body.files = await sendFiles(deckFiles());
    if (d.kind === 'link') body.embed = { src: embedFor(d.link.url).src, size: d.link.size };
    if (d.kind === 'media') {
      const list = [];
      for (const p of d.pictures) {
        const bytes = new Uint8Array(await p.file.arrayBuffer());
        if (p.path === d.mediaCover) body.cover = await sendCover(p.path, bytes);
        else list.push({ path: p.path, bytes });
      }
      body.files = await sendFiles(list);
    } else if (d.coverMode === 'upload' && d.coverFile) {
      body.cover = await sendCover(d.coverFile.file.name, new Uint8Array(await d.coverFile.file.arrayBuffer()));
    }
    return body;
  }

  /* An edit: the details always; new files, cover or link only when changed. ymlSha
     lets the server refuse the save if someone changed the project meanwhile. */
  async function editPayload() {
    const body = {
      path: d.edit.path, ymlSha: d.edit.ymlSha,
      meta: {
        title: d.title.trim(), students: d.students, year: d.year || null, semester: d.semester,
        blurb: d.blurb.trim(), instructions: d.instructions.split('\n').map(s => s.trim()).filter(Boolean),
        links: d.links.filter(l => l.label.trim() || l.url.trim()).map(l => ({ label: l.label.trim(), url: l.url.trim() })),
        show: d.show, consent: d.consent, ...onsiteMeta()
      }
    };
    if (d.kind === 'link') body.embed = { src: embedFor(d.link.url).src, size: d.link.size };
    if (d.replacing && d.kind === 'sketch') body.replace = await sendFiles(d.files);
    if (d.replacing && d.kind === 'presentation' && d.deck) body.replace = await sendFiles(deckFiles());
    if (d.replacing && d.kind === 'media') {
      const list = [];
      for (const p of d.pictures) {
        const bytes = new Uint8Array(await p.file.arrayBuffer());
        if (p.path === d.mediaCover) body.cover = await sendCover(p.path, bytes);
        else list.push({ path: p.path, bytes });
      }
      body.replace = await sendFiles(list);
    } else if (d.coverMode === 'upload' && d.coverFile) {
      body.cover = await sendCover(d.coverFile.file.name, new Uint8Array(await d.coverFile.file.arrayBuffer()));
    } else if (d.coverMode === 'auto' && d.edit.cover) {
      body.removeCover = true;
    }
    return body;
  }

  /* ---------- sending files ----------
     A big file doesn't travel inside the save: the dashboard's server (on Cloudflare's
     free plan) has too little memory and time for a request holding, say, a 20 MB
     PDF. Each one is uploaded on its own first, passed straight through to GitHub and
     named by its git id; the save then refers to it by that id. Small text files
     (sketch.js, index.html) come along with the save as text. Files GitHub already
     has, like the same p5.js as before, aren't sent again. */
  const INLINE_MAX = 64 * 1024;
  const strictUtf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  function asText(path, bytes) {
    if (bytes.length > INLINE_MAX || PICTURE.test(path) || /\.pdf$/i.test(path)) return null;
    try { return strictUtf8.decode(bytes); } catch (e) { return null; }
  }
  async function gitSha(bytes) {
    const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
    const all = new Uint8Array(head.length + bytes.length);
    all.set(head); all.set(bytes, head.length);
    return [...new Uint8Array(await crypto.subtle.digest('SHA-1', all))].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  const saving = note => { d.save = { state: 'saving', note }; renderSave(); };
  async function sendFiles(list) {             // [{ path, bytes }] -> [{ path, content } | { path, sha }]
    const out = [], need = new Map();
    for (const f of list) {
      const text = asText(f.path, f.bytes);
      if (text !== null) { out.push({ path: f.path, content: text }); continue; }
      const sha = await gitSha(f.bytes);
      need.set(sha, f.bytes);
      out.push({ path: f.path, sha });
    }
    if (!need.size) return out;
    saving('Getting the files ready…');
    const { missing } = await ctx.api.api('/blobs/check', { method: 'POST', body: JSON.stringify({ shas: [...need.keys()] }) });
    for (let i = 0; i < missing.length; i++) {
      saving(`Uploading ${missing.length === 1 ? 'the file' : `file ${i + 1} of ${missing.length}`} (${mb(need.get(missing[i]).length)})…`);
      await retry(() => ctx.api.api('/blobs?sha=' + missing[i], { method: 'POST', body: base64(need.get(missing[i])) }));
    }
    saving('Saving to the repo…');
    return out;
  }
  async function sendCover(name, bytes) {
    const [f] = await sendFiles([{ path: name, bytes }]);
    return f.sha ? { name, sha: f.sha } : { name, data: base64(bytes) };      // an SVG is small text
  }
  // A big upload can meet a busy moment; try twice more before giving up.
  async function retry(fn) {
    for (const wait of [3000, 15000, 0]) {
      try { return await fn(); } catch (e) {
        if (!wait || (e && e.status && e.status < 500)) throw e;
        await new Promise(r => setTimeout(r, wait));
      }
    }
  }

  /* While saving: progress here. A failed save stays on this page, filled in, with the
     reason. A successful one goes back to the projects list (see publish). */
  function renderSave() {
    const s = d.save, box = $('saveStatus');
    if (!s || s.state === 'saved') { box.innerHTML = ''; return; }
    box.innerHTML = {
      saving: `<p class="add-saving">${esc(s.note || 'Saving to the repo…')}</p>`,
      error: `<div class="add-err"><p><b>Not saved.</b> ${esc((s.e && s.e.message) || 'The server didn\'t answer. Check your connection and try again.')}</p></div>`
    }[s.state];
  }

  /* ---------- small helpers ---------- */
  function totalBytes() { return d.files.reduce((n, f) => n + f.bytes.length, 0); }
  const mb = n => n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
  const text = bytes => new TextDecoder().decode(bytes);
  const sizeOf = s => { const m = /^(\d+)x(\d+)$/.exec(s || ''); return m ? [+m[1], +m[2]] : null; };
  function base64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function mimeOf(path) {
    const ext = path.split('.').pop().toLowerCase();
    return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
      mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', json: 'application/json', csv: 'text/csv',
      txt: 'text/plain', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' }[ext] || 'application/octet-stream';
  }
  function script(src) {
    if (window.JSZip) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('JSZip'));
      document.head.appendChild(s);
    });
  }

  // Shared with "Add several" (batch.js).
  const util = { JSZIP, JUNK, PICTURE, MAX_BYTES, script, sketchDocument, sketchRoots, showFrame, canvasOf, sizeOf, tidyName, slugify, joinNames, base64, mb };
  return { open, util };
})();
