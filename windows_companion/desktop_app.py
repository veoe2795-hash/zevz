"""ZEVA AI Agent - Standalone Windows Desktop Companion Application (v3.0).

Key Features:
- Modern dark navy & cyan CustomTkinter interface.
- Animated floating mini robot overlay (floating motion, blinking eyes,
  animated speaking mouth, natural expressions, draggable circle, side
  conversation history + Minimize, Mute, Stop, Open Dashboard, Exit).
- First-run setup wizard for mic permissions, approved save folder, Gemini key
  (Windows Credential Manager), and website pairing.
- Hindi, Hinglish, Gujarati (gu-IN), and English voice recognition.
- Gemini AI integration with limited retry/backoff and safe offline fallback.
- Permission-based single screenshot capture (`read_screen`) + Paint drawing
  with exact vector preview & active window verification.
- Document editor detection (Word / LibreOffice Writer / Notepad fallback).
- Keyboard emergency stop shortcuts (Ctrl+Alt+Shift+X / Esc) + mouse failsafe.
- Editable Allowed Website Origins for local pairing (fixes HTTP 403 errors).
"""

from __future__ import annotations

import json
import math
import os
import queue
import secrets
import sqlite3
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from tkinter import filedialog
from typing import Any, Callable, Dict, List, Optional, Tuple

import customtkinter as ctk

from actions import (
    ALLOWED_APPS,
    ALLOWED_SHAPES,
    capture_screen_base64,
    draw_custom_plan_in_paint,
    draw_in_paint,
    find_document_editor,
    get_active_window_title,
    get_drawing_strokes,
    open_allowed_app,
    open_downloads_video,
    open_google_search,
    open_official_url,
    parse_offline_fallback_command,
    redact_secrets,
    save_document,
)
from browser_workflows import (
    OFFICIAL_AI_STUDIO_URL,
    OFFICIAL_FLOW_URL,
    run_ai_studio_workflow,
    run_google_flow_workflow,
)
from companion_server import CompanionBridgeServer, DEFAULT_PORT
from computer_use import ComputerUseEngine
from zeva_robot import (
    SUPPORTED_ACTIVITIES,
    ZevaMotionEngine,
    ZevaTrayController,
    clamp_overlay_coords,
    draw_zeva_robot,
    load_zeva_spec,
    map_agent_state_to_zeva,
    match_wake_phrase,
    parse_activity_command,
    sanitize_zeva_prefs,
)

APP_NAME = "ZEVA AI"
KEYRING_SERVICE = "MyAIAgentWindowsCompanion"
KEYRING_GEMINI_ACCOUNT = "gemini_api_key"
KEYRING_TOKEN_ACCOUNT = "pairing_token"
KEYRING_REMOTE_TOKEN_ACCOUNT = "remote_device_token"

# Dark Navy & Cyan Palette matching the website
BG_DEEP = "#050B18"
BG_PANEL = "#0A1428"
BG_CARD = "#0F1D38"
BORDER_SUBTLE = "#1E335A"
ELECTRIC_BLUE = "#2563EB"
ELECTRIC_BLUE_HOVER = "#1D4ED8"
CYAN_ACCENT = "#38BDF8"
TEXT_PRIMARY = "#E8EEFC"
TEXT_MUTED = "#8FA3C8"
DANGER_RED = "#DC2626"
DANGER_RED_HOVER = "#B91C1C"
SUCCESS_GREEN = "#16A34A"
WARN_AMBER = "#D97706"


def get_app_data_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA") or str(Path.home() / ".local" / "share")
    data_dir = Path(base) / "MyAIAgent"
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir


CONFIG_PATH = get_app_data_dir() / "config.json"
DB_PATH = get_app_data_dir() / "task_history.db"
LOG_PATH = get_app_data_dir() / "zeva.log"


def write_zeva_log(message: str) -> None:
    """Append a secret-redacted diagnostic line to zeva.log (max ~256 KB)."""
    try:
        if LOG_PATH.exists() and LOG_PATH.stat().st_size > 262_144:
            LOG_PATH.write_text("", encoding="utf-8")
        ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with open(LOG_PATH, "a", encoding="utf-8") as fh:
            fh.write(f"[{ts}] {redact_secrets(message)}\n")
    except Exception:
        pass


class TaskHistoryStore:
    """Lightweight local SQLite store for task history (redacts secrets)."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        self._init_db()

    def _init_db(self) -> None:
        with self._lock, sqlite3.connect(self.db_path) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    created_at TEXT NOT NULL,
                    source TEXT NOT NULL,
                    user_text TEXT NOT NULL,
                    action_type TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    status TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def add(self, source: str, user_text: str, action_type: str, summary: str, status: str) -> None:
        with self._lock, sqlite3.connect(self.db_path) as conn:
            conn.execute(
                """
                INSERT INTO tasks (created_at, source, user_text, action_type, summary, status)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                    source,
                    redact_secrets(user_text)[:250],
                    action_type,
                    redact_secrets(summary)[:400],
                    status,
                ),
            )
            conn.commit()

    def list_recent(self, limit: int = 100) -> List[Tuple[Any, ...]]:
        with self._lock, sqlite3.connect(self.db_path) as conn:
            cur = conn.execute(
                """
                SELECT created_at, source, user_text, action_type, summary, status
                FROM tasks ORDER BY id DESC LIMIT ?
                """,
                (limit,),
            )
            return cur.fetchall()

    def clear(self) -> None:
        with self._lock, sqlite3.connect(self.db_path) as conn:
            conn.execute("DELETE FROM tasks")
            conn.commit()


def default_save_folder() -> str:
    docs = Path.home() / "Documents" / "MyAIAgent"
    return str(docs)


def load_config() -> dict:
    defaults = {
        "companion_port": DEFAULT_PORT,
        "language": "hi-IN",
        "voice_style": "Friendly",
        "answer_length": "short",
        "require_approval": True,
        "speak_responses": True,
        "use_online_hindi_tts": True,
        "mic_sensitivity": 300,
        "silence_duration_sec": 0.65,
        "approved_save_folder": default_save_folder(),
        "floating_widget_enabled": True,
        "remote_relay_url": "",
        "first_run_done": False,
        "permissions": {
            "allow_paint_control": True,
            "allow_document_save": True,
            "allow_downloads_video": True,
            "allow_screen_read": True,
            "allow_remote_tasks": False,
        },
        "allowed_origins": ["http://localhost:3000", "http://127.0.0.1:3000"],
        "zeva_prefs": {
            "size": 1.0,
            "glowIntensity": 0.78,
            "eyeColor": "cyan",
            "accentColor": "cyan_purple",
            "motionMode": "normal",
            "movementSpeed": 0.8,
            "hoverEnabled": True,
            "roamingEnabled": True,
            "pointerTracking": True,
            "alwaysOnTop": True,
            "transparentBg": True,
            "reducedMotion": False,
            "personalityMode": "friendly",
            "emotionAdaptation": True,
            "wakeMode": "push_to_talk",
            "speechRate": 1.0,
        },
    }
    if CONFIG_PATH.exists():
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as fh:
                loaded = json.load(fh)
            if isinstance(loaded, dict):
                perms = loaded.get("permissions")
                for k, v in loaded.items():
                    if k in ("gemini_api_key", "pairing_token", "remote_device_token", "permissions"):
                        continue
                    defaults[k] = v
                if isinstance(perms, dict):
                    defaults["permissions"].update(perms)
        except Exception:
            pass
    return defaults


def save_config(cfg: dict) -> None:
    safe_cfg = {
        k: v
        for k, v in cfg.items()
        if k not in ("gemini_api_key", "pairing_token", "remote_device_token")
    }
    with open(CONFIG_PATH, "w", encoding="utf-8") as fh:
        json.dump(safe_cfg, fh, indent=2, ensure_ascii=False)


def get_secret(account: str) -> str:
    try:
        import keyring  # type: ignore

        return keyring.get_password(KEYRING_SERVICE, account) or ""
    except Exception:
        return ""


def set_secret(account: str, value: str) -> Tuple[bool, str]:
    try:
        import keyring  # type: ignore

        if not value:
            try:
                keyring.delete_password(KEYRING_SERVICE, account)
            except Exception:
                pass
            return True, "Credential removed from Windows Credential Manager."
        keyring.set_password(KEYRING_SERVICE, account, value)
        return True, "Saved securely in Windows Credential Manager."
    except Exception as exc:
        return False, f"Credential storage failed: {exc}"


class RemoteRelayClient:
    """Optional outbound HTTPS polling client for paired remote tasks.

    Never opens inbound ports on the user's PC.
    """

    def __init__(
        self,
        get_relay_url: Callable[[], str],
        get_token: Callable[[], str],
        is_enabled: Callable[[], bool],
        get_state: Callable[[], str],
        on_task: Callable[[dict], Tuple[bool, str, str, dict]],
        on_cancel: Callable[[str], None],
        on_status: Callable[[str], None],
    ) -> None:
        self._get_relay_url = get_relay_url
        self._get_token = get_token
        self._is_enabled = is_enabled
        self._get_state = get_state
        self._on_task = on_task
        self._on_cancel = on_cancel
        self._on_status = on_status
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, name="RemoteRelayPoller", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    def _http_json(self, method: str, url: str, token: str, body: Optional[dict] = None) -> dict:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "User-Agent": "ZEVAAIWindowsCompanion/3.0",
            },
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}

    def _loop(self) -> None:
        last_heartbeat = 0.0
        while not self._stop.is_set():
            base = self._get_relay_url().strip().rstrip("/")
            token = self._get_token().strip()
            enabled = self._is_enabled()

            if not enabled or not base.startswith("https://") or not token:
                self._stop.wait(4.0)
                continue

            now = time.monotonic()
            if now - last_heartbeat >= 15.0:
                try:
                    self._http_json(
                        "POST",
                        f"{base}/api/remote/devices/heartbeat",
                        token,
                        {
                            "activeWindow": get_active_window_title(),
                            "agentState": self._get_state(),
                        },
                    )
                    last_heartbeat = now
                except Exception:
                    self._on_status("Remote Relay: Waiting for connection")

            try:
                res = self._http_json("GET", f"{base}/api/remote/tasks/poll", token)
                for cid in res.get("cancelIds", []) or []:
                    self._on_cancel(str(cid))
                for task in res.get("tasks", []) or []:
                    task_id = str(task.get("id", ""))
                    if not task_id:
                        continue
                    self._on_status("Remote Relay: Task received")
                    ok, msg, verified_win, extra = self._on_task(task)
                    result_body: Dict[str, Any] = {
                        "ok": ok,
                        "status": "completed" if ok else "failed",
                        "message": redact_secrets(msg),
                        "verifiedWindow": verified_win,
                    }
                    if extra.get("screenshot_base64"):
                        result_body["resultFileName"] = "approved-screen.jpg"
                        result_body["resultFileMime"] = str(extra.get("screenshot_mime") or "image/jpeg")
                        result_body["resultFileBase64"] = str(extra["screenshot_base64"])
                    try:
                        self._http_json(
                            "POST",
                            f"{base}/api/remote/tasks/{task_id}/result",
                            token,
                            result_body,
                        )
                    except Exception:
                        pass
                self._on_status("Remote Relay: Connected")
            except urllib.error.HTTPError as exc:
                if exc.code == 401:
                    self._on_status("Remote Relay: Token rejected/revoked")
                    self._stop.wait(10.0)
                    continue
            except Exception:
                self._on_status("Remote Relay: Offline")

            self._stop.wait(4.0)

    def push_sync(
        self,
        conversation: Optional[Dict[str, str]] = None,
        event: Optional[Dict[str, str]] = None,
    ) -> None:
        """Non-blocking outbound sync of real conversations, task events, and errors to the website."""
        base = self._get_relay_url().strip().rstrip("/")
        token = self._get_token().strip()
        if not self._is_enabled() or not base.startswith("https://") or not token:
            return
        body: Dict[str, Any] = {
            "activeWindow": get_active_window_title(),
            "agentState": self._get_state(),
        }
        if conversation and str(conversation.get("text", "")).strip():
            body["conversation"] = {
                "role": str(conversation.get("role", "assistant")),
                "text": redact_secrets(str(conversation.get("text", "")))[:1200],
                "source": str(conversation.get("source", "Windows Companion"))[:40],
            }
        if event and str(event.get("title", "")).strip():
            body["event"] = {
                "kind": str(event.get("kind", "status")),
                "severity": str(event.get("severity", "info")),
                "title": redact_secrets(str(event.get("title", "")))[:120],
                "detail": redact_secrets(str(event.get("detail", "")))[:500],
            }

        def _send() -> None:
            try:
                self._http_json("POST", f"{base}/api/remote/sync", token, body)
            except Exception:
                pass

        threading.Thread(target=_send, name="RemoteSyncPush", daemon=True).start()


def _call_with_retry(fn: Callable[[], Any], max_attempts: int = 3) -> Any:
    """Retry transient Gemini 429/503 errors with short exponential backoff."""
    delay = 0.8
    last_exc: Optional[Exception] = None
    for attempt in range(max_attempts):
        try:
            return fn()
        except Exception as exc:
            last_exc = exc
            msg = str(exc).lower()
            is_transient = any(tok in msg for tok in ("429", "503", "quota", "unavailable", "resource_exhausted", "overloaded"))
            if not is_transient or attempt >= max_attempts - 1:
                raise
            time.sleep(delay)
            delay = min(4.0, delay * 2.0)
    if last_exc:
        raise last_exc


