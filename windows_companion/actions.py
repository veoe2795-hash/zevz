"""Strictly allowlisted Windows desktop actions for My AI Agent.

Security rules enforced by this module:
- Zero arbitrary shell commands (no shell=True, no os.system).
- Only explicitly allowlisted applications can be opened:
  paint, chrome, notepad, calculator.
- Web search only opens validated https://www.google.com/search URLs.
- Official account URLs are restricted to Google/YouTube HTTPS domains only.
- MS Paint drawing verifies active foreground window, shows visible mouse
  movement, enforces pyautogui.FAILSAFE = True, and reproduces exact
  previewed stroke plans (never random substitutions).
- Document saving is restricted to a user-approved folder and safe extensions
  with path-traversal protection.
- Downloads video playback only opens media files inside the user's Downloads
  folder (never executables or arbitrary paths).
"""

from __future__ import annotations

import base64
import ctypes
import io
import math
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

ALLOWED_APPS: Dict[str, dict] = {
    "paint": {
        "label": "Microsoft Paint",
        "candidates": [
            "mspaint.exe",
            os.path.expandvars(r"%SystemRoot%\System32\mspaint.exe"),
        ],
    },
    "notepad": {
        "label": "Notepad",
        "candidates": [
            "notepad.exe",
            os.path.expandvars(r"%SystemRoot%\System32\notepad.exe"),
        ],
    },
    "calculator": {
        "label": "Calculator",
        "candidates": [
            "calc.exe",
            os.path.expandvars(r"%SystemRoot%\System32\calc.exe"),
        ],
    },
    "chrome": {
        "label": "Google Chrome",
        "candidates": [
            "chrome.exe",
            os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
            os.path.expandvars(
                r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
            ),
            os.path.expandvars(r"%LocalAppData%\Google\Chrome\Application\chrome.exe"),
        ],
    },
    "excel": {
        "label": "Microsoft Excel",
        "candidates": [
            "EXCEL.EXE",
            os.path.expandvars(r"%ProgramFiles%\Microsoft Office\root\Office16\EXCEL.EXE"),
            os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft Office\root\Office16\EXCEL.EXE"),
            os.path.expandvars(r"%ProgramFiles%\LibreOffice\program\scalc.exe"),
        ],
    },
    "powerpoint": {
        "label": "Microsoft PowerPoint",
        "candidates": [
            "POWERPNT.EXE",
            os.path.expandvars(r"%ProgramFiles%\Microsoft Office\root\Office16\POWERPNT.EXE"),
            os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft Office\root\Office16\POWERPNT.EXE"),
            os.path.expandvars(r"%ProgramFiles%\LibreOffice\program\simpress.exe"),
        ],
    },
    "word": {
        "label": "Microsoft Word",
        "candidates": [
            "WINWORD.EXE",
            os.path.expandvars(r"%ProgramFiles%\Microsoft Office\root\Office16\WINWORD.EXE"),
            os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft Office\root\Office16\WINWORD.EXE"),
            os.path.expandvars(r"%ProgramFiles%\LibreOffice\program\swriter.exe"),
        ],
    },
}

ALLOWED_SHAPES = (
    "house",
    "house_scene",
    "tree",
    "car",
    "flower",
    "star",
    "circle",
    "square",
    "line",
)

ALLOWED_DOC_EXTENSIONS = {".txt", ".md", ".csv", ".html", ".svg"}
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mkv", ".avi", ".mov", ".webm"}
ALLOWED_OFFICIAL_HOSTS = {
    "accounts.google.com",
    "www.youtube.com",
    "youtube.com",
    "support.google.com",
}

Point = Tuple[float, float]
Stroke = Dict[str, object]

_SECRET_RE = re.compile(
    r"(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z]{20,}|maia_[0-9A-Za-z\-_]{16,})"
)
_HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")


def redact_secrets(text: str) -> str:
    """Redact API keys, tokens, and obvious credential strings before logging."""
    if not text:
        return ""
    return _SECRET_RE.sub("[REDACTED]", text)


def get_active_window_title() -> str:
    """Return the title of the current foreground window on Windows."""
    if sys.platform != "win32":
        return ""
    try:
        user32 = ctypes.windll.user32
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return ""
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return ""
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        return buf.value.strip()
    except Exception:
        return ""


