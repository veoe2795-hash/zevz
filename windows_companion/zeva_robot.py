"""Shared ZEVA Robot visual spec loader, motion engine, wake-phrase matcher,
layered Tkinter vector renderer, and optional system tray controller.

Reads zeva_robot_spec.json so the Windows Companion matches the website's exact
ZEVA identity, colors, 20 animation states, movement modes, activities, and wake phrases.

Note: Visual robot movement strictly repositions the floating overlay window
and NEVER touches the OS mouse cursor.
"""

from __future__ import annotations

import json
import math
import random
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple


def _resolve_spec_path() -> Path:
    bundle_dir = getattr(sys, "_MEIPASS", None)
    if bundle_dir:
        candidate = Path(bundle_dir) / "zeva_robot_spec.json"
        if candidate.is_file():
            return candidate
    return Path(__file__).resolve().parent / "zeva_robot_spec.json"


SPEC_PATH = _resolve_spec_path()

ALLOWED_PREF_KEYS = {
    "size",
    "glowIntensity",
    "eyeColor",
    "accentColor",
    "motionMode",
    "movementSpeed",
    "hoverEnabled",
    "roamingEnabled",
    "pointerTracking",
    "reducedMotion",
    "alwaysOnTop",
    "transparentBg",
    "personalityMode",
    "emotionAdaptation",
    "wakeMode",
    "speechRate",
}

SUPPORTED_ACTIVITIES = (
    "dance",
    "happy_jump",
    "spin",
    "wave",
    "peek",
    "funny_face",
    "celebrate",
    "laugh",
    "stretch",
    "exercise",
    "acrobatic",
    "hover_around",
    "return_home",
    "sleep",
    "wake_up",
)


def load_zeva_spec(path: Optional[Path] = None) -> Dict[str, Any]:
    target = path or _resolve_spec_path()
    with open(target, "r", encoding="utf-8") as fh:
        return json.load(fh)


def sanitize_zeva_prefs(raw: Dict[str, Any]) -> Dict[str, Any]:
    """Allowlist and clamp non-secret ZEVA preferences received over the bridge or UI."""
    spec = load_zeva_spec()
    clean: Dict[str, Any] = {}
    if not isinstance(raw, dict):
        return clean

    for key in ALLOWED_PREF_KEYS:
        if key not in raw:
            continue
        val = raw[key]
        if key == "size" and isinstance(val, (int, float)):
            clean[key] = max(0.65, min(1.35, float(val)))
        elif key == "glowIntensity" and isinstance(val, (int, float)):
            clean[key] = max(0.2, min(1.0, float(val)))
        elif key == "movementSpeed" and isinstance(val, (int, float)):
            clean[key] = max(0.2, min(1.6, float(val)))
        elif key == "speechRate" and isinstance(val, (int, float)):
            clean[key] = max(0.75, min(1.35, float(val)))
        elif key in (
            "hoverEnabled",
            "roamingEnabled",
            "pointerTracking",
            "reducedMotion",
            "alwaysOnTop",
            "transparentBg",
            "emotionAdaptation",
        ) and isinstance(val, bool):
            clean[key] = val
        elif key == "eyeColor" and str(val) in spec.get("eyeColorPresets", {}):
            clean[key] = str(val)
        elif key == "accentColor" and str(val) in spec.get("accentColorPresets", {}):
            clean[key] = str(val)
        elif key == "motionMode" and str(val) in spec.get("movementModes", {}):
            clean[key] = str(val)
        elif key == "personalityMode" and str(val) in spec.get("personalityModes", {}):
            clean[key] = str(val)
        elif key == "wakeMode" and str(val) in {
            "wake_word",
            "continuous",
            "push_to_talk",
            "manual",
            "text_only",
            "sleep",
        }:
            clean[key] = str(val)
    return clean


def match_wake_phrase(text: str, spec: Optional[Dict[str, Any]] = None) -> Tuple[bool, str, str]:
    """Check if spoken/typed text begins with a ZEVA wake phrase."""
    cleaned = text.strip()
    if not cleaned:
        return False, "", ""
    data = spec or load_zeva_spec()
    phrases: List[str] = sorted(data.get("wakePhrases", []), key=len, reverse=True)
    low = cleaned.lower()
    for phrase in phrases:
        p_low = phrase.lower()
        if low == p_low:
            return True, phrase, ""
        if low.startswith(p_low + " ") or low.startswith(p_low + ",") or low.startswith(p_low + ":"):
            remainder = cleaned[len(phrase) :].lstrip(" ,:-।!?").strip()
            return True, phrase, remainder
    return False, "", ""


