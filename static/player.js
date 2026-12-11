// Player page: sign in with name + PIN, press Reveal, watch the name form out of a full-screen 3D letter wave.
(() => {
  const $ = (id) => document.getElementById(id);
  const SESSION = "santa-session";
  let event = {}, me = null, pin = "", scene = null;

  // ---------- load the event ----------
  async function loadPublic() {
    try {
      const d = await FX.api("/api/public");
      event = d.event || {};
      $("title").textContent = event.title || "Secret Santa";
      document.title = event.title || "Secret Santa";
      const chips = [
        event.date && ["calendar", "Exchange: " + FX.fmtDate(event.date)],
        event.budget && ["wallet", "Budget: " + event.budget],
        event.venue && ["pin", event.venue],
      ].filter(Boolean);
      $("chips").innerHTML = chips.map(([ic, t], i) => `<span class="chip"><span class="orb sm ${i % 2 ? "green" : "red"}">${FX.icon(ic)}</span>${FX.esc(t)}</span>`).join("");
      const sel = $("me"), keep = sel.value;
      sel.innerHTML = '<option value="">Choose your name…</option>' + d.names.map((n) => `<option>${FX.esc(n)}</option>`).join("");
      sel.value = keep;
      $("progress").textContent = d.total ? `${d.spun} of ${d.total} participants have revealed` : "The organiser is still adding participants.";
      setMeter(d.spun, d.total);
    } catch (e) { $("err").textContent = e.message; }
  }
  function setMeter(spun, tot) {
    $("meter").style.width = (tot ? Math.round((spun / tot) * 100) : 0) + "%";
    $("meterText").textContent = tot ? `${spun} of ${tot} have found their giftee` : "";
  }

  // ---------- sign in ----------
  async function login(name, p, quiet) {
    $("err").textContent = ""; $("go").disabled = true; FX.lbl($("go"), "Checking…");
    try {
      const d = await FX.api("/api/login", { method: "POST", body: JSON.stringify({ name, pin: p }) });
      me = d.name; pin = p;
      try { sessionStorage.setItem(SESSION, JSON.stringify({ name, pin: p })); } catch {}
      showStage(d);
    } catch (e) {
      if (!quiet) $("err").textContent = e.message;
      try { sessionStorage.removeItem(SESSION); } catch {}
    } finally { $("go").disabled = false; FX.lbl($("go"), "Sign in"); }
  }
  $("loginForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!$("me").value) return ($("err").textContent = "Choose your name first.");
    login($("me").value, $("pin").value.trim());
  });
  $("logout").onclick = () => {
    try { sessionStorage.removeItem(SESSION); } catch {}
    me = null; resetScene(); $("stage").classList.add("hide"); $("loginView").classList.remove("hide"); $("pin").value = "";
    loadPublic();
  };

  function showStage(d) {
    $("loginView").classList.add("hide"); $("stage").classList.remove("hide");
    $("hi").textContent = `Welcome, ${d.name.split(" ")[0]}`;
    $("result").textContent = ""; resetScene();
    if (d.already) {
      $("hint").textContent = "You have already revealed your giftee, and it is locked in. Press Replay to watch it again.";
      FX.lbl($("spin"), "Replay");
    } else {
      $("hint").textContent = "Press Reveal to see your giftee.";
      FX.lbl($("spin"), "Reveal");
    }
  }

  // =====================================================================
  //  Full-screen 3D letter wave (canvas 2D, hand-rolled perspective).
  //  idle  : a calm ocean of letters; letters lift near the pointer; a scan line sweeps through
  //  spin  : the wave swells and shockwaves roll out from the centre
  //  form  : the name locks in letter by letter, each lock sends a ripple through the field
  //  done  : the finished name keeps rolling on the wave
  // =====================================================================
  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const rnd = () => LETTERS[(Math.random() * LETTERS.length) | 0];
  // Christmas palette on a white page: cranberry and pine, each in a light and a deep shade
  const PAL = [[212, 38, 60], [212, 38, 60], [212, 38, 60], [150, 18, 36], [31, 138, 82], [31, 138, 82], [31, 138, 82], [10, 90, 52]];
  const ALPHAS = 24;
  const STY = PAL.map(([r, g, b]) => Array.from({ length: ALPHAS }, (_, i) => `rgba(${r},${g},${b},${((i + 1) / ALPHAS).toFixed(3)})`));
  const SPIN_MS = 3800, MAX_LINE = 14, LAYERS = 7, PR = 150;     // PR = pointer radius in px
  const SHADES = Array.from({ length: LAYERS }, (_, i) => {       // extrusion: pine green (front) -> deep green (back)
    const t = (i + 1) / LAYERS;
    return `rgb(${Math.round(52 - t * 44)},${Math.round(168 - t * 112)},${Math.round(102 - t * 66)})`;
  });
  const ease = (p) => p * p * (3 - 2 * p);

  function startScene() {
    const cv = $("wave");
    scene = { cv, t: 0, last: performance.now(), mode: "idle", amp: 0.62, speed: 0.55, flick: 0.006, dim: 1,
              cells: [], cols: 0, rows: 0, name: null, lines: [], slots: [], next: 0, tMode: 0, lastLock: 0, onDone: null,
              rip: [], lastRip: 0, px: -1e4, py: -1e4, mx: -1e4, my: -1e4, q: 1, ema: 16 };
    new ResizeObserver(buildCells).observe(cv);
    addEventListener("pointermove", (e) => { scene.px = e.clientX; scene.py = e.clientY; }, { passive: true });
    document.addEventListener("pointerleave", () => { scene.px = scene.py = -1e4; });
    buildCells();
    requestAnimationFrame(frame);
  }
  function resetScene() {
    Object.assign(scene, { mode: "idle", name: null, lines: [], slots: [], next: 0, onDone: null, rip: [] });
    scene.cv.setAttribute("aria-label", "Animated wave of letters that settles into your giftee's name");
  }
  function buildCells() {
    const s = scene, W = s.cv.clientWidth || 800, H = s.cv.clientHeight || 600;
    const cols = Math.max(22, Math.min(96, Math.round(W / 20))), rows = Math.max(18, Math.min(38, Math.round(H / 28))), cells = [];
    for (let j = rows - 1; j >= 0; j--)               // far rows first, so near letters paint on top
      for (let i = 0; i < cols; i++)
        cells.push({ i, u: i / (cols - 1) - 0.5, v: j / (rows - 1), ch: rnd(), p: (Math.random() * PAL.length) | 0 });
    s.cells = cells; s.cols = cols; s.rows = rows;
  }
  function ripple(strength) { scene.rip.push({ t0: performance.now(), s: strength }); if (scene.rip.length > 8) scene.rip.shift(); }

  // Split the name over lines (<= MAX_LINE chars) and make one slot per letter.
  function buildSlots(name) {
    const lines = []; let cur = "";
    for (const w of name.toUpperCase().split(/\s+/).filter(Boolean)) {
      if (cur && (cur + " " + w).length > MAX_LINE) { lines.push(cur); cur = w; } else cur = cur ? cur + " " + w : w;
    }
    if (cur) lines.push(cur);
    const slots = [];
    lines.forEach((ln, li) => [...ln].forEach((ch, col) => {
      if (ch !== " ") slots.push({ real: ch, ch: rnd(), line: li, col, at: 0, locked: false, lockedAt: 0, fl: 0 });
    }));
    return { lines: lines.map((l) => ({ text: l })), slots };
  }
  function enterForm(now) {
    const s = scene, b = buildSlots(s.name);
    s.lines = b.lines; s.slots = b.slots; s.next = 0; s.mode = "form"; s.tMode = now;
    const step = Math.max(380, Math.min(700, 7000 / Math.max(1, s.slots.length)));
    s.slots.forEach((sl, i) => (sl.at = 500 + i * step));
    ripple(1.1);
  }
  function lockNext(now) {
    const s = scene, sl = s.slots[s.next];
    sl.locked = true; sl.lockedAt = now; s.lastLock = now; s.next++;
    FX.tone(520 + s.next * 26, 0.14, "triangle", 0.06);
    ripple(0.55);
  }

  // Called from the Reveal button once the server has chosen the giftee.
  function play(name, onDone) {
    const s = scene, now = performance.now();
    s.name = name; s.onDone = onDone;
    if (FX.reduce) {                                   // no motion: show the name straight away
      enterForm(now); s.slots.forEach((sl) => { sl.locked = true; sl.lockedAt = -1e9; }); s.next = s.slots.length;
      finish(); return;
    }
    if (s.mode !== "spin") { s.mode = "spin"; s.tMode = now; }
  }
  function finish() {
    const s = scene; s.mode = "done"; ripple(1.6);
    s.cv.setAttribute("aria-label", "Your giftee: " + s.name);
    const cb = s.onDone; s.onDone = null; if (cb) cb();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const s = scene;
    const dt = Math.min(0.05, (now - s.last) / 1000); s.last = now;
    s.ema += ((dt * 1000) - s.ema) * 0.05;
    if (s.ema > 27 && s.q < 3 && now > 4000) { s.q++; s.ema = 16; }     // slow machine: thin the field out

    let amp = 0.62, speed = 0.55, flick = 0.006;
    if (s.mode === "spin") {
      const p = ease(Math.min(1, (now - s.tMode) / SPIN_MS));
      amp = 0.62 + 0.7 * p; speed = 0.55 + 3.2 * p; flick = 0.01 + 0.4 * p;
      if (now - s.lastRip > 420) { s.lastRip = now; ripple(0.35 + 0.9 * p); }
      if (now - s.tMode >= SPIN_MS && s.name) enterForm(now);
    } else if (s.mode === "form") {
      amp = 0.55; speed = 1.3; flick = 0.05;
      while (s.next < s.slots.length && now - s.tMode >= s.slots[s.next].at) lockNext(now);
      if (s.next >= s.slots.length && now - s.lastLock > 1300) finish();
    } else if (s.mode === "done") { amp = 0.5; speed = 0.9; flick = 0.015; }
    if (FX.reduce) { speed = 0; flick = 0; }

    const k = 1 - Math.exp(-dt * 4);
    s.amp += (amp - s.amp) * k; s.speed += (speed - s.speed) * k; s.flick += (flick - s.flick) * k;
    s.dim += ((s.slots.length ? 0.45 : 1) - s.dim) * k;
    s.t += dt * s.speed;
    if (s.px > -1e3) { if (s.mx < -1e3) { s.mx = s.px; s.my = s.py; } s.mx += (s.px - s.mx) * Math.min(1, dt * 12); s.my += (s.py - s.my) * Math.min(1, dt * 12); }
    else { s.mx = s.my = -1e4; }
    s.rip = s.rip.filter((r) => now - r.t0 < 3200);
    draw(now);
  }

  function draw(now) {
    const s = scene, cv = s.cv, dpr = Math.min(devicePixelRatio || 1, 1.5), W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    c.textAlign = "center"; c.textBaseline = "middle";

    // ---- the field: a tilted grid of letters pushed around by travelling waves, ripples and the pointer
    const tilt = 1.0 + 0.05 * Math.sin(s.t * 0.21), ct = Math.cos(tilt), st = Math.sin(tilt);
    const F = W * 0.85, D = W * 0.5, spanX = W * 2.4, yNear = -0.55 * H, yFar = 1.5 * H, horizon = H * 0.62;
    const pitch = spanX / (s.cols - 1), A = W * 0.075 * s.amp;
    const pan = Math.sin(s.t * 0.17) * W * 0.05;                    // slow camera drift
    const scan = ((now * 0.00009) % 1.25 - 0.1) * H;                 // a bright scan line sweeping down the field
    const rips = s.rip.map((r) => { const a = (now - r.t0) / 1000; return { R: a * W * 0.75, w: W * 0.11, a: r.s * W * 0.05 * Math.exp(-a * 1.1) }; });
    const wy0 = H * 0.38;                                             // world depth that sits behind the name
    let lastFs = 0;
    for (const cell of s.cells) {
      if (Math.random() < s.flick) cell.ch = rnd();
      if (cell.i % s.q) continue;
      const wx = cell.u * spanX, wy = yNear + cell.v * (yFar - yNear), nx = wx / W, ny = wy / W;
      let wz = A * (Math.sin(nx * 11 + s.t) + 0.7 * Math.sin(ny * 17 - s.t * 0.8) + 0.5 * Math.sin((nx + ny) * 7 + s.t * 1.3));
      for (const r of rips) { const e = (Math.hypot(wx, (wy - wy0) * 1.25) - r.R) / r.w; wz += r.a * Math.exp(-e * e) * Math.cos(e * 2.4); }
      const v = wy * st + wz * ct, d = wy * ct - wz * st;            // height on screen and distance from the camera
      const k = F / (F + d + D);
      const sx = W / 2 + (wx + pan) * k;
      let sy = horizon - v * k;
      if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) continue;
      let lift = 0;                                                   // letters swell and rise around the pointer
      const dx = sx - s.mx, dy = sy - s.my, d2 = dx * dx + dy * dy;
      if (d2 < PR * PR) { const f = 1 - Math.sqrt(d2) / PR; lift = f * f; sy -= lift * 22; }
      const sc = Math.exp(-(((sy - scan) / (H * 0.05)) ** 2));       // 0..1 brightness from the scan line
      const fs = Math.max(7, Math.min(32, Math.round(pitch * k * 0.62 * (1 + 0.5 * lift))));
      if (fs !== lastFs) { c.font = `600 ${fs}px "Consolas","SF Mono",Menlo,monospace`; lastFs = fs; }
      const crest = A > 0.5 ? Math.max(0, Math.min(1, wz / (4.4 * A) + 0.5)) : 0.5;   // 0 = trough, 1 = crest
      const a = Math.min(1, (0.17 + 0.7 * crest + 0.4 * sc + 0.5 * lift) * Math.min(1, k * 1.5) * s.dim);
      c.fillStyle = STY[cell.p][Math.max(0, Math.min(ALPHAS - 1, (a * ALPHAS) | 0))];
      c.fillText(cell.ch, sx, sy);
    }
    if (s.slots.length) drawName(c, W, H, now);
  }

  // ---- the name: big extruded letters riding the wave, in front of the dimmed field
  function drawName(c, W, H, now) {
    const s = scene, face = (px) => `800 ${px}px "Open Sans", Inter, system-ui, sans-serif`;
    c.font = face(100);                                  // measure each letter once at 100px, then scale so the widest line fits
    const gap = 6, adv = s.lines.map((l) => [...l.text].map((ch) => (ch === " " ? 34 : c.measureText(ch).width + gap)));
    const total = adv.map((a) => a.reduce((x, y) => x + y, 0));
    const fs = Math.max(18, Math.min((W * 0.86 * 100) / Math.max(1, ...total), H * 0.19, 180)), z = fs / 100;
    const lh = fs * 1.15, y0 = H * 0.5 - ((s.lines.length - 1) * lh) / 2;
    const step = Math.max(1, fs / 24), swing = fs * (0.1 + 0.1 * s.amp);
    c.font = face(fs);

    for (const sl of s.slots) {
      const a = adv[sl.line];
      const x = W / 2 + (-total[sl.line] / 2 + a.slice(0, sl.col).reduce((p, q) => p + q, 0) + a[sl.col] / 2) * z;
      const ph = s.t * 2.6 - sl.col * 0.55 - sl.line * 0.9;
      const y = y0 + sl.line * lh + Math.sin(ph) * swing;
      const age = now - sl.lockedAt, pop = sl.locked ? Math.max(0, 1 - age / 320) * 0.8 : 0;
      const sc = 1 + 0.08 * Math.cos(ph) + pop, squash = Math.cos(0.5 * Math.sin(ph + 1.2));
      c.save(); c.translate(x, y); c.rotate(Math.sin(ph) * 0.08); c.scale(sc * squash, sc);
      if (!sl.locked) {                                      // still shuffling
        if (now - sl.fl > 70) { sl.ch = rnd(); sl.fl = now; }
        c.fillStyle = "rgba(43,16,23,.22)"; c.fillText(sl.ch, 0, 0);
      } else {
        c.lineJoin = "round";
        for (let i = LAYERS; i >= 1; i--) {                  // extrusion, with a soft drop shadow under the deepest layer
          if (i === LAYERS) { c.shadowColor = "rgba(43,16,23,.38)"; c.shadowBlur = 26; c.shadowOffsetY = 12; }
          c.fillStyle = SHADES[i - 1]; c.fillText(sl.real, i * step * 0.5, i * step);
          if (i === LAYERS) { c.shadowBlur = 0; c.shadowOffsetY = 0; }
        }
        c.lineWidth = fs * 0.05; c.strokeStyle = "#ffffff"; c.strokeText(sl.real, 0, 0);          // white outline lifts the face off the green edge
        c.shadowColor = "rgba(212,38,60,.45)"; c.shadowBlur = age < 400 ? 30 : 12;
        c.fillStyle = age < 180 ? "#ff7d8f" : "#d4263c"; c.fillText(sl.real, 0, 0);
        c.shadowBlur = 0;
      }
      c.restore();
    }
  }

  // ---------- spin ----------
  $("spin").onclick = async () => {
    const btn = $("spin"); btn.disabled = true; $("err").textContent = ""; $("result").textContent = "";
    FX.tick();
    if (!FX.reduce) { scene.name = null; scene.slots = []; scene.lines = []; scene.mode = "spin"; scene.tMode = performance.now(); }  // start the wave while the server answers
    let d;
    try { d = await FX.api("/api/spin", { method: "POST", body: JSON.stringify({ name: me, pin }) }); }
    catch (e) { btn.disabled = false; scene.mode = "idle"; FX.toast(e.message); return; }
    play(d.to, () => {
      btn.disabled = false; FX.lbl(btn, "Replay");
      $("hint").textContent = "Your giftee is locked in. Keep it secret until exchange day.";
      $("result").textContent = [`You are the Secret Santa for ${d.to}${d.toDept ? " (" + d.toDept + ")" : ""}`,
        event.budget && "Budget: " + event.budget, event.date && "Exchange: " + FX.fmtDate(event.date)].filter(Boolean).join("  ·  ");
      FX.jingle(); FX.confetti(); loadPublic();
    });
  };

  // ---------- start ----------
  startScene();
  loadPublic().then(() => {
    try { const s = JSON.parse(sessionStorage.getItem(SESSION)); if (s) { $("me").value = s.name; login(s.name, s.pin, true); } } catch {}
  });
  setInterval(() => { if (!document.hidden) loadPublic(); }, 20000);
})();
