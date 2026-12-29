"""Permission-based Computer-Use Agent Engine for ZEVA Windows Companion (v3.0).

Safety & honesty guarantees:
- Zero arbitrary shell execution (no shell=True, no os.system, no PowerShell/cmd).
- Explicit user approval required before executing any plan.
- Semantic UI controls first (pywinauto UIA -> OCR -> safe relative fallback).
- Bounded retries (max 2), per-step timeout, total task timeout, pause, resume,
  cancellation, and emergency stop via thread-safe ControlManager.
- Strict security screening: blocks password/OTP/CAPTCHA/registry/shell requests
  and restricts URLs to validated https:// (or safe Google Search queries).
- Honest verification: NEVER reports verified=True without an actual check
  (file read-back, pixel diff ratio, Playwright page title, or UIA check).
- Reports missing optional dependencies and non-Windows host limitations clearly.
"""

from __future__ import annotations

import base64
import csv
import importlib.util
import io
import os
import re
import subprocess
import sys
import threading
import time
import urllib.parse
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from actions import (
    ALLOWED_APPS,
    find_executable as find_allowed_executable,
    get_active_window_title,
    open_allowed_app,
    redact_secrets,
    resolve_safe_save_path,
)

SUPPORTED_COMPUTER_USE_APPS = ("paint", "excel", "powerpoint", "word", "chrome")

BLOCKED_GOAL_PATTERNS = (
    r"\bpassword\b",
    r"\bpasscode\b",
    r"\botp\b",
    r"\bcaptcha\b",
    r"\bcredit card\b",
    r"\bcvv\b",
    r"\bpin code\b",
    r"\bbank login\b",
    r"\bpowershell\b",
    r"\bcmd\.exe\b",
    r"\bregedit\b",
    r"\bregistry\b",
    r"\bformat\s+[a-z]:",
    r"\brm\s+-rf\b",
    r"\bdel\s+/s\b",
    r"\bshell\s+exec\b",
    r"\bbypass\b",
)

BLOCKED_URL_SCHEMES = ("javascript:", "file:", "data:", "vbscript:", "chrome:", "edge:", "about:")


def _has_module(name: str) -> bool:
    try:
        return importlib.util.find_spec(name) is not None
    except Exception:
        return False


def detect_capabilities() -> Dict[str, Any]:
    """Truthfully probe installed Python automation backends and OS environment."""
    is_windows = sys.platform == "win32"
    display_available = is_windows or bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))
    modules = {
        "pillow": _has_module("PIL"),
        "pyautogui": _has_module("pyautogui"),
        "pywinauto": _has_module("pywinauto"),
        "pytesseract": _has_module("pytesseract"),
        "playwright": _has_module("playwright"),
        "openpyxl": _has_module("openpyxl"),
        "python_pptx": _has_module("pptx"),
        "python_docx": _has_module("docx"),
        "pystray": _has_module("pystray"),
    }
    apps_installed = {
        app_id: bool(find_allowed_executable(app_id))
        for app_id in SUPPORTED_COMPUTER_USE_APPS
    }
    return {
        "platform": sys.platform,
        "is_windows": is_windows,
        "display_available": display_available,
        "modules": modules,
        "apps_installed": apps_installed,
        "semantic_uia_available": is_windows and modules["pywinauto"],
        "ocr_available": modules["pytesseract"] and modules["pillow"],
        "screenshot_available": display_available and (modules["pillow"] or modules["pyautogui"]),
        "browser_automation_available": modules["playwright"],
    }


def check_goal_safety(goal: str) -> Tuple[bool, str]:
    """Block sensitive credential, CAPTCHA bypass, registry, or shell-exec goals."""
    text = (goal or "").strip()
    if not text:
        return False, "Task goal cannot be empty."
    if len(text) > 500:
        return False, "Task goal is too long (max 500 characters)."
    low = text.lower()
    for pat in BLOCKED_GOAL_PATTERNS:
        if re.search(pat, low):
            return (
                False,
                "Blocked for your safety: ZEVA never enters passwords/OTPs, bypasses CAPTCHAs, edits the registry, or runs shell commands.",
            )
    return True, ""


def validate_chrome_target(url: str = "", search_query: str = "") -> Tuple[bool, str, str]:
    """Validate a safe Chrome target URL (https:// only) or build a Google Search URL."""
    raw_url = (url or "").strip()
    raw_query = (search_query or "").strip()
    if raw_url:
        low = raw_url.lower()
        for scheme in BLOCKED_URL_SCHEMES:
            if low.startswith(scheme):
                return False, "", f"Blocked unsafe URL scheme: {scheme}"
        if not low.startswith("https://"):
            return False, "", "Only https:// URLs are permitted for Chrome automation."
        parsed = urllib.parse.urlparse(raw_url)
        if not parsed.netloc or parsed.username or parsed.password:
            return False, "", "Invalid or credentialed URL blocked."
        return True, raw_url, ""
    if raw_query:
        if len(raw_query) > 300:
            return False, "", "Search query must be 300 characters or fewer."
        encoded = urllib.parse.quote_plus(raw_query)
        return True, f"https://www.google.com/search?q={encoded}", ""
    return False, "", "Provide either an https:// URL or a search query for Chrome."


