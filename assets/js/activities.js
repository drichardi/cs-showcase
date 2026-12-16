/* The Activities page: computer science outside the course list (one-off events like
   CS Education Week, clubs, exploratory sessions). Everything comes from
   data/activities.json; meta.kinds lists the kinds, with their labels and colours.

   An activity can show student work like a course does: put the projects in the work
   repo in a top-level folder named after the activity's slug (cs-ed-week/<project>/...,
   with show: true in each project.yml). The work repo's builder already publishes any
   top-level folder, so they appear here, with a player, after its next build.

   #kind=<kind> shows only that kind; the chips at the top set it. */
(async function () {
  const root = document.getElementById('activitiesRoot');
  let data;
  try { data = await (await fetch('data/activities.json', { cache: 'no-cache' })).json(); }
  catch (e) { root.innerHTML = '<div class="wrap" style="padding:80px 0"><p>Could not load the activities.</p></div>'; return; }

  const meta = data.meta || {}, kinds = meta.kinds || {};
  const list = (data.activities || []).filter(a => a && a.name && a.show !== false);
  const kindOf = a => kinds[a.kind] || { label: a.kind || '', plural: a.kind || '', color: '' };
  const color = a => kindOf(a).color || 'var(--accent)';
  await window.Work.load();

  // Kinds in meta's order, only those with an activity.
  const present = Object.keys(kinds).filter(k => list.some(a => a.kind === k));
  const selected = () => { const m = location.hash.match(/^#kind=([\w-]+)/); return m && present.includes(m[1]) ? m[1] : ''; };

  const workOf = a => window.Work.forCourse(a.slug).map(p => ({
    slug: a.slug, project: p, assignment: p.assignment || '', assignmentTitle: '', tagLabel: '', tagColor: color(a)
  }));

  function card(a) {
    const k = kindOf(a), items = workOf(a);
    const links = (a.links || []).filter(l => l && l.label && /^https?:\/\//i.test(l.url || ''));
    const hasDetails = a.about || (a.highlights || []).length;
    return `<article class="act${items.length ? ' has-work' : ''}" id="${esc(a.slug)}" data-kind="${esc(a.kind || '')}" style="--c:${esc(color(a))}">
      <div class="act-text">
        <p class="mono act-kind">${esc([k.label, a.when].filter(Boolean).join(' · '))}</p>
        <h2>${esc(a.name)}</h2>
        ${a.tagline ? `<p class="act-tl">${esc(a.tagline)}</p>` : ''}
        ${a.about ? `<p class="act-about">${esc(a.about)}</p>` : ''}
        ${(a.highlights || []).length ? `<ul class="hl">${a.highlights.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
        ${hasDetails ? '' : '<p class="act-soon">More details coming soon.</p>'}
        ${links.length ? `<p class="act-links">${links.map(l =>
          `<a class="btn btn-ghost" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join('')}</p>` : ''}
      </div>
      ${items.length ? `<div class="act-work">
        <div class="stage-host"></div>
        ${items.length > 1 ? `<div class="gallery gallery-sm" style="--cols:${Math.min(5, Math.max(4, items.length))}"></div>` : ''}
      </div>` : ''}
    </article>`;
  }

  root.innerHTML = `
    <div class="wrap course-hero act-hero">
      <p class="mono line-name">${esc(meta.eyebrow || 'Beyond the classroom')}</p>
      <h1>${esc(meta.title || 'Events, clubs and sessions')}</h1>
      ${meta.intro ? `<p class="tl">${esc(meta.intro)}</p>` : ''}
    </div>
    <div class="wrap act-body">
      ${present.length > 1 ? '<nav class="assign-bar act-bar" id="kindBar" aria-label="Kinds of activity"></nav>' : ''}
      ${list.length ? `<div class="act-list">${list.map(card).join('')}</div>`
        : '<div class="empty-work">Nothing here yet. Add an activity to data/activities.json.</div>'}
    </div>`;

  // Each activity with student work gets its own player: one project to start (its cover,
  // until Play is pressed), and the rest as cards under it.
  list.forEach(a => {
    const items = workOf(a);
    const box = items.length && root.querySelector(`#${CSS.escape(a.slug)} .act-work`);
    if (!box) return;
    const stage = window.Stage(box.querySelector('.stage-host'));
    stage.show(items[Math.floor(Math.random() * items.length)]);
    const gallery = box.querySelector('.gallery');
    if (gallery) window.Stage.gallery(gallery, items, stage);
  });

  function filter() {
    const k = selected();
    const bar = document.getElementById('kindBar');
    if (bar) bar.innerHTML =
      `<a class="tag${k ? '' : ' sel'}" href="#"${k ? '' : ' aria-current="true"'}>All <span class="n">${list.length}</span></a>` +
      present.map(x => `<a class="tag${k === x ? ' sel' : ''}" href="#kind=${x}"${k === x ? ' aria-current="true"' : ''}>${
        esc(kinds[x].plural || kinds[x].label || x)} <span class="n">${list.filter(a => a.kind === x).length}</span></a>`).join('');
    root.querySelectorAll('.act').forEach(el => { el.hidden = !!k && el.dataset.kind !== k; });
  }
  filter();
  addEventListener('hashchange', filter);
})();
