/*
 * site.js - shared behavior for every Elliot Ward site variant. Classic
 * deferred script: no ES modules, no network calls (works over file://).
 * One IIFE, nothing global; every element lookup is guarded.
 */
(function () {
  'use strict';

  /* 1. COLLECTION FILTER - the bar starts hidden in the markup; reveal it,
     then let clicks toggle section visibility and the pressed state. */
  const filterBar = document.querySelector('.filter-bar');
  if (filterBar) filterBar.removeAttribute('hidden');

  const filterButtons = document.querySelectorAll('.filter-btn[data-filter]');
  const collections = document.querySelectorAll('.collection[data-collection]');

  const applyFilter = (key) => {
    filterButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.filter === key ? 'true' : 'false');
    });
    collections.forEach((section) => {
      section.hidden = key !== 'all' && section.dataset.collection !== key;
    });
  };

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => applyFilter(btn.dataset.filter));
  });
  // Cards also apply their filter, but the anchor's native jump to the
  // section must still happen: no preventDefault on this listener.
  document.querySelectorAll('a.collection-card[data-filter-target]').forEach((card) => {
    card.addEventListener('click', () => applyFilter(card.dataset.filterTarget));
  });

  /* 2. SCROLLSPY - native scroll-target-group where supported; IntersectionObserver
     fallback otherwise (skipped silently if that API is missing too). */
  const navLinks = document.querySelectorAll('.site-nav a');

  if (window.CSS && CSS.supports('scroll-target-group: auto')) {
    const syncAriaCurrent = () => {
      const currentLink = document.querySelector('.site-nav a:target-current');
      navLinks.forEach((link) => {
        if (link === currentLink) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
    };
    // Double rAF: after an anchor jump, scrollend can fire BEFORE the
    // browser recomputes :target-current; waiting two frames reads the
    // settled state. hashchange covers instant jumps that skip scrollend.
    const scheduleSync = () => requestAnimationFrame(() => requestAnimationFrame(syncAriaCurrent));
    scheduleSync(); // once at start, after first layout (deferred script)
    document.addEventListener('scrollend', scheduleSync);
    window.addEventListener('hashchange', scheduleSync);
  } else if ('IntersectionObserver' in window) {
    // Fallback: a thin band in the middle of the viewport marks the active section.
    const spySections = ['paintings', 'about', 'contact']
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    if (spySections.length) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          navLinks.forEach((link) => {
            const active = link.hash === '#' + entry.target.id;
            link.classList.toggle('target-current', active);
            if (active) link.setAttribute('aria-current', 'true');
            else link.removeAttribute('aria-current');
          });
        });
      }, { rootMargin: '-50% 0px -50% 0px', threshold: 0 });
      spySections.forEach((section) => observer.observe(section));
    }
  }

  /* 3. LIGHTBOX - native <dialog>: no Esc handling, no focus trap, no aria-modal, no
     scroll locking, no click-outside handler (closedby="any" covers backdrop). The
     item list is rebuilt AT OPEN TIME so filtered (hidden) collections are excluded. */
  const dialog = document.getElementById('lightbox');
  if (dialog) {
    const lbImg = document.getElementById('lb-img');
    const lbTitle = document.getElementById('lb-title');
    const lbMeta = document.getElementById('lb-meta');
    const lbPrev = document.getElementById('lb-prev');
    const lbNext = document.getElementById('lb-next');
    const lbClose = document.getElementById('lb-close');

    let items = [];
    let current = 0;

    const visibleAnchors = () => [...document.querySelectorAll('a.art-open')].filter((a) => {
      const collection = a.closest('.collection');
      return !collection || !collection.hidden; // outside a collection counts as visible
    });

    const buildItems = (anchors) => {
      items = anchors.map((a) => ({
        href: a.getAttribute('href'), title: a.dataset.title, coll: a.dataset.collection
      }));
    };

    const render = (i) => {
      if (!items.length || !lbImg || !lbTitle || !lbMeta) return;
      const len = items.length;
      current = ((i % len) + len) % len; // wrap in both directions
      const item = items[current];
      lbImg.src = item.href;
      lbImg.alt = item.title;
      lbTitle.textContent = item.title;
      lbMeta.textContent = (current + 1) + ' of ' + len + ' · ' + item.coll;
      // Warm the cache for both neighbors so prev/next feels instant.
      [current - 1, current + 1].forEach((j) => {
        const pre = new Image();
        pre.src = items[((j % len) + len) % len].href;
      });
    };

    document.querySelectorAll('a.art-open').forEach((anchor) => {
      anchor.addEventListener('click', (e) => {
        e.preventDefault();
        const anchors = visibleAnchors();
        buildItems(anchors);
        const i = anchors.indexOf(anchor);
        if (i < 0) return;
        if (!dialog.open) dialog.showModal();
        render(i);
      });
    });

    if (lbPrev) lbPrev.addEventListener('click', () => render(current - 1));
    if (lbNext) lbNext.addEventListener('click', () => render(current + 1));

    // Arrow keys navigate only while the dialog is open; no other keys are
    // intercepted and no other keys get preventDefault.
    document.addEventListener('keydown', (e) => {
      if (!dialog.open) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); render(current - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); render(current + 1); }
    });

    if (lbClose) lbClose.addEventListener('click', () => dialog.close());

    dialog.addEventListener('close', () => {
      if (lbImg) lbImg.removeAttribute('src');
      current = 0;
    });
  }

  /* 4. FORM ACCESSIBILITY BRIDGE - mirrors CSS :user-invalid into aria-invalid, lists
     the data-error message in aria-describedby ONLY while shown (hidden referenced text
     is announced even when hidden), and announces blur-time errors through ONE live
     region. */
  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.classList.add('visually-hidden');
  document.body.appendChild(announcer);

  let announceTimer;
  const announceError = (el) => {
    const error = el.dataset.error ? document.getElementById(el.dataset.error) : null;
    if (!error) return;
    const label = el.labels && el.labels[0] ? el.labels[0].textContent.trim() : '';
    const text = error.textContent.trim();
    clearTimeout(announceTimer);
    announcer.textContent = '';
    // Wait a beat so the error is not announced over the field taking focus next.
    announceTimer = setTimeout(() => {
      announcer.textContent = (label ? label + ': ' : '') + text;
    }, 500);
  };

  const flagged = new WeakSet();   // fields currently marked invalid
  const announced = new WeakSet(); // fields whose current error has been announced

  const syncAria = (el, announce = false) => {
    if (!el || !el.matches || !el.matches('input, select, textarea')) return;
    if (el.matches(':user-invalid')) {
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
      if (announce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
    }
  };

  const form = document.getElementById('contact-form');
  if (form) {
    // Start at aria-invalid="false": Firefox/Safari expose empty required
    // fields as invalid from page load and an unset attribute gets announced.
    form.querySelectorAll('input, textarea').forEach((el) => syncAria(el));
  }

  // Document-level listeners; syncAria ignores anything that is not a field.
  document.addEventListener('blur', (e) => syncAria(e.target, true), true);
  document.addEventListener('input', (e) => {
    if (e.target && e.target.hasAttribute && e.target.hasAttribute('aria-invalid')) syncAria(e.target);
  });
  document.addEventListener('change', (e) => syncAria(e.target, true), true);
  document.addEventListener('invalid', (e) => {
    if (e.target) announced.add(e.target);
    syncAria(e.target);
  }, true);

  /* 5. PREVIEW SUBMIT - no backend by design: submit is ALWAYS swallowed. Invalid forms
     get the native validation UI (which also focuses the first bad field); valid forms
     get a status note. Fields are not reset, the button not disabled. */
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
      const status = document.getElementById('form-status');
      if (status) {
        // \u2014 escape keeps this file ASCII-only; renders as an em dash.
        status.textContent =
          'Thanks \u2014 this design preview does not send messages yet. ' +
          'The form will be connected when the site goes live.';
      }
    });
  }
})();