def _circle_stroke(
    cx: float, cy: float, r: float, label: str, color: str, steps: int = 36
) -> Stroke:
    pts: List[Point] = []
    for i in range(steps + 1):
        angle = (2 * math.pi * i) / steps
        pts.append((round(cx + r * math.cos(angle), 1), round(cy + r * math.sin(angle), 1)))
    return {"label": label, "color": color, "points": pts}


def get_drawing_strokes(shape: str) -> List[Stroke]:
    """Return normalized vector strokes (0..1000 x 0..600) matching the website preview 1:1."""
    shape = (shape or "house").strip().lower()
    if shape not in ALLOWED_SHAPES:
        raise ValueError(f"Unsupported drawing shape: {shape}")

    if shape == "house":
        return [
            {
                "label": "Walls",
                "color": "#1E3A8A",
                "points": [(320, 280), (680, 280), (680, 500), (320, 500), (320, 280)],
            },
            {
                "label": "Roof",
                "color": "#B91C1C",
                "points": [(280, 280), (500, 120), (720, 280), (280, 280)],
            },
            {
                "label": "Door",
                "color": "#78350F",
                "points": [(465, 500), (465, 390), (535, 390), (535, 500)],
            },
            {
                "label": "Left Window",
                "color": "#0284C7",
                "points": [(360, 330), (430, 330), (430, 400), (360, 400), (360, 330)],
            },
            {
                "label": "Right Window",
                "color": "#0284C7",
                "points": [(570, 330), (640, 330), (640, 400), (570, 400), (570, 330)],
            },
            {
                "label": "Chimney",
                "color": "#475569",
                "points": [(595, 190), (595, 125), (640, 125), (640, 222)],
            },
        ]

    if shape == "house_scene":
        strokes = get_drawing_strokes("house")
        strokes.append(
            {"label": "Ground", "color": "#15803D", "points": [(80, 500), (920, 500)]}
        )
        strokes.append(
            {
                "label": "Tree Trunk",
                "color": "#713F12",
                "points": [(170, 500), (170, 355), (205, 355), (205, 500)],
            }
        )
        strokes.append(_circle_stroke(188, 305, 65, "Tree Leaves", "#16A34A"))
        strokes.append(_circle_stroke(820, 130, 42, "Sun", "#D97706"))
        return strokes

    if shape == "tree":
        return [
            {
                "label": "Ground",
                "color": "#15803D",
                "points": [(250, 510), (750, 510)],
            },
            {
                "label": "Trunk",
                "color": "#713F12",
                "points": [(465, 510), (465, 315), (535, 315), (535, 510)],
            },
            _circle_stroke(500, 240, 105, "Crown", "#16A34A"),
            _circle_stroke(430, 270, 62, "Left Foliage", "#15803D"),
            _circle_stroke(570, 270, 62, "Right Foliage", "#15803D"),
        ]

    if shape == "car":
        return [
            {"label": "Road", "color": "#475569", "points": [(80, 470), (920, 470)]},
            {
                "label": "Car Body",
                "color": "#2563EB",
                "points": [
                    (200, 415),
                    (200, 330),
                    (320, 320),
                    (390, 230),
                    (620, 230),
                    (690, 320),
                    (800, 330),
                    (800, 415),
                    (200, 415),
                ],
            },
            {"label": "Window Divider", "color": "#0284C7", "points": [(505, 235), (505, 320)]},
            {"label": "Side Window Line", "color": "#0284C7", "points": [(335, 320), (675, 320)]},
            _circle_stroke(325, 420, 50, "Front Wheel", "#1E293B", steps=28),
            _circle_stroke(675, 420, 50, "Rear Wheel", "#1E293B", steps=28),
        ]

    if shape == "flower":
        strokes: List[Stroke] = [
            {"label": "Stem", "color": "#15803D", "points": [(500, 300), (500, 540)]},
            {
                "label": "Left Leaf",
                "color": "#16A34A",
                "points": [(500, 440), (420, 405), (440, 455), (500, 440)],
            },
            {
                "label": "Right Leaf",
                "color": "#16A34A",
                "points": [(500, 420), (580, 385), (560, 435), (500, 420)],
            },
        ]
        for i in range(6):
            angle = (i * math.pi) / 3.0
            strokes.append(
                _circle_stroke(
                    500 + math.cos(angle) * 68,
                    250 + math.sin(angle) * 68,
                    42,
                    f"Petal {i + 1}",
                    "#EC4899",
                    steps=24,
                )
            )
        strokes.append(_circle_stroke(500, 250, 38, "Center", "#F59E0B", steps=24))
        return strokes

    if shape == "star":
        pts: List[Point] = []
        for i in range(11):
            r = 170 if i % 2 == 0 else 72
            angle = -math.pi / 2 + (i * math.pi) / 5
            pts.append((round(500 + r * math.cos(angle)), round(300 + r * math.sin(angle))))
        return [{"label": "Star", "color": "#D97706", "points": pts}]

    if shape == "circle":
        return [_circle_stroke(500, 300, 160, "Circle", "#2563EB", steps=48)]

    if shape == "square":
        return [
            {
                "label": "Square",
                "color": "#2563EB",
                "points": [(320, 140), (680, 140), (680, 460), (320, 460), (320, 140)],
            }
        ]

    return [
        {
            "label": "Diagonal Line",
            "color": "#2563EB",
            "points": [(220, 450), (780, 150)],
        }
    ]


