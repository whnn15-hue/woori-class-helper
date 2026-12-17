"""Exercise the offline renderer with a synthetic class and inspect its printouts."""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

import fitz
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "src"
VERSION = json.loads((ROOT.parent / "package.json").read_text(encoding="utf-8"))["version"]
OUT = Path(os.environ.get("DISPLAY_CHECK_OUTPUT", "display-check"))
OUT.mkdir(parents=True, exist_ok=True)
URL = "http://localhost:4133/index.html"


def populate(page):
    # Load a 2.0 backup with obsolete menu data and a partly completed class goal.
    page.clock.set_fixed_time("2026-12-09T10:15:00+09:00")
    page.goto(URL)
    page.evaluate(r"""() => {
      const key = 'woori-helper-v1';
      const s = JSON.parse(localStorage.getItem(key));
      delete s.warmth;
      delete s.noise;
      delete s.memo;
      s.praise = {goal: {progress:75, stages:[{at:50, reward:'산책'}, {at:100, reward:'놀이 시간'}]}};
      s.signal = {act:1, thresholds:[50, 65], bell:false};
      s.clean.mode = 'seat';
      s.seats.duty = {0:'예전 구역'};
      s.students.forEach((st, i) => { if (i < 22) st.gender = i % 2 ? 'female' : 'male'; });
      localStorage.setItem(key, JSON.stringify(s));
    }""")
    page.reload()


def printout(page, button, name):
    page.evaluate("""() => {
      delete document.body.dataset.printed;
      window.print = () => {
        window.printMarkup = document.querySelector('#printArea').outerHTML;
        document.body.dataset.printed = 'true';
      };
    }""")
    page.click("#" + button)
    page.wait_for_selector("body[data-printed]", state="attached")
    sheet = page.context.new_page()
    sheet.goto(URL)
    sheet.evaluate("""html => {
      document.body.className = 'printing';
      document.body.innerHTML = html;
    }""", page.evaluate("window.printMarkup"))
    sheet.evaluate("document.fonts.ready")
    pdf = sheet.pdf(path=OUT / (name + ".pdf"), prefer_css_page_size=True, print_background=True)
    with fitz.open(stream=pdf, filetype="pdf") as doc:
        assert len(doc) == 1, (name, len(doc))
        size = doc[0].rect
        assert abs(size.width - 842) < 2 and abs(size.height - 595) < 2, (name, size)
        blocks = doc[0].get_text("blocks")
        assert blocks and all(size.contains(fitz.Rect(b[:4])) for b in blocks), name
    sheet.close()


def check_large_class(page):
    page.evaluate("""() => {
      const key = 'woori-helper-v1';
      const s = JSON.parse(localStorage.getItem(key));
      s.students = Array.from({length:36}, (_, i) => ({id:i+1, name:(i+1)+'번 학생'}));
      s.nextId = 37;
      const desks = Array.from({length:48}, (_, i) => i % 8 % 3 !== 2);
      let next = 0;
      const layout = desks.map(on => on ? ++next : null);
      Object.assign(s.seats, {rows:6, cols:8, teacherView:true, desks, layout});
      localStorage.setItem(key, JSON.stringify(s));
    }""")
    page.reload()
    assert page.locator("#seatRoom .pawn-name").count() == 36
    printout(page, "seatPrint", "seats-36")


def check_memo(page):
    message = "오늘 준비물\n색연필과 가위, 풀\n개인 물통"
    page.fill("#memoText", message)
    page.keyboard.press("Control+Shift+=")
    assert page.inner_text("#memoSize") == "52px"
    page.keyboard.press("Control+-")
    assert page.inner_text("#memoSize") == "48px"
    page.click("#memoPlus")
    page.reload()
    page.click('[data-tab="memo"]')
    assert page.input_value("#memoText") == message
    assert page.inner_text("#memoSize") == "52px"


def check_pick(page):
    assert page.locator(".pick-card:not(.out)").count() == 23
    page.click("#pickGo")
    page.wait_for_selector(".pick-card.won")
    assert page.locator(".pick-card.won").count() == 1
    for gender, parity in (("male", 1), ("female", 0)):
        page.click(f'#pickGender [data-gender="{gender}"]')
        assert page.locator(".pick-card").count() == 23
        assert page.locator(".pick-card:not(.out)").count() == 11
        page.click("#pickGo")
        page.wait_for_selector(".pick-card.won")
        winner = int(page.get_attribute(".pick-card.won", "data-id"))
        assert winner <= 22 and winner % 2 == parity
        assert page.inner_text("#pickResult") == f"{winner}번 학생"


def check_submit(page):
    page.fill("#subNew", "체험학습 동의서")
    page.press("#subNew", "Enter")
    page.fill("#subNumbers", "1, 3, 5 8 9 10")
    page.press("#subNumbers", "Enter")
    page.click('#subGrid [data-id="2"]')
    assert page.locator(".sub-card.done").count() == 7
    page.check("#subMissingOnly")
    assert page.locator(".sub-card").count() == 16
    page.click("#subAll")
    assert page.locator(".sub-card").count() == 0
    page.click("#subUndo")
    page.uncheck("#subMissingOnly")
    assert page.locator(".sub-card.done").count() == 7


def check_overlay(page):
    # Simulate Electron's screen capture with an empty canvas.
    page.goto(URL.replace("index.html", "overlay.html"))
    page.evaluate("""() => window.startOverlay({
        mode: 'zoom', image: document.createElement('canvas').toDataURL()
    })""")
    page.wait_for_selector('#zoomHud')
    assert page.inner_text('#zoomLevel') == "1.5배"
    page.keyboard.press('d')
    assert page.is_visible('#toolsToggle') and not page.is_visible('#toolbar')
    page.keyboard.press('t')
    assert page.is_visible('#toolbar')
    page.mouse.click(40, 40)
    assert not page.is_visible('#toolbar')


