"""Probador: servidor local sin dependencias (solo Python 3.9+).

Uso:  python3 server.py   ->  http://127.0.0.1:8765

Guarda todo en ./data (db.json + imágenes). La clave de FASHN se lee de
.env (FASHN_API_KEY=...). Sin clave, el informe de ajuste funciona igual y
el probador fotográfico avisa de que falta la clave.
"""
import base64
import json
import mimetypes
import os
import re
import threading
import time
import urllib.error
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from fit import CATEGORIES, FASHN_CATEGORY, fit_report

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
UPLOADS = DATA / "uploads"
STATIC = ROOT / "static"
DB_PATH = DATA / "db.json"
PORT = int(os.environ.get("PORT", "8765"))
FASHN_BASE = "https://api.fashn.ai/v1"

UPLOADS.mkdir(parents=True, exist_ok=True)
_lock = threading.Lock()


def load_env():
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env()


def api_key():
    return os.environ.get("FASHN_API_KEY", "").strip()


# ---------- almacenamiento ----------

def empty_db():
    return {"profile": {}, "photos": [], "garments": [], "tryons": []}


def read_db():
    if not DB_PATH.exists():
        return empty_db()
    db = json.loads(DB_PATH.read_text())
    for k, v in empty_db().items():
        db.setdefault(k, v)
    return db


def write_db(db):
    tmp = DB_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False, indent=2))
    tmp.replace(DB_PATH)


DATA_URL_RE = re.compile(r"^data:(image/(png|jpeg|webp));base64,(.+)$", re.S)


def save_data_url(data_url, prefix):
    m = DATA_URL_RE.match(data_url or "")
    if not m:
        raise ValueError("Imagen no válida (usa JPG, PNG o WEBP)")
    ext = {"png": "png", "jpeg": "jpg", "webp": "webp"}[m.group(2)]
    name = f"{prefix}-{uuid.uuid4().hex[:10]}.{ext}"
    (UPLOADS / name).write_bytes(base64.b64decode(m.group(3)))
    return name


def file_as_data_url(name):
    path = UPLOADS / name
    mime = mimetypes.guess_type(str(path))[0] or "image/jpeg"
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()


def delete_upload(name):
    if name:
        p = (UPLOADS / name).resolve()
        if p.parent == UPLOADS.resolve() and p.exists():
            p.unlink()


# ---------- FASHN ----------

def fashn_request(method, path, body=None):
    req = urllib.request.Request(
        FASHN_BASE + path,
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": f"Bearer {api_key()}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:500]
        raise RuntimeError(f"FASHN respondió {e.code}: {detail}")
    except urllib.error.URLError as e:
        raise RuntimeError(f"No se pudo conectar con FASHN: {e.reason}")


def start_tryon(photo, garment, model, quality):
    person = file_as_data_url(photo["file"])
    clothing = file_as_data_url(garment["image"])
    if model == "tryon-max":
        inputs = {"model_image": person, "product_image": clothing,
                  "generation_mode": {"rapida": "fast", "equilibrada": "balanced", "calidad": "quality"}[quality],
                  "output_format": "jpeg"}
        if garment.get("tryon_prompt"):
            inputs["prompt"] = garment["tryon_prompt"]
    else:
        model = "tryon-v1.6"
        inputs = {"model_image": person, "garment_image": clothing,
                  "category": FASHN_CATEGORY.get(garment["category"], "auto"),
                  "garment_photo_type": garment.get("photo_type") or "auto",
                  "mode": {"rapida": "performance", "equilibrada": "balanced", "calidad": "quality"}[quality],
                  "output_format": "jpeg"}
    res = fashn_request("POST", "/run", {"model_name": model, "inputs": inputs})
    if res.get("error"):
        raise RuntimeError(f"FASHN: {res['error']}")
    return res["id"], model


def download(url, prefix):
    with urllib.request.urlopen(url, timeout=60) as r:
        ctype = r.headers.get("Content-Type", "image/jpeg")
        ext = "png" if "png" in ctype else "jpg"
        name = f"{prefix}-{uuid.uuid4().hex[:10]}.{ext}"
        (UPLOADS / name).write_bytes(r.read())
        return name


def refresh_tryon(t):
    """Consulta FASHN y, si terminó, descarga el resultado (sus URLs caducan a los 3 días)."""
    if t["status"] in ("completed", "failed"):
        return t
    res = fashn_request("GET", f"/status/{t['prediction_id']}")
    status = res.get("status")
    if status == "completed":
        t["results"] = [download(u, "tryon") for u in (res.get("output") or [])]
        t["status"] = "completed"
        t["finished_at"] = time.time()
    elif status == "failed":
        err = res.get("error") or {}
        t["status"] = "failed"
        t["error"] = f"{err.get('name', 'Error')}: {err.get('message', '')}"
    else:
        t["status"] = status or "processing"
    return t


# ---------- HTTP ----------

def find(items, item_id):
    return next((x for x in items if x["id"] == item_id), None)


