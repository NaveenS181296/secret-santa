---
title: Secret Santa Wheel
emoji: 🎅
colorFrom: red
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

# 🎅 Secret Santa Wheel

A festive Secret Santa game for your team. Each player logs in with their name and a secret PIN, presses Spin and watches their giftee appear out of a full-screen 3D wave of letters. The organiser gets a live control room.

- **Player page:** `/` (one link for everyone)
- **Organiser page:** `/admin` (protected by `ADMIN_PASSWORD`)

## How the draw works

- The giftee is picked **at random at the moment of the spin**, from the names nobody has drawn yet. The animation is only the show: the server has already decided.
- Once a name is drawn, it's **blocked**, so nobody else can get it.
- Nobody can draw themselves, and a matching check makes sure the last people are never left with only their own name.
- People from the **same department are avoided** whenever the numbers allow it.
- Spinning again always shows the same giftee: it's locked after the first spin.
- After 8 wrong PINs, that name is locked for 15 minutes.

## Deploy on Render (free)

1. Push this folder to a **private** GitHub repo (`players.txt` is git-ignored on purpose: paste the names in `/admin` after deploying).
2. On render.com choose **New > Blueprint** and pick the repo. `render.yaml` creates a free web service and a free Postgres database.
3. Enter `ADMIN_PASSWORD` when asked, then **Apply**.
4. Open `https://<service>.onrender.com/admin`, paste the participants, click **Save participants** and **Download backup**.

The draw is stored in the Postgres database (`DATABASE_URL`), so it survives Render's sleeping and restarts. Render's free database expires after 30 days, so download a backup before then. The free web service sleeps after 15 idle minutes and takes about a minute to wake.

## Deploy on Hugging Face Spaces

1. Create a new Space: **SDK = Docker**, template **Blank** (free CPU basic). Do not pick Gradio: it can default to ZeroGPU hardware, which cannot run this app.
2. Upload every file in this folder (keep the `static/` folder), or push it with git:
   ```bash
   git clone https://huggingface.co/spaces/<your-username>/<space-name>
   cp -r secret-santa-wheel/* secret-santa-wheel/.gitignore <space-name>/
   cd <space-name> && git add . && git commit -m "Secret Santa wheel" && git push
   ```
3. In the Space, open **Settings → Variables and secrets** and add a **secret**:
   - `ADMIN_PASSWORD`: your organiser password (required)
   - `APP_SECRET`: any long random text (optional; keeps you logged in across restarts)
4. Wait for the build, then open `https://<your-username>-<space-name>.hf.space/admin`.

### Keeping the draw safe (important on free Spaces)

A free Space's disk is wiped when the Space restarts or wakes from sleep. Pick at least one:

- **Easiest:** in the admin page, click **Download backup** after setup and again after spins. **Restore backup** brings everything back.
- **Automatic:** create a **private dataset** on Hugging Face (e.g. `your-username/secret-santa-state`) and a **write** access token, then add these secrets:
  - `HF_TOKEN`: the write token
  - `STATE_REPO`: `your-username/secret-santa-state`

  Every change is then saved to that dataset and reloaded on restart.
- **Paid option:** enable **Persistent storage** on the Space. The app uses `/data` automatically.

### Who can open it

- A **public** Space link works for anyone, with no Hugging Face login needed. Players still need their PIN, and the admin page needs your password.
- A **private** Space only works for people logged in to Hugging Face with access, so use public for the team.

## Organiser steps

1. Open `/admin` and log in.
2. **Event details:** name, exchange date, budget, venue, and an optional extra line.
3. **Players:** paste one person per line as `Name, Department` (two columns pasted from Excel work too) and click **Save players**. Each person gets a PIN like `K7P-4QX`.
4. Click **Copy invite** on each row (or **Copy all invites**) and send it to that person in Teams or email. The invite includes the link, their name and their PIN.
5. Watch the draw live. Giftees stay hidden until you click **Show giftees**, so you can share your screen safely.
6. Tools: **New PIN** (if someone loses theirs), **Undo spin** (lets one person spin again), **Reset every spin**, **Download CSV**, **Download backup / Restore backup**.

On a brand-new install (no saved draw yet), the player list is loaded from `players.txt`. Edit that file to change the starting list, or just edit players in `/admin`.

Editing the player list later keeps everyone's PIN and draw. A removed person's draw is cleared.

## Run it locally

```bash
pip install -r requirements.txt
ADMIN_PASSWORD=change-me python app.py
# Windows PowerShell:  $env:ADMIN_PASSWORD="change-me"; python app.py
```

Open http://localhost:7860 (players) and http://localhost:7860/admin (organiser).

## Files

| File | What it does |
| --- | --- |
| `app.py` | FastAPI server: login, PINs, random draw with matching check, admin API, storage and backup |
| `static/index.html`, `static/player.js` | Player page: sign-in and the full-screen 3D letter-wave animation |
| `static/admin.html`, `static/admin.js` | Organiser control room |
| `static/style.css` | Light Christmas glass theme (about 60% white, 20% red, 20% green): frosted cards, glossy bubble buttons, glass icon orbs, floating bubbles |
| `static/pivotpath-logo.png`, `static/favicon.svg` | Logo and favicon |
| `static/fx.js` | Line icons, floating bubbles, confetti, jingle and tick sounds, helpers |
| `requirements.txt` | Python dependencies (the Space settings are in the header of this README) |

## Customising

- **Colours and fonts:** the `:root` variables at the top of `static/style.css` (`--red`, `--green`, `--paper`). The red and green washes are the first two `radial-gradient` lines of `body`. Open Sans loads from Google Fonts and falls back to system fonts.
- **Icons:** the `ICONS` list in `static/fx.js`. Add `data-ic="name"` to a button or a `.orb` element to show one.
- **Bubbles:** `FX.bubbles(n)` at the bottom of `static/fx.js` (default 16).
- **Wave colours:** the `PAL` list in `static/player.js` (RGB values, repeats make a colour more common). The 3D edge of the name uses `SHADES`.
- **Pointer effect:** `PR` (radius in px) and the `lift` lines in `draw()`.
- **Spin length:** `SPIN_MS` in `static/player.js` (milliseconds of wave before the name starts forming).
- **Name reveal speed:** the `step` in `enterForm()` (milliseconds between letters).
- **Wave strength and tilt:** `A`, `tilt` and the `Math.sin` terms in `draw()`.
- **PIN length and characters:** `new_pin()` and `PIN_ABC` in `app.py`.
- **Wrong-PIN lockout:** `MAX_FAILS` and `LOCK_SECONDS` in `app.py`.
- **Invite text:** `invite()` in `static/admin.js`.
