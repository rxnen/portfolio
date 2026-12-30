// Mosh pit. Forces follow Silverberg, Bierbaum, Sethna & Cohen (2013), arXiv:1302.1886:
// soft-body repulsion + self-propulsion + flocking + noise, with active moshers inside a passive crowd.
// Departures from the paper: walls instead of a periodic box, and a weak pull to the middle so the pit stays on screen.
window.Pit = (() => {
  const EPS = 25, MU = .35, V0 = 1, ACTIVE = .4, DT = .08;
  let cv, cx, W = 0, H = 0, N = 0, r0 = 10, dot = 4, gain = 0, col = { ink: '#000', hot: '#000' };
  let x, y, vx, vy, act, tx, ty, form = 0, word = null, size = 4, visible = false, running = false, still;
  const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());

  function seat() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    N = W < 700 ? 520 : 900;
    r0 = Math.sqrt(W * H / (N * 3.5)); dot = r0 * .42; size = dot;
    [x, y, vx, vy, tx, ty] = Array.from({ length: 6 }, () => new Float32Array(N)); act = new Uint8Array(N);
    const cols = Math.ceil(Math.sqrt(N * W / H)), rows = Math.ceil(N / cols), order = [];
    for (let i = 0; i < N; i++) {
      const r = Math.floor(i / cols);
      x[i] = (i % cols + (r % 2 ? .75 : .25) + .0) * W / (cols + .0) * .985 + W * .004; y[i] = (r + .5) * H / rows;
      order.push(i);
    }
    order.sort((a, b) => Math.hypot(x[a] - W / 2, y[a] - H / 2) - Math.hypot(x[b] - W / 2, y[b] - H / 2));
    order.slice(0, N * ACTIVE).forEach(i => act[i] = 1);
    if (word) aim(word);
    draw();
  }

  // Sample a word into exactly N points.
  function aim(text) {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    c.width = W; c.height = H;
    const words = text.toUpperCase().split(' '), font = s => `900 ${s}px Anybody, "Arial Black", sans-serif`;
    let best = { s: 0 };
    for (let n = 1; n <= words.length; n++) {
      const per = text.length / n, L = ['']; // greedy wrap into about n lines
      for (const w of words) { const cur = L[L.length - 1]; if (cur && cur.length + w.length / 2 > per && L.length < n) L.push(w); else L[L.length - 1] = cur ? cur + ' ' + w : w; }
      g.font = font(100);
      const s = Math.min(W * .9 / Math.max(...L.map(l => g.measureText(l).width)) * 100, H * .84 / L.length);
      if (s > best.s) best = { s, L };
    }
    g.font = font(best.s); g.textAlign = 'center'; g.textBaseline = 'middle';
    best.L.forEach((l, i) => g.fillText(l, W / 2, H / 2 + (i - (best.L.length - 1) / 2) * best.s * .98 + best.s * .03));
    const px = g.getImageData(0, 0, W, H).data, sample = d => {
      const p = []; let r = 0;
      for (let b = d / 2; b < H; b += d * .866, r++) for (let a = r % 2 ? d / 2 : 0; a < W; a += d) if (px[((b | 0) * W + (a | 0)) * 4 + 3] > 128) p.push([a, b]);
      return p;
    };
    let lo = 2, hi = 60; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; sample(m).length >= N ? lo = m : hi = m; }
    const p = sample(hi).slice(0, N);
    if (!p.length) return;
    while (p.length < N) p.push(p[Math.random() * p.length | 0]);
    form = hi * .48;
    // Match dots to points strip by strip so nobody has to cross the whole room.
    const strips = Math.round(Math.sqrt(N)), byX = [...Array(N).keys()].sort((a, b) => x[a] - x[b]); p.sort((a, b) => a[0] - b[0]);
    for (let s = 0; s < N; s += strips) {
      const who = byX.slice(s, s + strips).sort((a, b) => y[a] - y[b]), where = p.slice(s, s + strips).sort((a, b) => a[1] - b[1]);
      who.forEach((i, k) => { tx[i] = where[k][0]; ty[i] = where[k][1]; });
    }
  }

  function step() {
    const alpha = gain < 7 ? .05 * gain / 7 : .05 + .95 * Math.min(1, (gain - 7) / 1.5);       // follow your neighbors
    const sigma = gain < 7 ? .15 + 1.25 * gain / 7 : 1.4 - 1.15 * Math.min(1, (gain - 7) / 1.5); // random shoves
    const c = 4 * r0, gw = Math.ceil(W / c), gh = Math.ceil(H / c), head = new Int32Array(gw * gh).fill(-1), next = new Int32Array(N);
    const cell = (v, n) => Math.min(n - 1, Math.max(0, v / c | 0));
    for (let i = 0; i < N; i++) { const k = cell(y[i], gh) * gw + cell(x[i], gw); next[i] = head[k]; head[k] = i; }
    const ax = new Float32Array(N), ay = new Float32Array(N), root = Math.sqrt(DT);
    for (let i = 0; i < N; i++) {
      const gx = cell(x[i], gw), gy = cell(y[i], gh); let fx = 0, fy = 0, sx = 0, sy = 0;
      for (let b = Math.max(0, gy - 1); b <= Math.min(gh - 1, gy + 1); b++) for (let a = Math.max(0, gx - 1); a <= Math.min(gw - 1, gx + 1); a++)
        for (let j = head[b * gw + a]; j >= 0; j = next[j]) {
          if (j === i) continue;
          const dx = (x[i] - x[j]) / r0, dy = (y[i] - y[j]) / r0, d = Math.hypot(dx, dy) || .01;
          if (d < 2) { const f = EPS * (1 - d / 2) ** 2.5 / d; fx += dx * f; fy += dy * f; }
          if (d < 4 && act[i] && act[j]) { sx += vx[j]; sy += vy[j]; }
        }
      const v = Math.hypot(vx[i], vy[i]) || .001, push = MU * ((act[i] ? V0 : 0) - v) / v;
      fx += push * vx[i]; fy += push * vy[i];
      if (act[i]) {
        const s = Math.hypot(sx, sy); if (s > .01) { fx += alpha * sx / s; fy += alpha * sy / s; }
        const ox = (W / 2 - x[i]) / r0, oy = (H / 2 - y[i]) / r0, o = Math.hypot(ox, oy) || 1, pull = .012 * o * (1 + 3 * alpha);
        fx += pull * ox / o; fy += pull * oy / o;
        // The study saw 95% of circle pits run counter-clockwise, so nudge that way.
        if (alpha > .3) { fx -= .12 * oy / o * alpha; fy += .12 * ox / o * alpha; }
        fx += gauss() * sigma / root * .6; fy += gauss() * sigma / root * .6;
      }
      ax[i] = fx; ay[i] = fy;
    }
    const pace = .35 + .65 * gain / 10;
    for (let i = 0; i < N; i++) {
      vx[i] += ax[i] * DT; vy[i] += ay[i] * DT;
      const v = Math.hypot(vx[i], vy[i]); if (v > 5) { vx[i] *= 5 / v; vy[i] *= 5 / v; }
      x[i] += vx[i] * DT * r0 * pace; y[i] += vy[i] * DT * r0 * pace;
      if (x[i] < dot) { x[i] = dot; vx[i] = Math.abs(vx[i]); } else if (x[i] > W - dot) { x[i] = W - dot; vx[i] = -Math.abs(vx[i]); }
      if (y[i] < dot) { y[i] = dot; vy[i] = Math.abs(vy[i]); } else if (y[i] > H - dot) { y[i] = H - dot; vy[i] = -Math.abs(vy[i]); }
    }
  }

  function gather() {
    const shake = gain > 3 ? gain * .05 : 0;
    let moved = 0;
    for (let i = 0; i < N; i++) {
      const dx = tx[i] - x[i], dy = ty[i] - y[i];
      x[i] += dx * .13 + (Math.random() - .5) * shake; y[i] += dy * .13 + (Math.random() - .5) * shake;
      vx[i] = gauss() * .8; vy[i] = gauss() * .8; moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
    }
    return moved > .3 || shake;
  }

  function draw() {
    cx.clearRect(0, 0, W, H);
    for (const a of [0, 1]) {
      cx.fillStyle = a && gain > .05 && !word ? col.hot : col.ink; cx.beginPath();
      for (let i = 0; i < N; i++) if (act[i] === a) { cx.moveTo(x[i] + size, y[i]); cx.arc(x[i], y[i], size, 0, 6.2832); }
      cx.fill();
    }
  }

  function frame() {
    if (!visible) return running = false;
    let busy = true;
    const want = word ? form : dot; size += (want - size) * .15;
    if (word) busy = gather(); else if (gain > .05 || loose > 0) { step(); step(); if (gain <= .05) loose--; } else busy = Math.abs(want - size) > .05;
    draw();
    if (busy) requestAnimationFrame(frame); else running = false;
  }
  let loose = 0;
  function wake() {
    if (!cv || !N) return;
    if (still.matches) { aim(word || 'Say hi'); x.set(tx); y.set(ty); size = form; const w = word; word = w || ' '; draw(); word = w; return; }
    if (visible && !running) { running = true; requestAnimationFrame(frame); }
  }
  function spell(w) {
    if (w === word) return;
    if (!w) loose = 180; // at gain 0 the crowd wanders off, then stands still
    word = w; if (w) aim(w); wake();
  }

  // The crowd stands under the contact links and spells whichever one you point at.
  function init(canvas, links, reduce) {
    cv = canvas; cx = cv.getContext('2d'); still = reduce;
    const HI = 'Say hi';
    let timer;
    const say = w => { clearTimeout(timer); spell(w); };
    const hush = ms => { clearTimeout(timer); timer = setTimeout(() => spell(null), ms); }; // the wait keeps the word up between links
    const mouse = f => e => { if (e.pointerType === 'mouse') f(); };
    links.forEach(a => {
      a.addEventListener('pointerenter', mouse(() => say(a.dataset.say)));
      a.addEventListener('pointerleave', mouse(() => hush(250)));
      a.addEventListener('focus', () => say(a.dataset.say));
      a.addEventListener('blur', () => hush(250));
    });
    cv.addEventListener('pointerenter', mouse(() => say(HI)));
    cv.addEventListener('pointerleave', mouse(() => hush(250)));
    cv.addEventListener('click', () => { say(HI); if (touch.matches) hush(4000); });
    // Touch screens have no hover, so the crowd says hi when it scrolls into view.
    const touch = matchMedia('(hover: none)');
    new IntersectionObserver(([e]) => { if (e.isIntersecting && touch.matches && !still.matches) { say(HI); hush(4000); } }, { threshold: .6 }).observe(cv);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }).observe(cv);
    let w0 = 0; new ResizeObserver(() => { if (cv.clientWidth !== w0) { w0 = cv.clientWidth; seat(); wake(); } }).observe(cv);
    document.fonts.load('900 40px Anybody').then(() => { if (N && word) aim(word); wake(); });
  }
  return { init, spell, setGain(g, c) { gain = g; col = c; if (cv && N) { if (visible && !running) draw(); wake(); } },
    stats: () => { let L = 0, n = 0, s = 0; for (let i = 0; i < N; i++) if (act[i]) { const a = x[i] - W / 2, b = y[i] - H / 2, d = Math.hypot(a, b) || 1; L += (a * vy[i] - b * vx[i]) / d; s += Math.hypot(vx[i], vy[i]); n++; } return { N, spin: L / n, speed: s / n }; } };
})();
