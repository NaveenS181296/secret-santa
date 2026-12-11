"""
Secret Santa Wheel - FastAPI backend.

Players log in with their name + secret PIN and spin a wheel. The giftee is
chosen at random at the moment of the spin, from the names nobody has drawn
yet. A matching check guarantees that the remaining people can always still be
paired, so nobody is ever left with only themselves. Same-department pairs are
avoided whenever possible.

Environment variables (set them as secrets on your host, e.g. Render):
  ADMIN_PASSWORD  required to open /admin
  APP_SECRET      optional; keeps admin logins valid across restarts
  DATABASE_URL    optional; a Postgres URL. When set, the draw is stored there (Render free Postgres works)
  DATA_DIR        optional; folder for state.json (default: /data if writable, else ./data)
  HF_TOKEN        optional; with STATE_REPO, backs the draw up to a private HF dataset
  STATE_REPO      optional; e.g. "your-username/secret-santa-state" (a private dataset repo)
"""
import csv
import hashlib
import hmac
import io
import json
import os
import random
import secrets
import threading
import time
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

BASE = Path(__file__).parent
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "")
SECRET = (os.environ.get("APP_SECRET") or secrets.token_hex(32)).encode()
DATABASE_URL = os.environ.get("DATABASE_URL", "")
HF_TOKEN = os.environ.get("HF_TOKEN", "")
STATE_REPO = os.environ.get("STATE_REPO", "")
PIN_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
MAX_FAILS, LOCK_SECONDS = 8, 15 * 60


def pick_data_dir() -> Path:
    for d in (os.environ.get("DATA_DIR"), "/data", str(BASE / "data")):
        if not d:
            continue
        p = Path(d)
        try:
            p.mkdir(parents=True, exist_ok=True)
            test = p / ".write-test"
            test.write_text("ok")
            test.unlink()
            return p
        except OSError:
            continue
    raise RuntimeError("No writable data folder found")


DATA_DIR = pick_data_dir()
STATE_FILE = DATA_DIR / "state.json"
lock = threading.RLock()
fails: dict[str, list[float]] = {}

DEFAULT_STATE = {
    "event": {"title": "Secret Santa 2026", "date": "", "budget": "", "venue": "", "note": ""},
    "players": [],  # {id, name, dept, pin, to (recipient id or None), spun_at}
    "updated": 0,
}


# ---------------------------------------------------------------- storage
def _db_connect():
    import psycopg2
    return psycopg2.connect(DATABASE_URL, connect_timeout=10)


def _db_load():
    """Read the saved draw from Postgres. Returns the state, or None if the table is empty.
    If the database cannot be reached we raise instead of starting empty: an empty start
    would overwrite the real draw on the next save."""
    last = None
    for attempt in range(8):
        conn = None
        try:
            conn = _db_connect()
            with conn, conn.cursor() as cur:
                cur.execute("CREATE TABLE IF NOT EXISTS santa_state (id INT PRIMARY KEY, data TEXT NOT NULL, updated TIMESTAMPTZ DEFAULT now())")
                cur.execute("SELECT data FROM santa_state WHERE id = 1")
                row = cur.fetchone()
            return json.loads(row[0]) if row else None
        except Exception as e:
            last = e
            print(f"Database not ready (try {attempt + 1}/8):", e)
            time.sleep(3)
        finally:
            if conn is not None:
                conn.close()
    raise RuntimeError(f"Could not reach the database: {last}")


def _db_save(data: bytes):
    if not DATABASE_URL:
        return
    conn = None
    try:
        conn = _db_connect()
        with conn, conn.cursor() as cur:
            cur.execute("CREATE TABLE IF NOT EXISTS santa_state (id INT PRIMARY KEY, data TEXT NOT NULL, updated TIMESTAMPTZ DEFAULT now())")
            cur.execute("INSERT INTO santa_state (id, data, updated) VALUES (1, %s, now()) "
                        "ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated = now()", (data.decode("utf-8"),))
    except Exception as e:
        print("Database save failed:", e)
    finally:
        if conn is not None:
            conn.close()


