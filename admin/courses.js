/* ============================================================
   Teacher dashboard: the course descriptions.

   A course's name, tagline, "about" paragraph, highlights and prerequisites, as the
   course pages and the course map show them. They live in the site repo's
   data/courses.json; saving changes that one file (POST /course), and the site
   updates in about a minute. Everything else in courses.json (skills, quotes, the
   pathway map) is left as it is: editor.html still edits those.
   ============================================================ */
window.AdminCourses = (function () {
  const esc = window.esc;
  let el, ctx, list = null, sha = '', slug = '', form = null, clean = '';

  async function open(host, context) {
    el = host; ctx = context;
    el.innerHTML = `<div class="add-head"><button class="btn btn-ghost" id="back">← Projects</button><h2>Course descriptions</h2></div>
      <section class="add-sec"><p>Loading the courses…</p></section>`;
    el.querySelector('#back').addEventListener('click', leave);
    window.scrollTo(0, 0);
    try {
      const res = await ctx.api.api('/courses');
      list = res.courses; sha = res.sha;
      slug = (context.keep && list.some(c => c.slug === context.keep.course) && context.keep.course) || list[0].slug;
      render();
    } catch (e) {
      if (e && e.error === 'signed_out') return;
      el.querySelector('.add-sec').innerHTML = e && e.error === 'no_site_access'
        ? `<h3>The dashboard can't edit the course descriptions yet</h3>
           <p>They're in the site repo (<code>cs-showcase</code>), and the dashboard's GitHub app is only allowed into the
             student-work repo. Someone who owns the repos can let it in:</p>
           <ol><li>On GitHub: <b>Settings → Applications → Installed GitHub Apps</b>, then <b>Configure</b> beside "Punahou CS Work Dashboard".</li>
             <li>Under <b>Repository access</b>, add <b>cs-showcase</b>, and <b>Save</b>.</li>
             <li>Come back here and open Courses again.</li></ol>
           <p class="hint">The dashboard only ever changes <code>data/courses.json</code> there.</p>`
        : `<p class="add-err">${esc((e && e.message) || "Couldn't load the courses. Try again in a minute.")}</p>`;
    }
  }

  const current = () => list.find(c => c.slug === slug);
  const read = () => ({
    name: el.querySelector('#cName').value, short: el.querySelector('#cShort').value,
    tagline: el.querySelector('#cTagline').value, about: el.querySelector('#cAbout').value,
    highlights: el.querySelector('#cHighlights').value.split('\n').map(s => s.trim()).filter(Boolean),
    prereqText: el.querySelector('#cPrereq').value
  });
  const dirty = () => !!form && JSON.stringify(read()) !== clean;

  function render() {
    const c = current();
    el.innerHTML = `
      <div class="add-head"><button class="btn btn-ghost" id="back">← Projects</button><h2>Course descriptions</h2></div>
      <section class="add-sec">
        <label>Course <select id="cPick">${list.map(x => `<option value="${esc(x.slug)}"${x.slug === slug ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <p class="hint">What visitors read about the course on its page and on the course map.
          <a href="../course.html?c=${encodeURIComponent(slug)}" target="_blank" rel="noopener">See its page ↗</a></p>
      </section>
      <section class="add-sec" id="cForm">
        <div class="add-row">
          <label class="wide">Name <input id="cName" maxlength="80" value="${esc(c.name)}"></label>
          <label>Short name <span class="opt">for menus and the map</span><input id="cShort" maxlength="30" value="${esc(c.short)}"></label>
        </div>
        <label>Tagline <span class="opt">one line under the name</span><input id="cTagline" maxlength="200" value="${esc(c.tagline)}"></label>
        <label>About <span class="opt">a paragraph about the course</span><textarea id="cAbout" rows="5" maxlength="2000">${esc(c.about)}</textarea></label>
        <label>Highlights <span class="opt">one per line, up to 8</span><textarea id="cHighlights" rows="4">${esc(c.highlights.join('\n'))}</textarea></label>
        <label>Prerequisites <span class="opt">as visitors should read them, like "Intro to Programming or teacher approval"</span>
          <input id="cPrereq" maxlength="300" value="${esc(c.prereqText)}"></label>
        <div class="add-go"><button class="btn btn-primary" id="cSave">Save course</button></div>
        <div id="cMsg" aria-live="polite"></div>
      </section>`;
    form = el.querySelector('#cForm');
    clean = JSON.stringify(read());
    window.AdminDirty = dirty;
    el.querySelector('#back').addEventListener('click', leave);
    el.querySelector('#cPick').addEventListener('change', e => {
      if (dirty() && !confirm('Switch courses without saving? Your changes to this one will be lost.')) { e.target.value = slug; return; }
      slug = e.target.value; render();
    });
    el.querySelector('#cSave').addEventListener('click', save);
  }

  async function save() {
    const btn = el.querySelector('#cSave'), msg = el.querySelector('#cMsg'), fields = read();
    if (!fields.name.trim()) { msg.innerHTML = '<p class="add-err">The course needs a name.</p>'; return; }
    if (fields.highlights.length > 8) { msg.innerHTML = '<p class="add-err">Up to 8 highlights.</p>'; return; }
    btn.disabled = true;
    msg.innerHTML = '<p class="add-saving">Saving…</p>';
    try {
      const res = await ctx.api.api('/course', { method: 'POST', body: JSON.stringify({ slug, sha, course: fields }) });
      sha = res.sha;
      Object.assign(current(), fields);
      clean = JSON.stringify(read());
      msg.innerHTML = '<p class="hint">✓ Saved. The site updates in about a minute.</p>';
    } catch (e) {
      msg.innerHTML = `<p class="add-err">${esc((e && e.message) || "Couldn't save. Try again.")}</p>`;
    }
    btn.disabled = false;
  }

  function leave() {
    if (dirty() && !confirm('Leave without saving? Your changes to this course will be lost.')) return;
    window.AdminDirty = null;
    form = null;
    ctx.onClose(false);
  }

  return { open };
})();
