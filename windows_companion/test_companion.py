"""Unit tests for My AI Agent Windows Companion safety and bridge logic."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
import urllib.error
import urllib.request
from pathlib import Path

# Allow running from repository root or inside windows_companion/
HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import actions  # noqa: E402
from companion_server import CompanionBridgeServer  # noqa: E402


class TestDesktopActionsSecurity(unittest.TestCase):
    def test_allowlists_include_expected_items(self) -> None:
        self.assertEqual(
            set(actions.ALLOWED_APPS.keys()),
            {"paint", "chrome", "notepad", "calculator", "excel", "powerpoint", "word"},
        )
        for shape in ("house", "house_scene", "tree", "car", "flower", "star", "circle", "square", "line"):
            self.assertIn(shape, actions.ALLOWED_SHAPES)
            strokes = actions.get_drawing_strokes(shape)
            self.assertGreater(len(strokes), 0)

    def test_validate_custom_strokes_clamps_and_rejects_empty(self) -> None:
        ok, _, _ = actions.validate_custom_strokes([])
        self.assertFalse(ok)

        ok, cleaned, err = actions.validate_custom_strokes(
            [{"label": "Line", "color": "bad", "points": [[-10, 999], [1500, 120]]}]
        )
        self.assertTrue(ok, err)
        self.assertEqual(cleaned[0]["color"], "#2563EB")
        self.assertEqual(cleaned[0]["points"][0], (0.0, 600.0))
        self.assertEqual(cleaned[0]["points"][1], (1000.0, 120.0))

    def test_resolve_safe_save_path_blocks_traversal_and_executables(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ok, path, _ = actions.resolve_safe_save_path(tmp, "notes.md")
            self.assertTrue(ok)
            self.assertIsNotNone(path)
            self.assertEqual(path.parent, Path(tmp).resolve())

            for bad_name in ("../evil.txt", "sub/evil.txt", "..\\evil.txt", "run.exe", "script.bat"):
                ok, _, _ = actions.resolve_safe_save_path(tmp, bad_name)
                self.assertFalse(ok, f"Should have blocked {bad_name}")

    def test_list_download_videos_filters_media_only(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / "clip.mp4").write_bytes(b"mp4")
            (folder / "setup.exe").write_bytes(b"exe")
            (folder / "readme.txt").write_text("hi", encoding="utf-8")

            videos = actions.list_download_videos(folder)
            self.assertEqual([v.name for v in videos], ["clip.mp4"])

    def test_open_official_url_blocks_untrusted_hosts(self) -> None:
        ok, msg = actions.open_official_url("https://evil.example.com/login")
        self.assertFalse(ok)
        self.assertIn("Security block", msg)

        ok, _ = actions.open_official_url("http://accounts.google.com/signup")
        self.assertFalse(ok)

    def test_redact_secrets(self) -> None:
        fake_google_key = "AIza" + "SyDUMMYKEYVALUE1234567890abcdef"
        fake_relay_tok = "maia_" + "1234567890abcdefghijklmnop"
        sample = f"Error with {fake_google_key} and {fake_relay_tok}"
        redacted = actions.redact_secrets(sample)
        self.assertNotIn("AIzaSy", redacted)
        self.assertNotIn("maia_1234567890", redacted)
        self.assertIn("[REDACTED]", redacted)


class TestCompanionBridgeServer(unittest.TestCase):
    def setUp(self) -> None:
        self.initial_token = "test_pairing_token_1234567890"
        self.rotated_token = "rotated_pairing_token_0987654321"
        self.stopped = False

        def handle_action(payload: dict) -> dict:
            return {"ok": True, "message": f"Approved {payload.get('type')}"}

        def handle_stop() -> None:
            self.stopped = True

        def handle_unpair() -> str:
            return self.rotated_token

        self.server = CompanionBridgeServer(
            pairing_token=self.initial_token,
            port=0,
            on_action_request=handle_action,
            on_emergency_stop=handle_stop,
            on_unpair=handle_unpair,
            get_status=lambda: {"gemini_key_configured": False},
        )
        self.server.start()
        assert self.server._httpd is not None
        self.port = self.server._httpd.server_address[1]
        self.base = f"http://127.0.0.1:{self.port}"

    def tearDown(self) -> None:
        self.server.stop()

    def _req(self, path: str, method: str = "GET", token: str = "", body: dict | None = None) -> tuple[int, dict]:
        headers = {}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(f"{self.base}{path}", data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=3) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read().decode("utf-8"))

    def test_auth_allowlist_stop_and_unpair_rotation(self) -> None:
        # /health is reachable
        code, data = self._req("/health")
        self.assertEqual(code, 200)
        self.assertTrue(data["ok"])

        # /status rejects missing/wrong token
        code, _ = self._req("/status")
        self.assertEqual(code, 401)
        code, data = self._req("/status", token=self.initial_token)
        self.assertEqual(code, 200)
        self.assertIn("car", data["allowed_shapes"])

        # /action rejects unsupported action and disallowed app
        code, _ = self._req("/action", "POST", self.initial_token, {"type": "shell_exec", "cmd": "ls"})
        self.assertEqual(code, 400)
        code, _ = self._req("/action", "POST", self.initial_token, {"type": "open_app", "app": "cmd"})
        self.assertEqual(code, 400)

        # /emergency-stop triggers callback
        code, _ = self._req("/emergency-stop", "POST", self.initial_token)
        self.assertEqual(code, 200)
        self.assertTrue(self.stopped)

        # /unpair rotates pairing token immediately
        code, _ = self._req("/unpair", "POST", self.initial_token)
        self.assertEqual(code, 200)
        code, _ = self._req("/status", token=self.initial_token)
        self.assertEqual(code, 401)
        code, _ = self._req("/status", token=self.rotated_token)
        self.assertEqual(code, 200)


    def test_offline_fallback_and_editor_detection(self) -> None:
        paint_plan = actions.parse_offline_fallback_command("Paint mein car banao")
        self.assertIsNotNone(paint_plan)
        assert paint_plan is not None
        self.assertEqual(paint_plan["action_type"], "paint_draw")
        self.assertEqual(paint_plan["draw_shape"], "car")

        gu_plan = actions.parse_offline_fallback_command("રોકો")
        self.assertIsNotNone(gu_plan)
        assert gu_plan is not None
        self.assertEqual(gu_plan["action_type"], "control")

        screen_plan = actions.parse_offline_fallback_command("Meri screen dekho")
        self.assertIsNotNone(screen_plan)
        assert screen_plan is not None
        self.assertEqual(screen_plan["action_type"], "read_screen")

        # Callable check on non-Windows host
        self.assertTrue(callable(actions.find_document_editor))

    def test_origin_403_hint_and_read_screen_allowed(self) -> None:
        # Untrusted origin receives explicit 403 diagnostic message
        req = urllib.request.Request(
            f"{self.base}/health",
            headers={"Origin": "https://unlisted-custom-domain.example.com"},
            method="GET",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req, timeout=3)
        self.assertEqual(ctx.exception.code, 403)
        body = json.loads(ctx.exception.read().decode("utf-8"))
        self.assertIn("https://unlisted-custom-domain.example.com", body["error"])
        self.assertIn("Allowed Website Origins", body["hint"])

        # Allowed read_screen action passes bridge validation
        code, data = self._req(
            "/action", "POST", self.initial_token, {"type": "read_screen"}
        )
        self.assertEqual(code, 200)
        self.assertTrue(data["ok"])

    def test_zeva_prefs_sync_auth_and_sanitization(self) -> None:
        import zeva_robot

        spec = zeva_robot.load_zeva_spec()
        self.assertEqual(len(spec["states"]), 20)

        matched, phrase, rem = zeva_robot.match_wake_phrase("Hey ZEVA, Paint kholo")
        self.assertTrue(matched)
        self.assertEqual(phrase, "Hey ZEVA")
        self.assertEqual(rem, "Paint kholo")

        cx, cy = zeva_robot.clamp_overlay_coords(-50, 9999, 100, 100, 1280, 720)
        self.assertEqual((cx, cy), (12, 608))

        # Unauthorized /zeva-prefs must fail with 401
        code, _ = self._req("/zeva-prefs", "GET")
        self.assertEqual(code, 401)
        code, _ = self._req("/zeva-prefs", "POST", body={"prefs": {"size": 1.1}})
        self.assertEqual(code, 401)

        # Authenticated POST clamps values and drops secret/unknown keys
        code, resp = self._req(
            "/zeva-prefs",
            "POST",
            token=self.initial_token,
            body={"prefs": {"size": 5.0, "eyeColor": "purple", "gemini_api_key": "NO_SYNC"}},
        )
        self.assertEqual(code, 200)
        self.assertTrue(resp["ok"])
        self.assertEqual(resp["prefs"]["size"], 1.35)
        self.assertEqual(resp["prefs"]["eyeColor"], "purple")
        self.assertNotIn("gemini_api_key", resp["prefs"])

    def test_post_error_does_not_hang_on_consumed_body(self) -> None:
        import time

        t0 = time.monotonic()
        # Multiple sequential 400 POSTs whose bodies are consumed must return immediately (< 1s)
        for bad_body in (
            {"type": "open_app", "app": "powershell"},
            {"type": "paint_draw", "shape": "invalid_shape"},
            {"type": "open_official_url", "url": "http://insecure.example.com"},
        ):
            code, data = self._req("/action", "POST", self.initial_token, bad_body)
            self.assertEqual(code, 400)
            self.assertFalse(data["ok"])
        code, _ = self._req("/zeva-prefs", "POST", self.initial_token, {"not_prefs": True})
        self.assertEqual(code, 400)
        elapsed = time.monotonic() - t0
        self.assertLess(elapsed, 1.5, f"POST 400 responses hung too long: {elapsed:.2f}s")

    def test_zeva_spec_v3_energetic_and_activities(self) -> None:
        import zeva_robot

        spec = zeva_robot.load_zeva_spec()
        self.assertIn("energetic", spec["movementModes"])
        self.assertIn("dance", spec["activities"])
        self.assertIn("funny_face", spec["activities"])
        self.assertIn("hover_around", spec["activities"])
        clean = zeva_robot.sanitize_zeva_prefs({"motionMode": "energetic"})
        self.assertEqual(clean.get("motionMode"), "energetic")

    def test_voice_defaults_and_bridge_health_latency(self) -> None:
        import time
        import zeva_robot

        cfg_path = HERE / "config.example.json"
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        self.assertLessEqual(float(cfg.get("silence_duration_sec", 9.9)), 0.7)
        self.assertTrue(cfg.get("permissions", {}).get("allow_screen_read", False))
        self.assertIn("zeva_prefs", cfg)

        # Measure local bridge /health RTT over 5 calls
        t0 = time.perf_counter()
        for _ in range(5):
            code, data = self._req("/health")
            self.assertEqual(code, 200)
            self.assertTrue(data["ok"])
        avg_health_ms = ((time.perf_counter() - t0) / 5.0) * 1000.0
        self.assertLess(avg_health_ms, 150.0, f"/health RTT too slow: {avg_health_ms:.2f}ms")

        # Measure local wake-phrase matcher speed
        t1 = time.perf_counter()
        for _ in range(200):
            matched, _, _ = zeva_robot.match_wake_phrase("हे ज़ेवा Paint kholo")
            self.assertTrue(matched)
        avg_wake_ms = ((time.perf_counter() - t1) / 200.0) * 1000.0
        self.assertLess(avg_wake_ms, 2.0, f"wake matcher too slow: {avg_wake_ms:.3f}ms")


class _RecordingCanvas:
    """Minimal fake Tkinter Canvas that records every vector draw call."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, tuple, dict]] = []

    def delete(self, *_args: object) -> None:
        self.calls.clear()

    def create_oval(self, *args: object, **kwargs: object) -> int:
        self.calls.append(("oval", args, kwargs))
        return len(self.calls)

    def create_line(self, *args: object, **kwargs: object) -> int:
        self.calls.append(("line", args, kwargs))
        return len(self.calls)

    def create_polygon(self, *args: object, **kwargs: object) -> int:
        self.calls.append(("polygon", args, kwargs))
        return len(self.calls)

    def create_text(self, *args: object, **kwargs: object) -> int:
        self.calls.append(("text", args, kwargs))
        return len(self.calls)

    def create_rectangle(self, *args: object, **kwargs: object) -> int:
        self.calls.append(("rect", args, kwargs))
        return len(self.calls)

    def create_arc(self, *args: object, **kwargs: object) -> int:
        self.calls.append(("arc", args, kwargs))
        return len(self.calls)