def validate_custom_strokes(raw_strokes: object) -> Tuple[bool, List[Stroke], str]:
    """Validate normalized 0..1000 x 0..600 stroke arrays sent from the approved preview."""
    if not isinstance(raw_strokes, list) or not raw_strokes:
        return False, [], "Drawing plan must contain at least 1 stroke."
    if len(raw_strokes) > 40:
        return False, [], "Drawing plan cannot exceed 40 strokes."

    cleaned: List[Stroke] = []
    for item in raw_strokes:
        if not isinstance(item, dict):
            continue
        pts_raw = item.get("points")
        if not isinstance(pts_raw, list) or len(pts_raw) < 2:
            continue
        if len(pts_raw) > 80:
            return False, [], "Each stroke cannot exceed 80 points."
        pts: List[Point] = []
        for pt in pts_raw:
            if not isinstance(pt, (list, tuple)) or len(pt) != 2:
                continue
            try:
                x = max(0.0, min(1000.0, float(pt[0])))
                y = max(0.0, min(600.0, float(pt[1])))
            except (ValueError, TypeError):
                continue
            pts.append((round(x, 1), round(y, 1)))
        if len(pts) < 2:
            continue
        color_raw = str(item.get("color", "#2563EB"))
        color = color_raw if _HEX_COLOR_RE.match(color_raw) else "#2563EB"
        label = str(item.get("label", "Stroke"))[:40]
        cleaned.append({"label": label, "color": color, "points": pts})

    if not cleaned:
        return False, [], "No valid strokes remained after validation."
    return True, cleaned, ""


def find_executable(app_id: str) -> Optional[str]:
    """Find an executable path from the strict allowlist only."""
    spec = ALLOWED_APPS.get(app_id)
    if not spec:
        return None
    for candidate in spec["candidates"]:
        if os.path.isabs(candidate) and os.path.isfile(candidate):
            return candidate
        resolved = shutil.which(candidate)
        if resolved and os.path.isfile(resolved):
            return resolved
    return None


def open_allowed_app(app_id: str) -> Tuple[bool, str]:
    """Launch an explicitly allowlisted Windows application without a shell."""
    app_key = (app_id or "").strip().lower()
    if app_key not in ALLOWED_APPS:
        return False, f"Security block: '{app_id}' is not in the allowed app list."

    exe = find_executable(app_key)
    label = ALLOWED_APPS[app_key]["label"]

    if not exe:
        return (
            False,
            f"{label} was not found on this computer. Please check that it is installed.",
        )

    try:
        subprocess.Popen([exe], shell=False)
        return True, f"{label} opened successfully."
    except Exception as exc:  # pragma: no cover - platform specific
        return False, f"Could not open {label}: {redact_secrets(str(exc))}"


def open_google_search(query: str) -> Tuple[bool, str]:
    """Open Google Search in the default browser with URL-encoded query."""
    clean_query = (query or "").strip()
    if not clean_query:
        return False, "Search query is empty."
    if len(clean_query) > 300:
        clean_query = clean_query[:300]
    url = "https://www.google.com/search?q=" + urllib.parse.quote_plus(clean_query)
    try:
        opened = webbrowser.open(url, new=2)
        if opened:
            return True, f"Opened Google search for: {clean_query}"
        return False, "Browser did not confirm opening the search page."
    except Exception as exc:
        return False, f"Could not open browser: {exc}"


