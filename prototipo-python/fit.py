"""Motor de ajuste (opción E): compara tus medidas con las de una prenda.

Todas las medidas en centímetros. No depende de nada externo para poder
probarse y reutilizarse cuando la app migre a otro stack.

Dos tipos de tabla de tallas:
  - "prenda": medidas de la prenda (lo más fiable). Si son medidas en plano
    (ancho de axila a axila), se marca flat=True y se multiplican por 2.
  - "cuerpo": la tabla de la marca indica rangos de medidas corporales
    ("pecho 96-100"). Se compara tu medida con el rango.
"""
from typing import Dict, List, Optional

CATEGORIES = {
    "superior": "Camiseta / camisa / jersey",
    "abrigo": "Chaqueta / abrigo",
    "inferior": "Pantalón / falda / short",
    "entero": "Vestido / mono",
}

FASHN_CATEGORY = {"superior": "tops", "abrigo": "tops", "inferior": "bottoms", "entero": "one-pieces"}

# Medidas de contorno (se duplican si la tabla está en plano)
CIRCUMFERENCES = {"pecho", "cintura", "cadera"}

ZONE_LABELS = {
    "pecho": "Pecho",
    "cintura": "Cintura",
    "cadera": "Cadera",
    "hombros": "Hombros",
    "largo": "Largo",
    "manga": "Manga",
    "entrepierna": "Largo de pierna",
}

# Holgura (prenda - cuerpo) objetivo según preferencia, por zona y tipo.
# (min, max) en cm.
EASE_TARGETS = {
    "superior": {
        "pecho": {"ajustado": (2, 7), "regular": (8, 15), "holgado": (16, 28)},
        "cintura": {"ajustado": (2, 8), "regular": (8, 18), "holgado": (16, 32)},
        "cadera": {"ajustado": (0, 6), "regular": (4, 14), "holgado": (12, 28)},
    },
    "abrigo": {
        "pecho": {"ajustado": (8, 13), "regular": (13, 20), "holgado": (20, 32)},
        "cintura": {"ajustado": (8, 15), "regular": (14, 24), "holgado": (22, 38)},
        "cadera": {"ajustado": (4, 10), "regular": (8, 18), "holgado": (16, 32)},
    },
    "inferior": {
        "cintura": {"ajustado": (-1, 1.5), "regular": (0, 3), "holgado": (1, 5)},
        "cadera": {"ajustado": (1, 5), "regular": (4, 10), "holgado": (9, 20)},
    },
    "entero": {
        "pecho": {"ajustado": (2, 6), "regular": (6, 12), "holgado": (12, 24)},
        "cintura": {"ajustado": (2, 6), "regular": (5, 14), "holgado": (12, 30)},
        "cadera": {"ajustado": (2, 6), "regular": (5, 14), "holgado": (12, 30)},
    },
}


def _round(x: float) -> float:
    return round(x, 1)


def landmarks(body: Dict) -> Dict[str, float]:
    """Alturas (desde el suelo) de los puntos del cuerpo.

    Se usan proporciones antropométricas medias a partir de la altura y se
    afinan con la entrepierna y el largo de torso si los tienes.
    """
    h = float(body["altura"])
    crotch = float(body.get("entrepierna") or 0.45 * h)
    hps = 0.845 * h  # punto alto del hombro (base del cuello)
    torso = body.get("torso")  # base del cuello -> cintura natural
    waist = hps - float(torso) if torso else 0.61 * h
    hip = crotch + 0.07 * h
    knee = 0.285 * h
    return {
        "hombro": _round(hps),
        "cintura": _round(waist),
        "cadera": _round(hip),
        "entrepierna": _round(crotch),
        "medio_muslo": _round((crotch + knee) / 2),
        "rodilla": _round(knee),
        "media_pierna": _round((knee + 0.04 * h) / 2),
        "tobillo": _round(0.04 * h),
        "suelo": 0.0,
    }


LANDMARK_NAMES = {
    "hombro": "el hombro",
    "cintura": "la cintura",
    "cadera": "la cadera",
    "entrepierna": "la entrepierna",
    "medio_muslo": "medio muslo",
    "rodilla": "la rodilla",
    "media_pierna": "media pierna",
    "tobillo": "el tobillo",
    "suelo": "el suelo",
}


def describe_height(y: float, marks: Dict[str, float]) -> str:
    """'3 cm por debajo de la cadera', etc."""
    name, ref = min(marks.items(), key=lambda kv: abs(kv[1] - y))
    d = y - ref
    where = LANDMARK_NAMES[name]
    if abs(d) < 1.5:
        return f"a la altura de {where}"
    return f"{abs(d):.0f} cm {'por encima' if d > 0 else 'por debajo'} de {where}"


def _status_from_target(ease: float, target) -> (str, float):
    lo, hi = target
    if lo <= ease <= hi:
        return "ok", 0.0
    dist = lo - ease if ease < lo else ease - hi
    return ("warn" if dist <= 4 else "bad"), dist


