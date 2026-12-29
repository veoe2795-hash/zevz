# My AI Agent — Windows Companion v2.2 (सरल हिंदी & English गाइड)

यह आपके Windows 10/11 कंप्यूटर के लिए असली **My AI Agent** डेस्कटॉप ऐप है।
सेटअप के बाद यह **अकेले (standalone)** काम करता है, और वेबसाइट से दो सुरक्षित तरीकों से जुड़ सकता है:
1. **Local Pairing (`127.0.0.1:8765`)** — उसी कंप्यूटर पर बिना इंटरनेट एक्सपोज़र के।
2. **Remote Task Relay (वैकल्पिक)** — outbound HTTPS polling द्वारा (कंप्यूटर पर कोई port खोलने की ज़रूरत नहीं; मंजूर स्क्रीनशॉट और फ़ाइल रिज़ल्ट भी वापस भेजता है)।

> **सुरक्षा नोट:** इस ZIP पैकेज में कोई API Key या टोकन शामिल नहीं है। अपनी Gemini API Key केवल ऐप की **Settings** या First-Run Wizard में डालें — यह सुरक्षित रूप से **Windows Credential Manager** में सेव होती है।

---

## 1. नए फ़ीचर (v2.2)
- **Animated Floating Mini Robot:** डेस्कटॉप पर छोटा गोल मूवेबल रोबोट — फ्लोटिंग मोशन, झपकती आँखें, बोलते समय चलता मुँह, और अलग-अलग एक्सप्रेशन। क्लिक करने पर पास में **बातचीत हिस्ट्री + Minimize, Mute, Pause, Dashboard, Stop और Exit** बटन खुलते हैं।
- **First-Run Setup Wizard:** पहली बार खोलने पर भाषा, डॉक्यूमेंट फ़ोल्डर, Gemini Key और Pairing Token एक आसान गाइड में सेट हो जाते हैं।
- **Hindi, Hinglish, Gujarati (`gu-IN`) & English:** बोलने और समझने की भाषा के लिए गुजराती सहित चारों विकल्प। तुरंत रोकने के लिए **"Stop", "Wait", "Ruko", "Cancel", "રોકો"** बोलें या **`Ctrl+Alt+Shift+X` / `Esc`** दबाएं।
- **Allowed Website Origins (HTTP 403 Fix):** Settings में जाकर वेबसाइट का सटीक HTTPS URL सीधे जोड़ सकते हैं ताकि पेयरिंग 403 त्रुटि न आए।
- **Permission-Based Screen Reading (`read_screen`):** केवल आपकी अनुमति के बाद ही 1 स्क्रीनशॉट लेकर समझाता है। पासवर्ड या OTP कभी नहीं पढ़े जाते।
- **Word / LibreOffice Writer Detection:** डॉक्यूमेंट सेव करने पर पहले Microsoft Word या LibreOffice Writer खोजता है; न मिलने पर Notepad इस्तेमाल करता है।
- **Offline Safe Fallback:** यदि Gemini API बंद हो (404 / 429 / 503 / ऑफ़लाइन), तो बेसिक सुरक्षित कमांड (Paint, Chrome, Notepad, Calculator, Screen Read, Search) फिर भी काम करते हैं।

---

## 2. प्रोजेक्ट फ़ोल्डर स्ट्रक्चर
```text
windows_companion/
├── desktop_app.py          # मुख्य GUI, Floating Mini Robot, First-Run Wizard
├── companion_server.py     # सुरक्षित 127.0.0.1 HTTP Bridge (Origin Allowlist)
├── actions.py              # Allowlisted ऐप्स, Paint ड्राइंग, Screenshot, Offline Fallback
├── requirements.txt        # Python लाइब्रेरी लिस्ट
├── start.bat               # Windows पर तुरंत चलाने के लिए स्क्रिप्ट
├── build_exe.bat           # PyInstaller से standalone MyAIAgent.exe बनाएं
├── installer.iss           # Inno Setup per-user Windows installer स्क्रिप्ट
├── test_companion.py       # सुरक्षा और ब्रिज यूनिट टेस्ट
└── README-HINDI.md         # यह गाइड
```

---

## 3. ऐप कैसे चलाएं?
1. ZIP को **Extract (Unzip)** करें।
2. Python 3.11+ इंस्टॉल हो (**"Add python.exe to PATH"** पर टिक जरूर लगाएं)।
3. **`start.bat`** पर double-click करें।
4. पहली बार खुलने पर **Setup Wizard** में अपनी भाषा, Approved Save Folder और Gemini API Key डालें।

---

## 4. वेबसाइट और Windows ऐप को कैसे जोड़ें?
### तरीका A — Local Pairing (उसी Windows PC पर)
1. Windows ऐप खोलें → **Pairing Token** कॉपी करें।
2. वेबसाइट पर **Settings → Local Companion URL** में `http://127.0.0.1:8765` रखें और टोकन पेस्ट करें।
3. **Test / Reconnect** दबाएं।
4. यदि **HTTP 403** आए: वेबसाइट का सटीक Origin URL Windows ऐप की **Settings → Allowed Website Origins** में जोड़ें और **Reconnect Bridge** दबाएं।
5. HTTPS वेबसाइट से `127.0.0.1` जोड़ने के लिए **Google Chrome या Microsoft Edge** सबसे बेहतर काम करते हैं (Firefox/Safari कभी-कभी mixed loopback रोकते हैं)।