def _remote_load():
    if not (HF_TOKEN and STATE_REPO):
        return None
    try:
        from huggingface_hub import hf_hub_download
        path = hf_hub_download(STATE_REPO, "state.json", repo_type="dataset", token=HF_TOKEN, force_download=True)
        return json.loads(Path(path).read_text())
    except Exception as e:  # first run or no access
        print("Remote backup not loaded:", e)
        return None


def _remote_save(data: bytes):
    if not (HF_TOKEN and STATE_REPO):
        return
    def work():
        try:
            from huggingface_hub import HfApi
            HfApi(token=HF_TOKEN).upload_file(path_or_fileobj=data, path_in_repo="state.json",
                                              repo_id=STATE_REPO, repo_type="dataset",
                                              commit_message="Secret Santa state update")
        except Exception as e:
            print("Remote backup failed:", e)
    threading.Thread(target=work, daemon=True).start()


def load_state() -> dict:
    global FRESH
    if DATABASE_URL:                     # the database is the single source of truth when it is configured
        saved = _db_load()
        if saved:
            return saved
        FRESH = True
        return json.loads(json.dumps(DEFAULT_STATE))
    if STATE_FILE.exists():
        try:
            return json.loads(STATE_FILE.read_text())
        except Exception:
            pass
    remote = _remote_load()
    if remote:
        STATE_FILE.write_text(json.dumps(remote, indent=2))
        return remote
    FRESH = True  # nothing saved anywhere yet: seed players from players.txt
    return json.loads(json.dumps(DEFAULT_STATE))


FRESH = False
STATE = load_state()


def save_state():
    STATE["updated"] = time.time()
    data = json.dumps(STATE, indent=2, ensure_ascii=False).encode()
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_bytes(data)
    tmp.replace(STATE_FILE)
    _db_save(data)
    _remote_save(data)


# ---------------------------------------------------------------- helpers
def new_pin() -> str:
    p = "".join(secrets.choice(PIN_ABC) for _ in range(6))
    return f"{p[:3]}-{p[3:]}"


def seed_players():
    """On a brand-new install, load 'Name, Department' lines from players.txt."""
    seed = BASE / "players.txt"
    if not (FRESH and seed.exists() and not STATE["players"]):
        return
    seen = set()
    for line in seed.read_text(encoding="utf-8").splitlines():
        name, _, dept = line.strip().partition(",")
        name, dept = name.strip(), dept.strip()
        if name and name.lower() not in seen:
            seen.add(name.lower())
            STATE["players"].append({"id": secrets.token_hex(6), "name": name, "dept": dept,
                                     "pin": new_pin(), "to": None, "spun_at": None})
    save_state()


def norm_pin(p: str) -> str:
    return "".join(ch for ch in str(p).upper() if ch.isalnum())


seed_players()


def by_id(pid):
    return next((p for p in STATE["players"] if p["id"] == pid), None)


def by_name(name: str):
    key = name.strip().lower()
    return next((p for p in STATE["players"] if p["name"].lower() == key), None)


def same_dept(a, b) -> bool:
    return bool(a["dept"]) and a["dept"].strip().lower() == (b["dept"] or "").strip().lower()


def taken_ids() -> set:
    return {p["to"] for p in STATE["players"] if p.get("to")}


def can_match(givers, receivers, avoid_dept: bool) -> bool:
    """Kuhn's algorithm: can every giver get a distinct receiver (never themselves)?"""
    if len(receivers) < len(givers):
        return False
    owner = {}

    def ok(g, r):
        return g["id"] != r["id"] and not (avoid_dept and same_dept(g, r))

    def try_assign(g, seen):
        for r in receivers:
            if r["id"] in seen or not ok(g, r):
                continue
            seen.add(r["id"])
            if r["id"] not in owner or try_assign(owner[r["id"]], seen):
                owner[r["id"]] = g
                return True
        return False

    return all(try_assign(g, set()) for g in givers)