class Handler(BaseHTTPRequestHandler):
    server_version = "Probador/0.1"

    def log_message(self, fmt, *args):
        print("[%s] %s" % (self.log_date_time_string(), fmt % args))

    def send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, path):
        if not path.exists() or not path.is_file():
            return self.send_json({"error": "No encontrado"}, 404)
        data = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(str(path))[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n).decode() or "{}") if n else {}

    def safe_path(self, base, rel):
        p = (base / rel).resolve()
        return p if str(p).startswith(str(base.resolve()) + os.sep) else None

    # --- GET ---
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html"):
            return self.send_file(STATIC / "index.html")
        if path.startswith("/static/"):
            p = self.safe_path(STATIC, path[len("/static/"):])
            return self.send_file(p) if p else self.send_json({"error": "No encontrado"}, 404)
        if path.startswith("/uploads/"):
            p = self.safe_path(UPLOADS, path[len("/uploads/"):])
            return self.send_file(p) if p else self.send_json({"error": "No encontrado"}, 404)
        if path == "/api/state":
            with _lock:
                db = read_db()
            db["has_api_key"] = bool(api_key())
            db["categories"] = CATEGORIES
            return self.send_json(db)
        m = re.match(r"^/api/tryon/([\w-]+)$", path)
        if m:
            with _lock:
                db = read_db()
                t = find(db["tryons"], m.group(1))
            if not t:
                return self.send_json({"error": "No encontrado"}, 404)
            try:
                t = refresh_tryon(t)
            except Exception as e:  # noqa: BLE001 - se muestra al usuario
                return self.send_json({**t, "poll_error": str(e)})
            with _lock:
                db = read_db()
                db["tryons"] = [t if x["id"] == t["id"] else x for x in db["tryons"]]
                write_db(db)
            return self.send_json(t)
        return self.send_json({"error": "No encontrado"}, 404)

    # --- POST ---
    def do_POST(self):
        path = self.path.split("?", 1)[0]
        try:
            data = self.body()
        except json.JSONDecodeError:
            return self.send_json({"error": "JSON no válido"}, 400)
        try:
            if path == "/api/profile":
                with _lock:
                    db = read_db()
                    db["profile"] = data
                    write_db(db)
                return self.send_json(db["profile"])

            if path == "/api/photos":
                name = save_data_url(data.get("image"), "persona")
                photo = {"id": uuid.uuid4().hex[:12], "file": name, "pose": data.get("pose", "frente"),
                         "created_at": time.time()}
                with _lock:
                    db = read_db()
                    db["photos"].append(photo)
                    write_db(db)
                return self.send_json(photo)

            if path == "/api/garments":
                if data.get("category") not in CATEGORIES:
                    return self.send_json({"error": "Categoría no válida"}, 400)
                if not data.get("name"):
                    return self.send_json({"error": "Pon un nombre a la prenda"}, 400)
                g = {k: data.get(k) for k in ("name", "brand", "category", "fit_preference", "chart_type",
                                               "flat", "stretch", "photo_type", "url", "price", "tryon_prompt",
                                               "sizes", "owned_size", "source")}
                g["sizes"] = [s for s in (g["sizes"] or []) if s.get("label")]
                with _lock:
                    db = read_db()
                    existing = find(db["garments"], data.get("id")) if data.get("id") else None
                    if data.get("image"):
                        g["image"] = save_data_url(data["image"], "prenda")
                        if existing:
                            delete_upload(existing.get("image"))
                    elif existing:
                        g["image"] = existing.get("image")
                    if not g.get("image"):
                        return self.send_json({"error": "Falta la foto de la prenda"}, 400)
                    if existing:
                        g["id"], g["created_at"] = existing["id"], existing.get("created_at")
                        db["garments"] = [g if x["id"] == g["id"] else x for x in db["garments"]]
                    else:
                        g["id"], g["created_at"] = uuid.uuid4().hex[:12], time.time()
                        db["garments"].append(g)
                    write_db(db)
                return self.send_json(g)

            if path == "/api/fit":
                with _lock:
                    db = read_db()
                g = find(db["garments"], data.get("garment_id"))
                if not g:
                    return self.send_json({"error": "Prenda no encontrada"}, 404)
                return self.send_json(fit_report(db["profile"], g))

            if path == "/api/tryon":
                if not api_key():
                    return self.send_json({"error": "Falta FASHN_API_KEY en el archivo .env"}, 400)
                with _lock:
                    db = read_db()
                photo = find(db["photos"], data.get("photo_id"))
                g = find(db["garments"], data.get("garment_id"))
                if not photo or not g:
                    return self.send_json({"error": "Elige una foto tuya y una prenda"}, 400)
                quality = data.get("quality") if data.get("quality") in ("rapida", "equilibrada", "calidad") else "equilibrada"
                pred_id, model = start_tryon(photo, g, data.get("model"), quality)
                t = {"id": uuid.uuid4().hex[:12], "prediction_id": pred_id, "model": model, "quality": quality,
                     "photo_id": photo["id"], "garment_id": g["id"], "size": data.get("size"),
                     "status": "starting", "results": [], "created_at": time.time()}
                with _lock:
                    db = read_db()
                    db["tryons"].insert(0, t)
                    write_db(db)
                return self.send_json(t)
        except ValueError as e:
            return self.send_json({"error": str(e)}, 400)
        except RuntimeError as e:
            return self.send_json({"error": str(e)}, 502)
        return self.send_json({"error": "No encontrado"}, 404)

    # --- DELETE ---
    def do_DELETE(self):
        m = re.match(r"^/api/(photos|garments|tryons)/([\w-]+)$", self.path.split("?", 1)[0])
        if not m:
            return self.send_json({"error": "No encontrado"}, 404)
        kind, item_id = m.groups()
        with _lock:
            db = read_db()
            item = find(db[kind], item_id)
            if not item:
                return self.send_json({"error": "No encontrado"}, 404)
            db[kind] = [x for x in db[kind] if x["id"] != item_id]
            for name in [item.get("file"), item.get("image")] + list(item.get("results") or []):
                delete_upload(name)
            write_db(db)
        return self.send_json({"ok": True})


if __name__ == "__main__":
    print(f"Probador en http://127.0.0.1:{PORT}  (clave FASHN: {'sí' if api_key() else 'no configurada'})")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