def _safe_filename(raw_name: str, default_stem: str, ext: str) -> str:
    clean_ext = ext if ext.startswith(".") else f".{ext}"
    name = (raw_name or "").strip()
    if not name:
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        return f"{default_stem}_{stamp}{clean_ext}"
    # Strip any directory segments before passing to resolve_safe_save_path
    base = Path(name).name
    if "." not in base:
        base = f"{base}{clean_ext}"
    elif not base.lower().endswith(clean_ext.lower()):
        stem = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(base).stem).strip("._-") or default_stem
        base = f"{stem}{clean_ext}"
    safe_stem = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(base).stem).strip("._-") or default_stem
    return f"{safe_stem}{Path(base).suffix.lower()}"


def compute_image_diff_ratio(bytes_a: bytes, bytes_b: bytes) -> Optional[float]:
    """Compute fraction of pixels that visibly changed between two images.

    Returns None when Pillow is unavailable or either image cannot be decoded,
    so callers never fabricate a verification result.
    """
    if not bytes_a or not bytes_b:
        return None
    try:
        from PIL import Image, ImageChops  # type: ignore

        img_a = Image.open(io.BytesIO(bytes_a)).convert("RGB")
        img_b = Image.open(io.BytesIO(bytes_b)).convert("RGB")
        if img_a.size != img_b.size:
            img_b = img_b.resize(img_a.size)
        # Downscale for fast deterministic verification
        img_a.thumbnail((320, 240))
        img_b.thumbnail((320, 240))
        diff = ImageChops.difference(img_a, img_b)
        pixels = list(diff.getdata())
        if not pixels:
            return 0.0
        changed = sum(1 for r, g, b in pixels if (r + g + b) > 24)
        return round(changed / float(len(pixels)), 5)
    except Exception:
        return None


class ControlManager:
    """Thread-safe pause, resume, cancel, timeout, and emergency stop controller."""

    def __init__(self, external_stop_event: Optional[threading.Event] = None) -> None:
        self._lock = threading.Lock()
        self._paused = threading.Event()
        self._cancelled = threading.Event()
        self._external_stop = external_stop_event
        self._running = False
        self._current_task_id = ""
        self._current_step = ""

    def begin(self, task_id: str) -> None:
        with self._lock:
            self._paused.clear()
            self._cancelled.clear()
            self._running = True
            self._current_task_id = task_id
            self._current_step = "Starting"

    def finish(self) -> None:
        with self._lock:
            self._running = False
            self._paused.clear()
            self._current_step = ""

    def set_step(self, label: str) -> None:
        with self._lock:
            self._current_step = label

    def pause(self) -> None:
        self._paused.set()

    def resume(self) -> None:
        self._paused.clear()

    def cancel(self) -> None:
        self._cancelled.set()
        self._paused.clear()

    def emergency_stop(self) -> None:
        self._cancelled.set()
        self._paused.clear()
        if self._external_stop is not None:
            self._external_stop.set()

    @property
    def is_paused(self) -> bool:
        return self._paused.is_set()

    @property
    def is_cancelled(self) -> bool:
        ext = self._external_stop.is_set() if self._external_stop is not None else False
        return self._cancelled.is_set() or ext

    def status(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "running": self._running,
                "paused": self._paused.is_set(),
                "cancelled": self.is_cancelled,
                "task_id": self._current_task_id,
                "current_step": self._current_step,
            }

    def check(self, step_deadline: float, total_deadline: float, now: Optional[float] = None) -> None:
        """Raise RuntimeError / TimeoutError cleanly on cancel or deadline expiration."""
        if self.is_cancelled:
            raise RuntimeError("Task cancelled by user or emergency stop.")
        t = now if now is not None else time.monotonic()
        if t > total_deadline:
            raise TimeoutError("Total task timeout exceeded.")
        if t > step_deadline:
            raise TimeoutError("Step timeout exceeded.")

    def wait_if_paused(self, total_deadline: float, poll_s: float = 0.1) -> None:
        while self._paused.is_set():
            if self.is_cancelled:
                raise RuntimeError("Task cancelled while paused.")
            if time.monotonic() > total_deadline:
                raise TimeoutError("Total task timeout exceeded while paused.")
            time.sleep(poll_s)


