// Hero lights: concert photos cut at random behind red, orange, white, grey and black light. Off at gain 0.
//
// Speed is limited by what the eye sees, not by the clock. Every frame is first drawn at thumbnail size and checked
// against the WCAG flash limits (light/dark swings and saturated red). Any patch of the screen may swing hard at most
// three times a second; everything below that threshold can cut as fast as it likes. Keep the limiter if you retune this.
window.Stage = (() => {
  const ORDER = [8, 12, 5, 9, 4, 10, 3, 2, 11, 7, 1, 6], WARM = [8, 5, 4, 2, 9, 10, 12];   // WARM photos are already red and orange, so they only get a light tint that hides stray blues
  const GELS = { grey: ['#808080', 1], red: ['#ff1408', 1], orange: ['#ff6a00', 1], ember: ['#ff7a1a', .65] };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const box = document.querySelector('.stage'), lens = box.querySelector('.lens'), white = box.querySelector('.strobe');
  const rand = (a, b) => a + Math.random() * (b - a), any = a => a[Math.random() * a.length | 0];
  let shots = [], cur = null, gain = 0, seen = true, timer = 0, run = null;

  function load() {
    const tall = matchMedia('(max-width: 860px)').matches;
    ORDER.forEach((n, i) => setTimeout(async () => {
      const img = new Image(); img.alt = ''; img.src = `img/live/${n}${tall ? '-tall' : ''}.webp?v=2`;
      try { await img.decode(); } catch { return; }
      box.insertBefore(img, lens); shots.push({ n, img });
      if (shots.length === 1) wake();
    }, i * 120));
  }

  // ---- Limiter
  const GW = 48, GH = 27, CELLS = GW * GH, MAX = 6, WINDOW = 1050, AREA = .02, SHADE = .19;
  const cv = document.createElement('canvas'); cv.width = GW; cv.height = GH;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const LIN = Float32Array.from({ length: 256 }, (_, i) => (i /= 255) <= .04045 ? i / 12.92 : ((i + .055) / 1.055) ** 2.4);
  // One tracker for brightness, one for red. Each cell remembers its last peak, which way it moved, and its last MAX swings.
  const track = () => ({ peak: new Float32Array(CELLS), dir: new Int8Array(CELLS), sat: new Uint8Array(CELLS), log: new Float64Array(CELLS * MAX).fill(-1e9), at: new Uint8Array(CELLS) });
  const light = track(), red = track();
  const lum = new Float32Array(CELLS), hot = new Float32Array(CELLS), sat = new Uint8Array(CELLS);
  function preview(f) {
    const fill = (c, a, op = 'source-over') => { cx.globalCompositeOperation = op; cx.globalAlpha = a; cx.fillStyle = c; cx.fillRect(0, 0, GW, GH); };
    fill('#0b0b0c', 1);
    if (f.shot) { cx.globalAlpha = f.lit; cx.drawImage(f.shot.img, 0, 0, GW, GH); }
    fill(GELS[f.gel][0], GELS[f.gel][1], 'color'); fill('#fff', f.white); fill('#0b0b0c', SHADE);
    const d = cx.getImageData(0, 0, GW, GH).data;
    for (let i = 0; i < CELLS; i++) {
      const r = LIN[d[4 * i]], g = LIN[d[4 * i + 1]], b = LIN[d[4 * i + 2]];
      lum[i] = .2126 * r + .7152 * g + .0722 * b; hot[i] = Math.max(0, r - g - b) * 320; sat[i] = r / (r + g + b + 1e-6) >= .8 ? 1 : 0;
    }
  }
  const swings = (t, v, i, need, isRed) => {
    const d = v[i] - t.peak[i], dark = Math.min(v[i], t.peak[i]);
    return Math.abs(d) >= need && Math.sign(d) !== t.dir[i] && (isRed ? sat[i] || t.sat[i] : dark < .8);
  };
  function allowed(now) {
    let over = 0;
    for (let i = 0; i < CELLS; i++)
      if ((swings(light, lum, i, .1) && now - light.log[i * MAX + light.at[i]] < WINDOW) || (swings(red, hot, i, 20, true) && now - red.log[i * MAX + red.at[i]] < WINDOW)) over++;
    return over <= CELLS * AREA;
  }
  function record(now) {
    for (const [t, v, need, isRed] of [[light, lum, .1, false], [red, hot, 20, true]]) for (let i = 0; i < CELLS; i++) {
      const d = v[i] - t.peak[i];
      if (swings(t, v, i, need, isRed)) { t.dir[i] = Math.sign(d); t.log[i * MAX + t.at[i]] = now; t.at[i] = (t.at[i] + 1) % MAX; t.peak[i] = v[i]; t.sat[i] = sat[i]; }
      else if (Math.sign(d) === t.dir[i]) { t.peak[i] = v[i]; t.sat[i] = sat[i]; }
    }
  }

  // The logo swaps shape on top of the photos, so its swings count against the same budget. False means no room right now.
  function spend(box, now = performance.now()) {
    const cells = [];
    for (let y = Math.floor(box.y0 * GH); y < box.y1 * GH; y++) for (let x = Math.floor(box.x0 * GW); x < box.x1 * GW; x++) if (x >= 0 && y >= 0 && x < GW && y < GH) cells.push(y * GW + x);
    if (cells.filter(i => now - light.log[i * MAX + light.at[i]] < WINDOW).length > CELLS * AREA) return false;
    for (const i of cells) { light.log[i * MAX + light.at[i]] = now; light.at[i] = (light.at[i] + 1) % MAX; }
    return true;
  }

  // ---- The show: one photo, one lens, one flash. The next flash is always a different photo.
  // Speed comes in short random runs so there is never a steady beat.
  function newRun() {
    const k = gain / 10, slow = 2.6 - 1.6 * Math.min(1, k * 2.5), r = Math.random();
    if (r < .72) return { kind: 'burst', left: rand(4, 15) | 0, gap: () => rand(34, 95) * slow };
    if (r < .84) return { kind: 'black', left: 1, gap: () => rand(45, 150) * slow };
    return { kind: 'slam', left: 1, gap: () => rand(110, 340) * slow };
  }
  const recent = [];
  function candidate(tame) {
    if (run.kind === 'black') return { shot: null, gel: 'grey', lit: 0, white: 0 };
    const shot = any(shots.filter(s => !recent.includes(s)));
    // A photo that comes back never wears the same lens twice in a row.
    const gels = ['red', 'red', 'red', 'orange', 'orange', 'orange', 'grey', 'grey', ...(WARM.includes(shot.n) ? ['ember', 'ember'] : [])].filter(g => g !== shot.gel);
    return { shot, gel: any(gels), lit: run.kind === 'slam' ? tame : rand(.35, 1) * tame, white: tame === 1 && Math.random() < .12 ? rand(.12, .4) : 0 };
  }
  function show(f) {
    if (cur && cur.shot) cur.shot.img.style.opacity = 0;
    if (f.shot) {
      f.shot.img.style.opacity = f.lit; f.shot.gel = f.gel;
      recent.push(f.shot); if (recent.length > Math.min(3, shots.length - 1)) recent.shift();
    }
    lens.style.backgroundColor = GELS[f.gel][0]; lens.style.opacity = GELS[f.gel][1]; white.style.opacity = f.white;
    cur = f; stats.shown++; stats[f.shot ? f.gel : 'black']++;
  }
  const stats = { shown: 0, held: 0, red: 0, orange: 0, grey: 0, ember: 0, black: 0 };
  function step() {
    timer = 0;
    if (gain < .05 || !seen || document.hidden || !shots.length) return;
    if (still.matches) { if (!cur) show({ shot: shots[0], gel: 'ember', lit: .85, white: 0 }); return; }
    if (!run || run.left-- <= 0) run = newRun();
    if (shots.length < 2 && cur) { timer = setTimeout(step, 60); return; } // still loading: wait for a second photo
    const now = performance.now(); let done = false;
    for (let n = 0; n < 10 && !done; n++) {
      const f = candidate(n < 3 ? 1 : 1 - n * .07);
      preview(f);
      if (allowed(now)) { record(now); show(f); done = true; if (api.onFlash) api.onFlash(now); }
    }
    if (!done) stats.held++;
    timer = setTimeout(step, run.gap());
  }
  const wake = () => { if (!timer) step(); };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(box);
  document.addEventListener('visibilitychange', wake);
  let loaded = false;
  const api = { stats, spend, onFlash: null, setGain(g) { gain = g; if (g >= .05) { if (!loaded) { loaded = true; load(); } wake(); } } };
  return api;
})();
