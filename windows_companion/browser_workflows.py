"""Intelligent Browser & Coding Workflows for ZEVA Windows Companion (v3.0).

Supports:
- Google Flow video-generation workflow (official https://labs.google/fx/tools/flow)
- Google AI Studio website-development workflow (official https://aistudio.google.com/)

Strict safety & honesty guarantees:
- NEVER bypasses login, OTP, 2FA, CAPTCHA, or payment confirmation.
  Pauses immediately with status="awaiting_manual_user" whenever detected.
- NEVER spends paid credits without explicit credit_approval=True.
- NEVER fakes credits, generation progress, screenshots, or downloaded videos.
- Verifies downloaded video files on disk via size + container magic bytes + SHA-256.
- Bounded retries (max 3) for AI Studio error-inspection/repair cycles.
"""

from __future__ import annotations

import hashlib
import importlib.util
import re
import time
import urllib.parse
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from actions import redact_secrets

OFFICIAL_FLOW_URL = "https://labs.google/fx/tools/flow"
OFFICIAL_AI_STUDIO_URL = "https://aistudio.google.com/"
MAX_AI_STUDIO_RETRIES = 3

ALLOWED_WORKFLOW_HOSTS = {
    "labs.google",
    "aistudio.google.com",
    "accounts.google.com",
}

AUTH_GATE_PATTERNS: Tuple[Tuple[str, str], ...] = (
    (r"verify it'?s you|2-step verification|enter the code|one-time password|\botp\b", "otp"),
    (r"captcha|i'?m not a robot|recaptcha|unusual traffic", "captcha"),
    (r"sign in to continue|choose an account|enter your password|accounts\.google\.com", "login"),
    (r"confirm purchase|add payment method|checkout|buy credits|insufficient credits", "payment"),
)


def _has_playwright() -> bool:
    try:
        return importlib.util.find_spec("playwright") is not None
    except Exception:
        return False


def validate_official_workflow_url(url: str) -> Tuple[bool, str]:
    try:
        parsed = urllib.parse.urlparse((url or "").strip())
    except Exception:
        return False, "Invalid URL."
    if parsed.scheme != "https":
        return False, "Only https:// official service URLs are permitted."
    host = (parsed.hostname or "").lower()
    if host not in ALLOWED_WORKFLOW_HOSTS:
        return False, f"Security block: '{host}' is not an approved Google workflow host."
    return True, ""


def detect_auth_or_security_gate(page_text: str, current_url: str = "") -> Optional[str]:
    """Detect login, OTP, CAPTCHA, or payment confirmation walls so ZEVA pauses for user."""
    combined = f"{current_url}\n{page_text or ''}".lower()
    for pattern, gate_type in AUTH_GATE_PATTERNS:
        if re.search(pattern, combined):
            return gate_type
    return None


def parse_visible_credits(page_text: str) -> Optional[int]:
    """Extract an explicitly visible credit count from DOM text (never guesses)."""
    if not page_text:
        return None
    m = re.search(r"\b(\d{1,6})\s*(?:ai\s*)?credits?\b", page_text, flags=re.IGNORECASE)
    if m:
        try:
            return int(m.group(1))
        except ValueError:
            return None
    return None


def verify_video_file(file_path: str | Path) -> Dict[str, Any]:
    """Verify a downloaded video file exists, is non-empty, has a valid container header, and return SHA-256."""
    p = Path(file_path)
    if not p.is_file():
        return {"verified": False, "error": f"Video file not found: {p.name}"}
    size = p.stat().st_size
    if size < 1024:
        return {"verified": False, "error": f"Video file is unexpectedly small ({size} bytes).", "bytes": size}
    with open(p, "rb") as fh:
        header = fh.read(32)
    ext = p.suffix.lower()
    valid_container = False
    detected_format = "unknown"
    if b"ftyp" in header[:16]:
        valid_container = True
        detected_format = "mp4/mov"
    elif header.startswith(b"\x1a\x45\xdf\xa3"):
        valid_container = True
        detected_format = "webm/mkv"
    elif header.startswith(b"RIFF") and b"AVI " in header[:16]:
        valid_container = True
        detected_format = "avi"

    if not valid_container:
        return {
            "verified": False,
            "error": f"File '{p.name}' ({ext}) does not match a valid video container header.",
            "bytes": size,
            "detected_format": detected_format,
        }

    sha = hashlib.sha256()
    with open(p, "rb") as fh:
        while True:
            chunk = fh.read(65536)
            if not chunk:
                break
            sha.update(chunk)
    return {
        "verified": True,
        "path": str(p),
        "filename": p.name,
        "bytes": size,
        "detected_format": detected_format,
        "sha256": sha.hexdigest(),
    }