def parse_command_with_gemini(
    api_key: str,
    user_text: str,
    voice_style: str = "Friendly",
    answer_length: str = "short",
    language: str = "hi-IN",
) -> dict:
    if not api_key:
        raise RuntimeError(
            "Gemini API key is not configured. Open Settings to store it securely."
        )

    from google import genai  # type: ignore
    from google.genai import types  # type: ignore

    client = genai.Client(api_key=api_key)
    length_rule = (
        "Provide clear, detailed answers in response_hi."
        if answer_length == "detailed"
        else "Keep response_hi short and direct (1-2 sentences)."
    )
    lang_rule = (
        "Reply in natural Gujarati script (ગુજરાતી) inside response_hi."
        if language == "gu-IN"
        else "Reply in simple natural Hindi (Devanagari script) or warm Hinglish matching the user."
    )

    system_prompt = f"""You are "My AI Agent", a warm, caring, respectful Windows desktop assistant for Hindi, Hinglish, Gujarati, and English speakers.
Voice style: {voice_style}. {length_rule} {lang_rule}
Respond empathetically without claiming human feelings.
Classify the request into ONE strictly allowlisted JSON object:
- action_type: "open_app" | "paint_draw" | "web_search" | "answer_question" | "open_downloads_video" | "read_screen" | "unsupported"
- target_app: "paint" | "chrome" | "notepad" | "calculator" | ""
- draw_shape: "house" | "house_scene" | "tree" | "car" | "flower" | "star" | "circle" | "square" | "line" | ""
- search_query: string
- video_name: string (optional filename hint for open_downloads_video)
- response_hi: warm spoken reply in the user's preferred language
- response_en: concise English reply
- plan_summary: one short sentence describing the planned step
"""
    model_name = (
        (os.environ.get("GEMINI_TEXT_MODEL", "gemini-helium").strip() or "gemini-helium")
        if answer_length == "detailed"
        else (os.environ.get("GEMINI_FAST_TEXT_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite")
    )

    def _build_config(include_thinking: bool) -> Any:
        cfg_kwargs: dict = {
            "system_instruction": system_prompt,
            "response_mime_type": "application/json",
        }
        if include_thinking and hasattr(types, "ThinkingConfig"):
            cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="minimal")
        if "gemini-helium" not in model_name:
            cfg_kwargs["temperature"] = 0.1
        return types.GenerateContentConfig(**cfg_kwargs)

    def _invoke() -> Any:
        try:
            return client.models.generate_content(
                model=model_name,
                contents=user_text,
                config=_build_config(include_thinking=answer_length != "detailed"),
            )
        except Exception as exc:
            if "thinking" in str(exc).lower():
                return client.models.generate_content(
                    model=model_name,
                    contents=user_text,
                    config=_build_config(include_thinking=False),
                )
            raise

    response = _call_with_retry(_invoke)
    raw = (response.text or "").strip()
    data = json.loads(raw)
    return data if isinstance(data, dict) else {}


def summarize_search_with_gemini(api_key: str, query: str, language: str = "hi-IN") -> Tuple[str, List[str]]:
    from google import genai  # type: ignore
    from google.genai import types  # type: ignore

    client = genai.Client(api_key=api_key)
    model_name = (
        os.environ.get("GEMINI_FAST_TEXT_MODEL", "gemini-3.5-flash-lite").strip()
        or "gemini-3.5-flash-lite"
    )
    reply_lang = "simple Gujarati" if language == "gu-IN" else "simple Hindi"

    def _build_search_config(include_thinking: bool) -> Any:
        cfg_kwargs: dict = {
            "tools": [types.Tool(google_search=types.GoogleSearch())],
        }
        if include_thinking and hasattr(types, "ThinkingConfig"):
            cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="minimal")
        if "gemini-helium" not in model_name:
            cfg_kwargs["temperature"] = 0.2
        return types.GenerateContentConfig(**cfg_kwargs)

    def _invoke() -> Any:
        try:
            return client.models.generate_content(
                model=model_name,
                contents=f"Search and give a crisp 1-2 sentence factual answer in {reply_lang} for: {query}",
                config=_build_search_config(include_thinking=True),
            )
        except Exception as exc:
            if "thinking" in str(exc).lower():
                return client.models.generate_content(
                    model=model_name,
                    contents=f"Search and give a crisp 1-2 sentence factual answer in {reply_lang} for: {query}",
                    config=_build_search_config(include_thinking=False),
                )
            raise

    response = _call_with_retry(_invoke)
    summary = (response.text or "").strip()
    urls: List[str] = []
    for cand in getattr(response, "candidates", None) or []:
        meta = getattr(cand, "grounding_metadata", None)
        if not meta:
            continue
        for ch in getattr(meta, "grounding_chunks", None) or []:
            web = getattr(ch, "web", None)
            uri = getattr(web, "uri", None) if web else None
            if uri and uri not in urls:
                urls.append(uri)
    return summary, urls


class ApprovalDialog(ctk.CTkToplevel):
    """Modal preview & explicit approval dialog shown before desktop actions."""

    def __init__(self, parent: ctk.CTk, action: dict, on_decision: Callable[[bool], None]) -> None:
        super().__init__(parent)
        self.title("Action Approval Required")
        self.geometry("560x540")
        self.configure(fg_color=BG_DEEP)
        self.resizable(False, False)
        self.transient(parent)
        self.grab_set()
        self._on_decision = on_decision
        self._decided = False

        action_type = str(action.get("type", ""))
        detail_text = ""
        if action_type == "open_app":
            app_id = str(action.get("app", ""))
            detail_text = f"Open allowlisted app: {ALLOWED_APPS.get(app_id, {}).get('label', app_id)}"
        elif action_type == "paint_draw":
            shape = str(action.get("shape", "house"))
            detail_text = f"Open MS Paint and draw exact preview: {shape.replace('_', ' ').title()}"
        elif action_type == "paint_draw_plan":
            detail_text = f"Open MS Paint and draw approved custom plan: {action.get('title', 'Drawing')}"
        elif action_type == "open_google_search":
            detail_text = f"Open Google Search for: {action.get('query', '')}"
        elif action_type == "save_document":
            detail_text = f"Save document '{action.get('filename', '')}' to your approved folder."
        elif action_type == "open_downloads_video":
            hint = action.get("video_name") or "latest video"
            detail_text = f"Open Downloads folder and play: {hint}"
        elif action_type == "open_official_url":
            detail_text = f"Open official HTTPS site: {action.get('url', '')}"
        elif action_type == "read_screen":
            detail_text = "Capture ONE screenshot of your visible screen to explain it (never reads passwords/OTPs)."
        else:
            detail_text = f"Action: {action_type}"

        ctk.CTkLabel(
            self,
            text="Approve Desktop Action",
            font=ctk.CTkFont(size=20, weight="bold"),
            text_color=TEXT_PRIMARY,
        ).pack(pady=(20, 4), padx=24, anchor="w")

        ctk.CTkLabel(
            self,
            text=f"Requested by: {action.get('source', 'Desktop App')}",
            font=ctk.CTkFont(size=12),
            text_color=TEXT_MUTED,
        ).pack(padx=24, anchor="w")

        info_frame = ctk.CTkFrame(self, fg_color=BG_CARD, border_color=BORDER_SUBTLE, border_width=1)
        info_frame.pack(fill="x", padx=24, pady=12)
        ctk.CTkLabel(
            info_frame,
            text=detail_text,
            font=ctk.CTkFont(size=14, weight="bold"),
            text_color=CYAN_ACCENT,
            wraplength=480,
            justify="left",
        ).pack(padx=16, pady=12, anchor="w")

        if action_type in ("paint_draw", "paint_draw_plan"):
            ctk.CTkLabel(
                self,
                text="Exact Drawing Preview (move mouse to top-left corner anytime to abort):",
                font=ctk.CTkFont(size=12),
                text_color=TEXT_MUTED,
            ).pack(padx=24, anchor="w")

            canvas = ctk.CTkCanvas(
                self,
                width=490,
                height=265,
                bg="#FFFFFF",
                highlightthickness=1,
                highlightbackground=BORDER_SUBTLE,
            )
            canvas.pack(padx=24, pady=10)
            try:
                strokes = (
                    action.get("strokes", [])
                    if action_type == "paint_draw_plan"
                    else get_drawing_strokes(str(action.get("shape", "house")).lower())
                )
                for stroke in strokes:
                    pts = stroke.get("points", [])
                    color = str(stroke.get("color", "#2563EB"))
                    flat: List[float] = []
                    for px, py in pts:
                        flat.append((float(px) / 1000.0) * 490.0)
                        flat.append((float(py) / 600.0) * 265.0)
                    if len(flat) >= 4:
                        canvas.create_line(*flat, fill=color, width=3, smooth=False)
            except Exception:
                pass
        else:
            ctk.CTkLabel(
                self,
                text="Safety lock: only allowlisted actions run. No shell commands, no admin rights, and no passwords/OTPs are ever accessed or logged.",
                font=ctk.CTkFont(size=13),
                text_color=TEXT_MUTED,
                wraplength=490,
                justify="left",
            ).pack(padx=24, pady=14, anchor="w")

        btn_row = ctk.CTkFrame(self, fg_color="transparent")
        btn_row.pack(fill="x", padx=24, pady=(14, 22), side="bottom")
        ctk.CTkButton(
            btn_row,
            text="Deny",
            fg_color="#1E293B",
            hover_color="#334155",
            text_color=TEXT_PRIMARY,
            height=42,
            command=lambda: self._finish(False),
        ).pack(side="left", expand=True, fill="x", padx=(0, 8))
        ctk.CTkButton(
            btn_row,
            text="Approve & Run",
            fg_color=ELECTRIC_BLUE,
            hover_color=ELECTRIC_BLUE_HOVER,
            text_color="#FFFFFF",
            height=42,
            command=lambda: self._finish(True),
        ).pack(side="right", expand=True, fill="x", padx=(8, 0))
        self.protocol("WM_DELETE_WINDOW", lambda: self._finish(False))

    def _finish(self, approved: bool) -> None:
        if self._decided:
            return
        self._decided = True
        self._on_decision(approved)
        self.destroy()


