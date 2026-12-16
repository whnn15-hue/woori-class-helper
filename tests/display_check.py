"""Exercise the offline renderer with a synthetic class and inspect its printouts."""
import json
import os
from pathlib import Path

import fitz
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "src"
VERSION = json.loads((ROOT.parent / "package.json").read_text(encoding="utf-8"))["version"]
OUT = Path(os.environ.get("DISPLAY_CHECK_OUTPUT", "display-check"))
OUT.mkdir(parents=True, exist_ok=True)
URL = "http://localhost:4133/index.html"


def populate(page):
    # Use a school day even when the build runs on a weekend.
    page.clock.set_fixed_time("2026-12-09T10:15:00+09:00")
    page.goto(URL)
    page.evaluate(r"""() => {
      const key = 'woori-helper-v1';
      const s = JSON.parse(localStorage.getItem(key));
      const today = new Date().toLocaleDateString('sv-SE');
      s.students[0].birth = today.slice(5);
      s.today.scene = 'normal';
      s.today.morningTodo = '알림장 확인\n아침 독서\n책상 정리\n우유 마시기';
      s.today.days[today] = {
        items: '색연필\n가위와 풀\n줄넘기',
        notices: '학습지 제출\n개인 물통 챙기기\n교통 안전 캠페인',
        quote: '오늘도 함께 배워요'
      };
      s.today.events = [{date: today, name: '독서 발표회'}, {date:'2026-12-11', name: '현장 체험학습'}];
      s.today.meal.days[today] = '현미밥\n된장국\n채소볶음\n시금치무침\n깍두기\n딸기';
      s.today.timetable = Array.from({length:5}, () => ['국어','수학','미술','체육','음악','사회','과학']);
      s.praise.goal.progress = 75;
      s.praise.goal.stages = [{at:50, reward:'산책'}, {at:100, reward:'놀이 시간'}];
      s.praise.groupScores = [10, 12, 16, 8, 15, 14];
      s.roles.assign = s.students.map(st => st.id);
      s.roles.check = true;
      s.seats.layout.forEach((id, i) => {
        if (id != null) s.seats.duty[i] = s.seats.dutyList[id % s.seats.dutyList.length];
      });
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
      const duty = {};
      layout.forEach((id, i) => { if (id) duty[i] = s.seats.dutyList[id % 6]; });
      Object.assign(s.seats, {rows:6, cols:8, teacherView:true, desks, layout, duty});
      localStorage.setItem(key, JSON.stringify(s));
    }""")
    page.reload()
    page.click('[data-tab="seats"]')
    assert page.locator(".duty-tag").count() == 36
    printout(page, "seatPrint", "seats-36")
    page.click('[data-tab="clean"]')
    page.click('#cleanMode [data-cm="seat"]')
    printout(page, "cleanPrint", "clean-seat-36")


def audit(browser, width, height, scale):
    context = browser.new_context(
        viewport={"width": width, "height": height}, device_scale_factor=scale,
        locale="ko-KR", timezone_id="Asia/Seoul", offline=True, reduced_motion="reduce"
    )
    context.route("http://localhost:4133/*", lambda r: r.fulfill(path=ROOT / r.request.url.split("/")[-1]))
    # Exercise installed-only panels without accessing the host's files or shortcuts.
    context.add_init_script("""window.helper = {
      isApp:true, onTimerSync(){}, onMiniClosed(){},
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
          const panels = full.querySelectorAll('.tb-main, .tb-scene, .tb-extra, .pr-grid, .sg-noise');
          return [full, ...panels].filter(e =>
            e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1
          ).map(e => [e.id || e.className, e.clientHeight, e.scrollHeight]);
        }""")
        assert not overflow, (width, name, overflow)

    def full(button, name):
        page.click("#" + button)
        page.wait_for_selector(":fullscreen")
        if button == "prFull":
            page.wait_for_selector("#prStage.goal-only" if name == "goal" else "#prStage.coop-big .pr-card")
        capture(name)
        page.evaluate("document.exitFullscreen()")

    full_buttons = {"signal": "sgFull", "seats": "seatFull", "roles": "roleFull", "submit": "subFull"}
    print_buttons = {"seats": "seatPrint", "roles": "rolePrint", "clean": "cleanPrint", "submit": "subPrint"}
    tabs = page.locator(".nav-btn").evaluate_all("els => els.map(e => e.dataset.tab)")
    for tab in tabs:
        page.click(f'[data-tab="{tab}"]')
        if tab == "roles":
            page.click("#roleMake")
            page.click("#roleApply")
            for i in range(0, 23, 5):
                page.click(f'#roleGrid [data-k="{i}"]')
        if tab == "submit":
            page.fill("#subNew", "체험학습 동의서")
            page.click("#subAdd")
            for i in range(1, 24, 4):
                page.click(f'#subGrid [data-id="{i}"]')
        if tab == "clean":
            page.click("#cleanMake")
        if tab == "signal":
            page.click('[data-act="4"]')
            page.click('[data-lamp="green"]')
            page.click('#sgTimer [data-min="5"]')
        if tab == "roster":
            for student in range(1, 5):
                for _ in range(student):
                    page.click(f'#rosterGrid [data-id="{student}"] .r-absent')
        capture(tab)
        if tab == "today":
            if check_paper:
                printout(page, "todayWeekPrint", "weekly")
            for scene in ("morning", "normal", "home"):
                page.click(f'#todayScene [data-sc="{scene}"]')
                full("todayFull", "board-" + scene)
        if tab == "praise":
            full("prFull", "goal")
            page.click("#prSetupBtn")
            capture("praise-settings")
            page.click("#prGroupRandom")
            page.click("#prSetupDone")
            full("prFull", "group-goal")
        if tab == "seats":
            assert page.evaluate("""() => {
              const boxes = s => Array.from(document.querySelectorAll(s), e => e.getBoundingClientRect());
              const tags = boxes('.duty-tag');
              const pupils = boxes('.pawn-name, .pawn-face');
              return tags.length === 23 && tags.every(a => pupils.every(b =>
                a.top >= b.bottom || b.top >= a.bottom || a.left >= b.right || b.left >= a.right));
            }"""), (width, "overlapping desk duties")
        if tab == "timer":
            page.click('#timerStyle [data-st="bar"]')
            capture("timer-bar")
        if tab == "pick":
            page.click('#pickView [data-v="wheel"]')
            capture("wheel")
        if tab in full_buttons:
            full(full_buttons[tab], tab + "-full")
        if check_paper and tab in print_buttons:
            printout(page, print_buttons[tab], tab)
            if tab == "clean":
                page.click('#cleanMode [data-cm="seat"]')
                printout(page, "cleanPrint", "clean-seat")
    page.click("#settingsBtn")
    capture("settings")
    if check_paper:
        check_large_class(page)
    assert not errors, errors
    context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for viewport in [(1280, 720, 1), (1920, 1080, 1), (1920, 1080, 2)]:
        audit(browser, *viewport)
    browser.close()