def extract_visible_errors(page_text: str) -> List[str]:
    """Pull visible error lines from browser preview/console text."""
    if not page_text:
        return []
    hits: List[str] = []
    for raw in page_text.splitlines():
        line = raw.strip()
        if not line or len(line) < 6:
            continue
        low = line.lower()
        if any(k in low for k in ("error", "exception", "failed", "typeerror", "syntaxerror", "cannot find", "unhandled")):
            hits.append(redact_secrets(line[:220]))
            if len(hits) >= 12:
                break
    return hits


def run_google_flow_workflow(
    prompt: str,
    save_folder: str,
    credit_approval: bool = False,
    target_url: str = OFFICIAL_FLOW_URL,
    timeout_s: int = 90,
) -> Dict[str, Any]:
    """Run the permission-gated Google Flow video workflow using real Playwright state.

    Stops cleanly if Playwright is missing, if a login/OTP/CAPTCHA/payment wall is
    detected, or if credit_approval is False.
    """
    clean_prompt = (prompt or "").strip()
    if not clean_prompt:
        return {"ok": False, "verified": False, "status": "invalid", "message": "Video prompt is required."}
    url_ok, url_err = validate_official_workflow_url(target_url)
    if not url_ok:
        return {"ok": False, "verified": False, "status": "blocked", "message": url_err}

    if not _has_playwright():
        return {
            "ok": False,
            "verified": False,
            "status": "missing_dependency",
            "missing_dependency": "playwright",
            "service_url": target_url,
            "message": "Playwright is not installed on this companion host. Install playwright + Chromium (pip install playwright && playwright install chromium) to run automated Google Flow navigation.",
        }

    try:
        from playwright.sync_api import sync_playwright  # type: ignore

        out_dir = Path(save_folder).resolve()
        out_dir.mkdir(parents=True, exist_ok=True)
        deadline = time.monotonic() + max(15, min(300, int(timeout_s)))

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=False)
            context = browser.new_context(accept_downloads=True)
            page = context.new_page()
            page.goto(target_url, timeout=25000, wait_until="domcontentloaded")
            time.sleep(1.5)

            page_text = page.inner_text("body")[:8000] if page.locator("body").count() else ""
            gate = detect_auth_or_security_gate(page_text, page.url)
            if gate:
                browser.close()
                return {
                    "ok": False,
                    "verified": False,
                    "status": "awaiting_manual_user",
                    "gate": gate,
                    "current_url": page.url,
                    "message": f"Paused at {gate.upper()} screen. Sign in / complete verification manually in Chrome — ZEVA never touches passwords, OTPs, CAPTCHAs, or payments.",
                }

            credits = parse_visible_credits(page_text)
            if not credit_approval:
                browser.close()
                return {
                    "ok": True,
                    "verified": False,
                    "status": "awaiting_credit_approval",
                    "current_url": page.url,
                    "visible_credits": credits,
                    "message": (
                        f"Google Flow opened ({credits} visible credits). Explicit credit approval is required before clicking Generate."
                        if credits is not None
                        else "Google Flow opened. Credit balance was not visible automatically — confirm your credits and approve before generating."
                    ),
                }

            # Look for semantic prompt textbox and generate button
            textbox = page.get_by_role("textbox").first
            if textbox.count() > 0:
                textbox.fill(clean_prompt[:600])
            else:
                browser.close()
                return {
                    "ok": False,
                    "verified": False,
                    "status": "ui_not_ready",
                    "current_url": page.url,
                    "message": "Could not locate a semantic prompt input in Google Flow. Complete setup manually inside the browser window.",
                }

            gen_btn = page.get_by_role("button", name=re.compile(r"generate|create", re.I)).first
            if gen_btn.count() == 0:
                browser.close()
                return {
                    "ok": False,
                    "verified": False,
                    "status": "ui_not_ready",
                    "current_url": page.url,
                    "message": "Prompt filled, but Generate button was not found safely.",
                }
            gen_btn.click()

            # Poll real DOM for download button or payment/gate wall
            downloaded_path: Optional[Path] = None
            while time.monotonic() < deadline:
                time.sleep(2.5)
                cur_text = page.inner_text("body")[:8000] if page.locator("body").count() else ""
                gate = detect_auth_or_security_gate(cur_text, page.url)
                if gate:
                    browser.close()
                    return {
                        "ok": False,
                        "verified": False,
                        "status": "awaiting_manual_user",
                        "gate": gate,
                        "message": f"Generation paused at {gate.upper()} confirmation.",
                    }
                dl_btn = page.get_by_role("button", name=re.compile(r"download", re.I)).first
                if dl_btn.count() > 0 and dl_btn.is_enabled():
                    with page.expect_download(timeout=30000) as dl_info:
                        dl_btn.click()
                    dl = dl_info.value
                    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", dl.suggested_filename or "zeva_flow_video.mp4")
                    if not safe_name.lower().endswith((".mp4", ".webm", ".mov")):
                        safe_name += ".mp4"
                    downloaded_path = out_dir / safe_name
                    dl.save_as(str(downloaded_path))
                    break

            browser.close()

        if not downloaded_path:
            return {
                "ok": False,
                "verified": False,
                "status": "timed_out",
                "message": "Timed out waiting for Google Flow video download button. Check generation progress directly in your browser.",
            }

        ver = verify_video_file(downloaded_path)
        return {
            "ok": bool(ver.get("verified")),
            "verified": bool(ver.get("verified")),
            "status": "verified" if ver.get("verified") else "unverified",
            "saved_file": str(downloaded_path),
            "verification": ver,
            "message": (
                f"Downloaded and verified {downloaded_path.name} ({ver.get('bytes')} bytes, {ver.get('detected_format')})."
                if ver.get("verified")
                else f"Downloaded {downloaded_path.name}, but video verification failed: {ver.get('error')}"
            ),
        }
    except Exception as exc:
        return {
            "ok": False,
            "verified": False,
            "status": "failed",
            "message": f"Google Flow workflow failed: {redact_secrets(str(exc))}",
        }


