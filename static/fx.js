// Shared effects: line icons, floating bubbles, confetti, sounds and small helpers.
const FX = (() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- line icons (Lucide-style, 24px, stroke) ----------
  const ICONS = {
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
    check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
    shuffle: '<path d="m18 14 4 4-4 4"/><path d="m18 2 4 4-4 4"/><path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22"/><path d="M2 6h1.972a4 4 0 0 1 3.6 2.2"/><path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    download: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
    upload: '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
    key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
    undo: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    logout: '<path d="m16 17 5-5-5-5"/><path d="M21 12H9"/><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
    list: '<path d="M3 5h.01M3 12h.01M3 19h.01M8 5h13M8 12h13M8 19h13"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    reset: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    snow: '<path d="M12 2v20"/><path d="m4.93 7 14.14 10"/><path d="m4.93 17 14.14-10"/><path d="m9.5 3.5 2.5 2 2.5-2"/><path d="m9.5 20.5 2.5-2 2.5 2"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  };
  const icon = (name, cls = "") => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`;
  // <button data-ic="copy"> gets the icon in front of its label; <span class="orb" data-ic="gift"> gets it inside the glass orb
  function hydrate(root = document) {
    root.querySelectorAll("[data-ic]").forEach((el) => {
      const svg = icon(el.dataset.ic);
      if (el.classList.contains("orb")) el.innerHTML = svg; else el.insertAdjacentHTML("afterbegin", svg);
      el.removeAttribute("data-ic");
    });
  }
  const lbl = (el, text) => { (el.querySelector(".lbl") || el).textContent = text; };

  // ---------- floating glass bubbles ----------
  function bubbles(n = 16) {
    if (reduce || document.getElementById("bubbles")) return;
    const box = document.createElement("div"); box.id = "bubbles"; box.className = "bubbles"; box.setAttribute("aria-hidden", "true");
    const tints = ["212,38,60", "31,138,82", "212,38,60", "31,138,82", "255,90,110"];
    for (let i = 0; i < n; i++) {
      const b = document.createElement("i"), size = 14 + Math.random() * (i % 5 === 0 ? 96 : 46);
      b.style.cssText = `left:${(Math.random() * 100).toFixed(1)}%;width:${size.toFixed(0)}px;height:${size.toFixed(0)}px;` +
        `--d:${(16 + Math.random() * 20).toFixed(1)}s;--delay:-${(Math.random() * 34).toFixed(1)}s;--dx:${((Math.random() - 0.5) * 140).toFixed(0)}px;--tint:${tints[i % tints.length]}`;
      box.appendChild(b);
    }
    document.body.prepend(box);
  }

  // ---------- confetti ----------
  function confetti(ms = 3800) {
    const cv = document.getElementById("confetti");
    if (!cv || reduce) return;
    const c = cv.getContext("2d"), W = (cv.width = innerWidth), H = (cv.height = innerHeight);
    const cols = ["#ff5a6e", "#d4263c", "#8e1226", "#34a866", "#1f8a52", "#0a3326", "#e9b949"];
    const burst = (x) => Array.from({ length: 120 }, () => ({
      x, y: H * 0.55, vx: (Math.random() - 0.5) * 18, vy: -Math.random() * 20 - 6,
      s: Math.random() * 9 + 5, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      c: cols[(Math.random() * cols.length) | 0], star: Math.random() < 0.25,
    }));
    const ps = [...burst(W * 0.2), ...burst(W * 0.5), ...burst(W * 0.8)];
    const t0 = performance.now();
    const f = (now) => {
      c.clearRect(0, 0, W, H);
      for (const p of ps) {
        p.vy += 0.42; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        c.save(); c.translate(p.x, p.y); c.rotate(p.r); c.fillStyle = p.c;
        if (p.star) { c.font = `${p.s * 2}px serif`; c.fillText("★", 0, 0); }
        else c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        c.restore();
      }
      if (now - t0 < ms) requestAnimationFrame(f); else c.clearRect(0, 0, W, H);
    };
    requestAnimationFrame(f);
  }

  // ---------- sound ----------
  let ctx = null;
  const audio = () => { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); return ctx; } catch { return null; } };
  function tone(freq, dur = 0.08, type = "square", vol = 0.05, when = 0) {
    const a = audio(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + when;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const tick = () => tone(1500, 0.035, "square", 0.04);
  // first notes of "Jingle Bells"
  const jingle = () => [[659,0],[659,.18],[659,.36],[659,.66],[659,.84],[659,1.02],[659,1.32],[784,1.5],[523,1.68],[587,1.86],[659,2.1]]
    .forEach(([f, w]) => tone(f, 0.22, "triangle", 0.09, w));

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = (d) => {
    if (!d) return "";
    const [y, m, dd] = d.split("-").map(Number);
    return new Date(y, m - 1, dd).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  };
  async function api(path, opts = {}) {
    // opts comes first so that our merged headers (JSON content type + the caller's, e.g. the admin token) always win
    const res = await fetch(path, { ...opts, headers: { "Content-Type": "application/json", ...(opts.headers || {}) } });
    const ct = res.headers.get("content-type") || "";
    const body = ct.includes("json") ? await res.json() : await res.text();
    if (!res.ok) {
      const d = body && body.detail;
      const msg = Array.isArray(d) ? d.map((x) => x.msg).join("; ") : d;   // validation errors arrive as a list
      throw new Error(msg || "Something went wrong. Please try again.");
    }
    return body;
  }
  function toast(msg) {
    const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
  }

  hydrate(); bubbles();
  return { reduce, icon, hydrate, lbl, confetti, tick, jingle, tone, esc, fmtDate, api, toast };
})();