class SemanticInspector:
    """Inspects the active window, semantic UIA controls, OCR text, and screenshot."""

    def __init__(self, caps: Optional[Dict[str, Any]] = None) -> None:
        self.caps = caps or detect_capabilities()

    def capture_screenshot(self, max_width: int = 1280, quality: int = 70) -> Tuple[bool, bytes, str, str, str]:
        """Capture a single screenshot on demand. Returns (ok, raw_bytes, b64, mime, message)."""
        if not self.caps.get("display_available"):
            return (
                False,
                b"",
                "",
                "",
                f"No desktop display available on this host ({self.caps.get('platform')}). Run on Windows to inspect the live screen.",
            )
        img = None
        if self.caps["modules"].get("pillow"):
            try:
                from PIL import ImageGrab  # type: ignore

                img = ImageGrab.grab()
            except Exception:
                img = None
        if img is None and self.caps["modules"].get("pyautogui"):
            try:
                import pyautogui  # type: ignore

                img = pyautogui.screenshot()
            except Exception as exc:
                return False, b"", "", "", f"Screenshot failed: {redact_secrets(str(exc))}"
        if img is None:
            return False, b"", "", "", "Screenshot unavailable: install Pillow or pyautogui on Windows."
        try:
            rgb = img.convert("RGB")
            if rgb.width > max_width:
                ratio = max_width / float(rgb.width)
                rgb = rgb.resize((max_width, max(1, int(rgb.height * ratio))))
            buf = io.BytesIO()
            rgb.save(buf, format="JPEG", quality=quality)
            raw = buf.getvalue()
            b64 = base64.b64encode(raw).decode("ascii")
            return True, raw, b64, "image/jpeg", "Screenshot captured."
        except Exception as exc:
            return False, b"", "", "", f"Screenshot encoding failed: {redact_secrets(str(exc))}"

    def list_semantic_controls(self, max_controls: int = 40) -> Tuple[bool, List[Dict[str, Any]], str]:
        """Enumerate visible UI Automation controls on Windows via pywinauto."""
        if not self.caps.get("is_windows"):
            return False, [], "Windows UI Automation (UIA) requires Windows."
        if not self.caps["modules"].get("pywinauto"):
            return False, [], "Optional package pywinauto is not installed (pip install pywinauto)."
        try:
            from pywinauto import Desktop  # type: ignore

            desktop = Desktop(backend="uia")
            top = desktop.active_window() if hasattr(desktop, "active_window") else None
            if top is None:
                wins = desktop.windows()
                top = wins[0] if wins else None
            if top is None:
                return False, [], "No active UIA window detected."
            controls: List[Dict[str, Any]] = []
            for elem in top.descendants()[: max_controls * 2]:
                if len(controls) >= max_controls:
                    break
                try:
                    info = elem.element_info
                    name = (info.name or "").strip()
                    ctype = (info.control_type or "").strip()
                    auto_id = (info.automation_id or "").strip()
                    rect = info.rectangle
                    if not name and not auto_id and ctype not in ("Edit", "Document", "Button", "Pane", "Canvas"):
                        continue
                    controls.append(
                        {
                            "name": name[:80],
                            "control_type": ctype,
                            "automation_id": auto_id[:60],
                            "enabled": bool(elem.is_enabled()),
                            "rect": [int(rect.left), int(rect.top), int(rect.right), int(rect.bottom)],
                        }
                    )
                except Exception:
                    continue
            return True, controls, f"Inspected {len(controls)} semantic UIA controls."
        except Exception as exc:
            return False, [], f"UIA inspection failed: {redact_secrets(str(exc))}"

    def extract_ocr(self, img_bytes: bytes) -> Tuple[bool, str, str]:
        if not img_bytes:
            return False, "", "No image provided for OCR."
        if not self.caps.get("ocr_available"):
            return False, "", "Optional OCR (pytesseract + Tesseract binary) is not installed."
        try:
            from PIL import Image  # type: ignore
            import pytesseract  # type: ignore

            img = Image.open(io.BytesIO(img_bytes))
            text = (pytesseract.image_to_string(img) or "").strip()
            return True, text[:2000], f"OCR extracted {len(text)} characters."
        except Exception as exc:
            return False, "", f"OCR unavailable: {redact_secrets(str(exc))}"

    def inspect_screen(self, goal: str = "", include_screenshot: bool = True) -> Dict[str, Any]:
        """Collect active window, UIA semantic controls, OCR summary, and optional screenshot."""
        window_title = get_active_window_title()
        notes: List[str] = []
        screenshot_b64 = ""
        screenshot_mime = ""
        raw_bytes = b""
        screenshot_ok = False

        if include_screenshot:
            ok, raw, b64, mime, msg = self.capture_screenshot()
            screenshot_ok = ok
            raw_bytes = raw
            screenshot_b64 = b64
            screenshot_mime = mime
            if not ok:
                notes.append(msg)

        uia_ok, controls, uia_msg = self.list_semantic_controls()
        if not uia_ok:
            notes.append(uia_msg)

        ocr_text = ""
        ocr_ok = False
        if raw_bytes and self.caps.get("ocr_available"):
            ocr_ok, ocr_text, ocr_msg = self.extract_ocr(raw_bytes)
            if not ocr_ok:
                notes.append(ocr_msg)

        return {
            "ok": True,
            "goal": goal,
            "active_window": window_title,
            "capabilities": self.caps,
            "screenshot_captured": screenshot_ok,
            "screenshot_base64": screenshot_b64,
            "screenshot_mime": screenshot_mime,
            "semantic_controls_available": uia_ok,
            "semantic_controls": controls,
            "ocr_available": ocr_ok,
            "ocr_text": ocr_text,
            "notes": notes,
        }