class FloatingAgentWidget(ctk.CTkToplevel):
    """Living vector-rendered floating desktop ZEVA robot overlay for Windows.

    - Smooth independent roaming via ZevaMotionEngine (never moves OS mouse cursor).
    - Blinking eyes, moving pupils, speech-driven mouth, head tilt, torso, arms,
      and playful activities (dance, spin, wave, funny face, celebrate, sleep, wake).
    - Transparent background chroma key on Windows (#010203 — distinct from dark visor).
    - Debounced single-click opens compact panel; double-click opens full dashboard.
    - Consent-only: NEVER listens secretly.
    """

    WIDGET_SIZE = 116
    TRANSPARENT_KEY = "#010203"

    def __init__(self, app: "MyAIAgentDesktopApp") -> None:
        super().__init__(app)
        self.app = app
        self.title("ZEVA Living Desktop Robot")
        self.overrideredirect(True)
        self._zeva_spec = load_zeva_spec()

        prefs = self.app.config.get("zeva_prefs", {})
        always_on_top = bool(prefs.get("alwaysOnTop", True))
        self.attributes("-topmost", always_on_top)

        self._use_transparent = sys.platform == "win32" and bool(prefs.get("transparentBg", True))
        self._bg_key = self.TRANSPARENT_KEY if self._use_transparent else BG_DEEP
        self.configure(fg_color=self._bg_key)
        if self._use_transparent:
            try:
                self.wm_attributes("-transparentcolor", self.TRANSPARENT_KEY)
            except Exception:
                self._bg_key = BG_DEEP
                self._use_transparent = False
                self.configure(fg_color=BG_DEEP)

        try:
            sw = max(640, self.winfo_screenwidth())
            sh = max(480, self.winfo_screenheight())
        except Exception:
            sw, sh = 1280, 720

        init_x = max(20, sw - self.WIDGET_SIZE - 48)
        init_y = max(40, sh - self.WIDGET_SIZE - 120)
        self.motion = ZevaMotionEngine(
            home_x=init_x,
            home_y=init_y,
            widget_w=self.WIDGET_SIZE,
            widget_h=self.WIDGET_SIZE,
            screen_w=sw,
            screen_h=sh,
            spec=self._zeva_spec,
        )
        self.geometry(f"{self.WIDGET_SIZE}x{self.WIDGET_SIZE}+{int(self.motion.x)}+{int(self.motion.y)}")

        self._drag_x = 0
        self._drag_y = 0
        self._moved = False
        self._dragging = False
        self._click_timer: Optional[str] = None
        self._phase = 0.0
        self._blink_timer = 0
        self._last_tick = time.monotonic()
        self._last_geom: Tuple[int, int] = (int(self.motion.x), int(self.motion.y))
        self._panel: Optional[ctk.CTkToplevel] = None

        self.canvas = ctk.CTkCanvas(
            self,
            width=self.WIDGET_SIZE,
            height=self.WIDGET_SIZE,
            bg=self._bg_key,
            highlightthickness=0,
            bd=0,
        )
        self.canvas.pack(fill="both", expand=True)
        self.canvas.bind("<ButtonPress-1>", self._on_press)
        self.canvas.bind("<B1-Motion>", self._on_drag)
        self.canvas.bind("<ButtonRelease-1>", self._on_release)
        self.canvas.bind("<Double-Button-1>", self._on_double_click)
        self.canvas.bind("<Button-3>", self._show_context_menu)

        self._tick()

    def apply_prefs(self) -> None:
        prefs = self.app.config.get("zeva_prefs", {})
        try:
            self.attributes("-topmost", bool(prefs.get("alwaysOnTop", True)))
        except Exception:
            pass
        if sys.platform == "win32":
            want_trans = bool(prefs.get("transparentBg", True))
            try:
                if want_trans:
                    self.wm_attributes("-transparentcolor", self.TRANSPARENT_KEY)
                    self._bg_key = self.TRANSPARENT_KEY
                else:
                    self.wm_attributes("-transparentcolor", "")
                    self._bg_key = BG_DEEP
                self.configure(fg_color=self._bg_key)
                self.canvas.configure(bg=self._bg_key)
            except Exception:
                pass

    def trigger_activity(self, activity_id: str) -> Optional[str]:
        return self.motion.trigger_activity(activity_id)

    def _open_dashboard(self) -> None:
        self._close_panel()
        try:
            self.app.deiconify()
            self.app.lift()
            self.app.focus_force()
        except Exception:
            pass

    def _show_context_menu(self, event: Any) -> None:
        try:
            import tkinter as tk

            menu = tk.Menu(
                self,
                tearoff=0,
                bg=BG_PANEL,
                fg=TEXT_PRIMARY,
                activebackground=ELECTRIC_BLUE,
                activeforeground="#FFFFFF",
            )
            menu.add_command(label="Open Full Dashboard", command=self._open_dashboard)
            menu.add_command(label="Compact Panel", command=self._toggle_panel)
            menu.add_command(label="Listen / Talk", command=self.app.toggle_listening)
            menu.add_separator()

            acts = tk.Menu(
                menu,
                tearoff=0,
                bg=BG_PANEL,
                fg=TEXT_PRIMARY,
                activebackground=ELECTRIC_BLUE,
                activeforeground="#FFFFFF",
            )
            for label, aid in [
                ("Dance", "dance"),
                ("Spin", "spin"),
                ("Wave", "wave"),
                ("Funny Face", "funny_face"),
                ("Celebrate", "celebrate"),
                ("Happy Jump", "happy_jump"),
                ("Hover Around", "hover_around"),
                ("Return Home", "return_home"),
            ]:
                acts.add_command(
                    label=label,
                    command=lambda a=aid: self.app.trigger_robot_activity(a),
                )
            menu.add_cascade(label="Activities", menu=acts)

            roaming_on = bool(self.app.config.get("zeva_prefs", {}).get("roamingEnabled", True))
            menu.add_command(
                label="Pause Roaming" if roaming_on else "Enable Roaming",
                command=self.app.toggle_roaming,
            )
            menu.add_command(
                label="Wake Up ZEVA" if self.app.zeva_sleeping else "Sleep Mode",
                command=self.app.toggle_sleep,
            )
            menu.add_command(
                label="Unmute" if self.app.muted else "Mute",
                command=self.app.toggle_mute,
            )
            menu.add_command(
                label="Resume" if self.app.paused else "Pause",
                command=self.app.toggle_pause,
            )
            menu.add_separator()
            menu.add_command(label="EMERGENCY STOP", command=self.app.trigger_emergency_stop)
            menu.add_command(label="Hide Floating Robot", command=self.destroy)
            menu.tk_popup(event.x_root, event.y_root)
        except Exception:
            pass

    def _on_press(self, event: Any) -> None:
        self._drag_x = event.x
        self._drag_y = event.y
        self._moved = False
        self._dragging = True

    def _on_drag(self, event: Any) -> None:
        dx = event.x - self._drag_x
        dy = event.y - self._drag_y
        if abs(dx) > 3 or abs(dy) > 3:
            self._moved = True
        if not self._moved:
            return
        x = self.winfo_x() + dx
        y = self.winfo_y() + dy
        try:
            sw = self.winfo_screenwidth()
            sh = self.winfo_screenheight()
            self.motion.set_screen_bounds(sw, sh)
        except Exception:
            pass
        cx, cy = self.motion.set_home(x, y)
        self.geometry(f"+{cx}+{cy}")
        self._last_geom = (cx, cy)
        if self._panel and self._panel.winfo_exists():
            px, py = self._panel_coords(cx, cy)
            self._panel.geometry(f"+{px}+{py}")

    def _on_release(self, _event: Any) -> None:
        self._dragging = False
        if not self._moved:
            if self._click_timer is not None:
                try:
                    self.after_cancel(self._click_timer)
                except Exception:
                    pass
            # Debounce single-click so double-click opens dashboard cleanly
            self._click_timer = self.after(230, self._deferred_single_click)

    def _deferred_single_click(self) -> None:
        self._click_timer = None
        if self.winfo_exists():
            self._toggle_panel()

    def _on_double_click(self, _event: Any) -> None:
        if self._click_timer is not None:
            try:
                self.after_cancel(self._click_timer)
            except Exception:
                pass
            self._click_timer = None
        self._open_dashboard()

    def _panel_coords(self, rx: int, ry: int) -> Tuple[int, int]:
        pw, ph = 330, 392
        try:
            sw = self.winfo_screenwidth()
            sh = self.winfo_screenheight()
        except Exception:
            sw, sh = 1280, 720
        px = rx - pw - 10 if rx + self.WIDGET_SIZE + pw + 20 > sw else rx + self.WIDGET_SIZE + 10
        py = max(12, min(sh - ph - 16, ry - 60))
        return max(12, px), py

    def _toggle_panel(self) -> None:
        if self._panel and self._panel.winfo_exists():
            self._close_panel()
            return
        panel = ctk.CTkToplevel(self)
        panel.overrideredirect(True)
        panel.attributes("-topmost", True)
        panel.configure(fg_color=BG_PANEL, border_width=1, border_color=BORDER_SUBTLE)
        px, py = self._panel_coords(self.winfo_x(), self.winfo_y())
        panel.geometry(f"330x392+{px}+{py}")
        self._panel = panel

        top = ctk.CTkFrame(panel, fg_color="transparent")
        top.pack(fill="x", padx=12, pady=(10, 4))
        state_txt = "Sleeping" if self.app.zeva_sleeping else self.app.agent_state.title()
        ctk.CTkLabel(
            top,
            text=f"ZEVA AI · {state_txt}",
            font=ctk.CTkFont(size=13, weight="bold"),
            text_color=CYAN_ACCENT,
        ).pack(side="left")
        ctk.CTkButton(
            top, text="—", width=28, height=24, fg_color=BG_CARD, command=self._close_panel
        ).pack(side="right")

        hist = ctk.CTkTextbox(
            panel, height=112, fg_color=BG_CARD, border_color=BORDER_SUBTLE, border_width=1, text_color=TEXT_PRIMARY
        )
        hist.pack(fill="x", padx=12, pady=(2, 8))
        recent = self.app.chat_history[-6:]
        if not recent:
            hist.insert("1.0", "Namaste! Single-click opens this panel; double-click opens the full ZEVA dashboard.")
        else:
            for role, text in recent:
                prefix = "You: " if role == "user" else "ZEVA: "
                hist.insert("end", f"{prefix}{text[:110]}\n")
        hist.configure(state="disabled")

        row1 = ctk.CTkFrame(panel, fg_color="transparent")
        row1.pack(fill="x", padx=12, pady=3)
        ctk.CTkButton(
            row1,
            text="Stop Listening" if self.app.listening else "Listen (Mic)",
            height=34,
            fg_color=ELECTRIC_BLUE,
            hover_color=ELECTRIC_BLUE_HOVER,
            command=lambda: [self.app.toggle_listening(), self._close_panel()],
        ).pack(side="left", expand=True, fill="x", padx=(0, 4))
        ctk.CTkButton(
            row1,
            text="Unmute" if self.app.muted else "Mute",
            height=34,
            width=72,
            fg_color=WARN_AMBER if self.app.muted else BG_CARD,
            hover_color="#1A2D54",
            command=lambda: [self.app.toggle_mute(), self._close_panel()],
        ).pack(side="right")

        row2 = ctk.CTkFrame(panel, fg_color="transparent")
        row2.pack(fill="x", padx=12, pady=3)
        ctk.CTkButton(
            row2,
            text="Wake" if self.app.zeva_sleeping else "Sleep",
            height=32,
            fg_color=BG_CARD,
            hover_color="#1A2D54",
            command=lambda: [self.app.toggle_sleep(), self._close_panel()],
        ).pack(side="left", expand=True, fill="x", padx=(0, 3))
        ctk.CTkButton(
            row2,
            text="Resume" if self.app.paused else "Pause",
            height=32,
            fg_color=BG_CARD,
            hover_color="#1A2D54",
            command=lambda: [self.app.toggle_pause(), self._close_panel()],
        ).pack(side="left", expand=True, fill="x", padx=3)
        ctk.CTkButton(
            row2,
            text="Dashboard",
            height=32,
            fg_color=BG_CARD,
            hover_color="#1A2D54",
            command=self._open_dashboard,
        ).pack(side="right", expand=True, fill="x", padx=(3, 0))

        # Quick living robot activity strip
        act_lbl = ctk.CTkLabel(panel, text="Robot Activities", font=ctk.CTkFont(size=11), text_color=TEXT_MUTED)
        act_lbl.pack(anchor="w", padx=12, pady=(6, 2))
        act_row = ctk.CTkFrame(panel, fg_color="transparent")
        act_row.pack(fill="x", padx=12, pady=(0, 4))
        for label, aid in [
            ("Dance", "dance"),
            ("Spin", "spin"),
            ("Wave", "wave"),
            ("Funny", "funny_face"),
            ("Party", "celebrate"),
        ]:
            ctk.CTkButton(
                act_row,
                text=label,
                height=28,
                width=54,
                font=ctk.CTkFont(size=11),
                fg_color=BG_CARD,
                hover_color=ELECTRIC_BLUE,
                command=lambda a=aid: self.app.trigger_robot_activity(a),
            ).pack(side="left", expand=True, padx=1)

        inspect_row = ctk.CTkFrame(panel, fg_color="transparent")
        inspect_row.pack(fill="x", padx=12, pady=3)
        ctk.CTkButton(
            inspect_row,
            text="Inspect Screen (Computer-Use)",
            height=30,
            fg_color="#16284A",
            hover_color=ELECTRIC_BLUE,
            command=lambda: [self.app.inspect_screen_from_ui(), self._close_panel()],
        ).pack(fill="x")

        row3 = ctk.CTkFrame(panel, fg_color="transparent")
        row3.pack(fill="x", padx=12, pady=(6, 10))
        ctk.CTkButton(
            row3,
            text="Emergency Stop",
            height=32,
            fg_color=DANGER_RED,
            hover_color=DANGER_RED_HOVER,
            command=lambda: [self.app.trigger_emergency_stop(), self._close_panel()],
        ).pack(side="left", expand=True, fill="x", padx=(0, 4))
        ctk.CTkButton(
            row3,
            text="Hide",
            height=32,
            width=72,
            fg_color="#1E293B",
            hover_color="#334155",
            command=lambda: [self._close_panel(), self.destroy()],
        ).pack(side="right")

    def _close_panel(self) -> None:
        if self._panel and self._panel.winfo_exists():
            self._panel.destroy()
            self._panel = None

    def _compute_pupil_offset(self, prefs: Dict[str, Any], sleeping: bool) -> Tuple[float, float]:
        if sleeping or not prefs.get("pointerTracking", True) or prefs.get("reducedMotion", False):
            return (0.0, 0.0)
        try:
            px = self.winfo_pointerx()
            py = self.winfo_pointery()
            cx = self.winfo_x() + self.WIDGET_SIZE / 2.0
            cy = self.winfo_y() + self.WIDGET_SIZE / 2.0
            dx = (px - cx) / 260.0
            dy = (py - cy) / 220.0
            return (max(-1.0, min(1.0, dx)), max(-1.0, min(1.0, dy)))
        except Exception:
            return (0.0, 0.0)

    def _tick(self) -> None:
        if not self.winfo_exists():
            return
        now = time.monotonic()
        dt = max(0.016, min(0.2, now - self._last_tick))
        self._last_tick = now

        prefs = self.app.config.get("zeva_prefs", {})
        speed = float(prefs.get("movementSpeed", 0.8))
        sleeping = bool(getattr(self.app, "zeva_sleeping", False))
        self._phase += dt * (2.6 if not sleeping else 1.2) * max(0.45, speed)
        self._blink_timer = (self._blink_timer + 1) % 88
        blinking = self._blink_timer in (83, 84, 85)

        nx, ny = self.motion.step(
            dt=dt,
            prefs=prefs,
            sleeping=sleeping,
            paused=bool(self.app.paused),
            dragging=self._dragging,
            now=now,
        )
        if not self._dragging and (nx, ny) != self._last_geom:
            try:
                self.geometry(f"+{nx}+{ny}")
                self._last_geom = (nx, ny)
            except Exception:
                pass

        activity, act_t = self.motion.get_activity_progress(now)
        if self.motion.activity_state_override and activity:
            zeva_state = self.motion.activity_state_override
        else:
            zeva_state = map_agent_state_to_zeva(self.app.agent_state, sleeping=sleeping)

        speech_level = 0.0
        if self.app.agent_state == "speaking" and not self.app.muted:
            # Smooth pseudo-syllable speech envelope driven by live playback state
            speech_level = 0.32 + 0.45 * abs(math.sin(self._phase * 4.4)) + 0.22 * abs(math.sin(self._phase * 7.1))
            speech_level = min(1.0, speech_level)

        pupil_offset = self._compute_pupil_offset(prefs, sleeping)
        scale = max(0.68, min(1.18, float(prefs.get("size", 1.0)) * 0.98))
        try:
            draw_zeva_robot(
                self.canvas,
                cx=self.WIDGET_SIZE / 2.0,
                cy=self.WIDGET_SIZE / 2.0 + 3.0,
                scale=scale,
                zeva_state=zeva_state,
                phase=self._phase,
                blinking=blinking,
                prefs=prefs,
                spec=self._zeva_spec,
                pupil_offset=pupil_offset,
                speech_level=speech_level,
                activity=activity,
                activity_t=act_t,
            )
        except Exception as exc:
            write_zeva_log(f"Robot canvas render error: {exc}")
        self.after(40, self._tick)