def parse_activity_command(text: str) -> Optional[str]:
    """Parse natural Hindi/Hinglish/English robot trick/activity commands."""
    low = (text or "").strip().lower()
    if not low:
        return None
    rules: List[Tuple[Tuple[str, ...], str]] = [
        (("funny face", "funny", "mazaak", "mazedar", "goofy", "aajeeb chehra", "हंसो"), "funny_face"),
        (("celebrate", "party", "shabash", "jashn", "hurray", "congrats"), "celebrate"),
        (("dance", "naach", "nach", "डांस", "नाच"), "dance"),
        (("happy jump", "jump", "kood", "कूद"), "happy_jump"),
        (("spin", "ghoom jao", "chakkar", "rotate", "स्पिन"), "spin"),
        (("wave", "hi bolo", "hello bolo", "bye", "tata", "हलो"), "wave"),
        (("peek", "chhup", "peekaboo"), "peek"),
        (("laugh", "haso", "haha", "hehe"), "laugh"),
        (("stretch", "angdai"), "stretch"),
        (("exercise", "workout", "fitness"), "exercise"),
        (("flip", "acrobatic", "palat"), "acrobatic"),
        (("hover around", "hawa mein", "roam", "fly around", "float around", "ghoomo"), "hover_around"),
        (("return home", "wapas aao", "mere paas aao", "come back", "home"), "return_home"),
        (("sleep", "so jao", "go to sleep", "सो जाओ"), "sleep"),
        (("wake up", "uth jao", "jaag jao", "उठ जाओ"), "wake_up"),
    ]
    for triggers, act in rules:
        if any(t in low for t in triggers):
            return act
    return None


def clamp_overlay_coords(
    x: int,
    y: int,
    widget_w: int,
    widget_h: int,
    screen_w: int,
    screen_h: int,
    margin: int = 12,
) -> Tuple[int, int]:
    """Keep the floating ZEVA overlay inside visible screen bounds."""
    max_x = max(margin, screen_w - widget_w - margin)
    max_y = max(margin, screen_h - widget_h - margin)
    return max(margin, min(max_x, int(x))), max(margin, min(max_y, int(y)))


def map_agent_state_to_zeva(agent_state: str, sleeping: bool = False) -> str:
    if sleeping:
        return "SLEEPING"
    mapping = {
        "idle": "IDLE",
        "listening": "LISTENING",
        "thinking": "THINKING",
        "speaking": "SPEAKING",
        "working": "WORKING",
        "paused": "WAITING",
        "stopped": "ERROR",
        "happy": "HAPPY",
        "excited": "EXCITED",
        "laughing": "LAUGHING",
        "curious": "CURIOUS",
        "confused": "CONFUSED",
        "surprised": "SURPRISED",
        "success": "SUCCESS",
        "drawing": "DRAWING",
        "searching": "SEARCHING",
        "wake_up": "WAKE_UP",
        "caring": "CARING",
        "goodbye": "GOODBYE",
    }
    return mapping.get(agent_state.lower(), "IDLE")