class AppWorkflows:
    """Real semantic-first workflows for Paint, Excel, PowerPoint, Word, and Chrome."""

    def __init__(self, save_folder: str, caps: Optional[Dict[str, Any]] = None) -> None:
        self.save_folder = save_folder
        self.caps = caps or detect_capabilities()
        self.inspector = SemanticInspector(self.caps)

    def _focus_or_open(self, app_id: str) -> Tuple[bool, str]:
        ok, msg = open_allowed_app(app_id)
        if not ok:
            return False, msg
        time.sleep(0.8)
        return True, msg

    def _open_file_with_app(self, app_id: str, file_path: Path) -> Tuple[bool, str]:
        exe = find_allowed_executable(app_id)
        if not exe:
            return False, f"{ALLOWED_APPS.get(app_id, {}).get('label', app_id)} is not installed on this PC."
        try:
            subprocess.Popen([exe, str(file_path)], shell=False)
            time.sleep(0.9)
            return True, f"Opened {file_path.name} in {Path(exe).name}."
        except Exception as exc:
            return False, f"Could not launch {app_id}: {redact_secrets(str(exc))}"

    def _find_uia_canvas_rect(self) -> Optional[Tuple[int, int, int, int]]:
        """Attempt semantic lookup of MS Paint drawing canvas rect via UIA."""
        if not self.caps.get("semantic_uia_available"):
            return None
        try:
            ok, controls, _ = self.inspector.list_semantic_controls(max_controls=60)
            if not ok:
                return None
            best = None
            best_area = 0
            for ctrl in controls:
                ctype = str(ctrl.get("control_type", "")).lower()
                name = str(ctrl.get("name", "")).lower()
                if ctype in ("pane", "image", "document", "custom") or "canvas" in name:
                    left, top, right, bottom = ctrl["rect"]
                    w, h = right - left, bottom - top
                    area = w * h
                    if w > 300 and h > 220 and area > best_area:
                        best_area = area
                        best = (left + 32, top + 32, right - 32, bottom - 32)
            return best
        except Exception:
            return None

    def run_paint(
        self,
        params: Dict[str, Any],
        control: ControlManager,
        step_deadline: float,
        total_deadline: float,
    ) -> Dict[str, Any]:
        """Paint workflow: open/focus Paint -> UIA canvas rect -> draw -> pixel-diff verify."""
        shape = str(params.get("shape", "house")).strip().lower()
        custom_strokes = params.get("strokes")
        if not self.caps.get("is_windows") or not self.caps.get("display_available"):
            return {
                "ok": False,
                "verified": False,
                "app": "paint",
                "method": "unavailable_platform",
                "message": f"Paint UI automation requires a Windows desktop (current host: {self.caps.get('platform')}).",
            }
        if not self.caps["modules"].get("pyautogui"):
            return {
                "ok": False,
                "verified": False,
                "app": "paint",
                "missing_dependency": "pyautogui",
                "message": "Install pyautogui on Windows to execute Paint drawing.",
            }

        control.wait_if_paused(total_deadline)
        control.check(step_deadline, total_deadline)
        ok_open, open_msg = self._focus_or_open("paint")
        if not ok_open:
            return {"ok": False, "verified": False, "app": "paint", "message": open_msg}

        canvas_rect = self._find_uia_canvas_rect()
        method = "uia_canvas" if canvas_rect else "relative_screen_fallback"

        # Capture before screenshot for real pixel-change verification
        before_ok, before_bytes, _, _, _ = self.inspector.capture_screenshot()

        import pyautogui  # type: ignore

        pyautogui.FAILSAFE = True
        pyautogui.PAUSE = 0.03
        sw, sh = pyautogui.size()
        if canvas_rect:
            cx0, cy0, cx1, cy1 = canvas_rect
        else:
            cx0, cy0, cx1, cy1 = int(sw * 0.14), int(sh * 0.24), int(sw * 0.86), int(sh * 0.84)
        cw = max(120, cx1 - cx0)
        ch = max(100, cy1 - cy0)

        from actions import ALLOWED_SHAPES, get_drawing_strokes, validate_custom_strokes

        if isinstance(custom_strokes, list) and custom_strokes:
            v_ok, strokes, v_err = validate_custom_strokes(custom_strokes)
            if not v_ok:
                return {"ok": False, "verified": False, "app": "paint", "message": v_err}
        else:
            safe_shape = shape if shape in ALLOWED_SHAPES else "house"
            strokes = get_drawing_strokes(safe_shape)

        try:
            for stroke in strokes:
                control.wait_if_paused(total_deadline)
                control.check(step_deadline, total_deadline)
                pts = stroke.get("points", [])
                if not isinstance(pts, list) or len(pts) < 2:
                    continue
                sx0 = int(cx0 + (float(pts[0][0]) / 1000.0) * cw)
                sy0 = int(cy0 + (float(pts[0][1]) / 600.0) * ch)
                pyautogui.moveTo(sx0, sy0, duration=0.14)
                pyautogui.mouseDown(button="left")
                try:
                    for px, py in pts[1:]:
                        control.wait_if_paused(total_deadline)
                        control.check(step_deadline, total_deadline)
                        tx = int(cx0 + (float(px) / 1000.0) * cw)
                        ty = int(cy0 + (float(py) / 600.0) * ch)
                        pyautogui.moveTo(tx, ty, duration=0.05)
                finally:
                    pyautogui.mouseUp(button="left")
        except Exception as exc:
            return {
                "ok": False,
                "verified": False,
                "app": "paint",
                "method": method,
                "message": f"Paint drawing interrupted: {redact_secrets(str(exc))}",
            }

        time.sleep(0.35)
        after_ok, after_bytes, after_b64, after_mime, _ = self.inspector.capture_screenshot()
        diff_ratio = compute_image_diff_ratio(before_bytes, after_bytes) if (before_ok and after_ok) else None
        verified = bool(diff_ratio is not None and diff_ratio >= 0.0015)

        return {
            "ok": True,
            "verified": verified,
            "app": "paint",
            "method": method,
            "diff_ratio": diff_ratio,
            "after_screenshot_base64": after_b64 if after_ok else "",
            "after_screenshot_mime": after_mime if after_ok else "",
            "message": (
                f"Drew in Paint ({method}) and verified pixel change ({diff_ratio:.4f})."
                if verified
                else f"Sent strokes to Paint ({method}), but pixel-change verification could not confirm a canvas change."
            ),
        }

    def run_excel(
        self,
        params: Dict[str, Any],
        control: ControlManager,
        step_deadline: float,
        total_deadline: float,
    ) -> Dict[str, Any]:
        """Excel workflow: create & read-back verify .xlsx (openpyxl) or safe .csv fallback."""
        control.wait_if_paused(total_deadline)
        control.check(step_deadline, total_deadline)

        headers = params.get("headers")
        if not isinstance(headers, list) or not headers:
            headers = ["Item", "Quantity", "Price", "Total"]
        headers = [str(h)[:80] for h in headers[:20]]

        raw_rows = params.get("rows")
        if not isinstance(raw_rows, list) or not raw_rows:
            raw_rows = [["Sample Item", 1, 100, 100]]
        rows = [
            [str(cell)[:120] if not isinstance(cell, (int, float)) else cell for cell in (r if isinstance(r, list) else [r])[: len(headers)]]
            for r in raw_rows[:200]
        ]

        sheet_name = re.sub(r"[^A-Za-z0-9 _-]+", "", str(params.get("sheet_name", "ZEVA_Data")))[:31] or "ZEVA_Data"
        open_after = bool(params.get("open_after", False))

        if self.caps["modules"].get("openpyxl"):
            fname = _safe_filename(str(params.get("filename", "")), "zeva_sheet", ".xlsx")
            target_dir = Path(self.save_folder).resolve()
            target_dir.mkdir(parents=True, exist_ok=True)
            out_path = (target_dir / fname).resolve()
            if out_path.parent != target_dir:
                return {"ok": False, "verified": False, "app": "excel", "message": "Unsafe file path blocked."}

            import openpyxl  # type: ignore

            wb = openpyxl.Workbook()
            ws = wb.active
            ws.title = sheet_name
            ws.append(headers)
            for row in rows:
                ws.append(row)
            wb.save(out_path)

            # Read-back verification
            vb = openpyxl.load_workbook(out_path, read_only=True)
            vs = vb.active
            read_rows = list(vs.iter_rows(values_only=True))
            vb.close()
            header_match = bool(read_rows) and [str(x) for x in read_rows[0][: len(headers)]] == headers
            row_count_ok = len(read_rows) == len(rows) + 1
            verified = header_match and row_count_ok
            fmt = "xlsx"
            fallback_note = ""
        else:
            fname = _safe_filename(str(params.get("filename", "")), "zeva_sheet", ".csv")
            ok_path, out_path_opt, path_err = resolve_safe_save_path(self.save_folder, fname)
            if not ok_path or out_path_opt is None:
                return {"ok": False, "verified": False, "app": "excel", "message": path_err}
            out_path = out_path_opt
            with open(out_path, "w", newline="", encoding="utf-8") as fh:
                writer = csv.writer(fh)
                writer.writerow(headers)
                writer.writerows(rows)

            # Read-back verification
            with open(out_path, "r", newline="", encoding="utf-8") as fh:
                read_rows = list(csv.reader(fh))
            header_match = bool(read_rows) and read_rows[0] == headers
            row_count_ok = len(read_rows) == len(rows) + 1
            verified = header_match and row_count_ok
            fmt = "csv"
            fallback_note = " (openpyxl not installed — saved verified CSV fallback compatible with Excel.)"

        opened_note = ""
        if open_after:
            op_ok, op_msg = self._open_file_with_app("excel", out_path)
            opened_note = f" {op_msg}" if op_ok else f" ({op_msg})"

        return {
            "ok": True,
            "verified": verified,
            "app": "excel",
            "format": fmt,
            "saved_file": str(out_path),
            "rows_written": len(rows),
            "message": (
                f"Created & verified {out_path.name} ({len(rows)} rows, {len(headers)} columns).{fallback_note}{opened_note}"
                if verified
                else f"Wrote {out_path.name}, but read-back verification failed.{fallback_note}"
            ),
        }

    def run_powerpoint(
        self,
        params: Dict[str, Any],
        control: ControlManager,
        step_deadline: float,
        total_deadline: float,
    ) -> Dict[str, Any]:
        """PowerPoint workflow: build .pptx via python-pptx & read-back verify slides."""
        control.wait_if_paused(total_deadline)
        control.check(step_deadline, total_deadline)

        if not self.caps["modules"].get("python_pptx"):
            return {
                "ok": False,
                "verified": False,
                "app": "powerpoint",
                "missing_dependency": "python-pptx",
                "message": "PowerPoint (.pptx) generation requires python-pptx (pip install python-pptx). No fake file was created.",
            }

        title = str(params.get("title", "ZEVA Presentation")).strip()[:120] or "ZEVA Presentation"
        raw_slides = params.get("slides")
        if not isinstance(raw_slides, list) or not raw_slides:
            raw_slides = [
                {
                    "title": "Overview",
                    "bullets": ["Prepared safely by ZEVA Computer-Use Agent.", "Verified by reading back slide structure."],
                }
            ]

        fname = _safe_filename(str(params.get("filename", "")), "zeva_deck", ".pptx")
        target_dir = Path(self.save_folder).resolve()
        target_dir.mkdir(parents=True, exist_ok=True)
        out_path = (target_dir / fname).resolve()
        if out_path.parent != target_dir:
            return {"ok": False, "verified": False, "app": "powerpoint", "message": "Unsafe file path blocked."}

        from pptx import Presentation  # type: ignore

        prs = Presentation()
        cover = prs.slides.add_slide(prs.slide_layouts[0])
        cover.shapes.title.text = title
        if len(cover.placeholders) > 1:
            cover.placeholders[1].text = str(params.get("subtitle", "Created with ZEVA AI v3.0"))[:160]

        for slide_spec in raw_slides[:20]:
            control.wait_if_paused(total_deadline)
            control.check(step_deadline, total_deadline)
            s_title = str(slide_spec.get("title", "Slide"))[:120] if isinstance(slide_spec, dict) else str(slide_spec)[:120]
            bullets = slide_spec.get("bullets", []) if isinstance(slide_spec, dict) else []
            slide = prs.slides.add_slide(prs.slide_layouts[1])
            slide.shapes.title.text = s_title
            tf = slide.placeholders[1].text_frame
            for idx, b in enumerate(bullets[:8]):
                p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
                p.text = str(b)[:200]

        prs.save(out_path)

        # Read-back verification
        check_prs = Presentation(out_path)
        expected_count = 1 + min(20, len(raw_slides))
        verified = len(check_prs.slides) == expected_count and (
            check_prs.slides[0].shapes.title.text == title
        )

        opened_note = ""
        if params.get("open_after", False):
            op_ok, op_msg = self._open_file_with_app("powerpoint", out_path)
            opened_note = f" {op_msg}" if op_ok else f" ({op_msg})"

        return {
            "ok": True,
            "verified": verified,
            "app": "powerpoint",
            "format": "pptx",
            "saved_file": str(out_path),
            "slide_count": len(check_prs.slides),
            "message": (
                f"Created & verified {out_path.name} ({len(check_prs.slides)} slides).{opened_note}"
                if verified
                else f"Wrote {out_path.name}, but slide verification failed."
            ),
        }

    def run_word(
        self,
        params: Dict[str, Any],
        control: ControlManager,
        step_deadline: float,
        total_deadline: float,
    ) -> Dict[str, Any]:
        """Word workflow: create & read-back verify .docx (python-docx) or .md/.txt fallback."""
        control.wait_if_paused(total_deadline)
        control.check(step_deadline, total_deadline)

        title = str(params.get("title", "ZEVA Document")).strip()[:140] or "ZEVA Document"
        content = str(params.get("content", "")).strip()
        if not content:
            content = "Prepared safely by ZEVA Computer-Use Agent."
        paragraphs = [p.strip() for p in content.splitlines() if p.strip()][:200]
        open_after = bool(params.get("open_after", False))

        if self.caps["modules"].get("python_docx"):
            fname = _safe_filename(str(params.get("filename", "")), "zeva_doc", ".docx")
            target_dir = Path(self.save_folder).resolve()
            target_dir.mkdir(parents=True, exist_ok=True)
            out_path = (target_dir / fname).resolve()
            if out_path.parent != target_dir:
                return {"ok": False, "verified": False, "app": "word", "message": "Unsafe file path blocked."}

            from docx import Document  # type: ignore

            doc = Document()
            doc.add_heading(title, level=1)
            for para in paragraphs:
                doc.add_paragraph(para)
            doc.save(out_path)

            # Read-back verification
            check_doc = Document(out_path)
            joined = "\n".join(p.text for p in check_doc.paragraphs)
            verified = title in joined and (not paragraphs or paragraphs[0][:40] in joined)
            fmt = "docx"
            fallback_note = ""
        else:
            fname = _safe_filename(str(params.get("filename", "")), "zeva_doc", ".md")
            ok_path, out_path_opt, path_err = resolve_safe_save_path(self.save_folder, fname)
            if not ok_path or out_path_opt is None:
                return {"ok": False, "verified": False, "app": "word", "message": path_err}
            out_path = out_path_opt
            body = f"# {title}\n\n" + "\n\n".join(paragraphs) + "\n"
            out_path.write_text(body, encoding="utf-8")

            read_back = out_path.read_text(encoding="utf-8")
            verified = title in read_back and (not paragraphs or paragraphs[0][:40] in read_back)
            fmt = "md"
            fallback_note = " (python-docx not installed — saved verified Markdown fallback.)"

        opened_note = ""
        if open_after:
            op_ok, op_msg = self._open_file_with_app("word", out_path)
            opened_note = f" {op_msg}" if op_ok else f" ({op_msg})"

        return {
            "ok": True,
            "verified": verified,
            "app": "word",
            "format": fmt,
            "saved_file": str(out_path),
            "message": (
                f"Created & verified {out_path.name} ({len(paragraphs)} paragraphs).{fallback_note}{opened_note}"
                if verified
                else f"Wrote {out_path.name}, but read-back verification failed.{fallback_note}"
            ),
        }

    def run_chrome(
        self,
        params: Dict[str, Any],
        control: ControlManager,
        step_deadline: float,
        total_deadline: float,
    ) -> Dict[str, Any]:
        """Chrome workflow: validated https:// URL -> Playwright (if available) or Chrome UIA."""
        control.wait_if_paused(total_deadline)
        control.check(step_deadline, total_deadline)

        v_ok, target_url, v_err = validate_chrome_target(
            url=str(params.get("url", "")),
            search_query=str(params.get("query", params.get("search_query", ""))),
        )
        if not v_ok:
            return {"ok": False, "verified": False, "app": "chrome", "message": v_err}

        # Path 1: Playwright headless/headed semantic browser verification when installed
        if params.get("use_playwright", False) and self.caps["modules"].get("playwright"):
            try:
                from playwright.sync_api import sync_playwright  # type: ignore

                with sync_playwright() as p:
                    browser = p.chromium.launch(headless=bool(params.get("headless", True)))
                    page = browser.new_page()
                    page.goto(target_url, timeout=15000, wait_until="domcontentloaded")
                    control.check(step_deadline, total_deadline)
                    page_title = page.title()
                    final_url = page.url
                    browser.close()
                return {
                    "ok": True,
                    "verified": bool(final_url),
                    "app": "chrome",
                    "method": "playwright",
                    "final_url": final_url,
                    "page_title": page_title,
                    "message": f"Opened and verified in Chromium: '{page_title or final_url}'.",
                }
            except Exception as exc:
                return {
                    "ok": False,
                    "verified": False,
                    "app": "chrome",
                    "method": "playwright",
                    "message": f"Playwright navigation failed: {redact_secrets(str(exc))}",
                }

        # Path 2: Native Chrome launch on Windows/Desktop with validated HTTPS target
        exe = find_allowed_executable("chrome")
        if not exe:
            return {
                "ok": False,
                "verified": False,
                "app": "chrome",
                "target_url": target_url,
                "message": f"Chrome executable not found on this host ({self.caps.get('platform')}). Validated URL: {target_url}",
            }

        try:
            subprocess.Popen([exe, target_url], shell=False)
            time.sleep(1.0)
        except Exception as exc:
            return {
                "ok": False,
                "verified": False,
                "app": "chrome",
                "message": f"Could not launch Chrome: {redact_secrets(str(exc))}",
            }

        win_title = get_active_window_title()
        # Attempt semantic address bar confirmation via UIA if available
        uia_method = "launch_process"
        verified = "chrome" in (win_title or "").lower()
        if self.caps.get("semantic_uia_available"):
            u_ok, ctrls, _ = self.inspector.list_semantic_controls(max_controls=40)
            if u_ok:
                for c in ctrls:
                    if c.get("control_type") == "Edit" and (
                        "address" in str(c.get("name", "")).lower()
                        or "search" in str(c.get("name", "")).lower()
                    ):
                        uia_method = "uia_address_bar"
                        verified = True
                        break

        return {
            "ok": True,
            "verified": verified,
            "app": "chrome",
            "method": uia_method,
            "target_url": target_url,
            "verified_window": win_title,
            "message": (
                f"Opened Chrome at {target_url} and verified active window ({win_title})."
                if verified
                else f"Launched Chrome at {target_url}, but could not confirm Chrome foreground window."
            ),
        }


