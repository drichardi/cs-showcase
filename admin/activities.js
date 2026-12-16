/* ============================================================
   Teacher dashboard: the Activities page (events, clubs, exploratory sessions).

   They live in the site repo's data/activities.json. Each change here (add, edit,
   delete, move up or down) is saved as its own commit (POST /activity), and the site
   updates in about a minute. The page's heading, intro and the list of kinds are
   left as they are: those are edited in the file itself.
   ============================================================ */
window.AdminActivities = (function () {
  const esc = window.esc;
  let el, ctx, list = [], kinds = [], sha = '';
  let editing = null;      // null: the list; '' : a new activity; a slug: that activity
  let clean = '', note = '';

  const head = `<div class="add-head"><button class="btn btn-ghost" id="back">← Projects</button><h2>Activities</h2></div>`;

  async function open(host, context) {
    el = host; ctx = context; editing = null; note = '';
    el.innerHTML = `${head}<section class="add-sec"><p>Loading the activities…</p></section>`;
    el.querySelector('#back').addEventListener('click', leave);
    window.scrollTo(0, 0);
    try {
      await load();
      render();
    } catch (e) {
      if (e && e.error === 'signed_out') return;
      el.querySelector('.add-sec').innerHTML = e && e.error === 'no_site_access'
        ? `<h3>The dashboard can't edit the activities yet</h3>
           <p>They're in the site repo (<code>cs-showcase</code>), and the dashboard's GitHub app isn't allowed in there.
             Someone who owns the repos can add it: on GitHub, <b>Settings → Applications → Installed GitHub Apps</b>,
             <b>Configure</b> beside "Punahou CS Work Dashboard", then add <b>cs-showcase</b> under <b>Repository access</b>.</p>`
        : `<p class="add-err">${esc((e && e.message) || "Couldn't load the activities. Try again in a minute.")}</p>`;
    }
  }

  async function load() {
    const res = await ctx.api.api('/activities');
    list = res.activities; kinds = res.kinds; sha = res.sha;
  }

  const kindLabel = id => (kinds.find(k => k.id === id) || {}).label || id;
  const blank = () => ({ name: '', kind: (kinds[0] || {}).id || '', when: '', tagline: '', about: '', highlights: [], links: [], show: true });

  /* ---------- the list ---------- */
  function render() {
    window.AdminDirty = null;
    if (editing !== null) return renderForm();
    el.innerHTML = `${head}
      <section class="add-sec">
        <p class="hint">Events, clubs and exploratory sessions on the site's Activities page, in the order shown here.
          <a href="../activities.html" target="_blank" rel="noopener">See the page ↗</a></p>
        ${note ? `<p class="hint act-note">${esc(note)}</p>` : ''}
        ${list.length ? `<ol class="act-admin">${list.map((a, i) => `
          <li class="${a.show ? '' : 'is-off'}" data-slug="${esc(a.slug)}">
            <div class="act-admin-text">
              <b>${esc(a.name)}</b>
              <span class="opt">${esc([kindLabel(a.kind), a.when].filter(Boolean).join(' · '))}${a.show ? '' : ' · hidden'}</span>
            </div>
            <span class="act-admin-btns">
              <button class="btn btn-ghost" data-move="-1"${i === 0 ? ' disabled' : ''} title="Earlier on the page" aria-label="Move ${esc(a.name)} earlier">↑</button>
              <button class="btn btn-ghost" data-move="1"${i === list.length - 1 ? ' disabled' : ''} title="Later on the page" aria-label="Move ${esc(a.name)} later">↓</button>
              <button class="btn btn-ghost" data-edit>Edit</button>
            </span>
          </li>`).join('')}</ol>` : '<p>No activities yet.</p>'}
        <div class="add-go"><button class="btn btn-primary" id="addAct">Add activity</button></div>
        <div id="aMsg" aria-live="polite"></div>
      </section>`;
    el.querySelector('#back').addEventListener('click', leave);
    el.querySelector('#addAct').addEventListener('click', () => { editing = ''; note = ''; render(); });
    el.querySelectorAll('[data-slug]').forEach(li => {
      const slug = li.dataset.slug;
      li.querySelector('[data-edit]').addEventListener('click', () => { editing = slug; note = ''; render(); });
      li.querySelectorAll('[data-move]').forEach(b => b.addEventListener('click', () =>
        change({ action: 'move', slug, by: Number(b.dataset.move) }, el.querySelector('#aMsg'), 'Moved.')));
    });
  }

  /* ---------- one activity ---------- */
  function renderForm() {
    const a = editing ? list.find(x => x.slug === editing) : blank();
    if (!a) { editing = null; return render(); }
    const links = a.links.length ? a.links : [{ label: '', url: '' }];
    el.innerHTML = `${head}
      <section class="add-sec" id="aForm">
        <p class="add-label">${editing ? `Edit: ${esc(a.name)}` : 'New activity'}</p>
        <div class="add-row">
          <label class="wide">Name <input id="aName" maxlength="80" value="${esc(a.name)}" placeholder="CS Education Week"></label>
          <label>Kind <select id="aKind">${kinds.map(k => `<option value="${esc(k.id)}"${k.id === a.kind ? ' selected' : ''}>${esc(k.label)}</option>`).join('')}</select></label>
          <label>When <input id="aWhen" maxlength="60" value="${esc(a.when)}" placeholder="Optional, like December"></label>
        </div>
        <label>Tagline <span class="opt">one line under the name</span><input id="aTagline" maxlength="200" value="${esc(a.tagline)}"></label>
        <label>About <span class="opt">optional: a paragraph. With no About or highlights, the page says "More details coming soon."</span>
          <textarea id="aAbout" rows="5" maxlength="2000">${esc(a.about)}</textarea></label>
        <label>Highlights <span class="opt">optional: one per line, up to 8</span><textarea id="aHighlights" rows="3">${esc(a.highlights.join('\n'))}</textarea></label>
        <div class="add-label">Links <span class="opt">optional: buttons on its card, like a sign-up form. Up to 6.</span></div>
        <div id="aLinks">${links.map(linkRow).join('')}</div>
        <p><button class="btn btn-ghost" id="aAddLink" type="button">+ Another link</button></p>
        <label class="add-check"><input type="checkbox" id="aShow"${a.show ? ' checked' : ''}> On the Activities page</label>
        ${editing ? `<p class="hint">Its address: <code>activities.html#${esc(a.slug)}</code>. Student work for it goes in the
          student-work repo's <code>${esc(a.slug)}/</code> folder.</p>`
          : '<p class="hint">Its address and student-work folder are made from the name when it\'s saved, and stay the same after.</p>'}
        <div class="add-go">
          ${editing ? '<button class="btn btn-ghost act-del" id="aDelete" type="button">Delete…</button>' : ''}
          <button class="btn btn-ghost" id="aCancel" type="button">Cancel</button>
          <button class="btn btn-primary" id="aSave">${editing ? 'Save activity' : 'Add activity'}</button>
        </div>
        <div id="aMsg" aria-live="polite"></div>
      </section>`;
    clean = JSON.stringify(read());
    window.AdminDirty = () => JSON.stringify(read()) !== clean;
    el.querySelector('#back').addEventListener('click', leave);
    el.querySelector('#aCancel').addEventListener('click', () => {
      if (window.AdminDirty() && !confirm('Discard your changes to this activity?')) return;
      editing = null; render();
    });
    el.querySelector('#aAddLink').addEventListener('click', () => {
      const box = el.querySelector('#aLinks');
      if (box.children.length >= 6) return;
      box.insertAdjacentHTML('beforeend', linkRow({ label: '', url: '' }));
    });
    el.querySelector('#aLinks').addEventListener('click', e => { if (e.target.closest('[data-drop]')) e.target.closest('.act-link').remove(); });
    el.querySelector('#aSave').addEventListener('click', save);
    const del = el.querySelector('#aDelete');
    if (del) del.addEventListener('click', () => {
      if (del.dataset.sure) return change({ action: 'delete', slug: editing }, el.querySelector('#aMsg'), `Deleted "${a.name}".`, true);
      del.dataset.sure = '1';
      del.textContent = 'Yes, delete it';
      del.classList.add('is-danger');
      el.querySelector('#aMsg').innerHTML = `<p class="hint">Press again to delete "${esc(a.name)}" from the page. Its history stays in the site repo.</p>`;
    });
  }

  const linkRow = l => `<div class="add-row act-link">
      <label>Label <input data-label maxlength="40" value="${esc(l.label)}" placeholder="Sign up"></label>
      <label class="wide">Address <input data-url maxlength="500" value="${esc(l.url)}" placeholder="https://…"></label>
      <button class="btn btn-ghost" type="button" data-drop title="Remove this link" aria-label="Remove this link">×</button>
    </div>`;

  const read = () => ({
    name: el.querySelector('#aName').value, kind: el.querySelector('#aKind').value, when: el.querySelector('#aWhen').value,
    tagline: el.querySelector('#aTagline').value, about: el.querySelector('#aAbout').value,
    highlights: el.querySelector('#aHighlights').value.split('\n').map(s => s.trim()).filter(Boolean),
    links: [...el.querySelectorAll('.act-link')].map(r => ({ label: r.querySelector('[data-label]').value.trim(), url: r.querySelector('[data-url]').value.trim() }))
      .filter(l => l.label || l.url),
    show: el.querySelector('#aShow').checked
  });

  function problems(a) {
    const p = [];
    if (!a.name.trim()) p.push('Give the activity a name.');
    if (a.highlights.length > 8) p.push('Up to 8 highlights.');
    for (const l of a.links) {
      if (!l.label) p.push('Give each link a label.');
      if (!/^https?:\/\/\S+$/i.test(l.url)) p.push(`Write "${l.label || 'each link'}" as a full address (https://…).`);
    }
    return p;
  }

  function save() {
    const a = read(), msg = el.querySelector('#aMsg'), p = problems(a);
    if (p.length) { msg.innerHTML = `<p class="add-err">${esc(p[0])}</p>`; return; }
    change({ action: 'save', ...(editing ? { slug: editing } : {}), activity: a }, msg,
      editing ? `Saved "${a.name}".` : `Added "${a.name}".`, true);
  }

  /* One change to the file. Then the list is loaded again, so it shows what's saved. */
  async function change(body, msg, done, toList) {
    el.querySelectorAll('button').forEach(b => { b.disabled = true; });
    msg.innerHTML = '<p class="add-saving">Saving…</p>';
    try {
      await ctx.api.api('/activity', { method: 'POST', body: JSON.stringify({ ...body, sha }) });
      await load();
      note = `✓ ${done} The site updates in about a minute.`;
      if (toList) editing = null;
      render();
    } catch (e) {
      if (e && e.error === 'signed_out') return;
      const err = `<p class="add-err">${esc((e && e.message) || "Couldn't save. Try again.")}</p>`;
      if (e && e.error === 'conflict') { try { await load(); } catch (_) { /* keep the old version */ } }
      if (editing === null) { note = ''; render(); el.querySelector('#aMsg').innerHTML = err; return; }
      msg.innerHTML = err;
      el.querySelectorAll('button').forEach(b => { b.disabled = false; });
    }
  }

  function leave() {
    if (window.AdminDirty && window.AdminDirty() && !confirm('Leave without saving? Your changes to this activity will be lost.')) return;
    window.AdminDirty = null;
    ctx.onClose(false);
  }

  return { open };
})();