class TestLivingZevaRobot(unittest.TestCase):
    def test_activity_command_parser_multilingual(self) -> None:
        import zeva_robot

        self.assertEqual(zeva_robot.parse_activity_command("ZEVA dance karo"), "dance")
        self.assertEqual(zeva_robot.parse_activity_command("spin please"), "spin")
        self.assertEqual(zeva_robot.parse_activity_command("funny face banao"), "funny_face")
        self.assertEqual(zeva_robot.parse_activity_command("celebrate!"), "celebrate")
        self.assertEqual(zeva_robot.parse_activity_command("so jao"), "sleep")
        self.assertEqual(zeva_robot.parse_activity_command("wake up"), "wake_up")
        self.assertEqual(zeva_robot.parse_activity_command("hello wave karo"), "wave")
        self.assertIsNone(zeva_robot.parse_activity_command("open calculator"))

    def test_motion_engine_roaming_clamping_and_activities(self) -> None:
        import zeva_robot

        engine = zeva_robot.ZevaMotionEngine(home_x=500, home_y=360, screen_w=1280, screen_h=720)
        prefs = {"motionMode": "playful", "movementSpeed": 1.0, "roamingEnabled": True, "hoverEnabled": True, "reducedMotion": False}

        # Step past roam interval -> picks new waypoint inside bounds
        for i in range(40):
            x, y = engine.step(0.1, prefs, now=100.0 + i * 0.2)
            self.assertGreaterEqual(x, 12)
            self.assertGreaterEqual(y, 12)
            self.assertLessEqual(x, 1280 - engine.widget_w - 12)
            self.assertLessEqual(y, 720 - engine.widget_h - 12)

        # Stationary / reducedMotion returns toward home
        home_x, home_y = engine.set_home(200, 200)
        self.assertEqual((home_x, home_y), (200, 200))
        engine.step(0.1, {**prefs, "reducedMotion": True}, now=200.0)
        self.assertEqual((engine.target_x, engine.target_y), (200.0, 200.0))

        # Trigger activity and verify expiration
        reply = engine.trigger_activity("dance", now=10.0)
        self.assertIsNotNone(reply)
        act, elapsed = engine.get_activity_progress(now=10.5)
        self.assertEqual(act, "dance")
        self.assertAlmostEqual(elapsed, 0.5, places=2)
        act_after, _ = engine.get_activity_progress(now=25.0)
        self.assertIsNone(act_after)

        # Return home resets target
        engine.target_x, engine.target_y = 900.0, 500.0
        engine.return_home()
        self.assertEqual((engine.target_x, engine.target_y), (engine.home_x, engine.home_y))

    def test_draw_zeva_robot_states_activities_pupils_and_speech(self) -> None:
        import zeva_robot

        spec = zeva_robot.load_zeva_spec()
        canvas = _RecordingCanvas()

        # Render across core states & activities without errors
        for state in ("IDLE", "LISTENING", "THINKING", "SPEAKING", "SLEEPING", "ERROR", "HAPPY"):
            zeva_robot.draw_zeva_robot(
                canvas, cx=58, cy=58, scale=1.0, zeva_state=state, phase=1.2, blinking=False, spec=spec
            )
            self.assertGreater(len(canvas.calls), 8, f"Expected vector primitives for {state}")

        for act in ("dance", "spin", "wave", "funny_face", "celebrate", "sleep", "wake_up"):
            zeva_robot.draw_zeva_robot(
                canvas, cx=58, cy=58, scale=1.0, zeva_state="IDLE", phase=1.7, blinking=False, spec=spec, activity=act, activity_t=0.6
            )
            self.assertGreater(len(canvas.calls), 8, f"Expected vector primitives for activity {act}")

        # Moving pupils change rendered coordinates
        c_left = _RecordingCanvas()
        c_right = _RecordingCanvas()
        zeva_robot.draw_zeva_robot(c_left, 58, 58, 1.0, "IDLE", 0.5, False, spec=spec, pupil_offset=(-1.0, 0.0))
        zeva_robot.draw_zeva_robot(c_right, 58, 58, 1.0, "IDLE", 0.5, False, spec=spec, pupil_offset=(1.0, 0.0))
        self.assertNotEqual(c_left.calls, c_right.calls)

        # Speech level changes mouth geometry
        c_quiet = _RecordingCanvas()
        c_loud = _RecordingCanvas()
        zeva_robot.draw_zeva_robot(c_quiet, 58, 58, 1.0, "SPEAKING", 0.5, False, spec=spec, speech_level=0.0)
        zeva_robot.draw_zeva_robot(c_loud, 58, 58, 1.0, "SPEAKING", 0.5, False, spec=spec, speech_level=0.95)
        self.assertNotEqual(c_quiet.calls, c_loud.calls)