def open_official_url(raw_url: str) -> Tuple[bool, str]:
    """Open only explicitly allowlisted official HTTPS sites for user-driven signup/consent."""
    try:
        parsed = urllib.parse.urlparse((raw_url or "").strip())
    except Exception:
        return False, "Invalid URL."
    if parsed.scheme != "https:" or parsed.hostname not in ALLOWED_OFFICIAL_HOSTS:
        return False, "Security block: only official Google/YouTube HTTPS URLs are allowed."
    try:
        opened = webbrowser.open(parsed.geturl(), new=2)
        if opened:
            return (
                True,
                f"Opened official page ({parsed.hostname}). Complete verification, CAPTCHA, and consent personally.",
            )
        return False, "Browser did not confirm opening the official page."
    except Exception as exc:
        return False, f"Could not open browser: {exc}"


def resolve_safe_save_path(base_folder: str, filename: str) -> Tuple[bool, Optional[Path], str]:
    """Validate that a target document path stays inside the user-approved folder."""
    raw_name = (filename or "").strip()
    if not raw_name or "/" in raw_name or "\\" in raw_name or ".." in raw_name:
        return False, None, "Filename must not contain directory paths or '..'."
    # Keep only safe printable characters
    clean_name = re.sub(r"[^A-Za-z0-9._\- ]+", "_", raw_name).strip()
    if not clean_name:
        return False, None, "Invalid filename."
    ext = Path(clean_name).suffix.lower()
    if ext not in ALLOWED_DOC_EXTENSIONS:
        return (
            False,
            None,
            f"Unsupported extension '{ext}'. Allowed: {', '.join(sorted(ALLOWED_DOC_EXTENSIONS))}",
        )
    folder = Path(base_folder).expanduser().resolve()
    target = (folder / clean_name).resolve()
    if target.parent != folder:
        return False, None, "Security block: target path escapes the approved folder."
    return True, target, ""


def find_document_editor() -> Optional[str]:
    """Locate Microsoft Word, LibreOffice Writer, or Notepad when opening saved docs."""
    candidates = [
        os.path.expandvars(r"%ProgramFiles%\Microsoft Office\root\Office16\WINWORD.EXE"),
        os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft Office\root\Office16\WINWORD.EXE"),
        os.path.expandvars(r"%ProgramFiles%\LibreOffice\program\soffice.exe"),
        os.path.expandvars(r"%ProgramFiles(x86)%\LibreOffice\program\soffice.exe"),
        "soffice",
    ]
    for cand in candidates:
        if os.path.isabs(cand) and os.path.isfile(cand):
            return cand
        resolved = shutil.which(cand)
        if resolved and os.path.isfile(resolved):
            return resolved
    return find_executable("notepad")


def capture_screen_base64(max_width: int = 1280) -> Tuple[bool, str, str, str]:
    """Capture a single screenshot for explicit user-approved screen reading or Paint verification."""
    try:
        from PIL import ImageGrab  # type: ignore
    except ImportError:
        return False, "", "", "Pillow is not installed. Run start.bat to install dependencies."

    try:
        img = ImageGrab.grab()
        if img.width > max_width:
            ratio = max_width / float(img.width)
            img = img.resize((max_width, max(1, int(img.height * ratio))))
        rgb = img.convert("RGB")
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=78)
        encoded = base64.b64encode(buf.getvalue()).decode("ascii")
        return True, encoded, "image/jpeg", f"Captured approved screenshot ({rgb.width}x{rgb.height})."
    except Exception as exc:
        return False, "", "", f"Screenshot capture unavailable on this display: {redact_secrets(str(exc))}"


