"""
Función serverless de Vercel (Python).

Hace de intermediario entre la página y Open Library:
    GET /api/openlibrary?endpoint=search&q=...&limit=15
    GET /api/openlibrary?endpoint=search&title=...   (también author= o subject=)
    GET /api/openlibrary?endpoint=work&id=OL45804W
"""

import json
import re
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlencode, urlparse

BASE = "https://openlibrary.org"
USER_AGENT = "NEXO-Library/2.0 (proyecto escolar)"
SEARCH_PARAMS = ("q", "title", "author", "subject")
FIELDS = "key,title,author_name,first_publish_year,cover_i,edition_count,isbn,publisher,language"


class handler(BaseHTTPRequestHandler):
    def _send(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        # Vercel guarda la respuesta 30 min para no saturar a Open Library
        self.send_header("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        query = parse_qs(urlparse(self.path).query)

        def get(name):
            return (query.get(name) or [""])[0].strip()

        endpoint = get("endpoint")

        if endpoint == "search":
            params = {k: get(k) for k in SEARCH_PARAMS if get(k)}
            if not params:
                return self._send(400, {"error": "Falta el término de búsqueda."})
            try:
                limit = max(1, min(int(get("limit") or 15), 30))
            except ValueError:
                limit = 15
            params["limit"] = limit
            params["fields"] = FIELDS
            url = f"{BASE}/search.json?{urlencode(params)}"

        elif endpoint == "work":
            work_id = get("id")
            if not re.fullmatch(r"OL\d+W", work_id):
                return self._send(400, {"error": "Identificador de obra no válido."})
            url = f"{BASE}/works/{work_id}.json"

        else:
            return self._send(400, {"error": "Endpoint no válido."})

        try:
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request, timeout=20) as response:
                data = json.loads(response.read().decode("utf-8"))
            self._send(200, data)
        except urllib.error.HTTPError as exc:
            self._send(exc.code, {"error": f"Open Library respondió con el código {exc.code}."})
        except Exception:
            self._send(502, {"error": "No fue posible consultar Open Library."})