def _circ_zone(zone: str, category: str, pref: str, body_v: float, gar_v: float, stretch: bool) -> Dict:
    ease = gar_v - body_v
    target = EASE_TARGETS[category][zone][pref]
    if stretch:
        target = (target[0] - 3, target[1])
    min_ok = -2 if (category == "inferior" and zone == "cintura") else 0
    if stretch:
        min_ok -= 3
    if ease < min_ok:
        status, penalty = "bad", 20 + (min_ok - ease) * 3
        text = f"{abs(ease):.0f} cm más estrecha que tu cuerpo: no entra o tira mucho"
    else:
        status, dist = _status_from_target(ease, target)
        penalty = dist
        if status == "ok":
            text = f"holgura de {ease:.0f} cm: encaja con un ajuste {pref}"
        elif ease < target[0]:
            text = f"holgura de {ease:.0f} cm: más ceñida de lo que buscas ({pref})"
        else:
            text = f"holgura de {ease:.0f} cm: más amplia de lo que buscas ({pref})"
        if zone == "cintura" and category == "inferior" and ease > target[1]:
            text += "; probablemente necesites cinturón"
    return {"zone": zone, "label": ZONE_LABELS[zone], "body": _round(body_v), "garment": _round(gar_v),
            "ease": _round(ease), "status": status, "penalty": penalty, "text": text}


def _shoulder_zone(body_v: float, gar_v: float, category: str) -> Dict:
    d = gar_v - body_v
    tol = 3 if category == "abrigo" else 2
    if d < -2:
        status, pen, text = "bad", 8 + abs(d) * 2, f"{abs(d):.0f} cm más estrecha que tus hombros: tirará al mover los brazos"
    elif d <= tol:
        status, pen, text = "ok", 0, "la costura cae en tu hombro"
    elif d <= tol + 4:
        status, pen, text = "warn", d - tol, f"la costura cae {d/2:.0f} cm por fuera de cada hombro (hombro algo caído)"
    else:
        status, pen, text = "bad", d - tol, f"la costura cae {d/2:.0f} cm por fuera de cada hombro: corte oversize o talla grande"
    return {"zone": "hombros", "label": "Hombros", "body": _round(body_v), "garment": _round(gar_v),
            "ease": _round(d), "status": status, "penalty": pen, "text": text}


def _sleeve_zone(body: Dict, m: Dict) -> Optional[Dict]:
    sleeve = m.get("manga")
    arm = body.get("brazo")
    if not sleeve or not arm:
        return None
    sleeve = float(sleeve)
    if sleeve < 35:
        return {"zone": "manga", "label": "Manga", "body": _round(float(arm)), "garment": _round(sleeve),
                "ease": None, "status": "ok", "penalty": 0, "text": "manga corta"}
    # Si el hombro de la prenda es más ancho, la manga empieza más abajo del brazo
    effective = sleeve
    if m.get("hombros") and body.get("hombros"):
        effective += (float(m["hombros"]) - float(body["hombros"])) / 2
    d = effective - float(arm)
    if d < -3:
        status, text = "bad", f"queda {abs(d):.0f} cm por encima de la muñeca: corta"
    elif d < -1:
        status, text = "warn", f"queda {abs(d):.0f} cm por encima de la muñeca: algo corta"
    elif d <= 2.5:
        status, text = "ok", "termina en la muñeca"
    elif d <= 5:
        status, text = "warn", f"pasa {d:.0f} cm de la muñeca: algo larga (se puede arreglar)"
    else:
        status, text = "bad", f"pasa {d:.0f} cm de la muñeca: larga"
    pen = 0 if status == "ok" else abs(d)
    return {"zone": "manga", "label": "Manga", "body": _round(float(arm)), "garment": _round(sleeve),
            "ease": _round(d), "status": status, "penalty": pen, "text": text}


def _top_length_zone(category: str, m: Dict, marks: Dict) -> Optional[Dict]:
    if not m.get("largo"):
        return None
    hem = marks["hombro"] - float(m["largo"])
    where = describe_height(hem, marks)
    status, pen = "ok", 0.0
    if category == "superior":
        if hem > marks["cintura"] + 2:
            status, pen = "warn", (hem - marks["cintura"]) / 2
            where += " (corta: puede dejar ver la cintura al levantar los brazos)"
        elif hem < marks["entrepierna"] - 6:
            status, pen = "warn", (marks["entrepierna"] - hem) / 2
            where += " (larga para llevar por fuera)"
    return {"zone": "largo", "label": "Largo", "body": None, "garment": _round(float(m["largo"])),
            "ease": None, "status": status, "penalty": pen, "text": f"el bajo cae {where}", "hem_height": _round(hem)}