class SettingsDialog(ctk.CTkToplevel):
    """Settings, permissions, approved save folder, and Remote Relay pairing."""

    def __init__(self, parent: "MyAIAgentDesktopApp") -> None:
        super().__init__(parent)
        self.app = parent
        self.title("Settings & Permissions - My AI Agent")
        self.geometry("580x660")
        self.configure(fg_color=BG_DEEP)
        self.transient(parent)
        self.grab_set()

        scroll = ctk.CTkScrollableFrame(self, fg_color=BG_DEEP)
        scroll.pack(fill="both", expand=True, padx=16, pady=16)

        ctk.CTkLabel(
            scroll,
            text="Companion Settings & Permissions",
            font=ctk.CTkFont(size=20, weight="bold"),
            text_color=TEXT_PRIMARY,
        ).pack(anchor="w", pady=(4, 12))

        # Gemini API Key (Credential Manager)
        ctk.CTkLabel(
            scroll,
            text="Gemini API Key (saved in Windows Credential Manager)",
            font=ctk.CTkFont(size=13, weight="bold"),
            text_color=CYAN_ACCENT,
        ).pack(anchor="w", pady=(4, 4))
        existing_key = get_secret(KEYRING_GEMINI_ACCOUNT)
        ctk.CTkLabel(
            scroll,
            text="Key is saved securely" if existing_key else "No key saved yet",
            font=ctk.CTkFont(size=12),
            text_color=TEXT_MUTED,
        ).pack(anchor="w", pady=(0, 4))
        self.api_entry = ctk.CTkEntry(
            scroll,
            show="*",
            placeholder_text="Paste Gemini API key to save or replace",
            fg_color=BG_CARD,
            border_color=BORDER_SUBTLE,
            text_color=TEXT_PRIMARY,
            height=36,
        )
        self.api_entry.pack(fill="x", pady=(0, 10))

        # Approved Save Folder
        ctk.CTkLabel(scroll, text="Approved Document Save Folder", text_color=TEXT_PRIMARY).pack(
            anchor="w", pady=(6, 4)
        )
        folder_row = ctk.CTkFrame(scroll, fg_color="transparent")
        folder_row.pack(fill="x", pady=(0, 10))
        self.folder_entry = ctk.CTkEntry(
            folder_row, fg_color=BG_CARD, border_color=BORDER_SUBTLE, text_color=TEXT_PRIMARY, height=36
        )
        self.folder_entry.insert(0, str(self.app.config.get("approved_save_folder", default_save_folder())))
        self.folder_entry.pack(side="left", fill="x", expand=True, padx=(0, 6))
        ctk.CTkButton(
            folder_row, text="Browse", width=76, height=36, command=self._browse_folder
        ).pack(side="right")

        # Local bridge port
        ctk.CTkLabel(scroll, text="Local Bridge Port (127.0.0.1 only)", text_color=TEXT_PRIMARY).pack(
            anchor="w", pady=(6, 4)
        )
        self.port_entry = ctk.CTkEntry(
            scroll, fg_color=BG_CARD, border_color=BORDER_SUBTLE, text_color=TEXT_PRIMARY, height=36
        )
        self.port_entry.insert(0, str(self.app.config.get("companion_port", DEFAULT_PORT)))
        self.port_entry.pack(fill="x", pady=(0, 10))

        # Allowed Website Origins (fixes HTTP 403 pairing errors on custom domains)
        ctk.CTkLabel(
            scroll,
            text="Allowed Website Origins (comma-separated, fixes HTTP 403)",
            text_color=TEXT_PRIMARY,
        ).pack(anchor="w", pady=(6, 4))
        self.origins_entry = ctk.CTkEntry(
            scroll,
            placeholder_text="http://localhost:3000, https://your-site.run.app",
            fg_color=BG_CARD,
            border_color=BORDER_SUBTLE,
            text_color=TEXT_PRIMARY,
            height=36,
        )
        self.origins_entry.insert(
            0, ", ".join(str(o) for o in self.app.config.get("allowed_origins", []))
        )
        self.origins_entry.pack(fill="x", pady=(0, 10))

        # Language & Voice
        ctk.CTkLabel(scroll, text="Voice Recognition Language", text_color=TEXT_PRIMARY).pack(
            anchor="w", pady=(4, 4)
        )
        self.lang_menu = ctk.CTkOptionMenu(
            scroll,
            values=["hi-IN", "gu-IN", "en-IN", "en-US"],
            fg_color=BG_CARD,
            button_color=ELECTRIC_BLUE,
            text_color=TEXT_PRIMARY,
        )
        self.lang_menu.set(str(self.app.config.get("language", "hi-IN")))
        self.lang_menu.pack(fill="x", pady=(0, 10))

        ctk.CTkLabel(scroll, text="Mic Sensitivity (energy threshold, 150-800)", text_color=TEXT_PRIMARY).pack(
            anchor="w", pady=(4, 4)
        )
        self.sens_slider = ctk.CTkSlider(scroll, from_=150, to=800, number_of_steps=26)
        self.sens_slider.set(float(self.app.config.get("mic_sensitivity", 300)))
        self.sens_slider.pack(fill="x", pady=(0, 8))

        ctk.CTkLabel(scroll, text="Silence Duration before Reply (0.4s - 2.5s)", text_color=TEXT_PRIMARY).pack(
            anchor="w", pady=(4, 4)
        )
        self.silence_slider = ctk.CTkSlider(scroll, from_=0.4, to=2.5, number_of_steps=21)
        self.silence_slider.set(float(self.app.config.get("silence_duration_sec", 0.65)))
        self.silence_slider.pack(fill="x", pady=(0, 10))

        # Permissions
        perms = self.app.config.get("permissions", {})
        ctk.CTkLabel(
            scroll,
            text="Action Permissions",
            font=ctk.CTkFont(size=14, weight="bold"),
            text_color=CYAN_ACCENT,
        ).pack(anchor="w", pady=(8, 4))

        self.perm_paint = ctk.BooleanVar(value=bool(perms.get("allow_paint_control", True)))
        ctk.CTkSwitch(scroll, text="Allow MS Paint mouse drawing (after approval)", variable=self.perm_paint).pack(anchor="w", pady=4)

        self.perm_doc = ctk.BooleanVar(value=bool(perms.get("allow_document_save", True)))
        ctk.CTkSwitch(scroll, text="Allow saving documents inside approved folder", variable=self.perm_doc).pack(anchor="w", pady=4)

        self.perm_video = ctk.BooleanVar(value=bool(perms.get("allow_downloads_video", True)))
        ctk.CTkSwitch(scroll, text="Allow opening Downloads & playing videos", variable=self.perm_video).pack(anchor="w", pady=4)

        self.perm_screen = ctk.BooleanVar(value=bool(perms.get("allow_screen_read", True)))
        ctk.CTkSwitch(scroll, text="Allow single screenshot capture (only on approval)", variable=self.perm_screen).pack(anchor="w", pady=4)

        self.floating_var = ctk.BooleanVar(value=bool(self.app.config.get("floating_widget_enabled", True)))
        ctk.CTkSwitch(scroll, text="Show Floating Mini Robot Overlay", variable=self.floating_var).pack(anchor="w", pady=4)

        self.speak_var = ctk.BooleanVar(value=bool(self.app.config.get("speak_responses", True)))
        ctk.CTkSwitch(scroll, text="Speak responses aloud (Hindi / Gujarati)", variable=self.speak_var).pack(anchor="w", pady=4)

        self.gtts_var = ctk.BooleanVar(value=bool(self.app.config.get("use_online_hindi_tts", True)))
        ctk.CTkSwitch(scroll, text="Prefer online Hindi voice (gTTS)", variable=self.gtts_var).pack(anchor="w", pady=4)

        # Living Robot Movement & Appearance
        zeva_prefs = self.app.config.get("zeva_prefs", {})
        zeva_spec = load_zeva_spec()
        ctk.CTkLabel(
            scroll,
            text="Floating ZEVA Robot Movement & Appearance",
            font=ctk.CTkFont(size=14, weight="bold"),
            text_color=CYAN_ACCENT,
        ).pack(anchor="w", pady=(14, 4))

        ctk.CTkLabel(scroll, text="Robot Size (0.7x - 1.3x)", text_color=TEXT_PRIMARY).pack(anchor="w", pady=(2, 2))
        self.robot_size_slider = ctk.CTkSlider(scroll, from_=0.7, to=1.3, number_of_steps=12)
        self.robot_size_slider.set(float(zeva_prefs.get("size", 1.0)))
        self.robot_size_slider.pack(fill="x", pady=(0, 6))

        ctk.CTkLabel(scroll, text="Movement Mode", text_color=TEXT_PRIMARY).pack(anchor="w", pady=(2, 2))
        motion_values = list(zeva_spec.get("movementModes", {}).keys()) or ["stationary", "calm", "normal", "playful", "energetic", "focus", "sleep"]
        self.motion_menu = ctk.CTkOptionMenu(scroll, values=motion_values, fg_color=BG_CARD, button_color=ELECTRIC_BLUE, text_color=TEXT_PRIMARY)
        cur_mode = str(zeva_prefs.get("motionMode", "normal"))
        self.motion_menu.set(cur_mode if cur_mode in motion_values else "normal")
        self.motion_menu.pack(fill="x", pady=(0, 6))

        ctk.CTkLabel(scroll, text="Movement Speed (0.3x - 1.5x)", text_color=TEXT_PRIMARY).pack(anchor="w", pady=(2, 2))
        self.robot_speed_slider = ctk.CTkSlider(scroll, from_=0.3, to=1.5, number_of_steps=12)
        self.robot_speed_slider.set(float(zeva_prefs.get("movementSpeed", 0.8)))
        self.robot_speed_slider.pack(fill="x", pady=(0, 6))

        ctk.CTkLabel(scroll, text="Eye Color", text_color=TEXT_PRIMARY).pack(anchor="w", pady=(2, 2))
        eye_values = list(zeva_spec.get("eyeColorPresets", {}).keys()) or ["cyan", "blue", "purple", "emerald", "amber"]
        self.eye_menu = ctk.CTkOptionMenu(scroll, values=eye_values, fg_color=BG_CARD, button_color=ELECTRIC_BLUE, text_color=TEXT_PRIMARY)
        cur_eye = str(zeva_prefs.get("eyeColor", "cyan"))
        self.eye_menu.set(cur_eye if cur_eye in eye_values else eye_values[0])
        self.eye_menu.pack(fill="x", pady=(0, 6))

        ctk.CTkLabel(scroll, text="Accent Color", text_color=TEXT_PRIMARY).pack(anchor="w", pady=(2, 2))
        acc_values = list(zeva_spec.get("accentColorPresets", {}).keys()) or ["cyan_purple", "blue_cyan", "emerald_cyan"]
        self.accent_menu = ctk.CTkOptionMenu(scroll, values=acc_values, fg_color=BG_CARD, button_color=ELECTRIC_BLUE, text_color=TEXT_PRIMARY)
        cur_acc = str(zeva_prefs.get("accentColor", "cyan_purple"))
        self.accent_menu.set(cur_acc if cur_acc in acc_values else acc_values[0])
        self.accent_menu.pack(fill="x", pady=(0, 6))

        self.roaming_var = ctk.BooleanVar(value=bool(zeva_prefs.get("roamingEnabled", True)))
        ctk.CTkSwitch(scroll, text="Allow gentle desktop roaming", variable=self.roaming_var).pack(anchor="w", pady=3)

        self.pointer_track_var = ctk.BooleanVar(value=bool(zeva_prefs.get("pointerTracking", True)))
        ctk.CTkSwitch(scroll, text="Gentle pupil tracking toward cursor", variable=self.pointer_track_var).pack(anchor="w", pady=3)

        self.reduced_motion_var = ctk.BooleanVar(value=bool(zeva_prefs.get("reducedMotion", False)))
        ctk.CTkSwitch(scroll, text="Reduced motion mode", variable=self.reduced_motion_var).pack(anchor="w", pady=3)

        # Remote Relay Mode (optional outbound HTTPS polling)
        ctk.CTkLabel(
            scroll,
            text="Remote Task Relay (Optional, Outbound HTTPS Only)",
            font=ctk.CTkFont(size=14, weight="bold"),
            text_color=CYAN_ACCENT,
        ).pack(anchor="w", pady=(14, 4))
        self.perm_remote = ctk.BooleanVar(value=bool(perms.get("allow_remote_tasks", False)))
        ctk.CTkSwitch(scroll, text="Enable Remote Mode (poll paired website securely)", variable=self.perm_remote).pack(anchor="w", pady=4)

        self.relay_url_entry = ctk.CTkEntry(
            scroll,
            placeholder_text="https://your-my-ai-agent-site.run.app",
            fg_color=BG_CARD,
            border_color=BORDER_SUBTLE,
            text_color=TEXT_PRIMARY,
            height=36,
        )
        self.relay_url_entry.insert(0, str(self.app.config.get("remote_relay_url", "")))
        self.relay_url_entry.pack(fill="x", pady=(4, 6))

        self.remote_token_entry = ctk.CTkEntry(
            scroll,
            show="*",
            placeholder_text="Paste Remote Device Token (from website Devices tab)",
            fg_color=BG_CARD,
            border_color=BORDER_SUBTLE,
            text_color=TEXT_PRIMARY,
            height=36,
        )
        self.remote_token_entry.pack(fill="x", pady=(0, 10))

        self.status_lbl = ctk.CTkLabel(scroll, text="", text_color=CYAN_ACCENT, wraplength=480)
        self.status_lbl.pack(anchor="w", pady=(4, 8))

        ctk.CTkButton(
            scroll,
            text="Save Settings",
            fg_color=ELECTRIC_BLUE,
            hover_color=ELECTRIC_BLUE_HOVER,
            height=42,
            command=self._save,
        ).pack(fill="x", pady=(6, 4))

    def _browse_folder(self) -> None:
        chosen = filedialog.askdirectory(title="Select Approved Folder for Saving Documents")
        if chosen:
            self.folder_entry.delete(0, "end")
            self.folder_entry.insert(0, chosen)

    def _save(self) -> None:
        new_key = self.api_entry.get().strip()
        if new_key:
            ok, msg = set_secret(KEYRING_GEMINI_ACCOUNT, new_key)
            if not ok:
                self.status_lbl.configure(text=msg, text_color=DANGER_RED)
                return

        remote_tok = self.remote_token_entry.get().strip()
        if remote_tok:
            set_secret(KEYRING_REMOTE_TOKEN_ACCOUNT, remote_tok)

        try:
            port = int(self.port_entry.get().strip())
            if not (1024 <= port <= 65535):
                raise ValueError
        except ValueError:
            self.status_lbl.configure(text="Port must be between 1024 and 65535.", text_color=DANGER_RED)
            return

        raw_origins = self.origins_entry.get().strip()
        origins = [o.strip().rstrip("/") for o in raw_origins.split(",") if o.strip().startswith(("http://", "https://"))]
        if not origins:
            origins = ["http://localhost:3000", "http://127.0.0.1:3000"]

        self.app.config["companion_port"] = port
        self.app.config["allowed_origins"] = origins
        self.app.config["language"] = self.lang_menu.get()
        self.app.config["mic_sensitivity"] = int(self.sens_slider.get())
        self.app.config["silence_duration_sec"] = round(float(self.silence_slider.get()), 2)
        self.app.config["approved_save_folder"] = self.folder_entry.get().strip() or default_save_folder()
        self.app.config["floating_widget_enabled"] = self.floating_var.get()
        self.app.config["speak_responses"] = self.speak_var.get()
        self.app.config["use_online_hindi_tts"] = self.gtts_var.get()
        self.app.config["remote_relay_url"] = self.relay_url_entry.get().strip()
        self.app.config["first_run_done"] = True
        self.app.config["permissions"] = {
            "allow_paint_control": self.perm_paint.get(),
            "allow_document_save": self.perm_doc.get(),
            "allow_downloads_video": self.perm_video.get(),
            "allow_screen_read": self.perm_screen.get(),
            "allow_remote_tasks": self.perm_remote.get(),
        }
        merged_zeva = dict(self.app.config.get("zeva_prefs", {}))
        merged_zeva.update(
            sanitize_zeva_prefs(
                {
                    "size": round(float(self.robot_size_slider.get()), 2),
                    "motionMode": self.motion_menu.get(),
                    "movementSpeed": round(float(self.robot_speed_slider.get()), 2),
                    "eyeColor": self.eye_menu.get(),
                    "accentColor": self.accent_menu.get(),
                    "roamingEnabled": self.roaming_var.get(),
                    "pointerTracking": self.pointer_track_var.get(),
                    "reducedMotion": self.reduced_motion_var.get(),
                }
            )
        )
        self.app.config["zeva_prefs"] = merged_zeva
        save_config(self.app.config)
        if self.app.bridge:
            self.app.bridge.set_allowed_origins(origins)
        self.app.apply_floating_widget_pref()
        if self.app.floating_widget and self.app.floating_widget.winfo_exists():
            self.app.floating_widget.apply_prefs()
        self.app.log_status("Settings saved securely.")
        self.destroy()