### तरीका B — Remote Task Relay (अलग PC या नेटवर्क)
1. वेबसाइट के **Devices** टैब में **Pair PC** दबाएं → वन-टाइम टोकन कॉपी करें।
2. Windows ऐप की **Settings → Remote Task Relay** में वेबसाइट का HTTPS URL और टोकन डालकर **Enable** करें।

---

## 5. Standalone Installer (`MyAIAgentSetup.exe`) कैसे बनाएं?
क्लाउड Linux सर्वर पर Windows `.exe` compile नहीं हो सकता। असली Windows installer बनाने के दो तरीके हैं:
- **अपने Windows PC पर:** `build_exe.bat` चलाएं → [Inno Setup 6](https://jrsoftware.org/isinfo.php) में `installer.iss` को Compile करें → `Output\MyAIAgentSetup.exe` तैयार होगा।
- **GitHub Actions द्वारा:** शामिल `.github/workflows/build-windows.yml` से `windows-latest` runner पर अपने आप `.exe` build करके डाउनलोड करें।

---

## 6. Troubleshooting (समस्या समाधान)
| समस्या | समाधान |
| --- | --- |
| **HTTP 403 Origin Blocked** | वेबसाइट का exact URL Windows Settings → Allowed Website Origins में जोड़ें → Reconnect Bridge। |
| **HTTP 401 Invalid Token** | Windows ऐप से नया Pairing Token कॉपी करके वेबसाइट Settings में दोबारा पेस्ट करें। |
| **Browser blocks `127.0.0.1`** | Chrome या Edge इस्तेमाल करें, या Devices टैब से **Remote Relay** मोड चालू करें। |
| **Gemini 429 / 503 Error** | कुछ सेकंड प्रतीक्षा करें; बेसिक कमांड ऑफ़लाइन फ़ॉलबैक से चलते रहेंगे। |
| **Paint ड्राइंग बीच में रुकी** | Paint विंडो को सामने रखें; माउस ऊपर-बाएं कोने में जाते ही सुरक्षा के लिए ड्राइंग रुकती है। |

---

## 7. Windows पर टेस्ट करने की चेकलिस्ट
- [ ] `start.bat` से Setup Wizard, डैशबोर्ड और Animated Floating Mini Robot खुलते हैं।
- [ ] Floating Mini Robot ड्रैग होता है, आँखें झपकाता है, बोलते समय मुँह हिलता है और Mute/Pause/Stop/Exit काम करते हैं।
- [ ] Hindi, Hinglish, **Gujarati (`gu-IN`)**, और English में आवाज़ पहचानी जाती है।
- [ ] `Paint mein car banao` में प्रीव्यू दिखता है और सक्रिय Paint विंडो में ही ड्राइंग बनती है।
- [ ] `Screen dekho` अनुमति मांगकर केवल 1 स्क्रीनशॉट भेजता है।
- [ ] `Ctrl+Alt+Shift+X` या `Esc` दबाने पर तुरंत Emergency Stop चालू होता है।
- [ ] Allowed Website Origins जोड़ने पर custom HTTPS वेबसाइट से 403 नहीं आता।
- [ ] `build_exe.bat` और `installer.iss` से `MyAIAgentSetup.exe` बनता है।


---

## ZEVA AI v3.0 — Living Personal Assistant Upgrades

- **Same ZEVA Robot Everywhere**: `zeva_robot_spec.json` and `zeva_robot.py` render the exact same cute futuristic ZEVA robot (white shell, dark visor, neon cyan/blue/purple accents, curved antennae, blinking eyes, animated mouth, floating hands) on both the website and the Windows desktop floating overlay.
- **Wake Word Phrases**: `"Hey ZEVA"`, `"Hi ZEVA"`, `"Hello ZEVA"`, `"ZEVA"`, `"हे ज़ेवा"`, `"हैलो ज़ेवा"`, `"ज़ेवा"` — plus voice controls (`Stop`, `Ruko`, `Cancel`, `Sleep`, `So jao`, `Wake up`, `Continue`).
- **Preference Sync**: Authenticated local endpoints `GET /zeva-prefs` and `POST /zeva-prefs` sync non-secret robot preferences (size, glow, eye color, accent, movement mode, speed, personality, speech rate) between the website and Windows Companion. API keys never sync and stay strictly in Windows Credential Manager.
- **Safe Visual Movement**: Overlay dragging & positioning stay clamped inside screen bounds and NEVER move the OS mouse cursor.
- **Optional System Tray & Diagnostics Log**: `pystray` is listed as optional in `requirements.txt` for system tray integration. Diagnostic events (secrets redacted) are written to `%LOCALAPPDATA%\MyAIAgent\zeva.log`.
