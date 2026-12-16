/* ============================================================
   Teacher dashboard: reorganizing.

   On an assignment (its "Edit assignment" view):
     - rename its folder, or move it (and all its work) to another course
     - change every project in it at once: term, year, on the site, View code
     - move some of its projects to another assignment
     - delete it, with all its work
   On a project's edit page:
     - rename its folder, or move it to another assignment
     - delete it

   Deleting asks the teacher to type the folder's name. Git history keeps a copy, so a
   deleted project can be brought back with git (the work repo's README says how).
   Each action is one save of its own (POST /move, /delete, /assignment/projects).
   ============================================================ */
window.AdminOrganize = (function () {
  const esc = window.esc;
  const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const courseName = (ctx, slug) => (ctx.courses.find(c => c.slug === slug) || {}).name || slug;
  const assignmentsOf = (ctx, course) => (ctx.data.assignments[course] || []).slice()
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.title.localeCompare(b.title));
  // Courses to offer: the site's, plus any that are only in the repo.
  const courseSlugs = ctx => [...new Set([...ctx.courses.map(c => c.slug), ...Object.keys(ctx.data.assignments)])];
  const saving = (msg, text) => { msg.className = 'org-msg add-saving'; msg.textContent = text; };
  const failed = (msg, e) => { msg.className = 'org-msg add-err'; msg.textContent = (e && e.message) || "Couldn't save. Try again."; };
  const after = res => res.published ? 'The site updates in about a minute.' : `Saved to the test branch (${res.branch}).`;

  /* Typed confirmation: the button only wakes up once the folder's name is typed. */
  function deleteBlock(id, what, name, detail) {
    return `<details class="org-sec org-danger" id="${id}">
      <summary>Delete ${what}…</summary>
      <p>${detail} It comes off the site too. Git history keeps a copy, so it can be brought back with git, but not from the dashboard.</p>
      <label><span>Type <code>${esc(name)}</code> to confirm</span><input id="${id}Type" autocomplete="off" spellcheck="false"></label>
      <p class="proj-assign-go"><button class="btn org-delete" id="${id}Go" disabled>Delete ${what}</button> <span class="org-msg" id="${id}Msg" aria-live="polite"></span></p>
    </details>`;
  }
  function bindDelete(host, id, name, run) {
    const input = host.querySelector(`#${id}Type`), go = host.querySelector(`#${id}Go`), msg = host.querySelector(`#${id}Msg`);
    input.addEventListener('input', () => { go.disabled = input.value.trim() !== name; });
    go.addEventListener('click', async () => {
      go.disabled = true; input.disabled = true;
      saving(msg, 'Deleting…');
      try { await run(input.value.trim()); }
      catch (e) { failed(msg, e); go.disabled = false; input.disabled = false; }
    });
  }

  /* ---------- an assignment ---------- */
  function assignment(host, ctx) {
    const { course, id } = ctx;
    const a = (ctx.data.assignments[course] || []).find(x => x.id === id);
    const here = ctx.data.projects.filter(p => p.course === course && p.assignment === id)
      .sort((x, y) => (x.title || x.path).localeCompare(y.title || y.path));
    const otherAssignments = courseSlugs(ctx).flatMap(c => assignmentsOf(ctx, c)
      .filter(x => !(c === course && x.id === id)).map(x => ({ c, x })));
    host.innerHTML = `
      <details class="org-sec" id="orgFolder">
        <summary>Rename the folder or move to another course</summary>
        <p class="hint">The folder is <code>${esc(course)}/${esc(id)}</code>. Its name shows in the site's links (#a=${esc(id)}), so old links to it stop working.</p>
        <div class="add-row">
          <label>Course <select id="orgCourse">${courseSlugs(ctx).map(c =>
            `<option value="${esc(c)}"${c === course ? ' selected' : ''}>${esc(courseName(ctx, c))}</option>`).join('')}</select></label>
          <label>Folder name <input id="orgName" value="${esc(id)}" spellcheck="false" autocomplete="off"></label>
        </div>
        <p class="proj-assign-go"><button class="btn btn-primary" id="orgMove">Rename / move</button> <span class="org-msg" id="orgMoveMsg" aria-live="polite"></span></p>
      </details>

      <details class="org-sec" id="orgAll">
        <summary>Change all ${plural(here.length, 'project')} at once</summary>
        ${here.length ? `<p class="hint">Only what you pick changes; "Leave as is" leaves each project as it is.</p>
        <div class="add-row">
          <label>Term <select id="bulkSemester"><option value="-">Leave as is</option>${['spring', 'summer', 'fall'].map(s =>
            `<option value="${s}">${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}<option value="">No term</option></select></label>
          <label>Year <input id="bulkYear" type="number" min="2000" max="2100" placeholder="Leave as is"></label>
          <label>On the site <select id="bulkShow"><option value="-">Leave as is</option><option value="1">On the site</option><option value="0">Hidden</option></select></label>
          <label>View code <select id="bulkCode"><option value="-">Leave as is</option><option value="1">On</option><option value="0">Off</option></select></label>
        </div>
        <label class="add-check" id="bulkConsentRow" hidden><input type="checkbox" id="bulkConsent"> The students agreed to have all of this work shown publicly</label>
        <p class="proj-assign-go"><button class="btn btn-primary" id="bulkGo">Change all</button> <span class="org-msg" id="bulkMsg" aria-live="polite"></span></p>`
        : '<p class="hint">No projects in it yet.</p>'}
      </details>

      <details class="org-sec" id="orgSome">
        <summary>Move projects to another assignment</summary>
        ${here.length && otherAssignments.length ? `
        <div class="org-picks">${here.map(p => `<label class="add-check"><input type="checkbox" data-pick="${esc(p.path)}">
          ${esc(p.title || p.id)} <span class="hint">${esc(p.student || '')} · ${esc(p.id)}</span></label>`).join('')}</div>
        <label>Move them to <select id="pickTo">${otherAssignments.map(({ c, x }) =>
          `<option value="${esc(c)}/${esc(x.id)}">${esc(courseName(ctx, c))} · ${esc(x.title)}</option>`).join('')}</select></label>
        <p class="proj-assign-go"><button class="btn btn-primary" id="pickGo" disabled>Move</button> <span class="org-msg" id="pickMsg" aria-live="polite"></span></p>`
        : `<p class="hint">${here.length ? 'There are no other assignments to move them to. Make one with "New assignment".' : 'No projects in it yet.'}</p>`}
      </details>

      ${deleteBlock('orgDel', 'assignment', id, `This deletes "${esc(a ? a.title : id)}" and ${here.length ? `all ${plural(here.length, 'project')} in it` : 'its folder'} from the repo.`)}`;

    const $ = s => host.querySelector('#' + s);
    // Rename / move the assignment.
    $('orgName').addEventListener('input', e => { e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'); });
    $('orgMove').addEventListener('click', async () => {
      const toCourse = $('orgCourse').value, name = slugify($('orgName').value), msg = $('orgMoveMsg');
      if (!SLUG.test(name)) return failed(msg, { message: 'Use lowercase letters, numbers and dashes, like generative-art.' });
      if (toCourse === course && name === id) return failed(msg, { message: 'Change the name or the course first.' });
      if (here.some(p => p.status === 'shown') && !confirm(`Links to this assignment's work on the site will change. Carry on?`)) return;
      $('orgMove').disabled = true; saving(msg, 'Moving…');
      try {
        const res = await ctx.api.api('/move', { method: 'POST', body: JSON.stringify({ kind: 'assignment', moves: [{ from: `${course}/${id}`, to: `${toCourse}/${name}` }] }) });
        ctx.done({ what: 'organize', text: toCourse === course ? `Renamed the folder to ${name}.` : `Moved "${a ? a.title : id}" to ${courseName(ctx, toCourse)}.`,
          course: toCourse, assignment: name, paths: here.map(p => `${toCourse}/${name}${p.path.slice(`${course}/${id}`.length)}`), ...res });
      } catch (e) { failed(msg, e); $('orgMove').disabled = false; }
    });

    // Change every project.
    if ($('bulkGo')) {
      $('bulkShow').addEventListener('change', e => { $('bulkConsentRow').hidden = e.target.value !== '1'; });
      $('bulkGo').addEventListener('click', async () => {
        const set = {}, msg = $('bulkMsg');
        if ($('bulkSemester').value !== '-') set.semester = $('bulkSemester').value;
        if ($('bulkYear').value.trim()) set.year = $('bulkYear').value.trim();
        if ($('bulkShow').value !== '-') set.show = $('bulkShow').value === '1';
        if ($('bulkCode').value !== '-') set.code = $('bulkCode').value === '1';
        if (!Object.keys(set).length) return failed(msg, { message: 'Pick something to change.' });
        if (set.show && !$('bulkConsent').checked) return failed(msg, { message: 'Tick the box to confirm the students agreed.' });
        $('bulkGo').disabled = true; saving(msg, 'Saving…');
        try {
          const res = await ctx.api.api('/assignment/projects', { method: 'POST', body: JSON.stringify({ course, id, set, consent: set.show === true }) });
          const skipped = res.skipped && res.skipped.length ? ` Skipped ${res.skipped.map(s => s.path.slice(s.path.lastIndexOf('/') + 1)).join(', ')} (${res.skipped[0].why}).` : '';
          ctx.done({ what: 'organize', text: `Changed ${plural(res.changed.length, 'project')} in "${a ? a.title : id}".${skipped}`,
            course, assignment: id, paths: res.changed, ...res });
        } catch (e) { failed(msg, e); $('bulkGo').disabled = false; }
      });
    }

    // Move some projects.
    if ($('pickGo')) {
      const picked = () => [...host.querySelectorAll('[data-pick]:checked')].map(x => x.dataset.pick);
      host.querySelector('.org-picks').addEventListener('change', () => {
        const n = picked().length;
        $('pickGo').disabled = !n;
        $('pickGo').textContent = n ? `Move ${plural(n, 'project')}` : 'Move';
      });
      $('pickGo').addEventListener('click', async () => {
        const to = $('pickTo').value, msg = $('pickMsg'), paths = picked();
        const [toCourse, toId] = to.split('/');
        const moves = paths.map(p => ({ from: p, to: `${to}/${p.slice(p.lastIndexOf('/') + 1)}` }));
        $('pickGo').disabled = true; saving(msg, 'Moving…');
        try {
          const res = await ctx.api.api('/move', { method: 'POST', body: JSON.stringify({ kind: 'project', moves }) });
          const title = ((ctx.data.assignments[toCourse] || []).find(x => x.id === toId) || {}).title || toId;
          ctx.done({ what: 'organize', text: `Moved ${plural(moves.length, 'project')} to "${title}".`,
            course: toCourse, assignment: toId, paths: moves.map(m => m.to), ...res });
        } catch (e) { failed(msg, e); $('pickGo').disabled = false; }
      });
    }

    // Delete it all.
    bindDelete(host, 'orgDel', id, async confirm => {
      const res = await ctx.api.api('/delete', { method: 'POST', body: JSON.stringify({ kind: 'assignment', path: `${course}/${id}`, confirm }) });
      ctx.done({ what: 'organize', text: `Deleted "${a ? a.title : id}"${res.projects ? ` and its ${plural(res.projects, 'project')}` : ''}.`,
        course, assignment: '', paths: [], ...res });
    });
  }

  /* ---------- a project (on its edit page) ---------- */
  function project(host, ctx) {
    const p = ctx.project;                                  // from GET /project
    const name = p.folder;
    host.innerHTML = `
      <p class="hint">In <code>${esc(p.path)}</code>. Moving or renaming changes its link on the site.</p>
      <div class="add-row">
        <label>Course <select id="orgCourse">${courseSlugs(ctx).map(c =>
          `<option value="${esc(c)}"${c === p.course ? ' selected' : ''}>${esc(courseName(ctx, c))}</option>`).join('')}</select></label>
        <label>Assignment <select id="orgAssign"></select></label>
        <label>Folder name <input id="orgName" value="${esc(name)}" spellcheck="false" autocomplete="off"></label>
      </div>
      <p class="proj-assign-go"><button class="btn btn-ghost" id="orgMove">Rename / move</button> <span class="org-msg" id="orgMoveMsg" aria-live="polite"></span></p>
      ${deleteBlock('orgDel', 'project', name, `This deletes "${esc(p.meta.title || name)}" and all its files from the repo.`)}`;
    const $ = s => host.querySelector('#' + s);
    const fill = () => {
      const c = $('orgCourse').value;
      $('orgAssign').innerHTML = `<option value="">No assignment (straight in the course)</option>` +
        assignmentsOf(ctx, c).map(x => `<option value="${esc(x.id)}"${c === p.course && x.id === p.assignment ? ' selected' : ''}>${esc(x.title)}</option>`).join('');
    };
    fill();
    $('orgCourse').addEventListener('change', fill);
    $('orgName').addEventListener('input', e => { e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'); });
    $('orgMove').addEventListener('click', async () => {
      const msg = $('orgMoveMsg'), c = $('orgCourse').value, asg = $('orgAssign').value, folder = slugify($('orgName').value);
      if (!SLUG.test(folder)) return failed(msg, { message: 'Use lowercase letters, numbers and dashes, like noa-p-tiling-f26.' });
      const to = [c, asg, folder].filter(Boolean).join('/');
      if (to === p.path) return failed(msg, { message: 'Change the name, assignment or course first.' });
      if (ctx.dirty() && !confirm('Moving it doesn\'t save the changes you made above. Move it anyway and lose them?')) return;
      $('orgMove').disabled = true; saving(msg, 'Moving…');
      try {
        const res = await ctx.api.api('/move', { method: 'POST', body: JSON.stringify({ kind: 'project', moves: [{ from: p.path, to }] }) });
        const same = c === p.course && asg === p.assignment;
        const title = ((ctx.data.assignments[c] || []).find(x => x.id === asg) || {}).title || courseName(ctx, c);
        ctx.done({ what: 'organize', text: same ? `Renamed the folder to ${folder}.` : `Moved "${p.meta.title || name}" to "${title}".`,
          course: c, assignment: asg, paths: [to], ...res });
      } catch (e) { failed(msg, e); $('orgMove').disabled = false; }
    });
    bindDelete(host, 'orgDel', name, async confirm => {
      const res = await ctx.api.api('/delete', { method: 'POST', body: JSON.stringify({ kind: 'project', path: p.path, confirm }) });
      ctx.done({ what: 'organize', text: `Deleted "${p.meta.title || name}".`, course: p.course, assignment: p.assignment, paths: [], ...res });
    });
  }

  return { assignment, project, after };
})();
