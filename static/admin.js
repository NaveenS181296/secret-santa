// Organiser dashboard: players, PINs, live draw, invites, backup.
(() => {
  const $ = (id) => document.getElementById(id);
  const TOKEN = "santa-admin";
  let token = null, data = null, showGiftees = false, armed = null, editingRaw = false;

  try { token = sessionStorage.getItem(TOKEN); } catch {}

  const auth = (opts = {}) => ({ ...opts, headers: { ...(opts.headers || {}), Authorization: "Bearer " + token } });
  async function call(path, opts) {
    try { return await FX.api(path, auth(opts)); }
    catch (e) { if (/log in/i.test(e.message)) logout(); throw e; }
  }

  // ---------- login ----------
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault(); $("loginErr").textContent = "";
    try {
      const d = await FX.api("/api/admin/login", { method: "POST", body: JSON.stringify({ password: $("pw").value }) });
      token = d.token; try { sessionStorage.setItem(TOKEN, token); } catch {}
      start();
    } catch (err) { $("loginErr").textContent = err.message; }
  });
  function logout() {
    token = null; try { sessionStorage.removeItem(TOKEN); } catch {}
    $("app").classList.add("hide"); $("loginCard").classList.remove("hide");
  }
  $("logout").onclick = logout;

  async function start() {
    try { render(await call("/api/admin/state")); }
    catch { return; }
    $("loginCard").classList.add("hide"); $("app").classList.remove("hide");
    fillForms();
  }
  setInterval(async () => { if (token && !document.hidden && data) { try { render(await call("/api/admin/state")); } catch {} } }, 5000);

  // ---------- render ----------
  function render(d) {
    data = d;
    const s = d.stats;
    $("sPlayers").textContent = s.players; $("sSpun").textContent = s.spun; $("sLeft").textContent = s.left; $("sSame").textContent = s.sameDept;
    $("meter").style.width = (s.players ? Math.round((s.spun / s.players) * 100) : 0) + "%";
    $("storage").textContent = `Draw saved in ${d.storage.folder}` + (d.storage.hfBackup ? " and backed up to your private Hugging Face dataset." : ". Download a backup now and then: on a free Space the disk can be wiped when it restarts.");
    if (!editingRaw) $("raw").value = d.rows.map((r) => (r.dept ? `${r.name}, ${r.dept}` : r.name)).join("\n");
    countRaw();
    table();
  }
  function table() {
    const q = $("q").value.trim().toLowerCase(), f = $("filter").value;
    const rows = data.rows.filter((r) =>
      (!q || [r.name, r.dept, showGiftees ? r.to : ""].join(" ").toLowerCase().includes(q)) &&
      (f === "all" || (f === "spun" ? r.to : !r.to)));
    $("tb").innerHTML = rows.map((r) => {
      const status = r.to ? `<span class="tag yes">Spun ${r.spunAt ? new Date(r.spunAt * 1000).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}</span>` : '<span class="tag no">Waiting</span>';
      const to = r.to ? (showGiftees ? `<b>${FX.esc(r.to)}</b>${r.toDept ? `<br><span class="note">${FX.esc(r.toDept)}</span>` : ""}${r.sameDept ? ' <span class="tag warn">same dept</span>' : ""}` : "•••••") : "";
      return `<tr><td data-l="Santa"><b>${FX.esc(r.name)}</b></td><td data-l="Department">${FX.esc(r.dept)}</td><td data-l="PIN" class="pin">${FX.esc(r.pin)}</td><td data-l="Status">${status}</td><td data-l="Gives gift to">${to}</td>
        <td data-l="Actions"><div class="btns" style="margin:0;gap:6px">
          <button class="mini" data-act="invite" data-id="${r.id}" title="Copy invite" aria-label="Copy invite for ${FX.esc(r.name)}">${FX.icon("copy")}<span class="lbl">Copy invite</span></button>
          <button class="mini ghost" data-act="pin" data-id="${r.id}" title="Issue a new PIN" aria-label="New PIN for ${FX.esc(r.name)}">${FX.icon("key")}<span class="lbl">New PIN</span></button>
          ${r.to ? `<button class="mini ghost" data-act="reset" data-id="${r.id}" title="Undo spin" aria-label="Undo spin for ${FX.esc(r.name)}">${FX.icon("undo")}<span class="lbl">Undo spin</span></button>` : ""}
        </div></td></tr>`;
    }).join("") || `<tr><td colspan="6" class="note">No participants yet. Add them in the Participants section below.</td></tr>`;
  }
  $("q").addEventListener("input", table); $("filter").addEventListener("change", table);
  $("toggle").onclick = () => { showGiftees = !showGiftees; FX.lbl($("toggle"), showGiftees ? "Hide giftees" : "Show giftees"); table(); };

  // ---------- invites ----------
  const link = () => location.origin + "/";
  function invite(r) {
    const e = data.event;
    return [`Hi ${r.name} 🎅`, "", `Your ${e.title || "Secret Santa"} wheel is ready!`, `Link: ${link()}`, `Your name: ${r.name}`, `Your secret PIN: ${r.pin}`, "",
      "Open the link, pick your name, enter your PIN and spin to find out who you're gifting.",
      e.budget && `Budget: ${e.budget}`, e.date && `Gift exchange: ${FX.fmtDate(e.date)}`, e.venue && `Venue: ${e.venue}`, e.note, "", "Keep it secret! 🤫"]
      .filter((x) => typeof x === "string").join("\n").replace(/\n{3,}/g, "\n\n");
  }
  async function copy(text, label) {
    try { await navigator.clipboard.writeText(text); FX.toast(label || "Copied"); }
    catch { FX.toast("Copy was blocked by the browser"); }
  }
  $("copyAll").onclick = () => copy(data.rows.map(invite).join("\n\n— — — — —\n\n"), `Copied ${data.rows.length} invites`);

  $("tb").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const r = data.rows.find((x) => x.id === b.dataset.id); if (!r) return;
    if (b.dataset.act === "invite") return copy(invite(r), `Invite for ${r.name} copied`);
    const key = b.dataset.act + r.id;
    if (armed !== key) { armed = key; FX.lbl(b, "Click again to confirm"); b.classList.add("armed"); setTimeout(() => { if (armed === key) { armed = null; table(); } }, 3000); return; }
    armed = null;
    try {
      if (b.dataset.act === "pin") { render(await call(`/api/admin/new-pin/${r.id}`, { method: "POST" })); FX.toast(`New PIN for ${r.name}`); }
      if (b.dataset.act === "reset") { render(await call(`/api/admin/reset/${r.id}`, { method: "POST" })); FX.toast(`${r.name} can spin again`); }
    } catch (err) { FX.toast(err.message); }
  });

  // ---------- event + players ----------
  function fillForms() {
    const e = data.event;
    $("eTitle").value = e.title || ""; $("eDate").value = e.date || ""; $("eBudget").value = e.budget || ""; $("eVenue").value = e.venue || ""; $("eNote").value = e.note || "";
  }
  $("eventForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    try {
      render(await call("/api/admin/event", { method: "PUT", body: JSON.stringify({ title: $("eTitle").value, date: $("eDate").value, budget: $("eBudget").value, venue: $("eVenue").value, note: $("eNote").value }) }));
      FX.toast("Event details saved");
    } catch (err) { FX.toast(err.message); }
  });
  function countRaw() {
    const lines = $("raw").value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const names = lines.map((l) => l.replace(/\t/g, ",").split(",")[0].trim().toLowerCase());
    const dups = names.filter((n, i) => names.indexOf(n) !== i);
    $("rawCount").innerHTML = `<span class="ok">${new Set(names).size} participants</span>` + (dups.length ? ` · <span style="color:#ffb3bd;font-weight:600">Duplicates ignored: ${FX.esc([...new Set(dups)].join(", "))}</span>` : "");
  }
  $("raw").addEventListener("input", () => { editingRaw = true; countRaw(); });
  $("savePlayers").onclick = async () => {
    const removing = data.rows.filter((r) => !$("raw").value.toLowerCase().split(/\r?\n/).some((l) => l.replace(/\t/g, ",").split(",")[0].trim() === r.name.toLowerCase()));
    const spunGone = removing.filter((r) => r.to || data.rows.some((x) => x.to === r.name));
    if (spunGone.length && armed !== "save") { armed = "save"; FX.lbl($("savePlayers"), `Removes ${spunGone.length} person(s) already in the draw. Click to confirm`); return; }
    armed = null; FX.lbl($("savePlayers"), "Save participants");
    try { editingRaw = false; render(await call("/api/admin/players", { method: "PUT", body: JSON.stringify({ raw: $("raw").value }) })); FX.toast("Participants saved"); FX.confetti(1500); }
    catch (err) { FX.toast(err.message); }
  };

  // ---------- downloads + safety ----------
  async function download(path, name) {
    try {
      const res = await fetch(path, auth()); if (!res.ok) throw new Error("Download failed");
      const url = URL.createObjectURL(await res.blob()); const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) { FX.toast(e.message); }
  }
  $("csv").onclick = () => download("/api/admin/export.csv", "secret-santa-draw.csv");
  $("backup").onclick = () => download("/api/admin/backup", "secret-santa-backup.json");
  $("restore").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const json = JSON.parse(await f.text()); editingRaw = false; render(await call("/api/admin/restore", { method: "POST", body: JSON.stringify(json) })); fillForms(); FX.toast("Backup restored"); }
    catch (err) { $("toolErr").textContent = err.message || "That file couldn't be read."; }
    e.target.value = "";
  });
  $("resetAll").onclick = async () => {
    if (armed !== "all") { armed = "all"; FX.lbl($("resetAll"), "This clears every draw. Click again"); setTimeout(() => { if (armed === "all") { armed = null; FX.lbl($("resetAll"), "Reset every spin"); } }, 4000); return; }
    armed = null; FX.lbl($("resetAll"), "Reset every spin");
    try { render(await call("/api/admin/reset-all", { method: "POST" })); FX.toast("All spins cleared"); } catch (err) { FX.toast(err.message); }
  };

  if (token) start();
})();