class ZevaMotionEngine:
    """Lightweight deterministic motion controller for the floating desktop ZEVA window.

    Smoothly interpolates window position around the user's chosen home anchor,
    supports configurable movement modes, roaming arcs, pause/sleep, and activities.
    NEVER moves the OS mouse cursor.
    """

    def __init__(
        self,
        home_x: int = 960,
        home_y: int = 540,
        widget_w: int = 116,
        widget_h: int = 116,
        screen_w: int = 1280,
        screen_h: int = 720,
        spec: Optional[Dict[str, Any]] = None,
    ) -> None:
        self.spec = spec or load_zeva_spec()
        self.widget_w = widget_w
        self.widget_h = widget_h
        self.screen_w = max(320, int(screen_w))
        self.screen_h = max(240, int(screen_h))
        hx, hy = clamp_overlay_coords(home_x, home_y, widget_w, widget_h, self.screen_w, self.screen_h)
        self.home_x = float(hx)
        self.home_y = float(hy)
        self.x = float(hx)
        self.y = float(hy)
        self.target_x = float(hx)
        self.target_y = float(hy)
        self._next_roam_at = time.monotonic() + 3.5
        self.activity: Optional[str] = None
        self._activity_started = 0.0
        self._activity_duration = 0.0
        self.activity_state_override: Optional[str] = None

    def set_screen_bounds(self, screen_w: int, screen_h: int) -> None:
        self.screen_w = max(320, int(screen_w))
        self.screen_h = max(240, int(screen_h))
        hx, hy = clamp_overlay_coords(
            int(self.home_x), int(self.home_y), self.widget_w, self.widget_h, self.screen_w, self.screen_h
        )
        self.home_x, self.home_y = float(hx), float(hy)

    def set_home(self, x: int, y: int) -> Tuple[int, int]:
        cx, cy = clamp_overlay_coords(x, y, self.widget_w, self.widget_h, self.screen_w, self.screen_h)
        self.home_x = float(cx)
        self.home_y = float(cy)
        self.x = float(cx)
        self.y = float(cy)
        self.target_x = float(cx)
        self.target_y = float(cy)
        self._next_roam_at = time.monotonic() + 5.0
        return cx, cy

    def return_home(self) -> None:
        self.target_x = self.home_x
        self.target_y = self.home_y
        self._next_roam_at = time.monotonic() + 6.0

    def trigger_activity(self, activity_id: str, now: Optional[float] = None) -> Optional[str]:
        if activity_id not in SUPPORTED_ACTIVITIES:
            return None
        t = now if now is not None else time.monotonic()
        act_spec = self.spec.get("activities", {}).get(activity_id, {})
        dur_ms = int(act_spec.get("durationMs", 2400))
        if activity_id == "return_home":
            self.return_home()
        if activity_id == "hover_around":
            angle = random.uniform(0, math.tau)
            dist = random.uniform(70, 160)
            tx, ty = clamp_overlay_coords(
                int(self.home_x + math.cos(angle) * dist),
                int(self.home_y + math.sin(angle) * dist * 0.6),
                self.widget_w,
                self.widget_h,
                self.screen_w,
                self.screen_h,
            )
            self.target_x, self.target_y = float(tx), float(ty)
        self.activity = activity_id
        self._activity_started = t
        self._activity_duration = 0.0 if dur_ms <= 0 else dur_ms / 1000.0
        self.activity_state_override = str(act_spec.get("state", "IDLE"))
        return str(act_spec.get("replyHi", ""))

    def clear_activity(self) -> None:
        self.activity = None
        self._activity_duration = 0.0
        self.activity_state_override = None

    def get_activity_progress(self, now: Optional[float] = None) -> Tuple[Optional[str], float]:
        if not self.activity:
            return None, 0.0
        t = now if now is not None else time.monotonic()
        elapsed = max(0.0, t - self._activity_started)
        if self._activity_duration > 0 and elapsed >= self._activity_duration:
            self.clear_activity()
            return None, 0.0
        return self.activity, elapsed

    def step(
        self,
        dt: float,
        prefs: Dict[str, Any],
        sleeping: bool = False,
        paused: bool = False,
        dragging: bool = False,
        now: Optional[float] = None,
    ) -> Tuple[int, int]:
        """Advance smooth roaming motion and return clamped integer window coordinates."""
        t = now if now is not None else time.monotonic()
        # Expire timed activities cleanly
        self.get_activity_progress(t)

        if dragging or paused:
            return int(round(self.x)), int(round(self.y))

        reduced = bool(prefs.get("reducedMotion", False))
        roaming = bool(prefs.get("roamingEnabled", True))
        hover = bool(prefs.get("hoverEnabled", True))
        mode_key = "sleep" if sleeping else str(prefs.get("motionMode", "normal"))
        mode = self.spec.get("movementModes", {}).get(mode_key) or {
            "speed": 0.75,
            "rangePx": 48,
            "roamIntervalMs": 6800,
        }
        speed_mult = max(0.2, min(1.6, float(prefs.get("movementSpeed", 0.75))))
        eff_speed = float(mode.get("speed", 0.0)) * speed_mult
        range_px = int(mode.get("rangePx", 0))
        roam_interval = float(mode.get("roamIntervalMs", 0)) / 1000.0

        if self.activity == "hover_around" and not reduced:
            # Smooth wider playful orbit during hover_around
            _, elapsed = self.get_activity_progress(t)
            ox = math.cos(elapsed * 1.9) * 68.0
            oy = math.sin(elapsed * 2.8) * 32.0
            tx, ty = clamp_overlay_coords(
                int(self.home_x + ox),
                int(self.home_y + oy),
                self.widget_w,
                self.widget_h,
                self.screen_w,
                self.screen_h,
            )
            self.target_x, self.target_y = float(tx), float(ty)
        elif sleeping or reduced or not roaming or range_px <= 0 or roam_interval <= 0:
            self.target_x = self.home_x
            self.target_y = self.home_y
        elif t >= self._next_roam_at:
            # Pick a gentle new waypoint around home (occasionally drifting across desktop)
            angle = random.uniform(0, math.tau)
            dist = random.uniform(range_px * 0.35, float(range_px))
            tx, ty = clamp_overlay_coords(
                int(self.home_x + math.cos(angle) * dist),
                int(self.home_y + math.sin(angle) * dist * 0.65),
                self.widget_w,
                self.widget_h,
                self.screen_w,
                self.screen_h,
            )
            self.target_x, self.target_y = float(tx), float(ty)
            jitter = random.uniform(0.75, 1.25)
            self._next_roam_at = t + max(2.2, roam_interval * jitter)

        # Critically-damped smooth lerp (gentle, never jittery)
        lerp_rate = 0.0 if eff_speed <= 0 and not self.activity else min(1.0, dt * (1.8 + eff_speed * 2.2))
        if lerp_rate <= 0.0:
            lerp_rate = min(1.0, dt * 3.0)
        self.x += (self.target_x - self.x) * lerp_rate
        self.y += (self.target_y - self.y) * lerp_rate

        hover_offset_y = 0.0
        if hover and not reduced and not sleeping:
            hover_offset_y = math.sin(t * (1.7 + eff_speed * 0.45)) * 2.4

        return clamp_overlay_coords(
            int(round(self.x)),
            int(round(self.y + hover_offset_y)),
            self.widget_w,
            self.widget_h,
            self.screen_w,
            self.screen_h,
        )


def _rot(px: float, py: float, cx: float, cy: float, angle: float) -> Tuple[float, float]:
    """Rotate point (px, py) around (cx, cy) by angle radians."""
    ca = math.cos(angle)
    sa = math.sin(angle)
    dx = px - cx
    dy = py - cy
    return cx + dx * ca - dy * sa, cy + dx * sa + dy * ca


