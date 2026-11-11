/* ============================================================
   THEME UPGRADE (JS) — Club Génie Civil ESP Diamniadio
   Remplace le bloc d'effets inline (tilt 3D, reveal, parallax, ponts)
   avec les mêmes réglages visuels, mais :
   - délégation d'événements + requestAnimationFrame (fluide, léger) ;
   - les effets survivent au re-rendu des cartes par renderAll()
     (appelé de nouveau quand l'API répond) ;
   - un seul écouteur de scroll, sans lecture/écriture DOM inutile.
   Aucun appel /api, aucune donnée lue ou modifiée.
   ============================================================ */
(function () {
  "use strict";

  var mq = window.matchMedia;
  var reduced = !!(mq && mq('(prefers-reduced-motion: reduce)').matches);
  var fineMouse = !!(mq && mq('(hover:hover) and (pointer:fine)').matches);

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  ready(function () {
    if (!reduced) initBridges();
    initScroll();
    if (!reduced) {
      initReveal();
      if (fineMouse) initTilt();
    }
  });

  /* ---------- 1) Scroll : surbrillance du menu + parallax hero (1 écouteur, rAF) ---------- */
  function initScroll() {
    var hero = document.getElementById('home');
    var himg = document.getElementById('himg');
    var links = document.querySelectorAll('.nav-links a');
    var cur = null, heroOff = null, ticking = false;

    function update() {
      ticking = false;
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;

      // Menu : section courante. Les sections masquées (ex. #evenements en display:none)
      // sont ignorées, sinon elles « volaient » la surbrillance.
      var secs = document.querySelectorAll('section[id]');
      var id = '';
      for (var i = 0; i < secs.length; i++) {
        if (secs[i].offsetParent === null && secs[i] !== hero) continue;
        if (y >= secs[i].offsetTop - 100) id = secs[i].id;
      }
      if (id !== cur) {
        cur = id;
        each(links, function (a) {
          a.style.color = a.getAttribute('href') === '#' + id ? 'var(--ac)' : '';
        });
      }

      // Hero : pause de l'animation de grille hors écran + parallax léger de la photo
      if (hero) {
        var off = y > hero.offsetHeight;
        if (off !== heroOff) { heroOff = off; hero.classList.toggle('cgc-hero-off', off); }
        if (himg && !off && !reduced) {
          himg.style.transform = 'translate3d(0,' + (y * 0.08).toFixed(1) + 'px,0) scale(1.06)';
        }
      }
    }
    function onScroll() {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    update();
  }

  /* ---------- 2) Apparition au scroll (échelonnée) ---------- */
  function initReveal() {
    var GROUPS = ['#membres .mg', '#publications .pg2', '#projets .prg', '#ressources .rg', '#galerie .ggd'];
    var HEADS = 'section > .sl, section > .stit, section > .sdesc';
    var state = new WeakMap();            // grille -> { seen: true quand l'utilisateur l'a déjà vue }
    var io = null;

    function arm(el) {
      el.classList.add('cgc-reveal');
      if (io) io.observe(el); else el.classList.add('cgc-in');
    }

    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(function (entries) {
        var n = 0;
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          var t = en.target;
          // Échelonnement relatif au lot qui apparaît ensemble (et plus à l'index dans la grille :
          // une carte vue seule en bas de liste n'attend plus 560 ms).
          t.style.setProperty('--cgc-d', Math.min(n++, 8) * 70 + 'ms');
          t.classList.add('cgc-in');
          io.unobserve(t);
          var st = t.parentNode && state.get(t.parentNode);
          if (st) st.seen = true;
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -8% 0px' });
    }

    // Une fois l'apparition terminée, on retire les classes : le survol / le tilt
    // reprennent leurs propres transitions (sans délai ni durée d'apparition).
    document.addEventListener('transitionend', function (e) {
      var t = e.target;
      if (e.propertyName === 'opacity' && t.classList && t.classList.contains('cgc-in')) {
        t.classList.remove('cgc-reveal', 'cgc-in');
        t.style.removeProperty('--cgc-d');
      }
    }, true);
    document.addEventListener('animationend', function (e) {
      var t = e.target;
      if (t.classList && t.classList.contains('cgc-swap')) {
        t.classList.remove('cgc-swap');
        t.style.removeProperty('--cgc-d');
      }
    }, true);

    // Titres / labels / descriptions de section
    each(document.querySelectorAll(HEADS), arm);

    // Grilles de cartes + suivi des re-rendus (renderAll() recrée les cartes quand l'API répond)
    GROUPS.forEach(function (sel) {
      var grid = document.querySelector(sel);
      if (!grid) return;
      var st = { seen: false };
      state.set(grid, st);
      each(grid.children, arm);

      new MutationObserver(function (muts) {
        var added = [], addedSig = '', removedSig = '';
        muts.forEach(function (m) {
          // Signature = contenu interne des cartes : insensible aux classes / styles posés par les effets.
          each(m.addedNodes, function (n) { if (n.nodeType === 1) { added.push(n); addedSig += n.innerHTML; } });
          each(m.removedNodes, function (n) { if (n.nodeType === 1) removedSig += n.innerHTML; });
        });
        if (!added.length) return;
        // Données identiques à ce qui était déjà affiché (cas fréquent : cache local = API) :
        // rien à animer, on ne fait pas clignoter la grille.
        var identical = addedSig === removedSig;
        added.forEach(function (n, i) {
          if (st.seen) {
            if (!identical) {
              n.style.setProperty('--cgc-d', Math.min(i, 8) * 50 + 'ms');
              n.classList.add('cgc-swap');
            }
          } else {
            arm(n);
          }
        });
      }).observe(grid, { childList: true });
    });
  }

  /* ---------- 3) Tilt 3D + reflet qui suit le curseur (délégation, rAF) ---------- */
  function initTilt() {
    var SEL = '.mc, .pc, .rc, .hstat, .scard, .prc';
    var active = null, frame = 0, px = 0, py = 0;

    function typing(el) {
      var a = document.activeElement;
      return !!(a && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
    }
    function release(el) {
      if (!el) return;
      el.classList.remove('cgc-active');
      el.style.transform = '';
    }
    function apply() {
      frame = 0;
      var el = active;
      if (!el || !el.isConnected || typing(el)) return;
      // Centre = centre du rectangle englobant (stable malgré la rotation) ; taille = taille de mise en page.
      var b = el.getBoundingClientRect();
      var w = el.offsetWidth || b.width, h = el.offsetHeight || b.height;
      var nx = (px - (b.left + b.width / 2)) / (w / 2);
      var ny = (py - (b.top + b.height / 2)) / (h / 2);
      nx = Math.max(-1, Math.min(1, nx));
      ny = Math.max(-1, Math.min(1, ny));
      var amt = el.classList.contains('prc') ? 8 : 12;      // mêmes amplitudes qu'avant
      el.style.transform = 'perspective(900px) rotateX(' + (-ny * amt).toFixed(2) + 'deg) rotateY(' +
        (nx * amt).toFixed(2) + 'deg) scale(1.02)';
      el.style.setProperty('--cgc-mx', ((nx * 0.5 + 0.5) * 100).toFixed(1) + '%');
      el.style.setProperty('--cgc-my', ((ny * 0.5 + 0.5) * 100).toFixed(1) + '%');
    }

    document.addEventListener('pointerover', function (e) {
      if (e.pointerType !== 'mouse') return;
      var el = e.target.closest ? e.target.closest(SEL) : null;
      if (el === active) return;
      release(active);
      active = el;
      if (el && !typing(el)) { el.classList.add('cgc-active'); px = e.clientX; py = e.clientY; if (!frame) frame = requestAnimationFrame(apply); }
    }, { passive: true });

    document.addEventListener('pointermove', function (e) {
      if (!active || e.pointerType !== 'mouse') return;
      px = e.clientX; py = e.clientY;
      if (!frame) frame = requestAnimationFrame(apply);
    }, { passive: true });

    document.documentElement.addEventListener('pointerleave', function () {
      release(active); active = null;
    });
  }

  /* ---------- 4) Ponts dégradés entre sections ---------- */
  function initBridges() {
    var sections = Array.prototype.filter.call(document.querySelectorAll('section'), function (s) {
      return getComputedStyle(s).display !== 'none';
    });
    var dk = (getComputedStyle(document.documentElement).getPropertyValue('--dk') || '#1a2030').trim();
    function bg(s) {
      var c = getComputedStyle(s).backgroundColor;
      // Le hero a un fond en dégradé : sa backgroundColor est transparente -> on prend --dk.
      return (c === 'rgba(0, 0, 0, 0)' || c === 'transparent') ? dk : c;
    }
    for (var i = 0; i < sections.length - 1; i++) {
      var a = sections[i], b = sections[i + 1];
      var bgA = bg(a), bgB = bg(b);
      if (bgA === bgB) continue;
      var bridge = document.createElement('div');
      bridge.className = 'cgc-transition';
      bridge.setAttribute('aria-hidden', 'true');
      bridge.style.background = 'linear-gradient(to bottom,' + bgA + ',' + bgB + ')';
      var line = document.createElement('span');
      line.className = 'cgc-transition__line';
      bridge.appendChild(line);
      a.parentNode.insertBefore(bridge, a.nextSibling);
    }
  }
})();