class FirstRunWizard(ctk.CTkToplevel):
    """Beginner-friendly first-run setup wizard (no manual config editing)."""

    def __init__(self, parent: "MyAIAgentDesktopApp") -> None:
        super().__init__(parent)
        self.app = parent
        self.title("Welcome Setup — ZEVA AI Agent v3.0")
        self.geometry("560x540")
        self.configure(fg_color=BG_DEEP)
        self.transient(parent)
        self.grab_set()

        scroll = ctk.CTkScrollableFrame(self, fg_color=BG_DEEP)
        scroll.pack(fill="both", expand=True, padx=22, pady=18)

        ctk.CTkLabel(
            scroll,
            text="Welcome to My AI Agent!",
            font=ctk.CTkFont(size=22, weight="bold"),
            text_color=TEXT_PRIMARY,
        ).pack(anchor="w", pady=(4, 4))
        ctk.CTkLabel(
            scroll,
            text="Complete this quick 1-minute setup (no coding needed).",
            font=ctk.CTkFont(size=13),
            text_color=TEXT_MUTED,
        ).pack(anchor="w", pady=(0, 14))

        ctk.CTkLabel(scroll, text="1. Preferred Language", text_color=CYAN_ACCENT, font=ctk.CTkFont(weight="bold")).pack(anchor="w")
        self.lang_menu = ctk.CTkOptionMenu(scroll, values=["hi-IN", "gu-IN", "en-IN", "en-US"], fg_color=BG_CARD, button_color=ELECTRIC_BLUE)
        self.lang_menu.set(str(self.app.config.get("language", "hi-IN")))
        self.lang_menu.pack(fill="x", pady=(4, 12))

        ctk.CTkLabel(scroll, text="2. Approved Document Save Folder", text_color=CYAN_ACCENT, font=ctk.CTkFont(weight="bold")).pack(anchor="w")
        frow = ctk.CTkFrame(scroll, fg_color="transparent")
        frow.pack(fill="x", pady=(4, 12))
        self.folder_entry = ctk.CTkEntry(frow, fg_color=BG_CARD, border_color=BORDER_SUBTLE, text_color=TEXT_PRIMARY)
        self.folder_entry.insert(0, str(self.app.config.get("approved_save_folder", default_save_folder())))
        self.folder_entry.pack(side="left", fill="x", expand=True, padx=(0, 6))
        ctk.CTkButton(frow, text="Browse", width=72, command=self._browse).pack(side="right")

        ctk.CTkLabel(scroll, text="3. Gemini API Key (optional — Windows Credential Manager)", text_color=CYAN_ACCENT, font=ctk.CTkFont(weight="bold")).pack(anchor="w")
        self.api_entry = ctk.CTkEntry(scroll, show="*", placeholder_text="Paste Gemini API key (or add later in Settings)", fg_color=BG_CARD, border_color=BORDER_SUBTLE)
        self.api_entry.pack(fill="x", pady=(4, 12))

        ctk.CTkLabel(scroll, text="4. Pairing Token (copy into website Settings / Devices)", text_color=CYAN_ACCENT, font=ctk.CTkFont(weight="bold")).pack(anchor="w")
        trow = ctk.CTkFrame(scroll, fg_color="transparent")
        trow.pack(fill="x", pady=(4, 12))
        tok = ctk.CTkEntry(trow, fg_color=BG_CARD, border_color=BORDER_SUBTLE, text_color=CYAN_ACCENT)
        tok.insert(0, self.app.pairing_token)
        tok.configure(state="readonly")
        tok.pack(side="left", fill="x", expand=True, padx=(0, 6))
        ctk.CTkButton(trow, text="Copy", width=66, command=self.app._copy_token).pack(side="right")

        ctk.CTkLabel(
            scroll,
            text="Emergency Stop shortcut: Ctrl+Alt+Shift+X or Esc inside the app (or move mouse to top-left corner during Paint drawing).",
            font=ctk.CTkFont(size=12),
            text_color=TEXT_MUTED,
            wraplength=490,
            justify="left",
        ).pack(anchor="w", pady=(6, 16))

        ctk.CTkButton(
            scroll, text="Finish Setup & Launch", height=44, fg_color=ELECTRIC_BLUE, hover_color=ELECTRIC_BLUE_HOVER, command=self._finish
        ).pack(fill="x", pady=(0, 6))

    def _browse(self) -> None:
        chosen = filedialog.askdirectory(title="Select Approved Save Folder")
        if chosen:
            self.folder_entry.delete(0, "end")
            self.folder_entry.insert(0, chosen)

    def _finish(self) -> None:
        key = self.api_entry.get().strip()
        if key:
            set_secret(KEYRING_GEMINI_ACCOUNT, key)
        self.app.config["language"] = self.lang_menu.get()
        self.app.config["approved_save_folder"] = self.folder_entry.get().strip() or default_save_folder()
        self.app.config["first_run_done"] = True
        save_config(self.app.config)
        self.app.log_status("Setup complete — Ready!")
        self.destroy()