def draw_zeva_robot(
    canvas: Any,
    cx: float,
    cy: float,
    scale: float,
    zeva_state: str,
    phase: float,
    blinking: bool,
    prefs: Optional[Dict[str, Any]] = None,
    spec: Optional[Dict[str, Any]] = None,
    pupil_offset: Optional[Tuple[float, float]] = None,
    speech_level: float = 0.0,
    activity: Optional[str] = None,
    activity_t: float = 0.0,
) -> None:
    """Render the living layered ZEVA robot on a Tkinter/CustomTkinter Canvas.

    Matches the website's ZevaRobot identity: white glossy rounded shell,
    dark glass visor, dual curved antennae with neon tips, glowing headphone pods,
    floating articulated hands, expressive eyes with moving pupils & eyebrows,
    speech-driven mouth, cheek blushes, and rich activity animations.
    """
    data = spec or load_zeva_spec()
    state_spec = data.get("states", {}).get(zeva_state) or data.get("states", {}).get("IDLE", {})
    p = prefs or {}
    eye_key = str(p.get("eyeColor", "cyan"))
    accent_key = str(p.get("accentColor", "cyan_purple"))
    eye_preset = data.get("eyeColorPresets", {}).get(eye_key, {"primary": "#22D3EE"})
    accent_preset = data.get("accentColorPresets", {}).get(
        accent_key, {"primary": "#22D3EE", "secondary": "#A855F7"}
    )

    if zeva_state == "ERROR":
        eye_color = "#FB7185"
    elif zeva_state in ("CARING", "LAUGHING"):
        eye_color = "#F472B6"
    elif zeva_state in ("HAPPY", "SUCCESS"):
        eye_color = "#34D399"
    elif zeva_state == "SLEEPING":
        eye_color = "#64748B"
    elif zeva_state == "CONFUSED":
        eye_color = "#FBBF24"
    else:
        eye_color = eye_preset["primary"]

    accent_a = accent_preset["primary"]
    accent_b = accent_preset["secondary"]
    glow_color = state_spec.get("glowColor", accent_a)
    reduced = bool(p.get("reducedMotion", False))

    s = scale
    # Activity kinematics (head tilt, body offset, horizontal spin squash, hand pose override)
    head_tilt_deg = float(state_spec.get("headTiltDeg", 0.0))
    body_dx = 0.0
    bob = 0.0 if reduced else math.sin(phase) * (float(state_spec.get("bodyBobPx", 5.0)) * 0.65) * s
    spin_x = 1.0
    hand_pose = str(state_spec.get("handPose", "rest"))
    eye_shape = str(state_spec.get("eyeShape", "normal"))
    eyebrow_shape = str(state_spec.get("eyebrowShape", "relaxed"))
    mouth_shape = str(state_spec.get("mouthShape", "soft_smile"))

    if not reduced and activity:
        if activity == "dance":
            body_dx = math.sin(activity_t * 7.5) * 6.0 * s
            bob = -abs(math.sin(activity_t * 7.5)) * 7.0 * s
            head_tilt_deg = math.sin(activity_t * 7.5) * 14.0
            hand_pose = "cheer"
            eye_shape = "happy_curve"
            mouth_shape = "big_smile"
        elif activity == "spin":
            angle_spin = activity_t * 5.2
            spin_x = max(0.24, abs(math.cos(angle_spin)))
            bob = -math.sin(min(math.pi, (activity_t * 2.4) % math.pi)) * 5.5 * s
            head_tilt_deg = math.sin(angle_spin) * 9.0
            hand_pose = "open_wide"
        elif activity == "wave":
            hand_pose = "wave"
            head_tilt_deg = 7.0 + math.sin(activity_t * 6.0) * 3.0
            mouth_shape = "big_smile"
        elif activity == "funny_face":
            eye_shape = "funny"
            eyebrow_shape = "asymmetric"
            mouth_shape = "tongue"
            head_tilt_deg = math.sin(activity_t * 5.5) * 16.0
            hand_pose = "open_wide"
        elif activity == "celebrate":
            bob = -abs(math.sin(activity_t * 8.2)) * 9.0 * s
            head_tilt_deg = math.sin(activity_t * 6.5) * 10.0
            hand_pose = "cheer"
            eye_shape = "happy_curve"
            mouth_shape = "laugh"
        elif activity == "happy_jump":
            bob = -abs(math.sin(activity_t * 7.0)) * 11.0 * s
            hand_pose = "cheer"
            eye_shape = "happy_curve"
            mouth_shape = "big_smile"
        elif activity == "laugh":
            bob = -abs(math.sin(activity_t * 10.5)) * 6.5 * s
            head_tilt_deg = 8.0 + math.sin(activity_t * 9.0) * 4.0
            eye_shape = "laugh_squeeze"
            mouth_shape = "laugh"
        elif activity == "wake_up":
            bob = -max(0.0, math.sin(activity_t * 5.0)) * 8.0 * s
            eye_shape = "wide"
            hand_pose = "wave"
            mouth_shape = "open_smile"
        elif activity == "peek":
            body_dx = math.sin(activity_t * 3.0) * 10.0 * s
            head_tilt_deg = math.sin(activity_t * 3.0) * 13.0
            hand_pose = "chin"
        elif activity == "stretch":
            bob = -abs(math.sin(activity_t * 3.2)) * 6.0 * s
            hand_pose = "open_wide"
        elif activity == "exercise":
            bob = math.sin(activity_t * 9.0) * 6.5 * s
            hand_pose = "gesture"
        elif activity == "acrobatic":
            spin_x = max(0.28, abs(math.cos(activity_t * 6.0)))
            bob = -math.sin(min(math.pi, activity_t * 1.4)) * 12.0 * s
            head_tilt_deg = math.sin(activity_t * 6.0) * 22.0
            hand_pose = "cheer"
    elif not reduced and zeva_state == "SPEAKING":
        head_tilt_deg += math.sin(phase * 1.3) * 2.2

    sx = s * spin_x
    cx0 = cx + body_dx
    y0 = cy + bob
    tilt_rad = math.radians(0.0 if reduced else head_tilt_deg)

    canvas.delete("all")

    # Ambient outer aura ring (crisp, non-boxy)
    ring_r = (44.0 + (0.0 if reduced else math.sin(phase * 1.4) * 2.0)) * s
    canvas.create_oval(
        cx0 - ring_r, y0 - ring_r, cx0 + ring_r, y0 + ring_r,
        outline=glow_color, width=max(1.5, 2.0 * s),
    )

    # Celebratory / dance sparkles
    if not reduced and activity in ("celebrate", "dance", "happy_jump", "spin", "wake_up"):
        spark_colors = (accent_a, accent_b, "#34D399", "#FBBF24", "#F472B6")
        for idx in range(6):
            ang = activity_t * 2.4 + idx * (math.tau / 6.0)
            rr = (38.0 + (idx % 2) * 8.0) * s
            px = cx0 + math.cos(ang) * rr
            py = y0 + math.sin(ang) * rr * 0.85
            dr = 2.6 * s
            canvas.create_oval(px - dr, py - dr, px + dr, py + dr, fill=spark_colors[idx % len(spark_colors)], outline="")

    # Sleep floating Zzz particles
    if zeva_state == "SLEEPING":
        drift = 0.0 if reduced else (phase * 3.0) % 14.0
        canvas.create_text(
            cx0 + 26 * s, y0 - (24 + drift * 0.6) * s,
            text="z", fill="#94A3B8", font=("Segoe UI", max(8, int(9 * s)), "bold"),
        )
        canvas.create_text(
            cx0 + 34 * s, y0 - (34 + drift * 0.8) * s,
            text="Z", fill=accent_a, font=("Segoe UI", max(9, int(11 * s)), "bold"),
        )

    # Floating tiny articulated hands (matches ZevaRobot.tsx hand poses)
    hand_dy = 0.0 if reduced else math.sin(phase * 1.4) * 3.0 * s
    wave_swing = 0.0 if reduced else math.sin(phase * 3.4 + activity_t * 8.0) * 8.0 * s
    if hand_pose == "wave":
        lh = (cx0 - 31 * sx, y0 + 24 * s + hand_dy)
        rh = (cx0 + 33 * sx + wave_swing * 0.45, y0 - 4 * s - abs(wave_swing) * 0.4)
    elif hand_pose == "cheer":
        lh = (cx0 - 31 * sx, y0 - 12 * s - abs(hand_dy))
        rh = (cx0 + 31 * sx, y0 - 12 * s - abs(hand_dy))
    elif hand_pose == "chin":
        lh = (cx0 - 30 * sx, y0 + 24 * s)
        rh = (cx0 + 13 * sx, y0 + 14 * s)
    elif hand_pose == "cup_ear":
        lh = (cx0 - 33 * sx, y0 + 2 * s)
        rh = (cx0 + 33 * sx, y0 + 2 * s)
    elif hand_pose == "heart":
        lh = (cx0 - 11 * sx, y0 + 24 * s)
        rh = (cx0 + 11 * sx, y0 + 24 * s)
    elif hand_pose == "open_wide":
        lh = (cx0 - 39 * sx, y0 + 8 * s + hand_dy)
        rh = (cx0 + 39 * sx, y0 + 8 * s - hand_dy)
    elif hand_pose == "gesture":
        lh = (cx0 - 34 * sx, y0 + 16 * s + hand_dy * 1.4)
        rh = (cx0 + 34 * sx, y0 + 16 * s - hand_dy * 1.4)
    elif hand_pose == "tucked":
        lh = (cx0 - 20 * sx, y0 + 28 * s)
        rh = (cx0 + 20 * sx, y0 + 28 * s)
    else:
        lh = (cx0 - 31 * sx, y0 + 24 * s + hand_dy)
        rh = (cx0 + 31 * sx, y0 + 24 * s - hand_dy)

    hr = max(3.5, 5.8 * s)
    canvas.create_oval(lh[0] - hr, lh[1] - hr, lh[0] + hr, lh[1] + hr, fill="#E8EEFF", outline=accent_a, width=1.2)
    canvas.create_oval(rh[0] - hr, rh[1] - hr, rh[0] + hr, rh[1] + hr, fill="#E8EEFF", outline=accent_b, width=1.2)

    # Rounded torso + glowing chest core
    torso_y = y0 + 28 * s
    canvas.create_oval(
        cx0 - 17 * sx, torso_y - 10 * s, cx0 + 17 * sx, torso_y + 11 * s,
        fill="#E4ECFF", outline="#C7D7F5", width=1.2,
    )
    canvas.create_oval(
        cx0 - 5.2 * sx, torso_y - 3.5 * s, cx0 + 5.2 * sx, torso_y + 6.0 * s,
        fill="#0B1329", outline=glow_color, width=1.5,
    )
    canvas.create_oval(
        cx0 - 2.3 * sx, torso_y - 0.8 * s, cx0 + 2.3 * sx, torso_y + 3.4 * s,
        fill=eye_color, outline="",
    )

    # Helper for head-tilted coordinates
    head_cy = y0 - 1 * s

    def hp(dx: float, dy: float) -> Tuple[float, float]:
        return _rot(cx0 + dx * sx, head_cy + dy * s, cx0, head_cy, tilt_rad)

    # Dual curved side antennae wisps with glowing orbs
    la1 = hp(-21, -18)
    la2 = hp(-28, -36)
    la3 = hp(-18, -37)
    canvas.create_line(la1[0], la1[1], la2[0], la2[1], la3[0], la3[1], smooth=True, fill="#E4ECFF", width=max(2, int(3.0 * s)))
    canvas.create_oval(la3[0] - 3.2 * s, la3[1] - 3.2 * s, la3[0] + 3.2 * s, la3[1] + 3.2 * s, fill=glow_color, outline="")

    ra1 = hp(21, -18)
    ra2 = hp(28, -36)
    ra3 = hp(18, -37)
    canvas.create_line(ra1[0], ra1[1], ra2[0], ra2[1], ra3[0], ra3[1], smooth=True, fill="#E4ECFF", width=max(2, int(3.0 * s)))
    canvas.create_oval(ra3[0] - 3.2 * s, ra3[1] - 3.2 * s, ra3[0] + 3.2 * s, ra3[1] + 3.2 * s, fill=accent_b, outline="")

    # Side neon headphone pods (tilted with head)
    for side, col in ((-1, accent_a), (1, accent_b)):
        p1 = hp(side * 26, -10)
        p2 = hp(side * 34, -10)
        p3 = hp(side * 34, 10)
        p4 = hp(side * 26, 10)
        canvas.create_polygon(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1], p4[0], p4[1], fill="#101B36", outline=col, width=1.6)

    # Futuristic white rounded head shell
    canvas.create_oval(
        cx0 - 29 * sx, head_cy - 25 * s, cx0 + 29 * sx, head_cy + 25 * s,
        fill="#F4F7FF", outline="#DCE6FF", width=1.7,
    )

    # Dark glossy visor
    canvas.create_oval(
        cx0 - 23 * sx, head_cy - 15 * s, cx0 + 23 * sx, head_cy + 19 * s,
        fill="#050A17", outline=glow_color, width=1.8,
    )
    # Subtle top visor sheen
    sh1 = hp(-12, -11)
    sh2 = hp(6, -11)
    canvas.create_line(sh1[0], sh1[1], sh2[0], sh2[1], fill="#1E3A5F", width=max(1.5, 2.2 * s), capstyle="round")

    # Cheek blushes for warm expressions
    blush = float(state_spec.get("blush", 0.15))
    if activity in ("dance", "celebrate", "funny_face", "happy_jump", "laugh"):
        blush = 0.65
    if blush >= 0.35:
        lb = hp(-14.5, 7.5)
        rb = hp(14.5, 7.5)
        canvas.create_oval(lb[0] - 4 * sx, lb[1] - 2.3 * s, lb[0] + 4 * sx, lb[1] + 2.3 * s, fill="#F472B6", outline="")
        canvas.create_oval(rb[0] - 4 * sx, rb[1] - 2.3 * s, rb[0] + 4 * sx, rb[1] + 2.3 * s, fill="#F472B6", outline="")

    # Compute moving pupil offset (expression + optional gentle cursor tracking + searching scan)
    base_px, base_py = state_spec.get("pupilOffset", [0.0, 0.0])
    scan_x = math.sin(phase * 1.9) * 0.45 if (zeva_state == "SEARCHING" and not reduced) else 0.0
    extra_px, extra_py = pupil_offset if pupil_offset else (0.0, 0.0)
    gx = max(-1.0, min(1.0, float(base_px) + extra_px * 0.65 + scan_x))
    gy = max(-1.0, min(1.0, float(base_py) + extra_py * 0.55))

    # Expressive eyebrows
    if eyebrow_shape in ("raised", "high", "asymmetric", "curious", "focused", "soft_sad"):
        ly_off = -11.5 if eyebrow_shape in ("raised", "high") else (-10.5 if eyebrow_shape == "curious" else -9.8)
        ry_off = -11.5 if eyebrow_shape in ("raised", "high") else (-12.5 if eyebrow_shape in ("asymmetric", "curious") else -9.8)
        lb1, lb2 = hp(-14, ly_off), hp(-5, ly_off - (1.2 if eyebrow_shape == "high" else 0.0))
        rb1, rb2 = hp(5, ry_off), hp(14, ry_off + (1.2 if eyebrow_shape == "focused" else 0.0))
        canvas.create_line(lb1[0], lb1[1], lb2[0], lb2[1], fill=eye_color, width=max(1.2, 1.8 * s), capstyle="round")
        canvas.create_line(rb1[0], rb1[1], rb2[0], rb2[1], fill=eye_color, width=max(1.2, 1.8 * s), capstyle="round")

    # Eyes with moving pupils & rich states
    if eye_shape == "closed_sleep" or (blinking and eye_shape not in ("error_x", "laugh_squeeze", "funny")):
        for side in (-9.5, 9.5):
            e1 = hp(side - 5.2, -1)
            e2 = hp(side, 1.5)
            e3 = hp(side + 5.2, -1)
            canvas.create_line(e1[0], e1[1], e2[0], e2[1], e3[0], e3[1], smooth=True, fill=eye_color, width=max(2, int(2.6 * s)), capstyle="round")
    elif eye_shape in ("happy_curve", "laugh_squeeze"):
        for side in (-9.5, 9.5):
            e1 = hp(side - 5.2, 0.5)
            e2 = hp(side, -5.0)
            e3 = hp(side + 5.2, 0.5)
            canvas.create_line(e1[0], e1[1], e2[0], e2[1], e3[0], e3[1], smooth=True, fill=eye_color, width=max(2, int(2.8 * s)), capstyle="round")
    elif eye_shape == "error_x":
        for side in (-9.5, 9.5):
            a1, a2 = hp(side - 4, -5.5), hp(side + 4, 2.5)
            b1, b2 = hp(side + 4, -5.5), hp(side - 4, 2.5)
            canvas.create_line(a1[0], a1[1], a2[0], a2[1], fill="#FB7185", width=2.4, capstyle="round")
            canvas.create_line(b1[0], b1[1], b2[0], b2[1], fill="#FB7185", width=2.4, capstyle="round")
    elif eye_shape == "funny":
        # Left giant silly eye + right winking eye
        le = hp(-9.5, -2.0)
        canvas.create_oval(le[0] - 6.8 * sx, le[1] - 7.5 * s, le[0] + 6.8 * sx, le[1] + 6.8 * s, fill=eye_color, outline="")
        canvas.create_oval(le[0] - 2.6 * sx, le[1] - 4.0 * s, le[0] + 2.6 * sx, le[1] + 1.5 * s, fill="#050A17", outline="")
        canvas.create_oval(le[0] - 1.0 * sx, le[1] - 3.6 * s, le[0] + 1.8 * sx, le[1] - 1.0 * s, fill="#FFFFFF", outline="")
        w1, w2, w3 = hp(4.5, -3.5), hp(9.5, 1.0), hp(14.5, -3.5)
        canvas.create_line(w1[0], w1[1], w2[0], w2[1], w3[0], w3[1], smooth=True, fill=eye_color, width=max(2, int(2.8 * s)), capstyle="round")
    else:
        er_x = (6.3 if eye_shape == "wide" else 5.4) * sx
        er_y = (7.2 if eye_shape == "wide" else 6.1) * s
        for side in (-9.5, 9.5):
            ec = hp(side, -1.5)
            # Outer neon iris
            canvas.create_oval(ec[0] - er_x, ec[1] - er_y, ec[0] + er_x, ec[1] + er_y, fill=eye_color, outline="")
            # Moving dark pupil
            px = ec[0] + gx * 2.5 * sx
            py = ec[1] + gy * 2.2 * s
            canvas.create_oval(px - 2.4 * sx, py - 2.7 * s, px + 2.4 * sx, py + 2.7 * s, fill="#061224", outline="")
            # Bright specular highlight
            canvas.create_oval(px - 2.0 * sx, py - 3.6 * s, px + 0.8 * sx, py - 0.8 * s, fill="#FFFFFF", outline="")
            if eye_shape == "sparkle":
                canvas.create_oval(px + 0.8 * sx, py + 0.8 * s, px + 2.4 * sx, py + 2.4 * s, fill="#FFFFFF", outline="")

    # Speech-driven animated mouth
    mc = hp(0, 10.5)
    amp = max(0.0, min(1.0, float(speech_level)))
    if zeva_state == "SPEAKING" or amp > 0.08:
        wave_open = abs(math.sin(phase * 3.1)) * 3.2 if zeva_state == "SPEAKING" else 0.0
        mh = (2.2 + max(amp * 5.8, wave_open)) * s
        mw = (5.2 + amp * 2.8) * sx
        canvas.create_oval(mc[0] - mw, mc[1] - mh / 2, mc[0] + mw, mc[1] + mh / 2, fill="#0B1630", outline=eye_color, width=1.8)
    elif mouth_shape == "tongue":
        m1, m2, m3 = hp(-6.5, 8.5), hp(0, 13.0), hp(6.5, 8.5)
        canvas.create_line(m1[0], m1[1], m2[0], m2[1], m3[0], m3[1], smooth=True, fill=eye_color, width=2.0, capstyle="round")
        tc = hp(2.0, 13.8)
        canvas.create_oval(tc[0] - 3.1 * sx, tc[1] - 2.2 * s, tc[0] + 3.1 * sx, tc[1] + 3.6 * s, fill="#FB7185", outline="")
    elif eye_shape == "closed_sleep":
        canvas.create_oval(mc[0] - 2.1 * sx, mc[1] - 2.0 * s, mc[0] + 2.1 * sx, mc[1] + 2.0 * s, outline=eye_color, width=1.5)
    elif zeva_state == "ERROR":
        m1, m2, m3 = hp(-6, 13), hp(0, 8.5), hp(6, 13)
        canvas.create_line(m1[0], m1[1], m2[0], m2[1], m3[0], m3[1], smooth=True, fill="#FB7185", width=2.0, capstyle="round")
    elif mouth_shape in ("laugh", "open_smile"):
        canvas.create_oval(mc[0] - 6.2 * sx, mc[1] - 3.2 * s, mc[0] + 6.2 * sx, mc[1] + 4.4 * s, fill="#0B1630", outline=eye_color, width=1.8)
    elif mouth_shape in ("small_o", "surprised", "small_open"):
        canvas.create_oval(mc[0] - 3.4 * sx, mc[1] - 3.4 * s, mc[0] + 3.4 * sx, mc[1] + 3.4 * s, fill="#0B1630", outline=eye_color, width=1.8)
    elif mouth_shape == "wavy":
        pts = [hp(-6.5, 11), hp(-2.5, 9), hp(2.5, 12.5), hp(6.5, 10)]
        flat = [coord for pt in pts for coord in pt]
        canvas.create_line(*flat, smooth=True, fill=eye_color, width=2.0, capstyle="round")
    else:
        smile_dip = 14.5 if mouth_shape == "big_smile" else 13.0
        m1, m2, m3 = hp(-6.8, 9.0), hp(0, smile_dip), hp(6.8, 9.0)
        canvas.create_line(m1[0], m1[1], m2[0], m2[1], m3[0], m3[1], smooth=True, fill=eye_color, width=2.1, capstyle="round")