def audit(browser, width, height, scale):
    context = browser.new_context(
        viewport={"width": width, "height": height}, device_scale_factor=scale,
        locale="ko-KR", timezone_id="Asia/Seoul", offline=True, reduced_motion="reduce"
    )
    context.route("http://localhost:4133/**",
                  lambda r: r.fulfill(path=ROOT / urlsplit(r.request.url).path.lstrip("/")))
    # Exercise installed-only panels without accessing the host's files or shortcuts.
    context.add_init_script("""
    navigator.mediaDevices.getUserMedia = async () => {
      const mic = new AudioContext().createMediaStreamDestination();
      window.micTrack = mic.stream.getAudioTracks()[0];
      return mic.stream;
    };
    window.helper = {
      isApp:true, onTimerSync(){}, onMiniClosed(){},
      onOverlayInit: cb => window.startOverlay = cb, onOverlayMode(){}, onOverlayHidden(){},
      appVersion:async()=>'VERSION', dataInfo:async()=>({dir:'D:/학급자료',backups:[],isDefault:false}),
      shortcutStatus:async()=>({on:true,keys:{zoom:'Ctrl+1',draw:'Ctrl+2'},zoom:true,draw:true})
    }""".replace("VERSION", VERSION))
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    populate(page)
    folder = OUT / f"{width*scale}x{height*scale}"
    folder.mkdir(exist_ok=True)
    check_paper = width == 1920 and scale == 1
    assert page.locator("#settingsBtn").evaluate("e => e.getBoundingClientRect().bottom <= innerHeight"), width

    def capture(name):
        page.evaluate("document.fonts.ready")
        # Let the compositor paint the new fullscreen layer before capturing it.
        page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
        page.screenshot(path=folder / (name + ".png"), style="#toast {visibility:hidden !important}")
        active = page.locator(".tab.active")
        assert active.evaluate("e => e.scrollWidth <= e.clientWidth + 1"), (width, name)
        overflow = page.evaluate("""() => {
          const full = document.fullscreenElement;
          if (!full) return [];
          const rect = full.getBoundingClientRect();
          if (Math.abs(rect.width-innerWidth)>1 || Math.abs(rect.height-innerHeight)>1) return ['viewport'];
          const panels = full.querySelectorAll('.meter-display, .heat-content, .memo-tools, #subGrid');
          return [full, ...panels].filter(e =>
            e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1
          ).map(e => [e.id || e.className, e.clientHeight, e.scrollHeight]);
        }""")
        assert not overflow, (width, name, overflow)

    def full(button, name):
        page.click(button)
        page.wait_for_selector(":fullscreen")
        capture(name)
        page.evaluate("document.exitFullscreen()")

    full_buttons = {"memo": '[data-full="memoSheet"]', "noise": '[data-full="sgNoise"]',
                    "warmth": '[data-full="heatStage"]', "seats": "#seatFull", "submit": "#subFull"}
    print_buttons = {"seats": "seatPrint", "clean": "cleanPrint", "submit": "subPrint"}
    tabs = page.locator(".nav-btn").evaluate_all("els => els.map(e => e.dataset.tab)")
    assert set(tabs) == {"memo", "noise", "warmth", "seats", "pick", "timer", "clean", "submit", "roster", "board"}
    for tab in tabs:
        page.click(f'[data-tab="{tab}"]')
        if tab == "memo":
            check_memo(page)
        elif tab == "noise":
            assert page.input_value("#nzThreshold") == "65" and not page.is_checked("#nzBell")
            page.click("#nzStart")
            page.wait_for_selector("#sgNoise.running")
        elif tab == "warmth":
            assert page.inner_text("#heatNumber") == "75"
            assert page.inner_text("#heatPromise") == "놀이 시간"
            page.click('[data-heat="5"]')
            assert page.inner_text("#heatNumber") == "80"
        elif tab == "seats":
            assert page.locator("#seatRoom .pawn-name").count() == 23
            assert not page.locator(".duty-tag").count()
            before = page.locator(".pawn-name").first.bounding_box()
            page.press("#seatCamera", "End")
            assert page.locator(".pawn-name").first.bounding_box() != before
            page.fill("#seatCamera", "-5")
        elif tab == "clean":
            page.click("#cleanMake")
            assert page.locator(".clean-table thead th").count() == 6
        elif tab == "submit":
            check_submit(page)
        elif tab == "roster":
            for student in range(1, 5):
                for _ in range(student):
                    page.click(f'#rosterGrid [data-id="{student}"] .r-absent')
        capture(tab)
        if tab == "memo":
            page.click('[data-paper="chalk"]')
        elif tab == "timer":
            page.click('#timerStyle [data-st="bar"]')
            capture("timer-bar")
        elif tab == "pick":
            check_pick(page)
            capture("pick-winner")
        if tab in full_buttons:
            full(full_buttons[tab], tab + "-full")
        if tab == "noise":
            page.click('[data-tab="warmth"]')
            assert page.evaluate("window.micTrack.readyState") == "ended"
        if check_paper and tab in print_buttons:
            printout(page, print_buttons[tab], tab)
    assert page.evaluate("""() => Array.from(document.fonts).some(
      f => f.family.includes('Noto Sans KR') && f.status === 'loaded')""")
    page.click("#settingsBtn")
    capture("settings")
    if check_paper:
        check_large_class(page)
    check_overlay(page)
    assert not errors, errors
    context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for viewport in [(1280, 720, 1), (1920, 1080, 1), (1920, 1080, 2)]:
        print("Checking", viewport, flush=True)
        audit(browser, *viewport)
    browser.close()