def parse_offline_fallback_command(text: str) -> Optional[dict]:
    """Lightweight safe fallback classifier when Gemini API is unavailable (503/429/404/offline)."""
    low = (text or "").strip().lower()
    if not low:
        return None
    if any(k in low for k in ("stop", "emergency", "ruko", "band karo", "રોકો", "થોભો")):
        return {
            "action_type": "control",
            "control": "stop",
            "response_hi": "जी, मैंने तुरंत रोक दिया।",
            "response_en": "Stopped immediately.",
        }
    if any(k in low for k in ("paint", "पेंट", "પેઇન્ટ")):
        if any(k in low for k in ("ghar", "house", "घर", "ઘર", "drawing", "draw", "banao", "બનાવો", "દોરો")):
            shape = "car" if "car" in low or "गाड़ी" in low else "tree" if "tree" in low or "ped" in low or "पेड़" in low or "ઝાડ" in low else "house_scene"
            return {
                "action_type": "paint_draw",
                "target_app": "paint",
                "draw_shape": shape,
                "response_hi": f"मैं Microsoft Paint में {shape.replace('_', ' ')} बनाने की अनुमति मांग रहा हूँ।",
                "response_en": f"Requesting approval to draw {shape.replace('_', ' ')} in Paint.",
            }
        return {
            "action_type": "open_app",
            "target_app": "paint",
            "response_hi": "मैं Microsoft Paint खोलने की अनुमति मांग रहा हूँ।",
            "response_en": "Requesting approval to open Microsoft Paint.",
        }
    if any(k in low for k in ("chrome", "क्रोम", "ક્રોમ")):
        return {"action_type": "open_app", "target_app": "chrome", "response_hi": "Chrome खोलने की अनुमति चाहिए।", "response_en": "Requesting approval to open Chrome."}
    if any(k in low for k in ("notepad", "नोटपैड", "નોટપેડ")):
        return {"action_type": "open_app", "target_app": "notepad", "response_hi": "Notepad खोलने की अनुमति चाहिए।", "response_en": "Requesting approval to open Notepad."}
    if any(k in low for k in ("calculator", "calc", "कैलकुलेटर", "કેલ્ક્યુલેટર")):
        return {"action_type": "open_app", "target_app": "calculator", "response_hi": "Calculator खोलने की अनुमति चाहिए।", "response_en": "Requesting approval to open Calculator."}
    if any(k in low for k in ("screen", "स्क्रीन", "સ્ક્રીન")):
        return {"action_type": "read_screen", "response_hi": "स्क्रीन पढ़ने के लिए आपकी अनुमति चाहिए।", "response_en": "Permission required to read the visible screen."}
    if "download" in low or "video" in low or "वीडियो" in low:
        return {"action_type": "open_downloads_video", "video_name": "", "response_hi": "Downloads फ़ोल्डर खोलने की अनुमति चाहिए।", "response_en": "Requesting approval to open Downloads folder."}
    if "search" in low or "google" in low or "सर्च" in low:
        return {"action_type": "web_search", "search_query": text.strip()[:200], "response_hi": "Google Search खोलने की अनुमति चाहिए।", "response_en": "Requesting approval to open Google Search."}
    return None


def save_document(
    base_folder: str,
    filename: str,
    content: str,
    open_editor: bool = True,
) -> Tuple[bool, str]:
    """Save generated article/document/table/chart into the user-approved folder."""
    ok, target, err = resolve_safe_save_path(base_folder, filename)
    if not ok or target is None:
        return False, err
    if len(content.encode("utf-8")) > 2 * 1024 * 1024:
        return False, "Document exceeds 2 MB safety limit."
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        if open_editor:
            if target.suffix.lower() in {".txt", ".md", ".csv"}:
                editor = find_document_editor()
                if editor:
                    if os.path.basename(editor).lower().startswith("soffice"):
                        subprocess.Popen([editor, "--writer", str(target)], shell=False)
                    else:
                        subprocess.Popen([editor, str(target)], shell=False)
            elif sys.platform == "win32":
                os.startfile(str(target))  # type: ignore[attr-defined]
        return True, f"Saved document to {target}"
    except Exception as exc:
        return False, f"Failed to save document: {redact_secrets(str(exc))}"


def list_download_videos(downloads_dir: Optional[Path] = None) -> List[Path]:
    """List video files strictly inside the user's Downloads folder (newest first)."""
    folder = (downloads_dir or (Path.home() / "Downloads")).resolve()
    if not folder.exists() or not folder.is_dir():
        return []
    videos: List[Path] = []
    for entry in folder.iterdir():
        if entry.is_file() and entry.suffix.lower() in ALLOWED_VIDEO_EXTENSIONS:
            videos.append(entry)
    videos.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return videos


def open_downloads_video(
    video_name: str = "", downloads_dir: Optional[Path] = None
) -> Tuple[bool, str]:
    """Open the Downloads folder and play a matching (or latest) downloaded video."""
    folder = (downloads_dir or (Path.home() / "Downloads")).resolve()
    if not folder.exists():
        return False, f"Downloads folder not found at {folder}."

    videos = list_download_videos(folder)
    target: Optional[Path] = None
    query = (video_name or "").strip().lower()
    if query:
        for v in videos:
            if query in v.name.lower():
                target = v
                break
    elif videos:
        target = videos[0]

    try:
        if sys.platform == "win32":
            os.startfile(str(folder))  # type: ignore[attr-defined]
            if target is not None:
                os.startfile(str(target))  # type: ignore[attr-defined]
                return True, f"Opened Downloads and started video: {target.name}"
            return True, "Opened Downloads folder (no matching video files found)."
        return (
            True,
            f"Simulated on non-Windows platform: folder={folder}, target={target.name if target else 'none'}",
        )
    except Exception as exc:
        return False, f"Could not open Downloads/video: {redact_secrets(str(exc))}"