class MyAIAgentDesktopApp(ctk.CTk):
    """Main standalone Windows GUI application."""

    def __init__(self) -> None:
        super().__init__()
        ctk.set_appearance_mode("dark")
        self.title("ZEVA AI Agent — Windows Companion v3.0")
        self.geometry("1040x760")
        self.minsize(880, 660)
        self.configure(fg_color=BG_DEEP)

        self.config = load_config()
        self.history = TaskHistoryStore(DB_PATH)
        self.stop_event = threading.Event()
        self.listening = False
        self.paused = False
        self.muted = False
        self.agent_state = "idle"
        self.zeva_sleeping = False
        self._ambient_calibrated = False
        self._speech_gen = 0
        self._speech_lock = threading.Lock()
        self._mixer_ready = False
        self.last_voice_metrics: dict = {}
        self.chat_history: List[Tuple[str, str]] = []
        self.ui_queue: "queue.Queue[Callable[[], None]]" = queue.Queue()
        self._pulse_phase = 0.0
        self._avatar_blink = 0
        self._zeva_spec = load_zeva_spec()
        self.floating_widget: Optional[FloatingAgentWidget] = None
        self.computer_use = ComputerUseEngine(
            get_save_folder=lambda: str(self.config.get("approved_save_folder", default_save_folder())),
            external_stop_event=self.stop_event,
        )

        self.pairing_token = get_secret(KEYRING_TOKEN_ACCOUNT)
        if not self.pairing_token or len(self.pairing_token) < 24:
            self.pairing_token = secrets.token_urlsafe(32)
            set_secret(KEYRING_TOKEN_ACCOUNT, self.pairing_token)

        self.bridge: Optional[CompanionBridgeServer] = None
        self.relay_client = RemoteRelayClient(
            get_relay_url=lambda: str(self.config.get("remote_relay_url", "")),
            get_token=lambda: get_secret(KEYRING_REMOTE_TOKEN_ACCOUNT),
            is_enabled=lambda: bool(self.config.get("permissions", {}).get("allow_remote_tasks", False)),
            get_state=lambda: self.agent_state,
            on_task=self._handle_relay_task,
            on_cancel=lambda _tid: self.trigger_emergency_stop(),
            on_status=lambda msg: self._post_ui(lambda: self.remote_status_lbl.configure(text=msg)),
        )

        self.tray = ZevaTrayController(
            on_open_dashboard=lambda: self._post_ui(lambda: [self.deiconify(), self.lift(), self.focus_force()]),
            on_toggle_panel=lambda: self._post_ui(
                lambda: self.floating_widget._toggle_panel()
                if (self.floating_widget and self.floating_widget.winfo_exists())
                else self.apply_floating_widget_pref()
            ),
            on_toggle_robot=lambda: self._post_ui(self.toggle_floating_robot),
            on_toggle_roaming=lambda: self._post_ui(self.toggle_roaming),
            on_activity=lambda a: self._post_ui(lambda act=a: self.trigger_robot_activity(act)),
            on_toggle_sleep=lambda: self._post_ui(self.toggle_sleep),
            on_toggle_mute=lambda: self._post_ui(self.toggle_mute),
            on_toggle_pause=lambda: self._post_ui(self.toggle_pause),
            on_emergency_stop=lambda: self._post_ui(self.trigger_emergency_stop),
            on_exit=lambda: self._post_ui(self._on_close),
        )

        self._build_ui()
        self._start_bridge_server()
        self.relay_client.start()
        self.tray.start()
        self.apply_floating_widget_pref()
        self._refresh_history()
        self._animate_avatar()
        self._drain_ui_queue()
        self.bind_all("<Control-Alt-Shift-X>", lambda _e: self.trigger_emergency_stop())
        self.bind_all("<Escape>", lambda _e: self.trigger_emergency_stop())
        self.protocol("WM_DELETE_WINDOW", self._on_close)
        if not self.config.get("first_run_done", False):
            self.after(350, lambda: FirstRunWizard(self))

    def _build_ui(self) -> None:
        header = ctk.CTkFrame(self, fg_color=BG_PANEL, height=62, corner_radius=0)
        header.pack(fill="x")
        header.pack_propagate(False)

        ctk.CTkLabel(
            header,
            text="My AI Agent",
            font=ctk.CTkFont(size=20, weight="bold"),
            text_color=TEXT_PRIMARY,
        ).pack(side="left", padx=24)

        self.bridge_status_lbl = ctk.CTkLabel(
            header, text="Local Bridge: Starting...", font=ctk.CTkFont(size=12), text_color=TEXT_MUTED
        )
        self.bridge_status_lbl.pack(side="left", padx=12)

        ctk.CTkButton(
            header,
            text="Settings",
            width=94,
            height=34,
            fg_color=BG_CARD,
            hover_color="#1A2D54",
            border_color=BORDER_SUBTLE,
            border_width=1,
            command=lambda: SettingsDialog(self),
        ).pack(side="right", padx=(6, 20))

        ctk.CTkButton(
            header,
            text="EMERGENCY STOP",
            width=150,
            height=34,
            fg_color=DANGER_RED,
            hover_color=DANGER_RED_HOVER,
            font=ctk.CTkFont(size=12, weight="bold"),
            command=self.trigger_emergency_stop,
        ).pack(side="right", padx=6)

        body = ctk.CTkFrame(self, fg_color="transparent")
        body.pack(fill="both", expand=True, padx=20, pady=18)
        body.grid_columnconfigure(0, weight=5)
        body.grid_columnconfigure(1, weight=4)
        body.grid_rowconfigure(0, weight=1)

        # Left column
        left = ctk.CTkFrame(body, fg_color=BG_PANEL, border_color=BORDER_SUBTLE, border_width=1)
        left.grid(row=0, column=0, sticky="nsew", padx=(0, 10))

        self.avatar_canvas = ctk.CTkCanvas(left, width=168, height=168, bg=BG_PANEL, highlightthickness=0)
        self.avatar_canvas.pack(pady=(20, 4))

        self.state_lbl = ctk.CTkLabel(
            left, text="Ready", font=ctk.CTkFont(size=15, weight="bold"), text_color=CYAN_ACCENT
        )
        self.state_lbl.pack(pady=(0, 8))

        controls_row = ctk.CTkFrame(left, fg_color="transparent")
        controls_row.pack(pady=(2, 12))

        self.mic_btn = ctk.CTkButton(
            controls_row,
            text="Listen (Hindi / English)",
            height=48,
            width=220,
            corner_radius=24,
            fg_color=ELECTRIC_BLUE,
            hover_color=ELECTRIC_BLUE_HOVER,
            font=ctk.CTkFont(size=14, weight="bold"),
            command=self.toggle_listening,
        )
        self.mic_btn.pack(side="left", padx=4)

        self.pause_btn = ctk.CTkButton(
            controls_row,
            text="Pause",
            height=48,
            width=90,
            corner_radius=24,
            fg_color=BG_CARD,
            hover_color="#1A2D54",
            border_color=BORDER_SUBTLE,
            border_width=1,
            command=self.toggle_pause,
        )
        self.pause_btn.pack(side="left", padx=4)

        self.recognized_lbl = ctk.CTkLabel(
            left,
            text="Click Listen to speak (microphone never listens in secret).",
            font=ctk.CTkFont(size=13),
            text_color=TEXT_MUTED,
            wraplength=460,
        )
        self.recognized_lbl.pack(padx=20, pady=(2, 8))

        self.response_box = ctk.CTkTextbox(
            left, height=145, fg_color=BG_CARD, border_color=BORDER_SUBTLE, border_width=1, text_color=TEXT_PRIMARY
        )
        self.response_box.pack(fill="x", padx=20, pady=(4, 12))
        self.response_box.insert(
            "1.0", "Namaste! Main aapka AI Agent hoon. Floating icon se ya Mic dabakar shuru karein."
        )
        self.response_box.configure(state="disabled")

        input_row = ctk.CTkFrame(left, fg_color="transparent")
        input_row.pack(fill="x", padx=20, pady=(0, 10))
        self.cmd_entry = ctk.CTkEntry(
            input_row,
            placeholder_text="Example: Paint mein car banao, Downloads video chalao...",
            fg_color=BG_CARD,
            border_color=BORDER_SUBTLE,
            text_color=TEXT_PRIMARY,
            height=40,
        )
        self.cmd_entry.pack(side="left", fill="x", expand=True, padx=(0, 8))
        self.cmd_entry.bind("<Return>", lambda _e: self.submit_text_command())
        ctk.CTkButton(
            input_row, text="Send", width=82, height=40, fg_color=ELECTRIC_BLUE, command=self.submit_text_command
        ).pack(side="right")

        quick_row = ctk.CTkFrame(left, fg_color="transparent")
        quick_row.pack(fill="x", padx=20, pady=(2, 16))
        for label, cmd in [
            ("Paint", "Paint kholo"),
            ("Ghar", "Paint mein ghar banao"),
            ("Car", "Paint mein car banao"),
            ("Video", "Downloads folder kholo aur video chalao"),
            ("Calc", "Calculator kholo"),
        ]:
            ctk.CTkButton(
                quick_row,
                text=label,
                height=30,
                width=78,
                fg_color=BG_CARD,
                hover_color="#1A2D54",
                border_color=BORDER_SUBTLE,
                border_width=1,
                font=ctk.CTkFont(size=12),
                command=lambda c=cmd: self._run_command_async(c, "Quick Button"),
            ).pack(side="left", expand=True, padx=2)

        # Right column: Pairing (Local + Remote) & History
        right = ctk.CTkFrame(body, fg_color=BG_PANEL, border_color=BORDER_SUBTLE, border_width=1)
        right.grid(row=0, column=1, sticky="nsew", padx=(10, 0))

        ctk.CTkLabel(
            right,
            text="Local Website Pairing (127.0.0.1)",
            font=ctk.CTkFont(size=15, weight="bold"),
            text_color=TEXT_PRIMARY,
        ).pack(anchor="w", padx=20, pady=(16, 4))

        token_row = ctk.CTkFrame(right, fg_color="transparent")
        token_row.pack(fill="x", padx=20, pady=(0, 8))
        self.token_entry = ctk.CTkEntry(
            token_row, fg_color=BG_CARD, border_color=BORDER_SUBTLE, text_color=CYAN_ACCENT, height=34
        )
        self.token_entry.insert(0, self.pairing_token)
        self.token_entry.configure(state="readonly")
        self.token_entry.pack(side="left", fill="x", expand=True, padx=(0, 6))
        ctk.CTkButton(token_row, text="Copy", width=62, height=34, fg_color=ELECTRIC_BLUE, command=self._copy_token).pack(side="left", padx=(0, 4))
        ctk.CTkButton(token_row, text="Unpair/New", width=92, height=34, fg_color=BG_CARD, command=self._regenerate_token).pack(side="left")

        btn_bridge = ctk.CTkFrame(right, fg_color="transparent")
        btn_bridge.pack(fill="x", padx=20, pady=(0, 8))
        ctk.CTkButton(
            btn_bridge, text="Reconnect Bridge", height=30, fg_color=BG_CARD, command=self._reconnect_bridge
        ).pack(side="left", padx=(0, 6))
        self.remote_status_lbl = ctk.CTkLabel(
            btn_bridge, text="Remote Relay: Disabled", font=ctk.CTkFont(size=12), text_color=TEXT_MUTED
        )
        self.remote_status_lbl.pack(side="left", padx=6)

        ctk.CTkFrame(right, height=1, fg_color=BORDER_SUBTLE).pack(fill="x", padx=20, pady=8)

        hist_header = ctk.CTkFrame(right, fg_color="transparent")
        hist_header.pack(fill="x", padx=20, pady=(4, 6))
        ctk.CTkLabel(
            hist_header, text="Local Task History", font=ctk.CTkFont(size=15, weight="bold"), text_color=TEXT_PRIMARY
        ).pack(side="left")
        ctk.CTkButton(hist_header, text="Clear", width=60, height=28, fg_color=BG_CARD, command=self._clear_history).pack(side="right")

        self.history_box = ctk.CTkTextbox(
            right, fg_color=BG_CARD, border_color=BORDER_SUBTLE, border_width=1, text_color=TEXT_PRIMARY
        )
        self.history_box.pack(fill="both", expand=True, padx=20, pady=(0, 18))
        self.history_box.configure(state="disabled")

    def apply_floating_widget_pref(self) -> None:
        enabled = bool(self.config.get("floating_widget_enabled", True))
        if enabled:
            if not self.floating_widget or not self.floating_widget.winfo_exists():
                self.floating_widget = FloatingAgentWidget(self)
            else:
                self.floating_widget.apply_prefs()
        elif self.floating_widget and self.floating_widget.winfo_exists():
            self.floating_widget.destroy()
            self.floating_widget = None

    def toggle_floating_robot(self) -> None:
        self.config["floating_widget_enabled"] = not bool(self.config.get("floating_widget_enabled", True))
        save_config(self.config)
        self.apply_floating_widget_pref()

    def toggle_roaming(self) -> None:
        prefs = dict(self.config.get("zeva_prefs", {}))
        prefs["roamingEnabled"] = not bool(prefs.get("roamingEnabled", True))
        self.config["zeva_prefs"] = prefs
        save_config(self.config)
        self.log_status("Roaming enabled" if prefs["roamingEnabled"] else "Roaming paused")

    def toggle_sleep(self) -> None:
        if self.zeva_sleeping:
            self.zeva_sleeping = False
            self.agent_state = "wake_up"
            self.trigger_robot_activity("wake_up")
            self.log_status("ZEVA awake — ready!")
        else:
            self.zeva_sleeping = True
            self.agent_state = "idle"
            self.trigger_robot_activity("sleep")
            self.log_status("ZEVA sleeping...")

    def trigger_robot_activity(self, activity_id: str) -> Dict[str, Any]:
        if activity_id not in SUPPORTED_ACTIVITIES:
            return {"ok": False, "error": f"Unsupported activity: {activity_id}"}
        if activity_id == "sleep":
            self.zeva_sleeping = True
        elif activity_id == "wake_up":
            self.zeva_sleeping = False
        reply = ""
        if self.floating_widget and self.floating_widget.winfo_exists():
            reply = self.floating_widget.trigger_activity(activity_id) or ""
        else:
            self.log_status(f"Activity: {activity_id}")
        if reply:
            self._set_response(reply)
        return {"ok": True, "activity": activity_id, "message": reply or f"Triggered {activity_id}."}

    def inspect_screen_from_ui(self) -> None:
        def worker() -> None:
            obs = self.computer_use.inspect_screen(goal="User requested screen inspection")
            win = obs.get("active_window", "Unknown")
            ctrls = len(obs.get("semantic_controls", []))
            notes = "; ".join(obs.get("notes", [])[:3])
            msg = f"Active window: {win} · UIA controls: {ctrls}" + (f"\nNotes: {notes}" if notes else "")
            self._set_response(msg)
            self.log_status("Screen inspected")

        threading.Thread(target=worker, daemon=True).start()

    def _animate_avatar(self) -> None:
        self._pulse_phase += 0.14
        self._avatar_blink = (self._avatar_blink + 1) % 76
        blinking = self._avatar_blink in (71, 72)
        prefs = self.config.get("zeva_prefs", {})
        zeva_state = map_agent_state_to_zeva(self.agent_state, sleeping=self.zeva_sleeping)
        speech_level = 0.0
        if self.agent_state == "speaking" and not self.muted:
            speech_level = min(1.0, 0.35 + 0.55 * abs(math.sin(self._pulse_phase * 2.8)))
        act = None
        act_t = 0.0
        if self.floating_widget and self.floating_widget.winfo_exists():
            act, act_t = self.floating_widget.motion.get_activity_progress()
            if act and self.floating_widget.motion.activity_state_override:
                zeva_state = self.floating_widget.motion.activity_state_override
        try:
            draw_zeva_robot(
                self.avatar_canvas,
                cx=84.0,
                cy=88.0,
                scale=1.32,
                zeva_state=zeva_state,
                phase=self._pulse_phase,
                blinking=blinking,
                prefs=prefs,
                spec=self._zeva_spec,
                speech_level=speech_level,
                activity=act,
                activity_t=act_t,
            )
        except Exception as exc:
            write_zeva_log(f"Dashboard avatar render error: {exc}")
        self.after(55, self._animate_avatar)

    def _drain_ui_queue(self) -> None:
        while not self.ui_queue.empty():
            fn = self.ui_queue.get_nowait()
            try:
                fn()
            except Exception:
                pass
        self.after(40, self._drain_ui_queue)

    def _post_ui(self, fn: Callable[[], None]) -> None:
        self.ui_queue.put(fn)

    def log_status(self, message: str) -> None:
        self._post_ui(lambda: self.state_lbl.configure(text=message))

    def _set_response(self, text: str) -> None:
        def update() -> None:
            self.response_box.configure(state="normal")
            self.response_box.delete("1.0", "end")
            self.response_box.insert("1.0", redact_secrets(text))
            self.response_box.configure(state="disabled")

        self._post_ui(update)

    def _start_bridge_server(self) -> None:
        port = int(self.config.get("companion_port", DEFAULT_PORT))
        origins = list(self.config.get("allowed_origins", []))
        def _get_zeva_prefs() -> dict:
            return dict(self.config.get("zeva_prefs", {}))

        def _set_zeva_prefs(incoming: dict) -> dict:
            merged = dict(self.config.get("zeva_prefs", {}))
            merged.update(sanitize_zeva_prefs(incoming))
            self.config["zeva_prefs"] = merged
            save_config(self.config)
            write_zeva_log(f"Synced ZEVA preferences: {list(incoming.keys())}")
            self._post_ui(
                lambda: self.floating_widget.apply_prefs()
                if (self.floating_widget and self.floating_widget.winfo_exists())
                else None
            )
            return merged

        self.bridge = CompanionBridgeServer(
            pairing_token=self.pairing_token,
            allowed_origins=origins,
            port=port,
            on_action_request=self._handle_remote_action,
            on_emergency_stop=self.trigger_emergency_stop,
            on_unpair=self._rotate_token_sync,
            get_status=lambda: {
                "state": self.agent_state,
                "listening": self.listening,
                "paused": self.paused,
                "sleeping": self.zeva_sleeping,
                "gemini_key_configured": bool(get_secret(KEYRING_GEMINI_ACCOUNT)),
            },
            on_get_zeva_prefs=_get_zeva_prefs,
            on_set_zeva_prefs=_set_zeva_prefs,
            get_capabilities=self.computer_use.get_capabilities,
            on_inspect=self._handle_inspect,
            on_computer_use=self._handle_computer_use,
            on_computer_use_control=self._handle_computer_use_control,
            on_robot_activity=lambda act: self.trigger_robot_activity(act),
            on_browser_workflow=self._handle_browser_workflow,
        )
        try:
            self.bridge.start()
            self.bridge_status_lbl.configure(
                text=f"Local Bridge: 127.0.0.1:{port}", text_color="#34D399"
            )
        except OSError as exc:
            self.bridge_status_lbl.configure(
                text=f"Local Bridge Error: {exc}", text_color=DANGER_RED
            )

    def _reconnect_bridge(self) -> None:
        if self.bridge:
            self.bridge.stop()
        self._start_bridge_server()
        self.log_status("Bridge reconnected.")

    def _rotate_token_sync(self) -> str:
        new_tok = secrets.token_urlsafe(32)
        self.pairing_token = new_tok
        set_secret(KEYRING_TOKEN_ACCOUNT, new_tok)

        def refresh_ui() -> None:
            self.token_entry.configure(state="normal")
            self.token_entry.delete(0, "end")
            self.token_entry.insert(0, new_tok)
            self.token_entry.configure(state="readonly")

        self._post_ui(refresh_ui)
        return new_tok

    def _copy_token(self) -> None:
        self.clipboard_clear()
        self.clipboard_append(self.pairing_token)
        self.log_status("Pairing token copied.")

    def _regenerate_token(self) -> None:
        new_tok = self._rotate_token_sync()
        if self.bridge:
            self.bridge.set_pairing_token(new_tok)
        self.log_status("Unpaired previous session & generated new token.")

    def _request_approval_sync(self, action: dict) -> bool:
        decision = {"approved": False}
        evt = threading.Event()

        def open_dialog() -> None:
            ApprovalDialog(self, action, lambda approved: [decision.__setitem__("approved", approved), evt.set()])

        self._post_ui(open_dialog)
        evt.wait(timeout=90.0)
        return decision["approved"]

    def _execute_approved_action(self, action: dict, source: str, user_text: str) -> Tuple[bool, str, dict]:
        self.stop_event.clear()
        perms = self.config.get("permissions", {})
        action_type = str(action.get("type", ""))
        extra: Dict[str, Any] = {}

        # Enforce explicit permission toggles
        if action_type in ("paint_draw", "paint_draw_plan") and not perms.get("allow_paint_control", True):
            return False, "Blocked: Paint control permission is disabled in Settings.", extra
        if action_type == "save_document" and not perms.get("allow_document_save", True):
            return False, "Blocked: Document saving permission is disabled in Settings.", extra
        if action_type == "open_downloads_video" and not perms.get("allow_downloads_video", True):
            return False, "Blocked: Downloads video permission is disabled in Settings.", extra
        if action_type == "read_screen" and not perms.get("allow_screen_read", True):
            return False, "Blocked: Screen reading permission is disabled in Settings.", extra

        approved = self._request_approval_sync({**action, "source": source})
        if not approved:
            msg = "Action cancelled by user (not approved)."
            self.history.add(source, user_text, action_type, msg, "Denied")
            self._post_ui(self._refresh_history)
            return False, msg, extra

        self.agent_state = "working"
        if action_type == "open_app":
            ok, msg = open_allowed_app(str(action.get("app", "")).lower())
        elif action_type == "paint_draw":
            ok, msg = draw_in_paint(
                str(action.get("shape", "house")).lower(),
                stop_event=self.stop_event,
                on_progress=self.log_status,
            )
        elif action_type == "paint_draw_plan":
            ok, msg = draw_custom_plan_in_paint(
                str(action.get("title", "Custom Drawing")),
                action.get("strokes", []),
                stop_event=self.stop_event,
                on_progress=self.log_status,
            )
        elif action_type == "open_google_search":
            ok, msg = open_google_search(str(action.get("query", "")))
        elif action_type == "save_document":
            folder = str(self.config.get("approved_save_folder", default_save_folder()))
            ok, msg = save_document(
                folder,
                str(action.get("filename", "")),
                str(action.get("content", "")),
                bool(action.get("open_editor", True)),
            )
            if ok:
                editor = find_document_editor()
                if editor:
                    extra["editor"] = os.path.basename(editor)
        elif action_type == "open_downloads_video":
            ok, msg = open_downloads_video(str(action.get("video_name", "")))
        elif action_type == "open_official_url":
            ok, msg = open_official_url(str(action.get("url", "")))
        elif action_type == "read_screen":
            ok, b64, mime, msg = capture_screen_base64()
            if ok and b64:
                extra["screenshot_base64"] = b64
                extra["screenshot_mime"] = mime
        else:
            ok, msg = False, "Unsupported action type."

        self.history.add(source, user_text, action_type, msg, "Completed" if ok else "Failed")
        self._post_ui(self._refresh_history)
        return ok, msg, extra

    def _handle_remote_action(self, payload: dict) -> dict:
        user_text = str(payload.get("user_text", payload.get("type", "Website request")))
        ok, msg, extra = self._execute_approved_action(payload, "Website (Local)", user_text)
        self._set_response(msg)
        self.agent_state = "idle"
        self.log_status("Ready")
        res: Dict[str, Any] = {"ok": ok, "message": msg, "verified_window": get_active_window_title()}
        res.update(extra)
        return res

    def _handle_inspect(self, payload: dict) -> dict:
        perms = self.config.get("permissions", {})
        if not perms.get("allow_screen_read", True):
            return {"ok": False, "error": "Blocked: Screen reading permission is disabled in Settings."}
        goal = str(payload.get("goal", ""))
        include_shot = bool(payload.get("include_screenshot", True))
        return self.computer_use.inspect_screen(goal=goal, include_screenshot=include_shot)

    def _handle_computer_use_control(self, cmd: str) -> dict:
        if cmd == "pause":
            self.computer_use.control.pause()
            self.log_status("Computer-use paused")
        elif cmd == "resume":
            self.computer_use.control.resume()
            self.log_status("Computer-use resumed")
        elif cmd == "cancel":
            self.computer_use.control.cancel()
            self.log_status("Computer-use cancelled")
        return {"ok": True, "control": self.computer_use.control.status()}

    def _handle_computer_use(self, payload: dict) -> dict:
        app_id = str(payload.get("app", "")).strip().lower()
        goal = str(payload.get("goal", "")).strip()
        params = payload.get("params") if isinstance(payload.get("params"), dict) else {}
        perms = self.config.get("permissions", {})
        if app_id == "paint" and not perms.get("allow_paint_control", True):
            return {"ok": False, "verified": False, "message": "Blocked: Paint control permission is disabled in Settings."}
        if app_id in ("excel", "powerpoint", "word") and not perms.get("allow_document_save", True):
            return {"ok": False, "verified": False, "message": "Blocked: Document saving permission is disabled in Settings."}

        plan = self.computer_use.build_plan(app_id=app_id, goal=goal, params=params)
        if not plan.get("ok"):
            return {"ok": False, "verified": False, "message": str(plan.get("error", "Invalid plan."))}

        approved = self._request_approval_sync(
            {
                "type": f"computer_use:{app_id}",
                "app": app_id,
                "goal": goal,
                "source": "Website Computer-Use",
            }
        )
        if not approved:
            self.history.add("Computer-Use", goal, app_id, "Cancelled by user (not approved).", "Denied")
            self._post_ui(self._refresh_history)
            return {"ok": False, "verified": False, "status": "denied", "message": "Cancelled by user (not approved).", "steps": plan.get("steps", [])}

        self.stop_event.clear()
        self.agent_state = "working"
        self.log_status(f"Running {app_id.title()}...")
        result = self.computer_use.execute_plan(plan, approved=True)
        self.history.add(
            "Computer-Use",
            goal,
            app_id,
            str(result.get("message", ""))[:180],
            "Verified" if result.get("verified") else ("Completed" if result.get("ok") else "Failed"),
        )
        self._post_ui(self._refresh_history)
        self._set_response(str(result.get("message", "")))
        self.relay_client.push_sync(
            event={
                "kind": "output" if result.get("verified") else ("task" if result.get("ok") else "error"),
                "severity": "success" if result.get("verified") else ("info" if result.get("ok") else "error"),
                "title": f"Computer-Use ({app_id.title()}): {'Verified' if result.get('verified') else ('Completed' if result.get('ok') else 'Failed')}",
                "detail": str(result.get("message", ""))[:350],
            }
        )
        self.agent_state = "idle"
        self.log_status("Ready")
        return result

    def _handle_browser_workflow(self, payload: dict) -> dict:
        workflow = str(payload.get("workflow", "")).strip().lower()
        if workflow == "google_flow":
            prompt = str(payload.get("prompt", "")).strip()
            credit_approval = bool(payload.get("credit_approval", False))
            timeout_s = int(payload.get("timeout_s", 90) or 90)
            save_folder = str(self.config.get("approved_save_folder", default_save_folder()))
            approved = self._request_approval_sync(
                {
                    "type": "browser_workflow:google_flow",
                    "prompt": prompt[:240],
                    "credit_approval": credit_approval,
                    "source": "Website Google Flow Workflow",
                }
            )
            if not approved:
                msg = "Google Flow workflow cancelled by user (not approved)."
                self.history.add("Browser Workflow", prompt[:120], "google_flow", msg, "Denied")
                self._post_ui(self._refresh_history)
                self.relay_client.push_sync(
                    event={
                        "kind": "workflow",
                        "severity": "warning",
                        "title": "Google Flow Workflow Denied",
                        "detail": msg,
                    }
                )
                return {"ok": False, "verified": False, "status": "denied", "message": msg}
            self.agent_state = "working"
            self.log_status("Running Google Flow...")
            result = run_google_flow_workflow(
                prompt=prompt,
                save_folder=save_folder,
                credit_approval=credit_approval,
                target_url=OFFICIAL_FLOW_URL,
                timeout_s=timeout_s,
            )
        elif workflow == "ai_studio":
            requirements = str(payload.get("requirements", "")).strip()
            attempt = int(payload.get("attempt", 1) or 1)
            approved = self._request_approval_sync(
                {
                    "type": "browser_workflow:ai_studio",
                    "requirements": requirements[:240],
                    "attempt": attempt,
                    "source": "Website AI Studio Workflow",
                }
            )
            if not approved:
                msg = "AI Studio inspection cancelled by user (not approved)."
                self.history.add("Browser Workflow", requirements[:120], "ai_studio", msg, "Denied")
                self._post_ui(self._refresh_history)
                return {"ok": False, "verified": False, "status": "denied", "message": msg}
            self.agent_state = "working"
            self.log_status("Inspecting AI Studio...")
            result = run_ai_studio_workflow(
                requirements=requirements,
                target_url=OFFICIAL_AI_STUDIO_URL,
                attempt=attempt,
            )
        else:
            return {"ok": False, "verified": False, "status": "invalid", "message": "Unsupported workflow."}

        status_label = (
            "Verified"
            if result.get("verified")
            else ("Paused" if result.get("status") == "awaiting_manual_user" else ("Completed" if result.get("ok") else "Failed"))
        )
        self.history.add(
            "Browser Workflow",
            str(payload.get("prompt") or payload.get("requirements") or workflow)[:120],
            workflow,
            str(result.get("message", ""))[:180],
            status_label,
        )
        self._post_ui(self._refresh_history)
        self.relay_client.push_sync(
            event={
                "kind": "workflow" if result.get("ok") or result.get("status") == "awaiting_manual_user" else "error",
                "severity": "success" if result.get("verified") else ("warning" if result.get("status") == "awaiting_manual_user" else ("info" if result.get("ok") else "error")),
                "title": f"{workflow.replace('_', ' ').title()}: {status_label}",
                "detail": str(result.get("message", ""))[:350],
            }
        )
        self.agent_state = "idle"
        self.log_status("Ready")
        return result

    def _handle_relay_task(self, task: dict) -> Tuple[bool, str, str, dict]:
        payload = task.get("payload", {}) if isinstance(task.get("payload"), dict) else {}
        action = {**payload, "type": task.get("actionType", "")}
        user_text = str(task.get("userText", action["type"]))
        ok, msg, extra = self._execute_approved_action(action, "Remote Relay", user_text)
        self.agent_state = "idle"
        self.log_status("Ready")
        return ok, msg, get_active_window_title(), extra

    def toggle_mute(self) -> None:
        self.muted = not self.muted
        if self.muted:
            self._cancel_speech()
            self.log_status("Muted")
        else:
            self.log_status("Ready")

    def _cancel_speech(self) -> None:
        with self._speech_lock:
            self._speech_gen += 1
        try:
            import pygame  # type: ignore

            if pygame.mixer.get_init():
                pygame.mixer.music.stop()
        except Exception:
            pass

    def toggle_pause(self) -> None:
        self.paused = not self.paused
        if self.paused:
            self.stop_event.set()
            self.computer_use.control.pause()
            self.listening = False
            self.agent_state = "paused"
            self.pause_btn.configure(text="Resume", fg_color=WARN_AMBER)
            self.log_status("Paused")
        else:
            self.stop_event.clear()
            self.computer_use.control.resume()
            self.agent_state = "idle"
            self.pause_btn.configure(text="Pause", fg_color=BG_CARD)
            self.log_status("Ready")

    def toggle_listening(self) -> None:
        if self.listening:
            self.stop_listening()
        else:
            self.start_listening()

    def start_listening(self) -> None:
        self.stop_event.clear()
        self.paused = False
        self.listening = True
        self.agent_state = "listening"
        self.mic_btn.configure(text="Stop Listening", fg_color=WARN_AMBER, hover_color="#B45309")
        self.log_status("Listening...")
        threading.Thread(target=self._listen_once_worker, daemon=True).start()

    def stop_listening(self) -> None:
        self.listening = False
        if self.agent_state == "listening":
            self.agent_state = "idle"
        self.mic_btn.configure(
            text="Listen (Hindi / English)",
            fg_color=ELECTRIC_BLUE,
            hover_color=ELECTRIC_BLUE_HOVER,
        )
        self.log_status("Ready")

    def _listen_once_worker(self) -> None:
        try:
            import speech_recognition as sr  # type: ignore
        except ImportError:
            self._set_response("SpeechRecognition is not installed. Run start.bat.")
            self._post_ui(self.stop_listening)
            return

        recognizer = sr.Recognizer()
        recognizer.dynamic_energy_threshold = True
        recognizer.energy_threshold = int(self.config.get("mic_sensitivity", 300))
        recognizer.pause_threshold = max(0.35, min(2.5, float(self.config.get("silence_duration_sec", 0.65))))
        recognizer.non_speaking_duration = min(0.35, recognizer.pause_threshold * 0.55)
        lang = str(self.config.get("language", "hi-IN"))
        t_start = time.monotonic()
        try:
            with sr.Microphone() as source:
                if not self._ambient_calibrated:
                    self.log_status("Calibrating mic (once)...")
                    recognizer.adjust_for_ambient_noise(source, duration=0.18)
                    self._ambient_calibrated = True
                if not self.listening or self.stop_event.is_set():
                    self._post_ui(self.stop_listening)
                    return
                self.log_status(f"Listening ({lang})...")
                audio = recognizer.listen(source, timeout=7, phrase_time_limit=15)
            t_stt_start = time.monotonic()
            self.log_status("Recognizing...")
            text = recognizer.recognize_google(audio, language=lang)
            stt_ms = int((time.monotonic() - t_stt_start) * 1000)
            self.last_voice_metrics["stt_ms"] = stt_ms
            self.last_voice_metrics["capture_plus_stt_ms"] = int((time.monotonic() - t_start) * 1000)
            write_zeva_log(f"Voice STT completed in {stt_ms} ms")
            self._post_ui(lambda: self.recognized_lbl.configure(text=f"Heard: {text}"))
            self._post_ui(self.stop_listening)
            self._run_command_async(text, "Voice")
        except sr.WaitTimeoutError:
            self._set_response("No speech detected. Click Listen and try again.")
            self._post_ui(self.stop_listening)
        except sr.UnknownValueError:
            self._set_response("Could not understand clearly. Please try again.")
            self._post_ui(self.stop_listening)
        except Exception as exc:
            self._set_response(f"Microphone error: {redact_secrets(str(exc))}")
            self._post_ui(self.stop_listening)

    def submit_text_command(self) -> None:
        text = self.cmd_entry.get().strip()
        if not text:
            return
        self.cmd_entry.delete(0, "end")
        self.recognized_lbl.configure(text=f"Command: {text}")
        self._run_command_async(text, "Text")

    def _run_command_async(self, text: str, source: str) -> None:
        threading.Thread(target=self._process_command, args=(text, source), daemon=True).start()

    def _process_command(self, user_text: str, source: str) -> None:
        # Strip optional wake phrase ("Hey ZEVA, Paint kholo" -> "Paint kholo")
        matched, _phrase, remainder = match_wake_phrase(user_text)
        if matched:
            self.zeva_sleeping = False
            if not remainder:
                self.agent_state = "wake_up"
                self.log_status("ZEVA awake — listening!")
                self._set_response("जी, मैं सुन रही हूँ! बताइए क्या मदद करूँ?")
                return
            user_text = remainder

        low = user_text.strip().lower()
        if low in (
            "stop",
            "zeva stop",
            "emergency stop",
            "ruko",
            "zeva ruk jao",
            "ruk jao",
            "chup ho jao",
            "wait",
            "cancel",
            "રોકો",
            "થોભો",
            "रुकिए",
            "रुको",
            "चुप हो जाओ",
        ):
            self.trigger_emergency_stop()
            return
        if low in ("sleep", "so jao", "go to sleep", "सो जाओ"):
            self.zeva_sleeping = True
            self.agent_state = "idle"
            self.log_status("ZEVA sleeping...")
            self._set_response("ठीक है, मैं आराम कर रही हूँ। बुलाने के लिए 'Hey ZEVA' कहिए।")
            return
        if low in ("continue", "start", "resume", "wake up", "uth jao", "शुरू", "ચલુ કરો"):
            self.zeva_sleeping = False
            self.trigger_robot_activity("wake_up")
            if self.paused:
                self._post_ui(self.toggle_pause)
            return

        # Instant living robot activity commands (dance, spin, wave, funny face, celebrate...)
        act_id = parse_activity_command(user_text)
        if act_id and not any(w in low for w in ("paint", "excel", "word", "powerpoint", "chrome", "search", "video", "file")):
            res = self.trigger_robot_activity(act_id)
            reply = str(res.get("message", f"Doing {act_id}!"))
            self.chat_history.append(("user", user_text))
            self.chat_history.append(("assistant", reply))
            if self.config.get("speak_responses", True) and act_id != "sleep":
                self._speak_hindi(reply)
            return

        if self.paused:
            return
        self.stop_event.clear()
        self.chat_history.append(("user", user_text))
        self.chat_history = self.chat_history[-20:]
        self.relay_client.push_sync(
            conversation={"role": "user", "text": user_text, "source": source}
        )
        self.agent_state = "thinking"
        self.log_status("Thinking...")
        api_key = get_secret(KEYRING_GEMINI_ACCOUNT)
        lang = str(self.config.get("language", "hi-IN"))
        plan: Optional[dict] = None
        fallback_note = ""

        t_ai_start = time.monotonic()
        # Instant fast-path for short unambiguous desktop commands (no Gemini round-trip)
        cleaned_words = [w for w in low.strip(" .,!।").split() if w]
        is_question_like = "?" in user_text or any(
            q in cleaned_words
            for q in ("what", "why", "how", "when", "where", "who", "explain", "kya", "kaise", "kyu", "kyun", "batao", "meaning", "difference")
        )
        if not is_question_like and 1 <= len(cleaned_words) <= 6:
            instant_plan = parse_offline_fallback_command(user_text)
            if instant_plan and instant_plan.get("action_type") in (
                "open_app",
                "paint_draw",
                "open_downloads_video",
                "read_screen",
            ):
                plan = instant_plan
                ai_ms = int((time.monotonic() - t_ai_start) * 1000)
                self.last_voice_metrics["ai_ms"] = ai_ms
                write_zeva_log(f"Instant fast-path matched in {ai_ms} ms")

        if plan is None and api_key:
            try:
                plan = parse_command_with_gemini(
                    api_key,
                    user_text,
                    voice_style=str(self.config.get("voice_style", "Friendly")),
                    answer_length=str(self.config.get("answer_length", "short")),
                    language=lang,
                )
                ai_ms = int((time.monotonic() - t_ai_start) * 1000)
                self.last_voice_metrics["ai_ms"] = ai_ms
                write_zeva_log(f"Voice AI command parsed in {ai_ms} ms")
            except Exception as exc:
                err_low = str(exc).lower()
                if "404" in err_low:
                    fallback_note = " (Selected Gemini model returned 404 — used safe offline command parser.)"
                elif "429" in err_low or "quota" in err_low:
                    fallback_note = " (Gemini quota limit reached — used safe offline command parser.)"
                elif "503" in err_low or "unavailable" in err_low:
                    fallback_note = " (Gemini temporarily busy — used safe offline command parser.)"
                else:
                    fallback_note = f" (AI offline fallback: {redact_secrets(str(exc))[:120]})"
                plan = parse_offline_fallback_command(user_text)
        elif plan is None:
            plan = parse_offline_fallback_command(user_text)
            if not plan:
                self._set_response(
                    "Gemini API key is not set. Open Settings -> paste your key to store it securely in Windows Credential Manager."
                )
                self.agent_state = "idle"
                self.log_status("Setup Required")
                return
            fallback_note = " (Offline parser — add Gemini API key in Settings for full conversation.)"

        if not plan:
            self._set_response(
                f"Could not process command right now.{fallback_note}"
            )
            self.agent_state = "idle"
            self.log_status("Ready")
            return

        action_type = str(plan.get("action_type", "unsupported"))
        reply_hi = str(plan.get("response_hi") or plan.get("response_en") or "")

        if action_type == "open_app":
            ok, msg, _ = self._execute_approved_action(
                {"type": "open_app", "app": str(plan.get("target_app", "")).lower()}, source, user_text
            )
            final_text = f"{reply_hi}\n\n{msg}{fallback_note}"
            self._set_response(final_text)
            self.chat_history.append(("assistant", reply_hi or msg))
            if self.config.get("speak_responses", True):
                self._speak_hindi(reply_hi if ok else msg)
        elif action_type == "paint_draw":
            shape = str(plan.get("draw_shape", "house")).lower()
            if shape not in ALLOWED_SHAPES:
                shape = "house"
            ok, msg, _ = self._execute_approved_action(
                {"type": "paint_draw", "shape": shape}, source, user_text
            )
            self._set_response(f"{reply_hi}\n\n{msg}{fallback_note}")
            self.chat_history.append(("assistant", reply_hi or msg))
            if self.config.get("speak_responses", True):
                self._speak_hindi(reply_hi if ok else msg)
        elif action_type == "open_downloads_video":
            ok, msg, _ = self._execute_approved_action(
                {"type": "open_downloads_video", "video_name": str(plan.get("video_name", ""))},
                source,
                user_text,
            )
            self._set_response(f"{reply_hi}\n\n{msg}{fallback_note}")
            self.chat_history.append(("assistant", reply_hi or msg))
        elif action_type == "read_screen":
            ok, msg, extra = self._execute_approved_action(
                {"type": "read_screen"}, source, user_text
            )
            self._set_response(f"{reply_hi}\n\n{msg}{fallback_note}" + (" (Ready for website vision explanation or local review.)" if extra.get("screenshot_base64") else ""))
            self.chat_history.append(("assistant", msg))
            if self.config.get("speak_responses", True):
                self._speak_hindi(reply_hi if ok else msg)
        elif action_type == "web_search":
            query = str(plan.get("search_query", user_text)).strip()
            sources: List[str] = []
            if api_key:
                try:
                    summary, sources = summarize_search_with_gemini(api_key, query, language=lang)
                except Exception:
                    summary = "Online search summarization unavailable. Opening Google Search directly."
            else:
                summary = "Opening Google Search directly (add Gemini API key for spoken summaries)."
            _ok, open_msg, _ = self._execute_approved_action(
                {"type": "open_google_search", "query": query}, source, user_text
            )
            src_block = "\n".join(f"- {u}" for u in sources[:5])
            self._set_response(f"{summary}\n\n{open_msg}{fallback_note}" + (f"\n\nSources:\n{src_block}" if src_block else ""))
            self.chat_history.append(("assistant", summary))
            if self.config.get("speak_responses", True):
                self._speak_hindi(summary)
        elif action_type == "answer_question":
            self._set_response(f"{reply_hi}{fallback_note}")
            self.chat_history.append(("assistant", reply_hi))
            self.history.add(source, user_text, "answer_question", reply_hi[:140], "Completed")
            self._post_ui(self._refresh_history)
            if self.config.get("speak_responses", True):
                self._speak_hindi(reply_hi)
        else:
            msg_out = reply_hi or "Yeh command suraksha ke kaaran supported nahi hai."
            self._set_response(msg_out)
            self.chat_history.append(("assistant", msg_out))
            self.history.add(source, user_text, "unsupported", msg_out[:140], "Blocked")
            self._post_ui(self._refresh_history)

        self.agent_state = "idle"
        self.log_status("Ready")
        if self.chat_history and self.chat_history[-1][0] == "assistant":
            self.relay_client.push_sync(
                conversation={
                    "role": "assistant",
                    "text": self.chat_history[-1][1],
                    "source": source,
                }
            )

    def _speak_hindi(self, text: str) -> None:
        if not text or self.stop_event.is_set() or self.paused or self.muted:
            return
        # Cancel any prior utterance immediately so speech never overlaps
        self._cancel_speech()
        with self._speech_lock:
            my_gen = self._speech_gen
        self.agent_state = "speaking"
        self.log_status("Speaking...")
        tts_lang = "gu" if str(self.config.get("language", "hi-IN")) == "gu-IN" else "hi"
        t_tts_start = time.monotonic()

        def is_stale() -> bool:
            return (
                self.stop_event.is_set()
                or self.paused
                or self.muted
                or my_gen != self._speech_gen
            )

        def worker() -> None:
            spoke = False
            if self.config.get("use_online_hindi_tts", True) and not is_stale():
                try:
                    from gtts import gTTS  # type: ignore
                    import pygame  # type: ignore

                    with tempfile.NamedTemporaryFile(delete=False, suffix=".mp3") as tmp:
                        tmp_path = tmp.name
                    try:
                        gTTS(text=text, lang=tts_lang).save(tmp_path)
                        if is_stale():
                            return
                        if not self._mixer_ready or not pygame.mixer.get_init():
                            pygame.mixer.init()
                            self._mixer_ready = True
                        pygame.mixer.music.load(tmp_path)
                        pygame.mixer.music.play()
                        first_audio_ms = int((time.monotonic() - t_tts_start) * 1000)
                        self.last_voice_metrics["tts_first_audio_ms"] = first_audio_ms
                        write_zeva_log(f"TTS first audio in {first_audio_ms} ms")
                        while pygame.mixer.music.get_busy():
                            if is_stale():
                                pygame.mixer.music.stop()
                                break
                            time.sleep(0.05)
                        spoke = True
                    finally:
                        try:
                            pygame.mixer.music.unload()
                        except Exception:
                            pass
                        try:
                            os.remove(tmp_path)
                        except OSError:
                            pass
                except Exception:
                    spoke = False

            if not spoke and not is_stale():
                try:
                    import pyttsx3  # type: ignore

                    engine = pyttsx3.init()
                    for voice in engine.getProperty("voices"):
                        if "hindi" in voice.name.lower() or "hi" in str(voice.id).lower():
                            engine.setProperty("voice", voice.id)
                            break
                    engine.say(text)
                    engine.runAndWait()
                except Exception:
                    pass

            if my_gen == self._speech_gen and self.agent_state == "speaking":
                self.agent_state = "idle"
                self.log_status("Ready")

        threading.Thread(target=worker, daemon=True).start()

    def trigger_emergency_stop(self) -> None:
        self.stop_event.set()
        self.computer_use.control.emergency_stop()
        self.listening = False
        self.paused = False
        self.agent_state = "stopped"
        self._cancel_speech()
        self._post_ui(
            lambda: [
                self.mic_btn.configure(
                    text="Listen (Hindi / English)",
                    fg_color=ELECTRIC_BLUE,
                    hover_color=ELECTRIC_BLUE_HOVER,
                ),
                self.pause_btn.configure(text="Pause", fg_color=BG_CARD),
            ]
        )
        self.log_status("EMERGENCY STOP ACTIVE")
        self._set_response("Emergency Stop triggered. Listening, speech, drawing, and computer-use halted.")
        self.relay_client.push_sync(
            event={
                "kind": "status",
                "severity": "warning",
                "title": "Emergency Stop Triggered",
                "detail": "Listening, speech, drawing, and computer-use halted on Windows PC.",
            }
        )

    def _refresh_history(self) -> None:
        rows = self.history.list_recent(80)
        self.history_box.configure(state="normal")
        self.history_box.delete("1.0", "end")
        if not rows:
            self.history_box.insert("1.0", "No tasks yet. Run a voice or text command to begin.")
        else:
            for created_at, source, user_text, action_type, summary, status in rows:
                self.history_box.insert(
                    "end",
                    f"[{created_at}] {status} · {source} · {action_type}\n> {user_text}\n{summary}\n\n",
                )
        self.history_box.configure(state="disabled")

    def _clear_history(self) -> None:
        self.history.clear()
        self._refresh_history()

    def _on_close(self) -> None:
        self.stop_event.set()
        self.computer_use.control.emergency_stop()
        self._cancel_speech()
        try:
            self.tray.stop()
        except Exception:
            pass
        try:
            import pygame  # type: ignore

            if pygame.mixer.get_init():
                pygame.mixer.quit()
        except Exception:
            pass
        self.relay_client.stop()
        if self.bridge:
            self.bridge.stop()
        self.destroy()


def main() -> None:
    app = MyAIAgentDesktopApp()
    app.mainloop()


if __name__ == "__main__":
    main()