class TestComputerUseAgent(unittest.TestCase):
    def test_capabilities_and_safety_checks(self) -> None:
        import computer_use

        caps = computer_use.detect_capabilities()
        self.assertIn("modules", caps)
        self.assertIn("apps_installed", caps)
        self.assertIn("paint", caps["apps_installed"])

        ok, _ = computer_use.check_goal_safety("Create a budget spreadsheet in Excel")
        self.assertTrue(ok)
        for bad in ("Enter my bank password", "Bypass the CAPTCHA", "Run powershell to delete files", "Edit regedit"):
            ok_bad, msg = computer_use.check_goal_safety(bad)
            self.assertFalse(ok_bad, f"Should block: {bad}")
            self.assertIn("Blocked", msg)

    def test_control_manager_pause_cancel_and_timeout(self) -> None:
        import threading
        import time
        import computer_use

        ext = threading.Event()
        ctrl = computer_use.ControlManager(ext)
        ctrl.begin("t1")
        ctrl.pause()
        self.assertTrue(ctrl.is_paused)
        ctrl.resume()
        self.assertFalse(ctrl.is_paused)

        # Timeout check
        with self.assertRaises(TimeoutError):
            ctrl.check(step_deadline=1.0, total_deadline=10.0, now=2.0)

        # Cancel check
        ctrl.cancel()
        self.assertTrue(ctrl.is_cancelled)
        with self.assertRaises(RuntimeError):
            ctrl.check(step_deadline=100.0, total_deadline=100.0, now=1.0)
        ctrl.finish()

    def test_chrome_url_validation(self) -> None:
        import computer_use

        ok, url, _ = computer_use.validate_chrome_target(url="https://example.com/docs")
        self.assertTrue(ok)
        self.assertEqual(url, "https://example.com/docs")

        ok_q, q_url, _ = computer_use.validate_chrome_target(search_query="latest AI news")
        self.assertTrue(ok_q)
        self.assertTrue(q_url.startswith("https://www.google.com/search?q="))

        for bad in ("javascript:alert(1)", "file:///etc/passwd", "data:text/html,hi", "http://insecure.example.com"):
            ok_b, _, _ = computer_use.validate_chrome_target(url=bad)
            self.assertFalse(ok_b, f"Should reject URL: {bad}")

    def test_all_five_app_workflows_honest_verification(self) -> None:
        import computer_use

        with tempfile.TemporaryDirectory() as tmp:
            engine = computer_use.ComputerUseEngine(get_save_folder=lambda: tmp)

            # 1. Approval gate blocks unapproved execution
            plan_word = engine.build_plan("word", "Create summary doc", {"title": "ZEVA Summary", "content": "Hello ZEVA\nVerified line."})
            self.assertTrue(plan_word["ok"])
            denied = engine.execute_plan(plan_word, approved=False)
            self.assertFalse(denied["ok"])
            self.assertEqual(denied["status"], "denied")

            # 2. Word workflow (.docx or verified .md fallback)
            res_word = engine.execute_plan(plan_word, approved=True)
            self.assertTrue(res_word["ok"], res_word.get("message"))
            self.assertTrue(res_word["verified"])
            self.assertTrue(Path(res_word["saved_file"]).is_file())

            # 3. Excel workflow (.xlsx or verified .csv fallback)
            plan_excel = engine.build_plan(
                "excel",
                "Create expenses sheet",
                {"filename": "expenses", "headers": ["Item", "Cost"], "rows": [["Pen", 20], ["Book", 150]]},
            )
            res_excel = engine.execute_plan(plan_excel, approved=True)
            self.assertTrue(res_excel["ok"], res_excel.get("message"))
            self.assertTrue(res_excel["verified"])
            self.assertTrue(Path(res_excel["saved_file"]).is_file())

            # 4. PowerPoint workflow (verifies .pptx when python-pptx installed, or honestly reports missing_dependency)
            plan_ppt = engine.build_plan("powerpoint", "Create 2-slide overview deck", {"title": "ZEVA Deck"})
            res_ppt = engine.execute_plan(plan_ppt, approved=True)
            if engine.get_capabilities()["modules"]["python_pptx"]:
                self.assertTrue(res_ppt["ok"])
                self.assertTrue(res_ppt["verified"])
            else:
                self.assertFalse(res_ppt["ok"])
                self.assertFalse(res_ppt["verified"])
                self.assertEqual(res_ppt.get("missing_dependency"), "python-pptx")

            # 5. Paint workflow (honestly reports unavailable platform on headless Linux)
            plan_paint = engine.build_plan("paint", "Draw house in Paint", {"shape": "house"})
            res_paint = engine.execute_plan(plan_paint, approved=True)
            if not engine.get_capabilities()["is_windows"]:
                self.assertFalse(res_paint["ok"])
                self.assertFalse(res_paint["verified"])

            # 6. Chrome workflow (rejects unsafe URL at build_plan time)
            bad_chrome = engine.build_plan("chrome", "Open javascript link", {"url": "javascript:alert(1)"})
            self.assertFalse(bad_chrome["ok"])

    def test_bridge_computer_use_and_robot_activity_endpoints(self) -> None:
        server = CompanionBridgeServer(
            pairing_token="bridge_cu_test_token_1234567890",
            port=0,
            get_capabilities=lambda: {"is_windows": False, "modules": {}},
            on_inspect=lambda payload: {"ok": True, "active_window": "TestWin", "goal": payload.get("goal", "")},
            on_computer_use=lambda payload: {"ok": True, "verified": True, "message": f"Ran {payload['app']}"},
            on_computer_use_control=lambda cmd: {"ok": True, "control": {"cmd": cmd}},
            on_robot_activity=lambda act: {"ok": True, "activity": act, "message": f"Did {act}"},
        )
        server.start()
        try:
            assert server._httpd is not None
            port = server._httpd.server_address[1]
            base = f"http://127.0.0.1:{port}"
            tok = "bridge_cu_test_token_1234567890"

            def req(path: str, method: str = "GET", token: str = "", body: dict | None = None) -> tuple[int, dict]:
                headers = {"Authorization": f"Bearer {token}"} if token else {}
                data = None
                if body is not None:
                    data = json.dumps(body).encode("utf-8")
                    headers["Content-Type"] = "application/json"
                r = urllib.request.Request(f"{base}{path}", data=data, headers=headers, method=method)
                try:
                    with urllib.request.urlopen(r, timeout=3) as resp:
                        return resp.status, json.loads(resp.read().decode("utf-8"))
                except urllib.error.HTTPError as exc:
                    return exc.code, json.loads(exc.read().decode("utf-8"))

            self.assertEqual(req("/capabilities")[0], 401)
            code, cap = req("/capabilities", token=tok)
            self.assertEqual(code, 200)
            self.assertIn("excel", cap["allowed_apps"])
            self.assertIn("dance", cap["supported_activities"])

            code, ins = req("/inspect", "POST", tok, {"goal": "check"})
            self.assertEqual(code, 200)
            self.assertEqual(ins["active_window"], "TestWin")

            self.assertEqual(req("/robot-activity", "POST", tok, {"activity": "hack_pc"})[0], 400)
            code, act = req("/robot-activity", "POST", tok, {"activity": "dance"})
            self.assertEqual(code, 200)
            self.assertEqual(act["activity"], "dance")

            self.assertEqual(req("/computer-use", "POST", tok, {"app": "powershell", "goal": "run"})[0], 400)
            code, cu = req("/computer-use", "POST", tok, {"app": "excel", "goal": "create sheet"})
            self.assertEqual(code, 200)
            self.assertTrue(cu["verified"])

            self.assertEqual(req("/computer-use/control", "POST", tok, {"command": "invalid"})[0], 400)
            code, ctrl = req("/computer-use/control", "POST", tok, {"command": "pause"})
            self.assertEqual(code, 200)
            self.assertEqual(ctrl["control"]["cmd"], "pause")
        finally:
            server.stop()


