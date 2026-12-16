/* ============================================================
   The stage: one project shown large, live if it's playable,
   with a gallery underneath that loads its picks onto the stage.

   A sketch with a fixed canvas (size: 400x400) is rendered at its
   real size and scaled to fit, so mouseX/mouseY still line up and
   a 400px intro sketch becomes big enough to actually play with.

   A project with a presentation (slide pictures made from the students'
   PDF, or an HTML deck) shows it in a slide viewer; one with both a
   playable piece and a presentation gets a switch between them.

   On a touch screen (an iPad), a sketch that uses keys gets on-screen
   keys under it: the ones its code checks for, found when the work repo
   is built, or a Keyboard button for one that reads any key. Each press
   goes into the sketch's frame by postMessage, where the work repo's
   runtime/touch.js turns it into a real key press.
   ============================================================ */
window.Stage = function (host, { onShuffle } = {}) {
  const W = window.Work, esc = window.esc;
  let current = null, mode = 'work';      // mode: 'work' (the project) or 'slides' (its presentation)
  const BIG_DECK = 8 * 1024 * 1024;       // an HTML presentation bigger than this waits for a click
  // A py5 sketch that asks questions has a console strip under its canvas, this tall
  // (CONSOLE_H in the work repo's runtime/py5/py5.js): the frame is made taller by it.
  const CONSOLE_H = 120;
  // Shown under a Python sketch that has no note of its own or from its assignment.
  // Off for now (empty). To bring a default back, put its text here, for example
  // 'Written in Python (py5). It takes a few seconds to start the first time.'
  // (and the same in admin/add.js, so the dashboard's note box shows it).
  const PY5_NOTE = '';
  // A touch screen is the main pointer: an iPad or a phone, not a laptop with a touch screen.
  const TOUCH = window.matchMedia ? matchMedia('(pointer: coarse)').matches : false;

  function frameFor(emb, title) {
    const f = document.createElement('iframe');
    f.src = emb.src;
    f.title = title;
    f.allowFullscreen = true;
    f.setAttribute('allow', 'autoplay; fullscreen; gamepad');
    // Repo-hosted sketches share an origin with this site, so they get an opaque one.
    if (emb.hosted) f.setAttribute('sandbox', 'allow-scripts allow-pointer-lock allow-popups allow-modals');
    // A frame sized to the canvas shows exactly the canvas. Without this, a sketch whose
    // page runs a few pixels over (an inline canvas leaves a gap under it) gets scrollbars.
    if (emb.size) f.setAttribute('scrolling', 'no');
    return f;
  }

  function start(focus) {
    const emb = W.embedOf(current.project);
    const box = host.querySelector('.stage-frame');
    if (!emb || !box) return;
    const f = frameFor(emb, current.project.title);
    box.replaceChildren(f);
    box.classList.add('is-live');
    const pad = TOUCH ? keypad(emb, f) : null;
    const media = host.querySelector('.stage-media');
    media.querySelectorAll('.stage-keys').forEach(k => k.remove());
    if (pad) media.appendChild(pad);
    media.classList.toggle('has-keys', !!pad);
    fit();
    if (focus) f.focus({ preventScroll: true });  // keyboard games get input at once
  }

  /* Size the frame to the space available: the stage column's width and
     most of the viewport's height (or the whole screen in full screen). */
  function fit() {
    const media = host.querySelector('.stage-media'), box = host.querySelector('.stage-frame');
    if (!media || !box || !current) return;
    const full = document.fullscreenElement === media;
    const theater = inTheater();     // the home page's fit-the-window layout
    // Its padding (the mat on a course page) isn't room for the project.
    const ms = getComputedStyle(media);
    const availW = media.clientWidth - parseFloat(ms.paddingLeft) - parseFloat(ms.paddingRight);
    const pad = media.querySelector('.stage-keys');
    const padH = pad ? pad.offsetHeight + 10 : 0;
    const availH = (full || theater ? media.clientHeight : Math.max(240, window.innerHeight - 150)) - padH
      - (full || theater ? 0 : parseFloat(ms.paddingTop) + parseFloat(ms.paddingBottom));
    const deck = mode === 'slides' ? W.presentationOf(current.project) : null;
    const emb = deck ? null : W.embedOf(current.project);
    const f = box.querySelector('iframe');
    let w, h;
    if (deck) {
      w = Math.min(availW, availH * deck.ratio); h = w / deck.ratio;
      if (f) Object.assign(f.style, { width: '100%', height: '100%', transform: '' });
    } else if (emb && emb.asks) {
      // Room for the console under the canvas, at its real size (the frame isn't scaled:
      // the sketch page fits its canvas into the space above the console itself).
      const ratio = emb.size ? emb.size[0] / emb.size[1] : emb.ratio;
      w = Math.min(availW, Math.max(120, availH - CONSOLE_H) * ratio, emb.size ? emb.size[0] : Infinity);
      h = w / ratio + CONSOLE_H;
      if (f) Object.assign(f.style, { width: '100%', height: '100%', transform: '' });
    } else if (emb && emb.size) {
      // Shrink to fit if the canvas is bigger than the space, but don't enlarge past
      // MAX_ZOOM: a canvas stretched past its own resolution looks soft and pixelated.
      // Full screen is a deliberate choice, so it may fill the screen.
      const [sw, sh] = emb.size;
      const cap = full ? 3 : (window.CS_CONFIG.MAX_ZOOM || 1);
      const k = Math.min(availW / sw, availH / sh, cap);
      w = sw * k; h = sh * k;
      if (f) Object.assign(f.style, { width: sw + 'px', height: sh + 'px', transform: `scale(${k})` });
    } else {
      const ratio = emb ? emb.ratio : 16 / 10;
      w = Math.min(availW, availH * ratio); h = w / ratio;
      if (f) Object.assign(f.style, { width: '100%', height: '100%', transform: '' });
    }
    box.style.width = Math.floor(w) + 'px';
    box.style.height = Math.floor(h) + 'px';
    // Under the piece, the caption is as wide as it, like a label on a wall.
    // Beside it (wide screens), it fills its own column.
    const info = host.querySelector('.stage-info');
    if (info && !full) info.style.maxWidth = theater || besideMedia() ? '' : Math.floor(Math.max(w, Math.min(availW, 560))) + 'px';
  }

  /* On-screen keys for a touch screen. Holding one holds the key down (a game's
     arrow keys work as on a keyboard); several can be held at once. */
  const LABELS = { ArrowLeft: '◀', ArrowRight: '▶', ArrowUp: '▲', ArrowDown: '▼', ' ': 'Space',
    Enter: 'Enter', Backspace: '⌫', Shift: 'Shift', Escape: 'Esc', Tab: 'Tab', Delete: 'Del' };
  const SPOKEN = { ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', ArrowUp: 'Up arrow', ArrowDown: 'Down arrow', ' ': 'Space' };
  const ARROWS = ['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'];
  function keypad(emb, frame) {
    if (!emb.keys.length && !emb.typing) return null;
    const send = (key, down) => {
      if (frame.contentWindow) frame.contentWindow.postMessage({ cs: 'key', key, down }, '*');
    };
    const pad = document.createElement('div');
    pad.className = 'stage-keys';
    pad.setAttribute('role', 'group');
    pad.setAttribute('aria-label', 'Keys for this sketch');
    const btn = key => `<button type="button" class="key${key === ' ' ? ' is-wide' : ''}" data-key="${esc(key)}"
      aria-label="${esc(SPOKEN[key] || LABELS[key] || key.toUpperCase())}">${esc(LABELS[key] || key.toUpperCase())}</button>`;
    const others = emb.keys.filter(k => !ARROWS.includes(k)), arrows = ARROWS.filter(k => emb.keys.includes(k));
    pad.innerHTML = `
      ${others.length ? `<div class="keys-row">${others.map(btn).join('')}</div>` : ''}
      ${emb.typing ? `<button type="button" class="key is-wide keys-typing" aria-label="Show the keyboard">⌨ Keyboard</button>
        <input class="keys-input" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Type into the sketch">` : ''}
      ${arrows.length ? `<div class="keys-arrows${arrows.some(k => k === 'ArrowUp' || k === 'ArrowDown') ? '' : ' is-flat'}">${arrows.map(btn).join('')}</div>` : ''}`;
    pad.querySelectorAll('[data-key]').forEach(b => {
      const key = b.dataset.key;
      // A press lasts at least a few frames, so a sketch that checks keyIsPressed /
      // is_key_pressed in draw() sees even a quick tap.
      let held = null, since = 0, letGo = 0;
      const up = () => {
        if (held === null) return;
        held = null;
        b.classList.remove('is-down');
        letGo = setTimeout(() => { letGo = 0; send(key, false); }, Math.max(0, 70 - (performance.now() - since)));
      };
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (held !== null) return;
        held = e.pointerId;
        try { b.setPointerCapture(e.pointerId); } catch (err) { /* already gone */ }
        b.classList.add('is-down');
        if (letGo) { clearTimeout(letGo); letGo = 0; return; }     // pressed again before it was let go
        since = performance.now();
        send(key, true);
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => b.addEventListener(t, up));
      b.addEventListener('contextmenu', e => e.preventDefault());
      // A keyboard or switch user can still press it: a click is a quick tap.
      b.addEventListener('click', e => { if (e.detail === 0) { send(key, true); setTimeout(() => send(key, false), 80); } });
    });
    // Typing: the iPad's own keyboard, through a small text box on this page.
    const input = pad.querySelector('.keys-input');
    if (input) {
      const tap = key => { send(key, true); setTimeout(() => send(key, false), 80); };
      pad.querySelector('.keys-typing').addEventListener('click', () => input.focus());
      input.addEventListener('keydown', e => {
        if (['Backspace', 'Enter', 'Escape', 'Tab', ...ARROWS].includes(e.key)) { e.preventDefault(); tap(e.key); }
      });
      input.addEventListener('input', e => {
        [...(e.data || input.value)].forEach(tap);
        input.value = '';
      });
    }
    return pad;
  }

  /* Wide screens put the caption in a column to the right of the project. */
  function besideMedia() {
    const st = host.querySelector('.stage');
    return !!st && getComputedStyle(st).gridTemplateColumns.trim().split(/\s+/).length > 1;
  }

  /* In the theater layout the CSS dissolves the stage's own boxes (display:contents)
     so its parts can sit in the page's grid: the project left, its caption right. */
  function inTheater() { return getComputedStyle(host).display === 'contents'; }

  /* Optional instructions from project.yml: one string (line breaks kept) or a list. */
  function howTo(v) {
    if (Array.isArray(v) && v.length) return `<ul>${v.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    if (typeof v === 'string' && v.trim()) return v.trim().split(/\n+/).map(x => `<p>${esc(x)}</p>`).join('');
    return '';
  }

  /* The slide viewer: one picture per slide (made from the students' PDF when the
     site is built), with previous/next buttons, the arrow keys, a swipe, or a click
     on the slide's right or left side. Each slide's words, from slides.json, become
     its alt text for screen readers. */
  function deckHtml(deck, p) {
    if (!deck.count) return `<span class="work-media work-media-blank"><span>${esc(p.title)}</span></span>`;
    return `<div class="deck" tabindex="0" role="region" aria-roledescription="slides"
        aria-label="${esc(p.title)}: presentation, ${deck.count} slides. Use the arrow keys to move between them.">
      <img class="deck-slide" src="${esc(deck.base)}1.jpg" alt="Slide 1 of ${deck.count}" draggable="false">
      <button type="button" class="deck-prev" aria-label="Previous slide" disabled>‹</button>
      <button type="button" class="deck-next" aria-label="Next slide"${deck.count < 2 ? ' disabled' : ''}>›</button>
      <span class="deck-count" aria-live="polite">1 / ${deck.count}</span>
    </div>`;
  }
  function bindDeck(deck) {
    const box = host.querySelector('.deck');
    if (!box) return;
    const img = box.querySelector('.deck-slide'), count = box.querySelector('.deck-count');
    const prev = box.querySelector('.deck-prev'), next = box.querySelector('.deck-next');
    const src = n => `${deck.base}${n}.jpg`;
    let i = 1, words = null;
    const go = n => {
      i = Math.max(1, Math.min(deck.count, n));
      img.src = src(i);
      img.alt = `Slide ${i} of ${deck.count}${words && words[i - 1] ? `: ${words[i - 1]}` : ''}`;
      count.textContent = `${i} / ${deck.count}`;
      prev.disabled = i === 1;
      next.disabled = i === deck.count;
      if (i < deck.count) new Image().src = src(i + 1);       // the next one is ready when asked for
    };
    prev.addEventListener('click', () => go(i - 1));
    next.addEventListener('click', () => go(i + 1));
    img.addEventListener('click', e => {
      const r = img.getBoundingClientRect();
      go(e.clientX - r.left < r.width / 3 ? i - 1 : i + 1);
    });
    box.addEventListener('keydown', e => {
      const to = { ArrowRight: i + 1, PageDown: i + 1, ' ': i + 1, ArrowLeft: i - 1, PageUp: i - 1, Home: 1, End: deck.count }[e.key];
      if (to !== undefined && e.target === box) { e.preventDefault(); go(to); }
    });
    let x0 = null;                       // a swipe on a phone or tablet
    box.addEventListener('pointerdown', e => { x0 = e.pointerType === 'mouse' ? null : e.clientX; });
    box.addEventListener('pointerup', e => {
      if (x0 !== null && Math.abs(e.clientX - x0) > 40) go(e.clientX < x0 ? i + 1 : i - 1);
      x0 = null;
    });
    fetch(deck.base + 'slides.json').then(r => (r.ok ? r.json() : null))
      .then(j => { if (j && Array.isArray(j.slides)) { words = j.slides.map(s => s.text || ''); go(i); } })
      .catch(() => {});
    if (deck.count > 1) new Image().src = src(2);
  }

  /* item = { slug, project, courseName }
     autoload: start a playable project now (default: its own autoplay setting)
     focus:    hand keyboard focus to it (only after a click, never on page load)
     view:     'work' or 'slides', for a project with both (default: the work) */
  function show(item, { autoload, focus, view } = {}) {
    const p = item.project, cover = W.coverOf(p), deck = W.presentationOf(p);
    const playable = W.embedOf(p);
    mode = deck && (view === 'slides' || !playable) ? 'slides' : 'work';
    current = item;
    const emb = mode === 'work' ? playable : null;
    const links = (p.links || []).map(l =>
      `<a href="${esc(W.url(l.url))}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`);
    // "See it in action": the project running somewhere else (itch.io, the p5 editor…).
    if (p.live) links.unshift(`<a href="${esc(p.live)}" target="_blank" rel="noopener">See it in action ↗</a>`);
    // "View code": the builder works it out (the sketch's own code, published with it,
    // or the p5 editor), unless project.yml gives another address or turns it off.
    // Older manifests had no code link for p5 editor links, so work it out here.
    if (p.code) {
      links.push(`<a href="${esc(W.url(p.code))}" target="_blank" rel="noopener">View code ↗</a>`);
    } else if (p.code === undefined && playable && playable.codeUrl) {
      links.push(`<a href="${esc(playable.codeUrl)}" target="_blank" rel="noopener">View code ↗</a>`);
    }
    const canFull = (emb || mode === 'slides') && document.fullscreenEnabled;
    const canRestart = !!(emb && emb.sketch);

    let inner;
    // A big HTML deck (one student's is a single 61 MB file) waits for a click, so nobody
    // downloads it just by landing on the page; a small one loads straight away.
    const bigDeck = mode === 'slides' && deck.type === 'html' && deck.bytes > BIG_DECK;
    if (mode === 'slides') {
      inner = deck.type === 'slides' ? deckHtml(deck, p)
        : bigDeck ? `<button type="button" class="stage-play deck-open" aria-label="View the presentation: ${esc(p.title)}">
            ${cover ? W.visualEl(cover, p) : `<span class="work-media work-media-blank"><span>${esc(p.title)}</span></span>`}
            <span class="play-chip is-slides">View the presentation · ${Math.round(deck.bytes / 1048576)} MB</span></button>`
        : '';                                                    // a small HTML deck's frame is added below
    } else if (emb) {
      inner = `<button type="button" class="stage-play" aria-label="Play ${esc(p.title)}">
          ${cover ? W.visualEl(cover, p) : `<span class="work-media work-media-blank"><span>${esc(p.title)}</span></span>`}
          <span class="play-chip">Play</span></button>`;
    } else if (cover) {
      inner = W.visualEl(cover, p, 'controls');
    } else {
      inner = `<span class="work-media work-media-blank"><span>${esc(p.title)}</span></span>`;
    }

    // The line under the player: the project's note, else its assignment's (the work
    // repo's builder works that out), else the default for a Python sketch.
    const note = emb ? p.note || (emb.python ? PY5_NOTE : '') : '';
    host.innerHTML = `
      <div class="stage${emb ? ' is-playable' : ''}${mode === 'slides' ? ' is-slides' : ''}">
        <div class="stage-media"><div class="stage-frame">${inner}</div></div>
        <div class="stage-info">
          ${item.courseName
            ? `<a class="stage-course" href="course.html?c=${encodeURIComponent(item.slug)}#${
                item.assignmentTitle ? 'a=' + encodeURIComponent(item.assignment) + '&' : ''}p=${encodeURIComponent(p.id)}">${
                esc([item.courseName, item.assignmentTitle].filter(Boolean).join(' · '))} →</a>`
            : item.assignmentTitle
              ? `<a class="stage-course" href="#a=${encodeURIComponent(item.assignment || 'other')}&p=${encodeURIComponent(p.id)}">${esc(item.assignmentTitle)}</a>`
              : ''}
          <h3>${esc(p.title)}</h3>
          <span class="by">${esc([p.student || 'Student work', W.when(p)].filter(Boolean).join(' · '))}</span>
          ${playable && deck ? `<div class="stage-views" role="group" aria-label="Show">
            <button type="button" data-show="work" aria-pressed="${mode === 'work'}">Project</button>
            <button type="button" data-show="slides" aria-pressed="${mode === 'slides'}">Presentation</button></div>` : ''}
          ${p.blurb ? `<p class="stage-blurb">${esc(p.blurb)}</p>` : ''}
          ${emb && howTo(p.instructions) ? `<div class="stage-how"><h4>Try it</h4>${howTo(p.instructions)}</div>` : ''}
          ${emb && emb.size && !TOUCH ? `<p class="stage-hint">Click the sketch to give it the mouse and keyboard.</p>` : ''}
          ${emb && emb.hosted && TOUCH ? `<p class="stage-hint">Touch the sketch to click it; drag to move the mouse.${
            emb.keys.length || emb.typing ? ' Its keys are under it.' : ''}</p>` : ''}
          ${emb && (note || emb.asks) ? `<p class="stage-hint">${esc(note)}${
            emb.asks ? (note ? ' ' : '') + 'It asks questions: type your answers in the box under the sketch.' : ''}</p>` : ''}
          ${mode === 'slides' && deck.type === 'html' ? `<p class="stage-hint">Click the slides, then use the arrow keys.</p>` : ''}
          ${mode === 'slides' && deck.type === 'slides' && deck.count > 1 ? `<p class="stage-hint">${deck.count} slides: use the arrows, the arrow keys, or swipe.</p>` : ''}
          ${links.length || canFull || canRestart ? `<div class="work-links">
            ${canRestart ? '<button type="button" class="stage-restart" title="Start the sketch again from the beginning">Restart ↺</button>' : ''}
            ${canFull ? '<button type="button" class="stage-full">Full screen</button>' : ''}
            ${links.join('')}</div>` : ''}
          ${onShuffle ? '<p class="stage-more"><button type="button" class="btn btn-ghost stage-shuffle">Show another ↻</button></p>' : ''}
        </div>
      </div>`;

    const play = host.querySelector('.stage-play');
    if (play) play.addEventListener('click', () => start(true));
    const shuffle = host.querySelector('.stage-shuffle');
    if (shuffle) shuffle.addEventListener('click', onShuffle);
    // Restart: a fresh frame, so the sketch runs setup() again with everything reset.
    const restart = host.querySelector('.stage-restart');
    if (restart) restart.addEventListener('click', () => start(true));
    const full = host.querySelector('.stage-full');
    if (full) full.addEventListener('click', () => {
      if (mode === 'work' && !host.querySelector('.stage-frame.is-live')) start(false);
      const open = host.querySelector('.deck-open');      // a big HTML deck not loaded yet
      if (open) open.click();
      host.querySelector('.stage-media').requestFullscreen().catch(() => {});
      const d = host.querySelector('.deck');
      if (d) d.focus({ preventScroll: true });
    });
    host.querySelectorAll('.stage-views [data-show]').forEach(b =>
      b.addEventListener('click', () => { if (b.dataset.show !== mode) show(item, { view: b.dataset.show, autoload: false }); }));

    if (mode === 'slides' && deck.type === 'slides') bindDeck(deck);
    if (mode === 'slides' && deck.type === 'html') {
      // An HTML deck runs walled off, like a sketch from the repo.
      const startDeck = takeFocus => {
        const box = host.querySelector('.stage-frame');
        const f = frameFor({ src: deck.src, hosted: true }, `${p.title}: presentation`);
        box.replaceChildren(f);
        box.classList.add('is-live');
        fit();
        if (takeFocus) f.focus({ preventScroll: true });
      };
      if (!bigDeck || autoload === true) startDeck(!!focus);
      else host.querySelector('.deck-open').addEventListener('click', () => startDeck(true));
    }
    fit();
    if (emb && (autoload ?? emb.autoplay)) start(!!focus);
    if (mode === 'slides' && focus) { const d = host.querySelector('.deck'); if (d) d.focus({ preventScroll: true }); }
  }

  /* Bring the stage back into view after a click on a card far below it. */
  function reveal() {
    const anchor = inTheater() ? host.closest('.theater') : host;
    const r = anchor.getBoundingClientRect();
    if (r.top < 56 || r.top > window.innerHeight * 0.4) {
      window.scrollTo({ top: Math.max(0, r.top + window.scrollY - 72), behavior: 'smooth' });
    }
  }

  if ('ResizeObserver' in window) new ResizeObserver(() => fit()).observe(host);
  else window.addEventListener('resize', fit);
  document.addEventListener('fullscreenchange', fit);

  /* Stop a running project (unload its iframe, keep the caption) and bring it back. */
  function pause() { if (current && host.querySelector('.stage-frame.is-live')) show(current, { autoload: false, view: mode }); }
  function resume() { if (current && !host.querySelector('.stage-frame.is-live')) show(current, { view: mode }); }

  return { show, reveal, fit, pause, resume, get current() { return current; } };
};

/* Render cards into `el`; clicking one plays it on `stage`. `render` can lay the
   items out differently (the home page's rows); every card is still wired up. */
window.Stage.gallery = function (el, items, stage, onPick, render) {
  el.innerHTML = render ? render(items) : items.map(it => window.Work.card(it)).join('');
  const mark = () => el.querySelectorAll('.work-card').forEach(c => {
    const cur = stage.current;
    const on = !!cur && c.dataset.slug === cur.slug && c.dataset.id === String(cur.project.id);
    c.classList.toggle('is-current', on);
    c.querySelector('.work-open').setAttribute('aria-current', on ? 'true' : 'false');
  });
  el.onclick = e => {
    const b = e.target.closest('.work-open');
    if (!b) return;
    const c = b.closest('.work-card');
    const it = items.find(x => x.slug === c.dataset.slug && String(x.project.id) === c.dataset.id);
    if (!it) return;
    stage.show(it, { autoload: true, focus: true });
    stage.reveal();
    mark();
    if (onPick) onPick(it);
  };
  mark();
  return { mark };
};