def run_ai_studio_workflow(
    requirements: str,
    target_url: str = OFFICIAL_AI_STUDIO_URL,
    attempt: int = 1,
) -> Dict[str, Any]:
    """Inspect official Google AI Studio page state & visible errors within bounded retries."""
    if attempt > MAX_AI_STUDIO_RETRIES:
        return {
            "ok": False,
            "verified": False,
            "status": "retry_limit_reached",
            "attempt": attempt,
            "max_retries": MAX_AI_STUDIO_RETRIES,
            "message": f"Bounded retry limit reached ({MAX_AI_STUDIO_RETRIES}/{MAX_AI_STUDIO_RETRIES}). Review errors manually.",
        }
    url_ok, url_err = validate_official_workflow_url(target_url)
    if not url_ok:
        return {"ok": False, "verified": False, "status": "blocked", "message": url_err}
    if not _has_playwright():
        return {
            "ok": False,
            "verified": False,
            "status": "missing_dependency",
            "missing_dependency": "playwright",
            "service_url": target_url,
            "attempt": attempt,
            "max_retries": MAX_AI_STUDIO_RETRIES,
            "message": "Playwright is not installed on this companion host. Use the ZEVA web AI Studio panel to generate prompts and paste preview errors for bounded repair analysis.",
        }

    try:
        from playwright.sync_api import sync_playwright  # type: ignore

        console_errors: List[str] = []
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=False)
            page = browser.new_page()
            page.on(
                "console",
                lambda msg: console_errors.append(redact_secrets(msg.text[:220]))
                if msg.type == "error"
                else None,
            )
            page.goto(target_url, timeout=25000, wait_until="domcontentloaded")
            time.sleep(1.5)
            page_text = page.inner_text("body")[:8000] if page.locator("body").count() else ""
            gate = detect_auth_or_security_gate(page_text, page.url)
            cur_url = page.url
            page_title = page.title()
            browser.close()

        if gate:
            return {
                "ok": False,
                "verified": False,
                "status": "awaiting_manual_user",
                "gate": gate,
                "current_url": cur_url,
                "attempt": attempt,
                "max_retries": MAX_AI_STUDIO_RETRIES,
                "message": f"Paused at {gate.upper()} screen inside Google AI Studio. Complete sign-in manually.",
            }

        visible_errors = extract_visible_errors(page_text) + console_errors[:8]
        return {
            "ok": True,
            "verified": len(visible_errors) == 0,
            "status": "errors_detected" if visible_errors else "inspected",
            "current_url": cur_url,
            "page_title": page_title,
            "visible_errors": visible_errors,
            "attempt": attempt,
            "max_retries": MAX_AI_STUDIO_RETRIES,
            "message": (
                f"Detected {len(visible_errors)} visible error(s) in AI Studio (attempt {attempt}/{MAX_AI_STUDIO_RETRIES})."
                if visible_errors
                else "Inspected AI Studio page with no visible errors detected."
            ),
        }
    except Exception as exc:
        return {
            "ok": False,
            "verified": False,
            "status": "failed",
            "attempt": attempt,
            "max_retries": MAX_AI_STUDIO_RETRIES,
            "message": f"AI Studio inspection failed: {redact_secrets(str(exc))}",
        }