def _pants_length_zone(m: Dict, marks: Dict) -> Optional[Dict]:
    inseam = m.get("entrepierna")
    if not inseam:
        return None
    hem = marks["entrepierna"] - float(inseam)
    d = hem - marks["tobillo"]
    if hem > marks["rodilla"] - 8:
        status, text = "ok", "corto: el bajo cae " + describe_height(hem, marks)
    elif d < -4:
        status, text = "warn", f"largo: sobran unos {abs(d) - 2:.0f} cm, se apilará sobre el zapato"
    elif d < -1.5:
        status, text = "ok", "largo con un ligero quiebre sobre el zapato"
    elif d <= 2:
        status, text = "ok", "termina justo en el tobillo"
    elif d <= 8:
        status, text = "ok", f"tobillero: deja ver {d:.0f} cm sobre el tobillo"
    else:
        status, text = "warn", f"corto: queda {d:.0f} cm sobre el tobillo"
    pen = 0 if status == "ok" else 3
    return {"zone": "entrepierna", "label": "Largo de pierna", "body": marks["entrepierna"],
            "garment": _round(float(inseam)), "ease": _round(d), "status": status, "penalty": pen,
            "text": text, "hem_height": _round(hem)}


def _body_chart_zone(zone: str, body_v: float, rng) -> Dict:
    lo, hi = float(rng[0]), float(rng[1])
    if lo <= body_v <= hi:
        status, pen, text = "ok", 0, f"tu medida ({body_v:.0f}) entra en el rango {lo:.0f}–{hi:.0f}"
    elif body_v < lo:
        d = lo - body_v
        status, pen = ("warn" if d <= 3 else "bad"), d
        text = f"tu medida ({body_v:.0f}) está {d:.0f} cm por debajo del rango: te quedará amplia"
    else:
        d = body_v - hi
        status, pen = ("warn" if d <= 2 else "bad"), d * 2
        text = f"tu medida ({body_v:.0f}) está {d:.0f} cm por encima del rango: te quedará justa o pequeña"
    return {"zone": zone, "label": ZONE_LABELS.get(zone, zone), "body": _round(body_v), "garment": f"{lo:.0f}–{hi:.0f}",
            "ease": None, "status": status, "penalty": pen, "text": text}


def evaluate_size(body: Dict, garment: Dict, size: Dict) -> Dict:
    category = garment["category"]
    pref = garment.get("fit_preference") or body.get("preferencia") or "regular"
    stretch = bool(garment.get("stretch"))
    chart = garment.get("chart_type", "prenda")
    m = dict(size.get("measures", {}))
    marks = landmarks(body)
    zones: List[Dict] = []

    if chart == "cuerpo":
        for zone, rng in m.items():
            if body.get(zone) and isinstance(rng, (list, tuple)) and len(rng) == 2:
                zones.append(_body_chart_zone(zone, float(body[zone]), rng))
    else:
        if garment.get("flat"):
            for k in CIRCUMFERENCES:
                if m.get(k):
                    m[k] = float(m[k]) * 2
        for zone in ("pecho", "cintura", "cadera"):
            if m.get(zone) and body.get(zone) and zone in EASE_TARGETS[category]:
                zones.append(_circ_zone(zone, category, pref, float(body[zone]), float(m[zone]), stretch))
        if category != "inferior" and m.get("hombros") and body.get("hombros"):
            zones.append(_shoulder_zone(float(body["hombros"]), float(m["hombros"]), category))
        if category != "inferior":
            for z in (_sleeve_zone(body, m), _top_length_zone(category, m, marks)):
                if z:
                    zones.append(z)
        else:
            z = _pants_length_zone(m, marks)
            if z:
                zones.append(z)

    penalty = sum(z["penalty"] for z in zones)
    bad = sum(1 for z in zones if z["status"] == "bad")
    warn = sum(1 for z in zones if z["status"] == "warn")
    if not zones:
        verdict = "Sin datos suficientes para comparar"
    elif bad:
        verdict = "No recomendada"
    elif warn:
        verdict = "Te queda, con matices"
    else:
        verdict = "Buen ajuste"
    for z in zones:
        z.pop("penalty", None)
    return {"size": size.get("label", "?"), "verdict": verdict, "score": _round(penalty),
            "bad": bad, "warn": warn, "zones": zones}


def fit_report(body: Dict, garment: Dict) -> Dict:
    """Evalúa todas las tallas de la prenda y recomienda la mejor."""
    missing = [k for k in ("altura",) if not body.get(k)]
    if missing:
        return {"error": "Completa tu perfil: falta " + ", ".join(missing)}
    sizes = garment.get("sizes") or []
    if not sizes:
        return {"error": "La prenda no tiene tallas con medidas"}
    results = [evaluate_size(body, garment, s) for s in sizes]
    comparable = [r for r in results if r["zones"]]
    best = min(comparable, key=lambda r: (r["bad"], r["score"])) if comparable else None
    return {
        "recommended": best["size"] if best else None,
        "preference": garment.get("fit_preference") or body.get("preferencia") or "regular",
        "landmarks": landmarks(body),
        "sizes": results,
        "note": ("Estimación a partir de medidas: la caída real depende del tejido y el patrón. "
                 "Úsala junto a la imagen del probador, no en su lugar."),
    }
