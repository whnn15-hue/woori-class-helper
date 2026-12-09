"""Capture renderer views and check classroom printouts with synthetic class data."""
import os
from pathlib import Path

import fitz
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "src"
OUT = Path(os.environ.get("DISPLAY_CHECK_OUTPUT", "display-check"))
OUT.mkdir(parents=True, exist_ok=True)
URL = "http://localhost:4133/index.html"


def audit(browser, scale):
    context = browser.new_context(viewport={"width": 1920, "height": 1080},
                                  device_scale_factor=scale, locale="ko-KR", offline=True,
                                  reduced_motion="reduce")
    context.route("http://localhost:4133/*", lambda r: r.fulfill(path=ROOT / r.request.url.split("/")[-1]))
    # Exercise installed-only panels without touching the host's files or shortcuts.
    context.add_init_script("""window.helper = {
      isApp:true, onTimerSync(){}, onMiniClosed(){},
      appVersion:async()=>'2.0.0', dataInfo:async()=>({dir:'D:/학급자료',backups:[],isDefault:false}),
      shortcutStatus:async()=>({on:true,keys:{zoom:'Ctrl+1',draw:'Ctrl+2'},zoom:true,draw:true})
    }""")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(URL)
    page.evaluate(r"""() => {
      const key='woori-helper-v1', s=JSON.parse(localStorage.getItem(key));
      const today=new Date().toLocaleDateString('sv-SE');
      s.today.morningTodo='알림장 확인\n아침 독서';
      s.today.days[today]={items:'색연필',notices:'학습지 제출',quote:'오늘도 함께 배워요'};
      s.today.timetable=Array.from({length:5},()=>['국어','수학','미술','체육','음악','사회']);
      s.praise.goal.progress=45;
      s.seats.layout.forEach((id,i)=>{if(id!=null)s.seats.duty[i]='교실 정리'});
      localStorage.setItem(key,JSON.stringify(s));
    }""")
    page.reload()
    page.evaluate("() => { window.print = () => { window.printMarkup = document.querySelector('#printArea').outerHTML }; }")
    folder = OUT / f"{1920*scale}x{1080*scale}"
    folder.mkdir(exist_ok=True)

    def capture(name):
        page.screenshot(path=folder / (name + ".png"))
        elem = page.locator(".tab.active")
        assert elem.evaluate("e=>e.scrollWidth <= e.clientWidth+1"), name
        if page.evaluate("!!document.fullscreenElement"):
            assert page.evaluate("""() => {
              const e=document.fullscreenElement, r=e.getBoundingClientRect();
              return Math.abs(r.width-innerWidth)<1 && Math.abs(r.height-innerHeight)<1 && e.scrollWidth<=e.clientWidth+1
            }"""), name

    def full(button, name):
        page.click("#" + button)
        page.wait_for_selector(":fullscreen")
        if button == "prFull":
            page.wait_for_selector("#prStage.coop-big")
            if name == "goal":
                page.wait_for_selector("#prStage.goal-only")
        capture(name)
        page.evaluate("document.exitFullscreen()")

    def printout(button, name):
        if scale != 1:
            return
        page.evaluate("window.printMarkup = ''")
        page.click("#" + button)
        page.wait_for_selector("body.printing", state="hidden")
        markup = page.evaluate("window.printMarkup")
        if not markup:
            page.wait_for_timeout(100)
            markup = page.evaluate("window.printMarkup")
        assert markup, name
        sheet = context.new_page()
        sheet.goto(URL)
        sheet.evaluate("""html => { document.body.className='printing';document.body.innerHTML=html; }""", markup)
        pdf = sheet.pdf(path=OUT / (name+".pdf"), prefer_css_page_size=True, print_background=True)
        with fitz.open(stream=pdf, filetype="pdf") as doc:
            assert len(doc)==1 and abs(doc[0].rect.width-842)<2, (name,len(doc))
        sheet.close()

    for tab in page.locator(".nav-btn").evaluate_all("els=>els.map(e=>e.dataset.tab)"):
        page.click(f'[data-tab="{tab}"]')
        if tab == "roles":
            page.click("#roleMake")
            page.click("#roleApply")
        if tab == "submit":
            page.fill("#subNew","학습지")
            page.click("#subAdd")
        if tab == "clean":
            page.click("#cleanMake")
        capture(tab)
        if tab == "today":
            printout("todayWeekPrint","weekly")
            for scene in ("morning","normal","home"):
                page.click(f'#todayScene [data-sc="{scene}"]')
                full("todayFull", "board-"+scene)
        if tab == "praise":
            full("prFull","goal")
            page.click("#prSetupBtn")
            capture("praise-settings")
            page.click("#prGroupRandom")
            page.click("#prSetupDone")
            full("prFull","group-goal")
        for key,button in {"signal":"sgFull","seats":"seatFull","roles":"roleFull","submit":"subFull"}.items():
            if tab==key:
                full(button,key+"-full")
        if tab in ("seats","roles","clean","submit"):
            printout({"seats":"seatPrint","roles":"rolePrint","clean":"cleanPrint","submit":"subPrint"}[tab],tab)
    page.click("#settingsBtn")
    capture("settings")
    assert not errors, errors
    context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for factor in (1,2):
        audit(browser,factor)
    browser.close()