def choose_giftee(giver):
    taken = taken_ids()
    receivers = [p for p in STATE["players"] if p["id"] not in taken]
    others = [p for p in STATE["players"] if not p.get("to") and p["id"] != giver["id"]]
    cands = [r for r in receivers if r["id"] != giver["id"]]
    random.SystemRandom().shuffle(cands)

    def rest_ok(r, avoid):
        return can_match(others, [x for x in receivers if x["id"] != r["id"]], avoid)

    tiers = [
        [r for r in cands if not same_dept(giver, r) and rest_ok(r, True)],
        [r for r in cands if not same_dept(giver, r) and rest_ok(r, False)],
        [r for r in cands if rest_ok(r, False)],
    ]
    for tier in tiers:
        if tier:
            return tier[0], cands
    raise HTTPException(409, "No valid giftee is left. Ask the organiser to check the draw.")


def check_login(name: str, pin: str):
    key = name.strip().lower()
    now = time.time()
    recent = [t for t in fails.get(key, []) if now - t < LOCK_SECONDS]
    fails[key] = recent
    if len(recent) >= MAX_FAILS:
        raise HTTPException(429, "Too many wrong PINs. Please wait 15 minutes or ask the organiser.")
    p = by_name(name)
    if not p or not hmac.compare_digest(norm_pin(p["pin"]), norm_pin(pin)):
        recent.append(now)
        raise HTTPException(401, "That name and PIN don't match. Check your invite and try again.")
    fails.pop(key, None)
    return p


def make_token() -> str:
    exp = str(int(time.time()) + 12 * 3600)
    sig = hmac.new(SECRET, exp.encode(), hashlib.sha256).hexdigest()
    return f"{exp}.{sig}"


def require_admin(request: Request):
    auth = request.headers.get("authorization", "")
    token = auth.removeprefix("Bearer ").strip()
    try:
        exp, sig = token.split(".")
        good = hmac.compare_digest(sig, hmac.new(SECRET, exp.encode(), hashlib.sha256).hexdigest())
        if good and int(exp) > time.time():
            return
    except ValueError:
        pass
    raise HTTPException(401, "Please log in again.")


def admin_view():
    players = STATE["players"]
    rows = []
    for p in players:
        r = by_id(p.get("to")) if p.get("to") else None
        rows.append({"id": p["id"], "name": p["name"], "dept": p["dept"], "pin": p["pin"],
                     "to": r["name"] if r else None, "toDept": r["dept"] if r else None,
                     "spunAt": p.get("spun_at"), "sameDept": bool(r and same_dept(p, r))})
    spun = sum(1 for p in players if p.get("to"))
    return {"event": STATE["event"], "rows": rows, "updated": STATE["updated"],
            "stats": {"players": len(players), "spun": spun, "left": len(players) - spun,
                      "sameDept": sum(1 for r in rows if r["sameDept"])},
            "storage": {"folder": str(DATA_DIR), "hfBackup": bool(HF_TOKEN and STATE_REPO)}}


# ---------------------------------------------------------------- API
app = FastAPI(title="Secret Santa Wheel", docs_url=None, redoc_url=None)


class LoginIn(BaseModel):
    name: str
    pin: str


class AdminIn(BaseModel):
    password: str


class EventIn(BaseModel):
    title: str = "Secret Santa"
    date: str = ""
    budget: str = ""
    venue: str = ""
    note: str = ""


class PlayersIn(BaseModel):
    raw: str


@app.get("/api/public")
def public():
    with lock:
        names = sorted((p["name"] for p in STATE["players"]), key=str.lower)
        spun = sum(1 for p in STATE["players"] if p.get("to"))
        return {"event": STATE["event"], "names": names, "spun": spun, "total": len(names)}


@app.post("/api/login")
def login(body: LoginIn):
    with lock:
        p = check_login(body.name, body.pin)
        if p.get("to"):
            r = by_id(p["to"])
            return {"name": p["name"], "already": True, "to": r["name"], "toDept": r["dept"]}
        return {"name": p["name"], "already": False}


@app.post("/api/spin")
def spin(body: LoginIn):
    with lock:
        p = check_login(body.name, body.pin)
        if not p.get("to"):
            if len(STATE["players"]) < 3:
                raise HTTPException(409, "The organiser hasn't finished adding players yet.")
            r, cands = choose_giftee(p)
            p["to"], p["spun_at"] = r["id"], time.time()
            save_state()
        r = by_id(p["to"])
        return {"name": p["name"], "to": r["name"], "toDept": r["dept"]}