class TestBrowserWorkflows(unittest.TestCase):
    def test_url_allowlist_and_auth_gate_detection(self) -> None:
        import browser_workflows as bw

        self.assertTrue(bw.validate_official_workflow_url(bw.OFFICIAL_FLOW_URL)[0])
        self.assertTrue(bw.validate_official_workflow_url(bw.OFFICIAL_AI_STUDIO_URL)[0])
        self.assertFalse(bw.validate_official_workflow_url("https://evil.example.com/flow")[0])
        self.assertFalse(bw.validate_official_workflow_url("http://labs.google/fx/tools/flow")[0])

        self.assertEqual(bw.detect_auth_or_security_gate("Enter your 2-step verification OTP code"), "otp")
        self.assertEqual(bw.detect_auth_or_security_gate("I'm not a robot reCAPTCHA"), "captcha")
        self.assertEqual(bw.detect_auth_or_security_gate("Sign in to continue", "https://accounts.google.com"), "login")
        self.assertEqual(bw.detect_auth_or_security_gate("Confirm purchase to buy credits"), "payment")
        self.assertIsNone(bw.detect_auth_or_security_gate("Create a cinematic sunrise video"))

        self.assertEqual(bw.parse_visible_credits("You have 120 AI credits remaining"), 120)
        self.assertIsNone(bw.parse_visible_credits("No balance displayed"))

    def test_verify_video_file_magic_bytes_and_sha256(self) -> None:
        import browser_workflows as bw

        with tempfile.TemporaryDirectory() as tmp:
            good = Path(tmp) / "clip.mp4"
            good.write_bytes(b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 2048)
            ver = bw.verify_video_file(good)
            self.assertTrue(ver["verified"])
            self.assertEqual(ver["detected_format"], "mp4/mov")
            self.assertEqual(len(ver["sha256"]), 64)

            bad = Path(tmp) / "fake.mp4"
            bad.write_bytes(b"NOT_A_VIDEO_HEADER" + b"x" * 2048)
            ver_bad = bw.verify_video_file(bad)
            self.assertFalse(ver_bad["verified"])

            tiny = Path(tmp) / "tiny.mp4"
            tiny.write_bytes(b"\x00\x00\x00\x18ftypmp42")
            self.assertFalse(bw.verify_video_file(tiny)["verified"])

    def test_extract_errors_retry_limit_and_honest_missing_playwright(self) -> None:
        import browser_workflows as bw

        errs = bw.extract_visible_errors("All good\nTypeError: cannot read property 'x'\nBuild failed in 2s")
        self.assertEqual(len(errs), 2)

        capped = bw.run_ai_studio_workflow("Build site", attempt=4)
        self.assertFalse(capped["ok"])
        self.assertEqual(capped["status"], "retry_limit_reached")

        with tempfile.TemporaryDirectory() as tmp:
            blocked = bw.run_google_flow_workflow("test prompt", tmp, target_url="https://phish.example.com")
            self.assertFalse(blocked["ok"])
            self.assertEqual(blocked["status"], "blocked")

            if not bw._has_playwright():
                res_flow = bw.run_google_flow_workflow("sunrise drone shot", tmp)
                self.assertFalse(res_flow["ok"])
                self.assertEqual(res_flow["status"], "missing_dependency")
                self.assertEqual(res_flow["missing_dependency"], "playwright")

                res_studio = bw.run_ai_studio_workflow("portfolio app", attempt=1)
                self.assertFalse(res_studio["ok"])
                self.assertEqual(res_studio["status"], "missing_dependency")

    def test_bridge_browser_workflow_endpoint_auth_and_validation(self) -> None:
        tok = "bridge_bw_test_token_1234567890"
        server = CompanionBridgeServer(
            pairing_token=tok,
            port=0,
            on_browser_workflow=lambda p: {"ok": True, "verified": False, "status": "inspected", "workflow": p["workflow"], "message": "Handled"},
        )
        server.start()
        try:
            assert server._httpd is not None
            base = f"http://127.0.0.1:{server._httpd.server_address[1]}"

            def req(path: str, token: str = "", body: dict | None = None) -> tuple[int, dict]:
                headers = {"Content-Type": "application/json"}
                if token:
                    headers["Authorization"] = f"Bearer {token}"
                r = urllib.request.Request(
                    f"{base}{path}",
                    data=json.dumps(body or {}).encode("utf-8"),
                    headers=headers,
                    method="POST",
                )
                try:
                    with urllib.request.urlopen(r, timeout=3) as resp:
                        return resp.status, json.loads(resp.read().decode("utf-8"))
                except urllib.error.HTTPError as exc:
                    return exc.code, json.loads(exc.read().decode("utf-8"))

            self.assertEqual(req("/browser-workflow", "", {"workflow": "google_flow", "prompt": "hi"})[0], 401)
            self.assertEqual(req("/browser-workflow", tok, {"workflow": "unknown"})[0], 400)
            self.assertEqual(req("/browser-workflow", tok, {"workflow": "google_flow"})[0], 400)
            self.assertEqual(req("/browser-workflow", tok, {"workflow": "ai_studio"})[0], 400)

            code, ok_flow = req("/browser-workflow", tok, {"workflow": "google_flow", "prompt": "sunrise"})
            self.assertEqual(code, 200)
            self.assertEqual(ok_flow["workflow"], "google_flow")

            code, ok_studio = req("/browser-workflow", tok, {"workflow": "ai_studio", "requirements": "blog"})
            self.assertEqual(code, 200)
            self.assertEqual(ok_studio["workflow"], "ai_studio")
        finally:
            server.stop()


if __name__ == "__main__":
    unittest.main()