class ComputerUseEngine:
    """High-level planner, bounded executor, and honest verifier for ZEVA Computer-Use."""

    def __init__(
        self,
        get_save_folder: Callable[[], str],
        external_stop_event: Optional[threading.Event] = None,
    ) -> None:
        self._get_save_folder = get_save_folder
        self.control = ControlManager(external_stop_event)

    def get_capabilities(self) -> Dict[str, Any]:
        return detect_capabilities()

    def inspect_screen(self, goal: str = "", include_screenshot: bool = True) -> Dict[str, Any]:
        caps = detect_capabilities()
        return SemanticInspector(caps).inspect_screen(goal=goal, include_screenshot=include_screenshot)

    def build_plan(
        self,
        app_id: str,
        goal: str,
        params: Optional[Dict[str, Any]] = None,
        observation: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Build a transparent, approval-gated execution plan before running actions."""
        clean_app = (app_id or "").strip().lower()
        if clean_app not in SUPPORTED_COMPUTER_USE_APPS:
            return {
                "ok": False,
                "error": f"Unsupported app '{clean_app}'. Supported: {', '.join(SUPPORTED_COMPUTER_USE_APPS)}.",
            }
        safe_ok, safe_err = check_goal_safety(goal)
        if not safe_ok:
            return {"ok": False, "error": safe_err}

        p = dict(params or {})
        if clean_app == "chrome":
            v_ok, resolved_url, v_err = validate_chrome_target(
                url=str(p.get("url", "")),
                search_query=str(p.get("query", p.get("search_query", goal))),
            )
            if not v_ok:
                return {"ok": False, "error": v_err}
            p["url"] = resolved_url

        steps = [
            {
                "id": "inspect",
                "title": f"Inspect {clean_app.title()} & screen state",
                "detail": "Read active window title, UIA semantic controls (if available), and optional screenshot.",
                "status": "pending",
            },
            {
                "id": "execute",
                "title": f"Execute approved {clean_app.title()} workflow",
                "detail": goal.strip()[:160],
                "status": "pending",
            },
            {
                "id": "verify",
                "title": "Observe & verify actual result",
                "detail": (
                    "Check pixel diff on Paint canvas."
                    if clean_app == "paint"
                    else "Read back saved file or verify Chrome page/window."
                ),
                "status": "pending",
            },
        ]
        task_id = f"cu_{int(time.time() * 1000)}"
        return {
            "ok": True,
            "task_id": task_id,
            "app": clean_app,
            "goal": goal.strip(),
            "params": p,
            "requires_approval": True,
            "steps": steps,
            "active_window": (observation or {}).get("active_window", get_active_window_title()),
        }

    def execute_plan(
        self,
        plan: Dict[str, Any],
        approved: bool = False,
        max_retries: int = 2,
        step_timeout_s: float = 25.0,
        total_timeout_s: float = 120.0,
        on_event: Optional[Callable[[Dict[str, Any]], None]] = None,
    ) -> Dict[str, Any]:
        """Run an approved computer-use plan with bounded retries, timeouts, and verification."""
        if not approved:
            return {
                "ok": False,
                "verified": False,
                "status": "denied",
                "message": "Execution blocked: explicit user approval is required.",
                "steps": plan.get("steps", []),
            }
        if not plan.get("ok"):
            return {
                "ok": False,
                "verified": False,
                "status": "invalid",
                "message": str(plan.get("error", "Invalid computer-use plan.")),
                "steps": [],
            }

        app_id = str(plan.get("app", "")).lower()
        goal = str(plan.get("goal", ""))
        params = dict(plan.get("params", {}))
        safe_ok, safe_err = check_goal_safety(goal)
        if not safe_ok:
            return {"ok": False, "verified": False, "status": "blocked", "message": safe_err, "steps": []}

        steps = [dict(s) for s in plan.get("steps", [])]
        task_id = str(plan.get("task_id", f"cu_{int(time.time() * 1000)}"))
        max_retries = max(0, min(2, int(max_retries)))
        total_deadline = time.monotonic() + max(5.0, min(300.0, float(total_timeout_s)))

        def emit(step_idx: int, status: str, detail: str = "") -> None:
            if 0 <= step_idx < len(steps):
                steps[step_idx]["status"] = status
                if detail:
                    steps[step_idx]["result"] = redact_secrets(detail)
            if on_event:
                try:
                    on_event({"task_id": task_id, "step_index": step_idx, "status": status, "detail": detail})
                except Exception:
                    pass

        self.control.begin(task_id)
        try:
            # Step 0: Inspect current screen / capabilities
            self.control.set_step("Inspecting environment")
            emit(0, "running")
            caps = detect_capabilities()
            inspector = SemanticInspector(caps)
            obs = inspector.inspect_screen(goal=goal, include_screenshot=app_id == "paint")
            emit(0, "completed", f"Active window: {obs.get('active_window', 'Unknown')}")

            # Step 1: Execute workflow with bounded retries
            self.control.set_step(f"Running {app_id} workflow")
            emit(1, "running")
            workflows = AppWorkflows(self._get_save_folder(), caps)
            runner_map = {
                "paint": workflows.run_paint,
                "excel": workflows.run_excel,
                "powerpoint": workflows.run_powerpoint,
                "word": workflows.run_word,
                "chrome": workflows.run_chrome,
            }
            runner = runner_map.get(app_id)
            if runner is None:
                emit(1, "failed", f"Unsupported app: {app_id}")
                return {"ok": False, "verified": False, "status": "failed", "message": "Unsupported app.", "steps": steps}

            result: Dict[str, Any] = {}
            attempts = 0
            last_error = ""
            while attempts <= max_retries:
                attempts += 1
                self.control.wait_if_paused(total_deadline)
                step_deadline = min(total_deadline, time.monotonic() + float(step_timeout_s))
                try:
                    result = runner(params, self.control, step_deadline, total_deadline)
                    # Do not waste retries on deterministic missing dependencies or platform blocks
                    if result.get("ok") or result.get("missing_dependency") or result.get("method") == "unavailable_platform":
                        break
                    last_error = str(result.get("message", "Workflow attempt failed."))
                    if attempts <= max_retries:
                        emit(1, "retrying", f"Retry {attempts}/{max_retries}: {last_error}")
                        time.sleep(0.4)
                except (RuntimeError, TimeoutError) as exc:
                    last_error = str(exc)
                    emit(1, "cancelled", last_error)
                    emit(2, "skipped", "Verification skipped due to stop/timeout.")
                    return {
                        "ok": False,
                        "verified": False,
                        "status": "cancelled" if "cancel" in last_error.lower() else "timeout",
                        "message": last_error,
                        "attempts": attempts,
                        "steps": steps,
                        "capabilities": caps,
                    }
                except Exception as exc:
                    last_error = redact_secrets(str(exc))
                    result = {"ok": False, "verified": False, "message": last_error}
                    if attempts <= max_retries:
                        emit(1, "retrying", f"Retry {attempts}/{max_retries}: {last_error}")
                        time.sleep(0.4)

            if not result.get("ok"):
                emit(1, "failed", str(result.get("message", last_error)))
                emit(2, "failed", "Verification could not confirm completion.")
                return {
                    **result,
                    "ok": False,
                    "verified": False,
                    "status": "failed",
                    "attempts": attempts,
                    "steps": steps,
                    "capabilities": caps,
                }

            emit(1, "completed", str(result.get("message", "Workflow executed.")))

            # Step 2: Explicit verification reporting
            self.control.set_step("Verifying result")
            emit(2, "running")
            verified = bool(result.get("verified", False))
            if verified:
                emit(2, "completed", str(result.get("message", "Verified.")))
                status = "verified"
            else:
                emit(2, "failed", "Execution finished, but verification did not confirm the expected state.")
                status = "unverified"

            return {
                **result,
                "status": status,
                "attempts": attempts,
                "steps": steps,
                "capabilities": caps,
                "verified_window": get_active_window_title(),
            }
        finally:
            self.control.finish()