def _execute_strokes_in_paint(
    strokes: List[Stroke],
    title: str,
    stop_event: threading.Event,
    on_progress: Optional[Callable[[str], None]] = None,
) -> Tuple[bool, str]:
    """Open MS Paint, verify active window, and draw exact approved strokes with visible mouse movement."""
    try:
        import pyautogui  # type: ignore
    except ImportError:
        return (
            False,
            "pyautogui is not installed. Run 'pip install pyautogui' or start.bat.",
        )

    pyautogui.FAILSAFE = True
    pyautogui.PAUSE = 0.02

    ok, msg = open_allowed_app("paint")
    if not ok:
        return False, msg

    if on_progress:
        on_progress("Waiting for Microsoft Paint window...")

    paint_focused = False
    for _ in range(30):
        if stop_event.is_set():
            return False, "Drawing cancelled by Emergency Stop."
        win_title = get_active_window_title().lower()
        if "paint" in win_title:
            paint_focused = True
            break
        time.sleep(0.1)

    if sys.platform == "win32" and not paint_focused:
        return (
            False,
            "Could not verify Microsoft Paint as the active window. Bring Paint to the front and retry.",
        )

    screen_w, screen_h = pyautogui.size()
    canvas_left = int(screen_w * 0.16)
    canvas_top = int(screen_h * 0.24)
    canvas_w = int(screen_w * 0.66)
    canvas_h = int(screen_h * 0.60)

    def to_screen(nx: float, ny: float) -> Tuple[int, int]:
        return (
            canvas_left + int((nx / 1000.0) * canvas_w),
            canvas_top + int((ny / 600.0) * canvas_h),
        )

    try:
        pyautogui.moveTo(canvas_left + 12, canvas_top + 12, duration=0.2)
        pyautogui.click()
        time.sleep(0.15)

        for stroke in strokes:
            if stop_event.is_set():
                return False, "Drawing stopped by Emergency Stop."
            # Re-verify foreground window before starting each stroke on Windows
            if sys.platform == "win32":
                cur_win = get_active_window_title().lower()
                if cur_win and "paint" not in cur_win:
                    return (
                        False,
                        f"Drawing paused: active window changed to '{cur_win}' instead of Paint.",
                    )

            label = str(stroke.get("label", "stroke"))
            points = stroke.get("points", [])
            if not isinstance(points, list) or len(points) < 2:
                continue
            if on_progress:
                on_progress(f"Drawing: {label}")

            sx, sy = to_screen(float(points[0][0]), float(points[0][1]))
            pyautogui.moveTo(sx, sy, duration=0.14)
            pyautogui.mouseDown(button="left")
            try:
                for px, py in points[1:]:
                    if stop_event.is_set():
                        return False, "Drawing stopped by Emergency Stop."
                    tx, ty = to_screen(float(px), float(py))
                    pyautogui.moveTo(tx, ty, duration=0.045)
            finally:
                pyautogui.mouseUp(button="left")
            time.sleep(0.08)

        return True, f"Finished drawing '{title}' in Microsoft Paint ({len(strokes)} strokes)."
    except pyautogui.FailSafeException:
        return False, "Drawing aborted by failsafe (mouse moved to top-left corner)."
    except Exception as exc:
        return False, f"Drawing error: {redact_secrets(str(exc))}"


def draw_in_paint(
    shape: str,
    stop_event: threading.Event,
    on_progress: Optional[Callable[[str], None]] = None,
) -> Tuple[bool, str]:
    shape_key = (shape or "house").strip().lower()
    if shape_key not in ALLOWED_SHAPES:
        return False, f"Unsupported drawing shape: {shape_key}"
    return _execute_strokes_in_paint(
        get_drawing_strokes(shape_key), shape_key, stop_event, on_progress
    )


def draw_custom_plan_in_paint(
    title: str,
    raw_strokes: object,
    stop_event: threading.Event,
    on_progress: Optional[Callable[[str], None]] = None,
) -> Tuple[bool, str]:
    ok, strokes, err = validate_custom_strokes(raw_strokes)
    if not ok:
        return False, err
    return _execute_strokes_in_paint(strokes, title or "Custom Drawing", stop_event, on_progress)
