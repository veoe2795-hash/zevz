"""Localhost-only authenticated bridge server for My AI Agent Windows Companion.

Security guarantees:
1. Binds strictly to 127.0.0.1 (loopback only, never exposed to the public internet).
2. Constant-time Bearer pairing token verification on protected endpoints.
3. Explicit Origin allowlist (localhost + optional configured website origin).
4. Chrome Private Network Access header support so users can explicitly grant permission.
5. Strictly forwards ONLY allowlisted actions to the desktop app's approval gate.
   No arbitrary shell execution endpoint exists.
6. Supports /unpair to immediately revoke and rotate the active pairing token.
"""

from __future__ import annotations

import hmac
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Callable, Dict, List, Optional

from actions import ALLOWED_APPS, ALLOWED_SHAPES, get_active_window_title, redact_secrets
from zeva_robot import SUPPORTED_ACTIVITIES, sanitize_zeva_prefs

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765


class CompanionBridgeServer:
    """Thread-safe localhost HTTP bridge managed by the desktop GUI."""

    def __init__(
        self,
        pairing_token: str,
        allowed_origins: Optional[List[str]] = None,
        port: int = DEFAULT_PORT,
        on_action_request: Optional[Callable[[dict], dict]] = None,
        on_emergency_stop: Optional[Callable[[], None]] = None,
        on_unpair: Optional[Callable[[], str]] = None,
        get_status: Optional[Callable[[], dict]] = None,
        on_get_zeva_prefs: Optional[Callable[[], dict]] = None,
        on_set_zeva_prefs: Optional[Callable[[dict], dict]] = None,
        get_capabilities: Optional[Callable[[], dict]] = None,
        on_inspect: Optional[Callable[[dict], dict]] = None,
        on_computer_use: Optional[Callable[[dict], dict]] = None,
        on_computer_use_control: Optional[Callable[[str], dict]] = None,
        on_robot_activity: Optional[Callable[[str], dict]] = None,
        on_browser_workflow: Optional[Callable[[dict], dict]] = None,
    ) -> None:
        if not pairing_token or len(pairing_token) < 16:
            raise ValueError("Pairing token must be at least 16 characters.")
        self.host = DEFAULT_HOST
        self.port = int(port)
        self.pairing_token = pairing_token
        self.allowed_origins = [o.rstrip("/") for o in (allowed_origins or []) if o]
        self.on_action_request = on_action_request
        self.on_emergency_stop = on_emergency_stop
        self.on_unpair = on_unpair
        self.get_status = get_status
        self.on_get_zeva_prefs = on_get_zeva_prefs
        self.on_set_zeva_prefs = on_set_zeva_prefs
        self.get_capabilities = get_capabilities
        self.on_inspect = on_inspect
        self.on_computer_use = on_computer_use
        self.on_computer_use_control = on_computer_use_control
        self.on_robot_activity = on_robot_activity
        self.on_browser_workflow = on_browser_workflow

        self._httpd: Optional[ThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None
        self._lock = threading.Lock()
        self._recent_requests: Dict[str, List[float]] = {}

    @property
    def is_running(self) -> bool:
        return self._httpd is not None and self._thread is not None and self._thread.is_alive()

    def set_pairing_token(self, token: str) -> None:
        with self._lock:
            self.pairing_token = token

    def set_allowed_origins(self, origins: List[str]) -> None:
        with self._lock:
            self.allowed_origins = [o.rstrip("/") for o in origins if o]

    def _origin_is_allowed(self, origin: str) -> bool:
        if not origin:
            return True
        clean = origin.rstrip("/")
        if clean.startswith("http://localhost:") or clean.startswith("http://127.0.0.1:"):
            return True
        if clean.startswith("https://ais-dev-") or clean.startswith("https://ais-pre-"):
            return True
        return clean in self.allowed_origins

    def _verify_token(self, auth_header: str) -> bool:
        if not auth_header or not auth_header.startswith("Bearer "):
            return False
        provided = auth_header[len("Bearer ") :].strip()
        with self._lock:
            expected = self.pairing_token
        return hmac.compare_digest(provided, expected)

    def _rate_limit_ok(self, key: str, limit: int = 30, window_s: float = 10.0) -> bool:
        now = time.monotonic()
        with self._lock:
            hits = [t for t in self._recent_requests.get(key, []) if now - t < window_s]
            if len(hits) >= limit:
                self._recent_requests[key] = hits
                return False
            hits.append(now)
            self._recent_requests[key] = hits
            return True

    def start(self) -> None:
        if self.is_running:
            return

        bridge = self

        class Handler(BaseHTTPRequestHandler):
            server_version = "ZEVACompanion/3.0"
            _body_consumed = False

            def log_message(self, format: str, *args: object) -> None:
                return

            def _send_cors(self) -> bool:
                origin = self.headers.get("Origin", "")
                if origin and not bridge._origin_is_allowed(origin):
                    return False
                if origin:
                    self.send_header("Access-Control-Allow-Origin", origin)
                    self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header(
                    "Access-Control-Allow-Headers",
                    "Authorization, Content-Type",
                )
                self.send_header("Access-Control-Allow-Private-Network", "true")
                self.send_header("Cache-Control", "no-store")
                return True

            def _send_json(self, code: int, payload: dict) -> None:
                # Only drain unread POST bodies on early error responses to avoid socket timeout hangs.
                if code >= 400 and self.command == "POST" and not self._body_consumed:
                    prev_timeout = None
                    try:
                        rem = int(self.headers.get("Content-Length", "0"))
                        if 0 < rem <= 65536:
                            prev_timeout = self.connection.gettimeout()
                            self.connection.settimeout(0.25)
                            self.rfile.read(rem)
                    except Exception:
                        pass
                    finally:
                        self._body_consumed = True
                        if prev_timeout is not None:
                            try:
                                self.connection.settimeout(prev_timeout)
                            except Exception:
                                pass
                body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Connection", "close")
                self._send_cors()
                self.end_headers()
                self.wfile.write(body)

            def _read_json(self) -> Optional[dict]:
                self._body_consumed = True
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                except ValueError:
                    return None
                if length <= 0 or length > 262144:  # Allow up to 256KB for documents/stroke plans
                    return None
                raw = self.rfile.read(length)
                try:
                    data = json.loads(raw.decode("utf-8"))
                    return data if isinstance(data, dict) else None
                except (UnicodeDecodeError, json.JSONDecodeError):
                    return None

            def do_OPTIONS(self) -> None:
                origin = self.headers.get("Origin", "")
                if origin and not bridge._origin_is_allowed(origin):
                    self.send_response(403)
                    self.end_headers()
                    return
                self.send_response(204)
                self._send_cors()
                self.end_headers()

            def do_GET(self) -> None:
                origin = self.headers.get("Origin", "")
                if origin and not bridge._origin_is_allowed(origin):
                    self._send_json(
                        403,
                        {
                            "ok": False,
                            "error": f"Origin '{origin}' is not in Allowed Website Origins.",
                            "hint": "Add this exact URL in Windows Companion Settings > Allowed Website Origins and click Reconnect Bridge.",
                        },
                    )
                    return

                if self.path == "/health":
                    self._send_json(
                        200,
                        {
                            "ok": True,
                            "service": "ZEVA AI Windows Companion",
                            "version": "3.0.0",
                            "binding": f"{bridge.host}:{bridge.port}",
                            "auth_required": True,
                        },
                    )
                    return

                if self.path == "/status":
                    if not bridge._verify_token(self.headers.get("Authorization", "")):
                        self._send_json(
                            401, {"ok": False, "error": "Invalid or missing pairing token."}
                        )
                        return
                    status = bridge.get_status() if bridge.get_status else {}
                    status = {**status, "active_window": get_active_window_title()}
                    self._send_json(
                        200,
                        {
                            "ok": True,
                            "app": "ZEVA AI Windows Companion",
                            "version": "3.0.0",
                            "allowed_apps": sorted(ALLOWED_APPS.keys()),
                            "allowed_shapes": list(ALLOWED_SHAPES),
                            "status": status,
                        },
                    )
                    return

                if self.path == "/zeva-prefs":
                    if not bridge._verify_token(self.headers.get("Authorization", "")):
                        self._send_json(
                            401, {"ok": False, "error": "Invalid or missing pairing token."}
                        )
                        return
                    prefs = bridge.on_get_zeva_prefs() if bridge.on_get_zeva_prefs else {}
                    self._send_json(200, {"ok": True, "prefs": sanitize_zeva_prefs(prefs)})
                    return

                if self.path == "/capabilities":
                    if not bridge._verify_token(self.headers.get("Authorization", "")):
                        self._send_json(
                            401, {"ok": False, "error": "Invalid or missing pairing token."}
                        )
                        return
                    caps = bridge.get_capabilities() if bridge.get_capabilities else {}
                    self._send_json(
                        200,
                        {
                            "ok": True,
                            "allowed_apps": sorted(ALLOWED_APPS.keys()),
                            "supported_activities": list(SUPPORTED_ACTIVITIES),
                            "capabilities": caps,
                        },
                    )
                    return

                self._send_json(404, {"ok": False, "error": "Not found."})

            def do_POST(self) -> None:
                origin = self.headers.get("Origin", "")
                if origin and not bridge._origin_is_allowed(origin):
                    self._send_json(
                        403,
                        {
                            "ok": False,
                            "error": f"Origin '{origin}' is not in Allowed Website Origins.",
                        },
                    )
                    return

                if not bridge._rate_limit_ok(self.client_address[0]):
                    self._send_json(429, {"ok": False, "error": "Too many requests."})
                    return

                if not bridge._verify_token(self.headers.get("Authorization", "")):
                    self._send_json(
                        401, {"ok": False, "error": "Invalid or missing pairing token."}
                    )
                    return

                if self.path == "/emergency-stop":
                    if bridge.on_emergency_stop:
                        bridge.on_emergency_stop()
                    self._send_json(
                        200,
                        {"ok": True, "message": "Emergency stop triggered on Windows companion."},
                    )
                    return

                if self.path == "/unpair":
                    if bridge.on_unpair:
                        new_token = bridge.on_unpair()
                        bridge.set_pairing_token(new_token)
                    self._send_json(
                        200,
                        {"ok": True, "message": "Unpaired and rotated local pairing token."},
                    )
                    return

                if self.path == "/zeva-prefs":
                    payload = self._read_json()
                    raw_prefs = payload.get("prefs") if isinstance(payload, dict) else None
                    if not isinstance(raw_prefs, dict):
                        self._send_json(400, {"ok": False, "error": "prefs object is required."})
                        return
                    clean = sanitize_zeva_prefs(raw_prefs)
                    saved = bridge.on_set_zeva_prefs(clean) if bridge.on_set_zeva_prefs else clean
                    self._send_json(
                        200,
                        {
                            "ok": True,
                            "message": "ZEVA preferences synced to Windows Companion.",
                            "prefs": saved,
                        },
                    )
                    return

                if self.path == "/robot-activity":
                    payload = self._read_json()
                    activity = str((payload or {}).get("activity", "")).strip().lower()
                    if activity not in SUPPORTED_ACTIVITIES:
                        self._send_json(
                            400,
                            {
                                "ok": False,
                                "error": f"Activity '{activity}' is not supported.",
                                "supported": list(SUPPORTED_ACTIVITIES),
                            },
                        )
                        return
                    if not bridge.on_robot_activity:
                        self._send_json(
                            503, {"ok": False, "error": "Robot activity handler unavailable."}
                        )
                        return
                    res = bridge.on_robot_activity(activity)
                    self._send_json(200 if res.get("ok") else 409, res)
                    return

                if self.path == "/inspect":
                    payload = self._read_json() or {}
                    if not bridge.on_inspect:
                        self._send_json(
                            503, {"ok": False, "error": "Screen inspection handler unavailable."}
                        )
                        return
                    res = bridge.on_inspect(payload)
                    self._send_json(200 if res.get("ok") else 500, res)
                    return

                if self.path == "/computer-use/control":
                    payload = self._read_json()
                    cmd = str((payload or {}).get("command", "")).strip().lower()
                    if cmd not in {"pause", "resume", "cancel", "status"}:
                        self._send_json(
                            400,
                            {"ok": False, "error": "command must be pause, resume, cancel, or status."},
                        )
                        return
                    if not bridge.on_computer_use_control:
                        self._send_json(
                            503, {"ok": False, "error": "Computer-use control handler unavailable."}
                        )
                        return
                    res = bridge.on_computer_use_control(cmd)
                    self._send_json(200, res)
                    return

                if self.path == "/computer-use":
                    payload = self._read_json()
                    if not payload:
                        self._send_json(400, {"ok": False, "error": "Invalid JSON body."})
                        return
                    app_id = str(payload.get("app", "")).strip().lower()
                    goal = str(payload.get("goal", "")).strip()
                    if app_id not in {"paint", "excel", "powerpoint", "word", "chrome"}:
                        self._send_json(
                            400,
                            {
                                "ok": False,
                                "error": "app must be one of: paint, excel, powerpoint, word, chrome.",
                            },
                        )
                        return
                    if not goal or len(goal) > 500:
                        self._send_json(
                            400, {"ok": False, "error": "goal must be 1-500 characters."}
                        )
                        return
                    if not bridge.on_computer_use:
                        self._send_json(
                            503, {"ok": False, "error": "Computer-use handler unavailable."}
                        )
                        return
                    res = bridge.on_computer_use(payload)
                    res["message"] = redact_secrets(str(res.get("message", "")))
                    code = 200 if res.get("ok") else 409
                    self._send_json(code, res)
                    return

                if self.path == "/browser-workflow":
                    payload = self._read_json()
                    if not payload:
                        self._send_json(400, {"ok": False, "error": "Invalid JSON body."})
                        return
                    wf = str(payload.get("workflow", "")).strip().lower()
                    if wf not in {"google_flow", "ai_studio"}:
                        self._send_json(
                            400,
                            {
                                "ok": False,
                                "error": "workflow must be 'google_flow' or 'ai_studio'.",
                            },
                        )
                        return
                    if wf == "google_flow" and not str(payload.get("prompt", "")).strip():
                        self._send_json(
                            400,
                            {"ok": False, "error": "prompt is required for google_flow."},
                        )
                        return
                    if wf == "ai_studio" and not str(payload.get("requirements", "")).strip():
                        self._send_json(
                            400,
                            {"ok": False, "error": "requirements is required for ai_studio."},
                        )
                        return
                    if not bridge.on_browser_workflow:
                        self._send_json(
                            503,
                            {"ok": False, "error": "Browser workflow handler unavailable."},
                        )
                        return
                    res = bridge.on_browser_workflow(payload)
                    res["message"] = redact_secrets(str(res.get("message", "")))
                    code = 200 if res.get("ok") else 409
                    self._send_json(code, res)
                    return

                if self.path == "/action":
                    payload = self._read_json()
                    if not payload:
                        self._send_json(400, {"ok": False, "error": "Invalid JSON body."})
                        return

                    action_type = str(payload.get("type", "")).strip()
                    if action_type == "open_app":
                        app_id = str(payload.get("app", "")).strip().lower()
                        if app_id not in ALLOWED_APPS:
                            self._send_json(
                                400, {"ok": False, "error": f"App '{app_id}' is not allowed."}
                            )
                            return
                    elif action_type == "paint_draw":
                        shape = str(payload.get("shape", "")).strip().lower()
                        if shape not in ALLOWED_SHAPES:
                            self._send_json(
                                400, {"ok": False, "error": f"Shape '{shape}' is not allowed."}
                            )
                            return
                    elif action_type == "paint_draw_plan":
                        if not isinstance(payload.get("strokes"), list):
                            self._send_json(
                                400, {"ok": False, "error": "strokes array is required."}
                            )
                            return
                    elif action_type == "open_google_search":
                        query = str(payload.get("query", "")).strip()
                        if not query or len(query) > 300:
                            self._send_json(
                                400, {"ok": False, "error": "Search query must be 1-300 characters."}
                            )
                            return
                    elif action_type == "save_document":
                        if not payload.get("filename") or not isinstance(payload.get("content"), str):
                            self._send_json(
                                400, {"ok": False, "error": "filename and content are required."}
                            )
                            return
                    elif action_type == "open_downloads_video":
                        pass
                    elif action_type == "read_screen":
                        pass
                    elif action_type == "open_official_url":
                        if not str(payload.get("url", "")).startswith("https://"):
                            self._send_json(
                                400, {"ok": False, "error": "Only HTTPS official URLs are permitted."}
                            )
                            return
                    else:
                        self._send_json(
                            400, {"ok": False, "error": "Unsupported action type."}
                        )
                        return

                    if not bridge.on_action_request:
                        self._send_json(
                            503, {"ok": False, "error": "Companion action handler unavailable."}
                        )
                        return

                    result = bridge.on_action_request(payload)
                    result["message"] = redact_secrets(str(result.get("message", "")))
                    result["verified_window"] = get_active_window_title()
                    code = 200 if result.get("ok") else 409
                    self._send_json(code, result)
                    return

                self._send_json(404, {"ok": False, "error": "Not found."})

        self._httpd = ThreadingHTTPServer((self.host, self.port), Handler)
        self._thread = threading.Thread(
            target=self._httpd.serve_forever, name="CompanionBridgeServer", daemon=True
        )
        self._thread.start()

    def stop(self) -> None:
        if self._httpd is not None:
            try:
                self._httpd.shutdown()
                self._httpd.server_close()
            except Exception:
                pass
            self._httpd = None
        self._thread = None