def _make_tray_icon_image(size: int = 64) -> Any:
    """Create a crisp ZEVA icon image for the Windows system tray (Pillow)."""
    from PIL import Image, ImageDraw  # type: ignore

    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((2, 2, size - 2, size - 2), fill=(8, 16, 36, 255), outline=(34, 211, 238, 255), width=3)
    d.ellipse((12, 14, size - 12, size - 12), fill=(244, 247, 255, 255))
    d.ellipse((16, 22, size - 16, size - 16), fill=(6, 11, 24, 255), outline=(59, 130, 246, 255), width=2)
    d.ellipse((22, 28, 30, 38), fill=(34, 211, 238, 255))
    d.ellipse((34, 28, 42, 38), fill=(34, 211, 238, 255))
    d.arc((24, 34, 40, 44), start=10, end=170, fill=(34, 211, 238, 255), width=2)
    return img


class ZevaTrayController:
    """Optional system tray icon controller using pystray (safe no-op if unavailable)."""

    def __init__(
        self,
        on_open_dashboard: Callable[[], None],
        on_toggle_panel: Callable[[], None],
        on_toggle_robot: Callable[[], None],
        on_toggle_roaming: Callable[[], None],
        on_activity: Callable[[str], None],
        on_toggle_sleep: Callable[[], None],
        on_toggle_mute: Callable[[], None],
        on_toggle_pause: Callable[[], None],
        on_emergency_stop: Callable[[], None],
        on_exit: Callable[[], None],
    ) -> None:
        self._icon: Any = None
        self._thread: Optional[threading.Thread] = None
        self.available = False
        self._cbs = {
            "open_dashboard": on_open_dashboard,
            "toggle_panel": on_toggle_panel,
            "toggle_robot": on_toggle_robot,
            "toggle_roaming": on_toggle_roaming,
            "activity": on_activity,
            "toggle_sleep": on_toggle_sleep,
            "toggle_mute": on_toggle_mute,
            "toggle_pause": on_toggle_pause,
            "emergency_stop": on_emergency_stop,
            "exit": on_exit,
        }

    def start(self) -> bool:
        if self._icon is not None:
            return True
        try:
            import pystray  # type: ignore

            img = _make_tray_icon_image(64)
            menu = pystray.Menu(
                pystray.MenuItem("Open ZEVA Dashboard", lambda _i, _m: self._cbs["open_dashboard"](), default=True),
                pystray.MenuItem("Compact Panel", lambda _i, _m: self._cbs["toggle_panel"]()),
                pystray.MenuItem("Show/Hide Floating Robot", lambda _i, _m: self._cbs["toggle_robot"]()),
                pystray.MenuItem("Toggle Roaming", lambda _i, _m: self._cbs["toggle_roaming"]()),
                pystray.Menu.SEPARATOR,
                pystray.MenuItem(
                    "Activities",
                    pystray.Menu(
                        pystray.MenuItem("Dance", lambda _i, _m: self._cbs["activity"]("dance")),
                        pystray.MenuItem("Spin", lambda _i, _m: self._cbs["activity"]("spin")),
                        pystray.MenuItem("Wave", lambda _i, _m: self._cbs["activity"]("wave")),
                        pystray.MenuItem("Funny Face", lambda _i, _m: self._cbs["activity"]("funny_face")),
                        pystray.MenuItem("Celebrate", lambda _i, _m: self._cbs["activity"]("celebrate")),
                    ),
                ),
                pystray.Menu.SEPARATOR,
                pystray.MenuItem("Sleep / Wake", lambda _i, _m: self._cbs["toggle_sleep"]()),
                pystray.MenuItem("Mute / Unmute", lambda _i, _m: self._cbs["toggle_mute"]()),
                pystray.MenuItem("Pause / Resume", lambda _i, _m: self._cbs["toggle_pause"]()),
                pystray.MenuItem("EMERGENCY STOP", lambda _i, _m: self._cbs["emergency_stop"]()),
                pystray.Menu.SEPARATOR,
                pystray.MenuItem("Exit ZEVA", lambda _i, _m: self._cbs["exit"]()),
            )
            self._icon = pystray.Icon("ZEVA_AI", img, "ZEVA AI Companion v3.0", menu)
            self._thread = threading.Thread(target=self._icon.run, name="ZevaTrayIcon", daemon=True)
            self._thread.start()
            self.available = True
            return True
        except Exception:
            self._icon = None
            self.available = False
            return False

    def stop(self) -> None:
        if self._icon is not None:
            try:
                self._icon.stop()
            except Exception:
                pass
            self._icon = None
        self.available = False
