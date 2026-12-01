"""Zero-dependency local HTTP server for LandedSKU static web app & calculation API."""

from __future__ import annotations

import json
import mimetypes
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from landedsku.calculator import (
    DEFAULT_RATES,
    SkuInput,
    _require_finite_float,
    evaluate_batch_tsv_or_csv,
    evaluate_sku,
)

WEB_DIR = Path(__file__).resolve().parent.parent / "web"
mimetypes.add_type("application/manifest+json", ".webmanifest")


def create_server(host: str = "127.0.0.1", port: int = 8093) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args) -> None:
            pass

        def _send(self, body: bytes, ctype: str, status: HTTPStatus = HTTPStatus.OK) -> None:
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _send_json(self, obj: dict, status: HTTPStatus = HTTPStatus.OK) -> None:
            self._send(json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8", status)

        def do_GET(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            if path == "/api/defaults":
                return self._send_json({"ok": True, "defaults": DEFAULT_RATES})
            rel = "index.html" if path in {"/", "/index.html"} else path.lstrip("/")
            if ".." in rel.split("/") or rel.startswith("/"):
                return self._send(b"Bad Request", "text/plain", HTTPStatus.BAD_REQUEST)
            target = (WEB_DIR / rel).resolve()
            if not target.is_relative_to(WEB_DIR.resolve()) or not target.is_file():
                return self._send(b"Not Found", "text/plain", HTTPStatus.NOT_FOUND)
            ctype, _ = mimetypes.guess_type(str(target))
            suffix = (
                "; charset=utf-8"
                if (ctype or "").startswith("text/")
                or (ctype or "").endswith("javascript")
                or (ctype or "").endswith("+json")
                else ""
            )
            self._send(target.read_bytes(), (ctype or "application/octet-stream") + suffix)

        def do_POST(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if length <= 0 or length > 512 * 1024:
                    return self._send_json({"ok": False, "error": "Invalid payload size"}, HTTPStatus.BAD_REQUEST)
                body = json.loads(self.rfile.read(length).decode("utf-8"))
            except Exception:
                return self._send_json({"ok": False, "error": "Invalid JSON"}, HTTPStatus.BAD_REQUEST)

            if not isinstance(body, dict):
                return self._send_json({"ok": False, "error": "JSON body must be an object"}, HTTPStatus.BAD_REQUEST)

            if path == "/api/evaluate":
                try:
                    sku = SkuInput(
                        sku_name=str(body.get("sku_name") or "SKU"),
                        cost_rmb=_require_finite_float(body["cost_rmb"], "cost_rmb"),
                        sell_price_usd=_require_finite_float(body["sell_price_usd"], "sell_price_usd"),
                        weight_g=_require_finite_float(body.get("weight_g", 0), "weight_g"),
                        length_cm=_require_finite_float(body.get("length_cm", 0), "length_cm"),
                        width_cm=_require_finite_float(body.get("width_cm", 0), "width_cm"),
                        height_cm=_require_finite_float(body.get("height_cm", 0), "height_cm"),
                    )
                    raw_target_margin = body.get("target_margin_pct")
                    target_margin_pct = (
                        20.0
                        if raw_target_margin is None
                        else _require_finite_float(raw_target_margin, "target_margin_pct")
                    )
                    res = evaluate_sku(
                        sku,
                        overrides=body.get("overrides"),
                        target_margin_pct=target_margin_pct,
                    )
                    return self._send_json({"ok": True, "result": res})
                except Exception as exc:
                    return self._send_json({"ok": False, "error": str(exc)}, HTTPStatus.BAD_REQUEST)

            if path == "/api/batch":
                try:
                    overrides = body.get("overrides")
                    if overrides is not None and not isinstance(overrides, dict):
                        raise ValueError("overrides must be an object")
                    raw_text = body.get("raw_text")
                    if raw_text is not None and not isinstance(raw_text, str):
                        raise ValueError("raw_text must be a string")
                    raw_limit = body.get("limit")
                    if raw_limit is None:
                        limit = 50
                    elif isinstance(raw_limit, bool) or not isinstance(raw_limit, int):
                        raise ValueError("limit must be an integer")
                    else:
                        limit = raw_limit
                    rows = evaluate_batch_tsv_or_csv(raw_text or "", overrides=overrides, limit=limit)
                    return self._send_json({"ok": True, "count": len(rows), "rows": rows})
                except (ValueError, TypeError) as exc:
                    return self._send_json({"ok": False, "error": str(exc)}, HTTPStatus.BAD_REQUEST)

            return self._send_json({"ok": False, "error": "Not Found"}, HTTPStatus.NOT_FOUND)

    return ThreadingHTTPServer((host, port), Handler)
