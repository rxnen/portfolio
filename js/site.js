// Breakdown mode, colors, type distortion, strings, logo and pedals.
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;

  // ---- Colors: house lights go down through grey to black, then the metal heats up to red and orange.
  const HEAT = [
    // gain, page, accent
    [0, '#e6ebee', '#b3200f'], [1.5, '#cfd0d1', '#a81c0c'], [3, '#8f9092', '#5c0d05'],
    [3.8, '#2c2d30', '#ff5a2a'], [5.5, '#1c1c1e', '#ff4a1c'], [7, '#4a0b08', '#ff8a3d'],
  ];
  const lin = c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const lab = h => {
    const [r, g, b] = rgb(h).map(lin);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  };
  const unlab = ([L, a, b]) => {
    const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
      .map(c => Math.round(255 * clamp(c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055, 0, 1)));
  };
  const stops = HEAT.map(([g, ...c]) => [g, ...c.map(lab)]);
  const heat = (g, k) => {
    let i = 1; while (i < stops.length - 1 && stops[i][0] < g) i++;
    const a = stops[i - 1], b = stops[i], t = clamp((g - a[0]) / (b[0] - a[0]), 0, 1);
    return unlab(a[k].map((v, j) => lerp(v, b[k][j], t)));
  };
  const lum = c => { const [r, g, b] = c.map(lin); return .2126 * r + .7152 * g + .0722 * b; };
  const css = c => `rgb(${c})`;

  // Everything runs off one number, gain. Breakdown mode is the switch between 0 and ON.
  const ON = 7, toggle = $('.breakdown');
  const displace = [$('#dist-l feDisplacementMap'), $('#dist-s feDisplacementMap')], noise = [$('#dist-l feTurbulence'), $('#dist-s feTurbulence')];
  const theme = $('meta[name=theme-color]');
  let target = 0, gain = 0, painted = -1;

  function paint() {
    painted = gain;
    const clean = gain < .05;
    if (clean !== root.classList.contains('clean')) {
      // The page can change height here, so hold the reader's place.
      const mid = innerHeight / 2;
      const hold = $$('section, .pedal').filter(e => { const r = e.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; }).pop();
      const y = hold && hold.getBoundingClientRect().top;
      root.classList.toggle('clean', clean);
      if (hold) scrollBy({ top: hold.getBoundingClientRect().top - y, behavior: 'instant' });
    }
    const bg = heat(gain, 1), L = lum(bg);
    // Whichever ink reads better on this page color wins.
    const ink = (L + .05) / .0533 > .92 / (L + .05) ? '#0b0b0c' : '#fbf6ec';
    const s = root.style;
    s.setProperty('--g', gain.toFixed(3));
    s.setProperty('--bg', css(bg)); s.setProperty('--ink', ink); s.setProperty('--hot', css(heat(gain, 2)));
    s.setProperty('--print', css(unlab(lab('#f1ece2').map((v, i) => lerp(v, lab('#d0713f')[i], clamp(gain / 6, 0, 1))))));
    theme.content = css(bg);
    const bite = (gain / 10) ** 1.7;
    displace[0].setAttribute('scale', (bite * 46).toFixed(1));
    displace[1].setAttribute('scale', (bite * 26).toFixed(1));
    Pit.setGain(gain, { ink, hot: css(heat(gain, 2)) });
    Stage.setGain(gain);
    if (clean) plain = false;
    drawLogo();
    overHero();
  }

  function setMode(on) {
    target = on ? ON : 0;
    if (on) { plain = false; swapAt = performance.now() + 1600; } // let the metal logo land before flashes swap it
    toggle.setAttribute('aria-checked', on);
    if (still.matches) { gain = target; paint(); strings(0); }
    wake();
  }
  toggle.addEventListener('click', () => setMode(!target));

  // ---- "What's this?" opens in place. Escape or a click elsewhere closes it, but the switch below leaves it open.
  const why = $('.why'), whyToggle = $('.why-toggle');
  const openWhy = on => { why.classList.toggle('open', on); whyToggle.setAttribute('aria-expanded', on); };
  whyToggle.addEventListener('click', () => openWhy(!why.classList.contains('open')));
  addEventListener('click', e => { if (!e.target.closest('.corner')) openWhy(false); });
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !why.classList.contains('open')) return;
    if (why.contains(document.activeElement)) whyToggle.focus();
    openWhy(false);
  });

  // ---- Strings between sections: a flat line when Breakdown mode is off, a clipped wave when it's on.
  const lines = $$('.string').map(el => ({ el, path: $('path', el), on: false }));
  const seen = new IntersectionObserver(es => { es.forEach(e => lines.find(l => l.el === e.target).on = e.isIntersecting); wake(); });
  lines.forEach(l => seen.observe(l.el));
  function strings(t) {
    const w = innerWidth, k = gain / 10, amp = 46 * k ** .8, push = 1 + 7 * k * k;
    lines.forEach((l, n) => {
      if (!l.on && !still.matches) return;
      l.el.setAttribute('viewBox', `0 0 ${w} 110`);
      if (!k) return l.path.setAttribute('d', `M0 55H${w}`);
      let d = '';
      for (let x = 0; x <= w; x += 4) {
        const p = x / w, env = Math.sin(Math.PI * p) ** .5;
        const s = Math.sin(x * .021 + t * 5 + n) * .7 + Math.sin(x * .053 - t * 8) * .5 * k + Math.sin(x * .19 + t * 21) * .35 * k * k;
        d += (x ? 'L' : 'M') + x + ' ' + (55 + clamp(s * push * .75, -1, 1) * amp * env).toFixed(1);
      }
      l.path.setAttribute('d', d);
    });
  }

  // ---- Logo: spiky at the top of the page in Breakdown mode, plain type otherwise and once you scroll.
  const logo = $('#logo'), logoPath = $('path', logo), slot = $('.logo-slot'), home = $('.home');
  const { w: LW, c: contours } = LOGO_OUTLINE;
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const CX = LW / 2;
  const glyphs = contours.map(c => {
    const n = c.length / 2, area = c.reduce((s, _, i) => i % 2 ? s : s + c[i] * c[(i + 3) % c.length] - c[(i + 2) % c.length] * c[i + 1], 0);
    const pts = []; let next = 2;
    for (let i = 0; i < n; i++) {
      const x = c[2 * i], y = c[2 * i + 1], a = (i + n - 1) % n, b = (i + 1) % n;
      let nx = -(c[2 * b + 1] - c[2 * a + 1]), ny = c[2 * b] - c[2 * a]; const m = Math.hypot(nx, ny) || 1; nx /= m; ny /= m;
      let out = -26;
      if (i === next) { out = 90 + 330 * rnd() ** 2; next += 6 + Math.floor(rnd() * 7); }
      const side = (x - CX) / CX, wing = 1.25 + 1.3 * Math.abs(side) ** 2.2;   // taller toward both ends
      const thorn = out;
      pts.push([x, y,
        x + nx * thorn + side * 150 * Math.abs(side) + ny * thorn * .35,
        (y + 340) * wing - 340 + ny * thorn * 1.5]);
    }
    return { pts, area };
  });
  // Mirrored roots and branches, each a tapering crooked spike.
  const branches = [];
  const COUNT = 40;
  for (let i = 0; i < COUNT; i++) {
    const u = (i + .5) / COUNT, up = i % 2 ? 1 : -1;
    const len = (up < 0 ? 620 : 900) * (.3 + rnd() * .7) * (.35 + .9 * (1 - u) ** 5 + .9 * u ** 4);
    const wing = 1.25 + 1.3 * u ** 2.2, x0 = u * CX * 1.03, y0 = up > 0 ? 340 * wing - 340 : -340 * wing - 340;
    const lean = (u * 1.2 + rnd() * .5 - .25) * len * .6, w = 34 + rnd() * 40;
    const spine = [0, .3, .55, .8, 1].map((t, j) => [x0 + lean * t + (j && j < 4 ? (rnd() - .5) * 130 : 0), y0 + up * ((len + 420) * t - 420), w * (1 - t) ** .8]);
    branches.push(spine);
    const from = spine[2], out = rnd() > .4 ? 1 : -1; // a fork off the main root
    branches.push([[...from.slice(0, 2), w * .5], [from[0] + out * len * .16, from[1] + up * len * .06, w * .35], [from[0] + out * len * .34, from[1] + up * len * .26, 0]]);
  }
  for (const [y, w] of [[-340, 46]]) // slashes across the whole word
    branches.push([[0, y, w], [CX * .4, y + 60, w * 1.3], [CX * .85, y - 40, w], [CX * 1.08, y - 160, w * .7], [CX * 1.22, y - 420, 0]]);

  // The header borrows the hero's colors while it sits on the photos.
  function overHero() {
    root.classList.toggle('over-hero', gain >= .05 && $('.hero').getBoundingClientRect().bottom > 64);
    root.classList.toggle('scrolled', scrollY > 24);
    // The nav has no background, so it switches to light type while the dark shirts pass under it.
    const cloth = $('.cloth').getBoundingClientRect();
    root.classList.toggle('over-shirts', gain >= .05 && cloth.top < 0 && cloth.bottom > 40);
  }
  addEventListener('scroll', overHero, { passive: true });

  let logoKey = '', plain = false, swapAt = 0;
  function drawLogo() {
    const a = slot.getBoundingClientRect(), b = home.getBoundingClientRect();
    const burst = clamp(gain / ON, 0, 1); // plain type until Breakdown mode comes on, then the spikes grow out
    const p = clamp(scrollY / Math.max(260, a.top + scrollY + a.height * .4), 0, 1), e = p * p * (3 - 2 * p), t = 1 - e, spiky = plain ? 0 : t * burst;
    const key = `${p.toFixed(3)}|${innerWidth}|${plain}|${burst.toFixed(3)}`; if (key === logoKey) return; logoKey = key;
    const f = v => Math.round(v);
    let d = '';
    for (const g of glyphs) d += 'M' + g.pts.map(q => f(lerp(q[0], q[2], spiky)) + ' ' + f(lerp(q[1], q[3], spiky))).join('L') + 'Z';
    if (spiky > .01) for (const s of branches) for (const m of [1, -1]) {
      const L = s.map(q => { const [ox, oy] = s[0]; return [CX + m * (ox + (q[0] - ox) * spiky), oy + (q[1] - oy) * spiky, q[2] * spiky]; });
      const side = z => L.map(q => f(q[0] + z * q[2]) + ' ' + f(q[1] + z * q[2] * .25));
      const pts = m > 0 ? side(-1).concat(side(1).reverse()) : side(1).concat(side(-1).reverse());
      d += 'M' + pts.join('L') + 'Z';
    }
    logoPath.setAttribute('d', d);
    // Slot holds the spread-out version; header holds the plain word.
    const wide = LW * 1.2, sw = lerp(b.width / LW, a.width / wide, t);
    const top0 = 64 + 24 + (a.top + scrollY - 88), cx = lerp(b.left + b.width / 2, a.left + a.width / 2, t), cy = lerp(b.top + b.height / 2, top0 + a.height / 2 - scrollY * .4, t);
    logoPath.setAttribute('transform', `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${sw.toFixed(5)}) translate(${-CX} 340)`);
  }
  // On some flashes the logo cuts to the plain name and back. Only at the top of the page, so it never fights the scroll morph.
  Stage.onFlash = now => {
    if (now < swapAt || scrollY > 4) return;
    const a = slot.getBoundingClientRect(), h = $('.hero').getBoundingClientRect();
    if (!Stage.spend({ x0: a.left / h.width, x1: a.right / h.width, y0: (a.top - h.top) / h.height, y1: (a.bottom - h.top) / h.height })) return;
    plain = !plain; drawLogo();
    // Roughly half and half, leaning metal. Raise the first pair of numbers to show the name longer, the second for the logo.
    const r = Math.random();
    swapAt = now + (plain ? (r < .4 ? 120 + 160 * r : 300 + 700 * r) : (r < .3 ? 150 + 400 * r : 400 + 1300 * r));
  };
  logo.setAttribute('width', 1); logo.setAttribute('height', 1);
  addEventListener('scroll', drawLogo, { passive: true });
  addEventListener('resize', () => { logoKey = ''; drawLogo(); strings(0); });

  // ---- Pedals. Stomping one moves its details into the popup, and closing puts them back.
  const popup = $('.popup'), slotIn = $('.popup-body');
  let live = null;
  // Fetch the metal ahead of time, so the pedals do not vanish for a moment when Breakdown mode comes on.
  addEventListener('load', () => ['steel', 'black', 'gun', 'pewter', 'wide-light', 'wide-dark'].forEach(n => { new Image().src = `img/plate-${n}.webp?v=3`; }));
  function stomp(p) {
    if (live) return;
    live = p; p.classList.add('on');
    popup.style.setProperty('--c', p.style.getPropertyValue('--c'));
    popup.classList.toggle('dark', p.matches(':nth-child(2), :nth-child(3), :nth-child(5)'));   // the black and gunmetal pedals
    $('#popup-name').textContent = $('h4', p).textContent;
    slotIn.append($('.detail', p));
    popup.showModal(); slotIn.scrollTop = 0;
  }
  popup.addEventListener('close', () => {
    live.append($('.detail', slotIn)); live.classList.remove('on'); live = null; wake();
  });
  // A click on the backdrop lands on the dialog itself; its contents cover the rest.
  popup.addEventListener('click', e => { if (e.target === popup || e.target.closest('.close')) popup.close(); });
  $$('.pedal').forEach(p => $('.box', p).addEventListener('click', () => stomp(p)));
  // Projects on the shirt open the same popup. The ones without a pedal link to their own site.
  $$('.print a[href^="#"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); stomp($(a.hash)); }));

  // ---- One loop, and it stops when nothing on screen needs it
  let running = false, jitter = 0, last = 0;
  function wake() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
  function frame(ms) {
    if (Math.abs(target - gain) > .004) gain += (target - gain) * (1 - Math.exp(-Math.max(0, ms - last) / 95)); else gain = target;
    last = ms;
    if (gain !== painted) paint();
    if (!still.matches && !live) {
      strings(ms / 1000);
      if (gain > 3.5 && ms - jitter > lerp(260, 70, gain / 10)) { jitter = ms; noise.forEach(n => n.setAttribute('seed', Math.floor(Math.random() * 90))); }
    }
    // The strings and shaking type hold still behind the popup so it opens smoothly.
    if (gain !== target || (gain > 0 && !still.matches && !live)) requestAnimationFrame(frame);
    else running = false;
  }

  Pit.init($('.crowd'), $$('[data-say]'), still);
  // The site opens plain. A link ending in ?breakdown=on opens it with Breakdown mode on.
  paint(); setMode(new URLSearchParams(location.search).get('breakdown') === 'on');
  drawLogo(); document.fonts.ready.then(() => { logoKey = ''; drawLogo(); });
})();