@app.post("/api/admin/login")
def admin_login(body: AdminIn):
    if not ADMIN_PASSWORD:
        raise HTTPException(503, "Set the ADMIN_PASSWORD secret in your Space settings first.")
    if not hmac.compare_digest(body.password, ADMIN_PASSWORD):
        time.sleep(1)
        raise HTTPException(401, "Wrong admin password.")
    return {"token": make_token()}


@app.get("/api/admin/state")
def admin_state(request: Request):
    require_admin(request)
    with lock:
        return admin_view()


@app.put("/api/admin/event")
def admin_event(body: EventIn, request: Request):
    require_admin(request)
    with lock:
        STATE["event"] = body.model_dump()
        save_state()
        return admin_view()


@app.put("/api/admin/players")
def admin_players(body: PlayersIn, request: Request):
    """Replace the player list. Existing people keep their PIN and draw."""
    require_admin(request)
    with lock:
        seen, new = set(), []
        for line in body.raw.splitlines():
            line = line.replace("\t", ",").strip()
            if not line:
                continue
            name, _, dept = line.partition(",")
            name, dept = name.strip(), dept.strip()
            if not name or name.lower() in seen:
                continue
            seen.add(name.lower())
            old = by_name(name)
            if old:
                old["dept"] = dept
                new.append(old)
            else:
                new.append({"id": secrets.token_hex(6), "name": name, "dept": dept,
                            "pin": new_pin(), "to": None, "spun_at": None})
        ids = {p["id"] for p in new}
        for p in new:  # drop draws that point at removed people
            if p.get("to") and p["to"] not in ids:
                p["to"], p["spun_at"] = None, None
        STATE["players"] = new
        save_state()
        return admin_view()


@app.post("/api/admin/reset/{pid}")
def admin_reset(pid: str, request: Request):
    require_admin(request)
    with lock:
        p = by_id(pid)
        if not p:
            raise HTTPException(404, "Player not found")
        p["to"], p["spun_at"] = None, None
        save_state()
        return admin_view()


@app.post("/api/admin/new-pin/{pid}")
def admin_new_pin(pid: str, request: Request):
    require_admin(request)
    with lock:
        p = by_id(pid)
        if not p:
            raise HTTPException(404, "Player not found")
        p["pin"] = new_pin()
        save_state()
        return admin_view()


@app.post("/api/admin/reset-all")
def admin_reset_all(request: Request):
    require_admin(request)
    with lock:
        for p in STATE["players"]:
            p["to"], p["spun_at"] = None, None
        save_state()
        return admin_view()


@app.get("/api/admin/export.csv")
def admin_csv(request: Request):
    require_admin(request)
    with lock:
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["Santa", "Department", "PIN", "Gives gift to", "Recipient department", "Spun at (UTC)"])
        for r in admin_view()["rows"]:
            when = time.strftime("%Y-%m-%d %H:%M", time.gmtime(r["spunAt"])) if r["spunAt"] else ""
            w.writerow([r["name"], r["dept"], r["pin"], r["to"] or "", r["toDept"] or "", when])
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="secret-santa-draw.csv"'})


@app.get("/api/admin/backup")
def admin_backup(request: Request):
    require_admin(request)
    with lock:
        return JSONResponse(STATE, headers={"Content-Disposition": 'attachment; filename="secret-santa-backup.json"'})


@app.post("/api/admin/restore")
async def admin_restore(request: Request):
    require_admin(request)
    data = await request.json()
    if not isinstance(data, dict) or not isinstance(data.get("players"), list) or "event" not in data:
        raise HTTPException(400, "That file isn't a Secret Santa backup.")
    with lock:
        STATE.clear()
        STATE.update(data)
        save_state()
        return admin_view()


# ---------------------------------------------------------------- pages
@app.get("/")
def home():
    return FileResponse(BASE / "static" / "index.html")


@app.get("/admin")
def admin_page():
    return FileResponse(BASE / "static" / "admin.html")


app.mount("/static", StaticFiles(directory=BASE / "static"), name="static")


# ---------------------------------------------------------------- entry point
# `python app.py` works locally and is what a Hugging Face Gradio Space runs.
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "7860")))
