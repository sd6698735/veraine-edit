(() => {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const icon = (name, extra = '') => `<svg class="icon ${extra}" aria-hidden="true"><use href="#${name}"/></svg>`;
  const pieces = window.PIECES;
  const byId = new Map(pieces.map(piece => [piece.id, piece]));
  const idsFromLink = new URL(location.href).searchParams.get('edit') || '';
  let sharedSelection = [...new Set(idsFromLink.split(','))].map(id => byId.get(id)).filter(Boolean);
  const categories = $$('.filters button');
  const query = $('#query');
  const panel = $('#panel');
  const detail = $('#detail');
  const lightbox = $('#lightbox');
  const dialogs = [panel, detail, lightbox];
  const homeTitle = document.title;
  const local = location.protocol === 'file:';
  const base = new URL(location.href);
  base.search = base.hash = '';
  if (!local) {
    base.pathname = base.pathname.replace(/index\.html$/i, '');
    if (!base.pathname.endsWith('/')) base.pathname += '/';
  }
  const pieceURL = id => `${base.href}?piece=${encodeURIComponent(id)}`;
  // The static preview pages have per-piece social metadata and lead to the same ?piece= view.
  const thumbnail = p => `thumbs/${p.id}.webp`;
  const shareBase = local ? 'https://sd6698735.github.io/veraine-edit/' : base.href;
  const shareURL = id => new URL('p/' + encodeURIComponent(id) + '.html', shareBase).href;
  const storageKey = `veraine.saved.v2:${base.pathname}`;
  let saved = new Set();
  try {
    const ids = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(ids)) saved = new Set(ids.filter(id => byId.has(id)));
  } catch { /* Private browsers can still keep a selection in this tab. */ }
  const savedPieces = () => [...saved].map(id => byId.get(id));
  let category = 'all';
  const perPage = 12;
  let limit = perPage;
  let current;
  let slide = 0;
  let activePanel;
  let noticeTimer;

  function showNotice(message, link = false) {
    const notice = $('#notice');
    clearTimeout(noticeTimer);
    const target = dialogs.find(d => d.open) || document.body;
    target.append(notice);
    notice.textContent = message;
    if (link) notice.insertAdjacentHTML('beforeend', `<button data-panel="saved">View saved ${icon('arrow')}</button>`);
    notice.hidden = false;
    noticeTimer = setTimeout(() => notice.hidden = true, 2600);
  }

  function updateSaved() {
    const count = $('.count');
    count.hidden = !saved.size;
    count.textContent = saved.size;
    $('.saved-trigger').classList.toggle('has-saved', saved.size > 0);
    $('.saved-trigger').setAttribute('aria-label', `Saved pieces (${saved.size})`);
    $$('[data-save]').forEach(button => {
      const id = button.dataset.save;
      button.setAttribute('aria-pressed', saved.has(id));
      button.setAttribute('aria-label', `Save ${byId.get(id).name}`);
    });
    $('#view-saved').hidden = !saved.size;
  }

  function toggleSaved(id) {
    if (saved.has(id)) saved.delete(id);
    else saved.add(id);
    try { localStorage.setItem(storageKey, JSON.stringify([...saved])); } catch {}
    updateSaved();
    if (panel.open) {
      const list = $('.saved-list');
      const offset = list?.scrollTop || 0;
      renderPanel(activePanel);
      if ($('.saved-list')) $('.saved-list').scrollTop = offset;
    } else {
      showNotice(saved.has(id) ? 'Piece saved' : 'Removed from saved', saved.has(id));
    }
  }

  function showGrid() {
    const normalized = str => str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f-]/g, '');
    const words = normalized(query.value.trim()).split(/\s+/);
    const results = (sharedSelection.length ? sharedSelection : pieces).filter(item => {
      if (category !== 'all' && item.category !== category) return false;
      const terms = normalized([item.name, item.metal, item.id, item.category, item.stone].join(' '));
      return words.every(word => terms.includes(word));
    });
    categories.forEach(b => b.setAttribute('aria-pressed', b.dataset.category === category));
    $('#results-note').textContent = `Showing ${Math.min(results.length, limit)} of ${results.length} pieces`;
    $('#grid').innerHTML = results.slice(0, limit).map((p,i) => `
      <article class="card">
        <a class="card-link" href="${pieceURL(p.id)}" data-piece="${p.id}">
          <span class="card-frame"><img src="${thumbnail(p)}" loading="${i < 4 ? 'eager' : 'lazy'}" width="560" height="560" alt=""></span>
          <span class="card-name">${p.name}</span>
          <span class="card-meta">${p.metal} <small>${p.id}</small></span>
        </a>
        <button class="icon-button" data-save="${p.id}">${icon('heart')}</button>
      </article>`).join('') || `
      <div class="empty">${icon('search')}<p>No pieces match this search.</p>
        <button class="action secondary" data-category="all" data-reset>See all pieces</button>
      </div>`;
    $('#more').hidden = results.length <= limit;
    updateSaved();
  }
  function filter(value) {
    if (sharedSelection.length) {
      sharedSelection = [];
      $('#collection-title').innerHTML = 'The <em>Collection</em>';
      history.replaceState(null, '', base.href);
    }
    category = value;
    limit = perPage;
    showGrid();
  }
  function toCollection() {
    $('#collection').scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  }
  function setSearch(open) {
    $('#search-box').hidden = !open;
    $('#search-toggle').setAttribute('aria-expanded', open);
    if (open) {
      filter('all');
      query.focus({preventScroll:true});
      toCollection();
    } else {
      query.value = '';
      filter(category);
    }
  }
  $('#search-toggle').onclick = () => setSearch($('#search-box').hidden);
  $('#end-search').onclick = () => setSearch(false);
  query.oninput = () => filter(category);
  query.onkeydown = e => {
    if (e.key === 'Escape') setSearch(false);
    if (e.key === 'Enter') query.blur();
  };
  $('#more').onclick = () => {
    const start = limit;
    limit += perPage;
    showGrid();
    $$('.card-link')[start]?.focus({preventScroll:true});
  };

  // Static URLs give each piece its own image on WhatsApp. A file URL never leaves the device.
  function inquiry(items) {
    const intro = 'Hi Atelier Veraine!';
    if (!items.length) return `${intro} Could you help me choose a piece from your collection?\n${shareBase}`;
    const subject = items.length > 1 ? 'these pieces' : 'this piece';
    const question = `${intro} Could you confirm pricing and availability for ${subject}?`;
    const full = items.map(p => `${p.id} · ${p.name}\n${shareURL(p.id)}`).join('\n\n');
    const message = question + '\n\n' + full;
    // For long selections keep every ID, with one link back to all selected pieces.
    if (encodeURIComponent(message).length <= 1760) return message;
    const list = new URL(shareBase);
    list.searchParams.set('edit', items.map(p => p.id).join(','));
    return question + '\n\n' + items.map(p => p.id).join(', ') + '\n' + list.href;
  }
  function actions(items, sharePiece = false) {
    const text = encodeURIComponent(inquiry(items));
    const copyLink = sharePiece
      ? `<button data-copy="link">${icon('link')}Copy link</button>` : '';
    return `<div class="inquiry">
      <a class="action wa-link" rel="noreferrer" href="https://wa.me/?text=${text}">${icon('whatsapp','wa-icon')}Ask on WhatsApp</a>
      <p>Choose a recipient in WhatsApp, then send.</p>
      <div class="copy-buttons"><button data-copy="inquiry">${icon('copy')}Copy inquiry</button>${copyLink}</div>
    </div>`;
  }

  async function copyMessage(button) {
    const host = button.closest('.inquiry');
    const linkOnly = button.dataset.copy === 'link';
    const value = linkOnly ? shareURL(current.id) : new URL(host.querySelector('a').href).searchParams.get('text');
    host.querySelector('.manual-copy')?.remove();
    let success = false;
    try {
      await navigator.clipboard.writeText(value);
      success = true;
    } catch {
      const field = document.createElement('textarea');
      field.readOnly = true;
      field.className = 'sr-only';
      field.value = value;
      field.setAttribute('aria-label', linkOnly ? 'Link to copy' : 'Inquiry to copy');
      host.append(field);
      field.focus({preventScroll:true});
      field.select();
      field.setSelectionRange(0, value.length);
      try { success = document.execCommand('copy'); } catch {}
      if (!success) {
        field.className = 'manual-copy';
        field.scrollIntoView({block:'nearest'});
        showNotice('Select the text and copy it');
        return;
      }
      field.remove();
      button.focus({preventScroll:true});
    }
    if (success) showNotice(linkOnly ? 'Piece link copied' : 'Inquiry copied');
  }

  function renderPanel(view) {
    const menu = view === 'menu';
    const contact = view === 'contact';
    activePanel = view;
    panel.classList.toggle('from-left', menu);
    $('#panel-heading').textContent = menu ? 'Jewelry' : contact ? 'Your inquiry' : `Saved (${saved.size})`;
    const body = $('#panel-body');
    if (menu) {
      body.innerHTML = `<nav class="menu-list">${categories.map(b =>
        `<button data-category="${b.dataset.category}">${b.textContent}${icon('arrow')}</button>`).join('')}</nav>
        <div class="shortcuts">
          <button data-panel="saved">${icon('heart')}Saved pieces (${saved.size})</button>
          <button data-panel="contact">${icon('whatsapp')}WhatsApp inquiry</button>
        </div>`;
      return;
    }
    const items = savedPieces();
    if (items.length) {
      body.innerHTML = `<div class="saved-list">${items.map(p => `
        <div class="line-item">
          <a href="${pieceURL(p.id)}" data-piece="${p.id}"><img src="${thumbnail(p)}" width="80" height="80" alt="">
            <div>${p.name}<small>${p.metal} · ${p.id}</small></div>
          </a>
          <button class="icon-button" data-remove="${p.id}" aria-label="Remove ${p.name}">${icon('close')}</button>
        </div>`).join('')}</div>
        <p class="request-note">Ask for pricing and availability for ${items.length === 1 ? 'your saved piece' : `all ${items.length} saved pieces`}.</p>
        ${actions(items)}`;
    } else {
      body.innerHTML = `<div class="empty">${icon(contact ? 'whatsapp' : 'heart')}
        <p>${contact ? 'Send a general inquiry or save pieces with the heart to include them in your message.' : 'Tap the heart on a piece to save it here. You can ask about several pieces at once.'}</p>
        <button class="action ${contact ? 'secondary' : ''}" data-category="all">Explore the collection ${icon('arrow')}</button>
        </div>${contact ? actions([]) : ''}`;
    }
  }

  // Only the selected photo is decoded at full screen size. The two viewers share one index.
  $$('.paging').forEach(node => {
    node.innerHTML = `<button class="round" data-step="-1" aria-label="Previous photo">${icon('next')}</button>
      <button class="round" data-step="1" aria-label="Next photo">${icon('next')}</button>`;
  });
  function setPhoto(number) {
    const images = current.images;
    slide = (number + images.length) % images.length;
    const label = `${slide + 1} / ${images.length}`;
    for (const img of [$('#main-photo'), $('#full-photo')]) {
      img.src = images[slide];
      img.alt = `${current.name}, photo ${label}`;
    }
    $('#position').textContent = label;
    $$('#thumbnails button').forEach((b,i) => b.setAttribute('aria-pressed', i === slide));
    $$('.paging').forEach(p => p.hidden = images.length < 2);
    $('#zoom').classList.remove('zoomed');
    $('#zoom').setAttribute('aria-label','Zoom in');
  }
  function renderDetail(piece) {
    current = piece;
    $('#piece-name').textContent = piece.name;
    $('#piece-ref').textContent = `${piece.category}  /  ${piece.id}`;
    $('#specs').innerHTML = [piece.metal, piece.stone].filter(Boolean).map(t => `<span>${t}</span>`).join('');
    $('#save-detail').dataset.save = piece.id;
    $('#single-actions').innerHTML = actions([piece], true);
    $('#thumbnails').innerHTML = piece.images.map((src,i) => `
      <button data-slide="${i}" aria-label="Photo ${i + 1}"><img src="${src}" alt=""></button>`).join('');
    setPhoto(0);
    updateSaved();
  }

  const zoom = $('#zoom');
  zoom.onclick = e => {
    const bounds = $('#full-photo').getBoundingClientRect();
    const point = e.detail ? [(e.clientX - bounds.left)/bounds.width,(e.clientY - bounds.top)/bounds.height] : [.5,.5];
    const magnified = zoom.classList.toggle('zoomed');
    zoom.setAttribute('aria-label',magnified ? 'Zoom out' : 'Zoom in');
    if (magnified) {
      zoom.scrollLeft = point[0]*zoom.scrollWidth - zoom.clientWidth/2;
      zoom.scrollTop = point[1]*zoom.scrollHeight - zoom.clientHeight/2;
    }
  };
  for (const target of [$('#open-photo'), zoom]) {
    let start;
    target.addEventListener('touchstart', event => {
      start = event.touches.length === 1 && !target.classList.contains('zoomed') ? event.touches[0] : null;
    },{passive:true});
    target.addEventListener('touchend', event => {
      if (!start || event.touches.length) return;
      const touch = event.changedTouches[0];
      const dist = touch.clientX - start.clientX;
      if (Math.abs(dist) > 38 && Math.abs(dist) > 1.5*Math.abs(touch.clientY - start.clientY)) {
        setPhoto(slide + (dist > 0 ? -1 : 1));
      }
      start = null;
    },{passive:true});
  }
  document.addEventListener('keydown', event => {
    if (!detail.open && !lightbox.open) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      setPhoto(slide + (event.key === 'ArrowRight' ? 1 : -1));
    }
  });

  // URLs drive modal state, including browser Back. File URLs only allow hash changes in some browsers.
  function route() {
    const url = new URL(location.href);
    const hash = url.hash.slice(1);
    const params = new URLSearchParams(hash);
    const id = (local && params.get('piece')) || url.searchParams.get('piece');
    const piece = byId.get(id);
    if (['menu','saved','contact'].includes(hash)) return {view:hash};
    if (piece) return {view: params.has('photo') ? 'photo' : 'piece', piece};
    return {view:'home', invalid:!!id};
  }
  function displayRoute() {
    const {view, piece, invalid} = route();
    const dialog = view === 'photo' ? lightbox : view === 'piece' ? detail : view === 'home' ? null : panel;
    $('#notice').hidden = true;
    document.body.append($('#notice'));
    for (const node of dialogs) {
      if (node !== dialog && node.open) node.close();
    }
    document.documentElement.classList.toggle('modal-open',!!dialog);
    document.title = piece ? `${piece.name} · Atelier Veraine` : homeTitle;
    if (!dialog) {
      current = null;
      if (invalid) showNotice('Piece not found. Explore the collection below.');
      return;
    }
    if (piece && current?.id !== piece.id) renderDetail(piece);
    if (dialog === panel) renderPanel(view);
    if (dialog === lightbox) setPhoto(slide);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function go(view, id) {
    const previous = route().view;
    let target;
    if (id) {
      target = local ? `#piece=${id}` : pieceURL(id);
      if (view === 'photo') target += local ? '&photo' : '#photo';
    } else target = `#${view}`;
    const state = {veraine:true, previous};
    if (previous === 'menu' && history.state?.veraine) {
      state.previous = history.state.previous;
      history.replaceState(state, '', target);
    } else history.pushState(state, '', target);
    displayRoute();
  }
  function back() {
    if (history.state?.veraine) {
      history.back();
      return;
    }
    // Direct arrivals have no previous in-site entry.
    if (route().view === 'photo') {
      history.replaceState(null,'',local ? `#piece=${current.id}` : pieceURL(current.id));
    } else if (local && location.search) {
      location.replace(`${base.href}#collection`);
      return;
    } else {
      history.replaceState(null,'',local ? '#collection' : base.href);
    }
    displayRoute();
    if (!detail.open) toCollection();
  }
  function browse(categoryName) {
    if ($('#search-box').hidden === false) setSearch(false);
    filter(categoryName);
    if (panel.open) {
      // Closing a panel from within a piece returns to the collection in one action.
      if (local && location.search) {
        location.replace(`${base.href}#collection`);
        return;
      }
      history.replaceState(null,'',local ? '#collection' : base.href);
      displayRoute();
    }
    toCollection();
  }
  window.addEventListener('popstate',displayRoute);
  for (const node of dialogs) {
    node.oncancel = event => {event.preventDefault();back()};
    node.addEventListener('click', event => {
      if (event.target !== node) return;
      const r = node.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) back();
    });
  }
  $('#open-photo').onclick = () => go('photo',current.id);
  document.addEventListener('click', event => {
    const control = event.target.closest('a,button');
    if (!control || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const data = control.dataset;
    if (data.piece) {
      event.preventDefault();
      go('piece',data.piece);
    } else if (data.panel) {
      if (data.panel === 'saved' && ['saved','contact'].includes(history.state?.previous)) back();
      else go(data.panel);
    } else if ('back' in data) back();
    else if (data.save || data.remove) toggleSaved(data.save || data.remove);
    else if ('copy' in data) copyMessage(control);
    else if (data.step) setPhoto(slide + Number(data.step));
    else if (data.slide) setPhoto(Number(data.slide));
    else if (data.category) {
      if (panel.open || 'reset' in data) browse(data.category);
      else filter(data.category);
    } else if (control.getAttribute('href') === '#collection') {
      event.preventDefault();
      browse('all');
    } else if (control.getAttribute('href') === '#top') {
      event.preventDefault();
      window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
    }
  });
  // Recipients can browse a long list without merging it with their private saved items.
  if (sharedSelection.length) {
    limit = sharedSelection.length;
    $('#collection-title').textContent = 'Shared selection';
  }
  showGrid();
  displayRoute();
  if (sharedSelection.length && route().view === 'home') {
    $('.filters [data-category="all"]').setAttribute('aria-pressed','false');
    requestAnimationFrame(() => $('#collection').scrollIntoView({block: 'start'}));
  }
})();
