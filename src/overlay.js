// 판서·확대 화면
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const bg = $('#bg'), ink = $('#ink'), live = $('#live');
  const bgx = bg.getContext('2d'), inkx = ink.getContext('2d'), livex = live.getContext('2d');
  const hasApp = !!window.helper;
  const drawControls = $('#drawControls'), toolbar = $('#toolbar'), toolsToggle = $('#toolsToggle');

  const COLORS = ['#e53935', '#1e63d6', '#222222', '#2e9e44', '#ffd400', '#ffffff'];
  const WIDTHS = [3, 6, 12];
  const BOARD = '#24453a';
  const INITIAL_ZOOM = 1.5;

  let W = window.innerWidth, H = window.innerHeight, DPR = window.devicePixelRatio || 1;
  let shot = null;            // 찍은 화면 그림
  let crop = null;            // 판서 배경으로 쓸 화면 부분 {sx, sy, sw, sh}
  let mode = 'zoom';
  let bgMode = 'live';
  let session = 0;

  const pen = { tool: 'pen', color: COLORS[0], w: 1 };
  const actions = [];         // 되돌리기를 위한 기록
  let current = null;

  // ---------- 크기 ----------
  function resize() {
    W = window.innerWidth; H = window.innerHeight; DPR = window.devicePixelRatio || 1;
    [bg, ink, live].forEach(c => {
      c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
    });
    [bgx, inkx, livex].forEach(x => x.setTransform(DPR, 0, 0, DPR, 0, 0));
    if (mode === 'zoom') drawZoom(); else { drawBg(); redrawInk(); }
  }
  window.addEventListener('resize', resize);

  function msg(text) {
    const m = $('#msg');
    m.textContent = text; m.classList.add('show');
    clearTimeout(msg.t); msg.t = setTimeout(() => m.classList.remove('show'), 2200);
  }

  // =====================================================
  // 확대
  // =====================================================
  const Z = { level: INITIAL_ZOOM, target: INITIAL_ZOOM, mx: W / 2, my: H / 2, raf: 0 };

  function zoomCrop(level, mx, my) {
    // 마우스가 가리키는 곳이 그대로 머무르도록 잘라내기
    const sw = W / level, sh = H / level;
    const sx = Math.max(0, Math.min(W - sw, mx - mx / level));
    const sy = Math.max(0, Math.min(H - sh, my - my / level));
    return { sx, sy, sw, sh };
  }
  function drawShotPart(ctx, c) {
    if (!shot) return;
    const k = shot.width / W;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(shot, c.sx * k, c.sy * k, c.sw * k, c.sh * k, 0, 0, W, H);
  }
  function drawZoom() {
    bgx.fillStyle = '#000'; bgx.fillRect(0, 0, W, H);
    drawShotPart(bgx, zoomCrop(Z.level, Z.mx, Z.my));
    $('#zoomLevel').textContent = Z.level.toFixed(1) + '배';
  }
  function animateZoom() {
    cancelAnimationFrame(Z.raf);
    const step = () => {
      Z.level += (Z.target - Z.level) * 0.25;
      if (Math.abs(Z.target - Z.level) < 0.01) Z.level = Z.target;
      drawZoom();
      if (Z.level !== Z.target) Z.raf = requestAnimationFrame(step);
    };
    Z.raf = requestAnimationFrame(step);
  }
  bg.addEventListener('pointermove', e => {
    if (mode !== 'zoom') return;
    Z.mx = e.clientX; Z.my = e.clientY;
    drawZoom();
    // 화면 아래쪽으로 가면 안내 흐리게
    $('#zoomHud').classList.toggle('dim', e.clientY > H - 120);
  });
  window.addEventListener('wheel', e => {
    if (mode !== 'zoom') return;
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    Z.target = Math.max(INITIAL_ZOOM, Math.min(8, Z.target + dir * 0.5));
    animateZoom();
  }, { passive: false });
  bg.addEventListener('contextmenu', e => { e.preventDefault(); if (mode === 'zoom') close(); });

  // =====================================================
  // 판서
  // =====================================================
  function clearBg() {
    bgx.save(); bgx.setTransform(1, 0, 0, 1, 0, 0); bgx.clearRect(0, 0, bg.width, bg.height); bgx.restore();
  }
  function drawBg() {
    if (bgMode === 'live') {
      // 거의 투명하게 칠해 두어야 Windows에서 클릭이 아래 창으로 새지 않는다
      clearBg();
      bgx.fillStyle = 'rgba(255,255,255,0.012)'; bgx.fillRect(0, 0, W, H);
      return;
    }
    if (bgMode === 'white') { bgx.fillStyle = '#ffffff'; bgx.fillRect(0, 0, W, H); return; }
    if (bgMode === 'board') {
      bgx.fillStyle = BOARD; bgx.fillRect(0, 0, W, H);
      // 칠판 느낌의 가는 테두리
      bgx.strokeStyle = 'rgba(255,255,255,.06)'; bgx.lineWidth = 14;
      bgx.strokeRect(7, 7, W - 14, H - 14);
      return;
    }
    bgx.fillStyle = '#000'; bgx.fillRect(0, 0, W, H);
    if (shot) drawShotPart(bgx, crop || { sx: 0, sy: 0, sw: W, sh: H });
    else { bgx.fillStyle = '#fff'; bgx.fillRect(0, 0, W, H); }
  }

  function widthOf(a) {
    const base = WIDTHS[a.w];
    if (a.tool === 'hl') return base * 3.5;
    if (a.tool === 'eraser') return base * 5;
    return base;
  }
  function styleFor(ctx, a) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = widthOf(a);
    ctx.strokeStyle = a.color;
    ctx.fillStyle = a.color;
    ctx.globalAlpha = a.tool === 'hl' ? 0.38 : 1;
    ctx.globalCompositeOperation = a.tool === 'eraser' ? 'destination-out' : 'source-over';
    if (a.tool === 'eraser') ctx.strokeStyle = '#000';
  }
  function pathPoints(ctx, pts) {
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.arc(pts[0][0], pts[0][1], ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.save(); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); ctx.restore();
      return;
    }
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
  }
  function drawAction(ctx, a) {
    ctx.save();
    styleFor(ctx, a);
    if (a.tool === 'pen' || a.tool === 'hl' || a.tool === 'eraser') {
      pathPoints(ctx, a.pts);
    } else {
      const [x1, y1] = a.p1, [x2, y2] = a.p2;
      ctx.beginPath();
      if (a.tool === 'line') { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
      if (a.tool === 'rect') { ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)); }
      if (a.tool === 'ellipse') {
        ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (a.tool === 'arrow') {
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const head = Math.max(16, ctx.lineWidth * 3.2);
        const len = Math.hypot(x2 - x1, y2 - y1);
        const bx = x2 - Math.cos(ang) * Math.min(head * 0.8, len), by = y2 - Math.sin(ang) * Math.min(head * 0.8, len);
        ctx.moveTo(x1, y1); ctx.lineTo(bx, by); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
        ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }
  function redrawInk() {
    inkx.save(); inkx.setTransform(1, 0, 0, 1, 0, 0); inkx.clearRect(0, 0, ink.width, ink.height); inkx.restore();
    // 마지막 '모두 지우기' 뒤의 기록만 그리기
    let start = 0;
    actions.forEach((a, i) => { if (a.tool === 'clear') start = i + 1; });
    for (let i = start; i < actions.length; i++) drawAction(inkx, actions[i]);
  }
  function clearLive() {
    livex.save(); livex.setTransform(1, 0, 0, 1, 0, 0); livex.clearRect(0, 0, live.width, live.height); livex.restore();
  }

  live.addEventListener('pointerdown', e => {
    if (mode !== 'draw' || current || e.button === 2) return;
    setToolsOpen(false);
    live.setPointerCapture(e.pointerId);
    // 펜 뒤쪽 지우개 버튼
    const tool = (e.pointerType === 'pen' && (e.buttons & 32)) ? 'eraser' : pen.tool;
    const p = [e.clientX, e.clientY];
    current = { tool, color: pen.color, w: pen.w, pts: [p], p1: p, p2: p, id: e.pointerId };
    penShape(current, e);
    if (tool === 'eraser') drawAction(inkx, current);
    else drawAction(livex, current);
  });
  live.addEventListener('pointermove', e => {
    if (!current || e.pointerId !== current.id) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    penShape(current, e);
    const isFree = current.tool === 'pen' || current.tool === 'hl' || current.tool === 'eraser';
    if (isFree) {
      for (const ev of evs) {
        const last = current.pts[current.pts.length - 1];
        if (Math.hypot(ev.clientX - last[0], ev.clientY - last[1]) >= 1.2) current.pts.push([ev.clientX, ev.clientY]);
      }
    } else {
      let x = e.clientX, y = e.clientY;
      // Shift: 직선은 수평·수직·45도, 도형은 정사각형·정원
      if (e.shiftKey && !current.fromPen) {
        const [x1, y1] = current.p1;
        if (current.tool === 'line' || current.tool === 'arrow') {
          const ang = Math.round(Math.atan2(y - y1, x - x1) / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(x - x1, y - y1);
          x = x1 + Math.cos(ang) * len; y = y1 + Math.sin(ang) * len;
        } else {
          const d = Math.max(Math.abs(x - x1), Math.abs(y - y1));
          x = x1 + Math.sign(x - x1 || 1) * d; y = y1 + Math.sign(y - y1 || 1) * d;
        }
      }
      current.p2 = [x, y];
    }
    if (current.tool === 'eraser') {
      // 지우개는 바로 지우기: 마지막 몇 점만 다시 그림
      const pts = current.pts.slice(-3);
      drawAction(inkx, { ...current, pts });
    } else {
      clearLive();
      drawAction(livex, current);
    }
  });
  // 펜·형광펜으로 쓰다가 Ctrl을 누르면 네모, Shift를 누르면 화살표
  function penShape(a, e) {
    if (a.tool !== 'pen' && a.tool !== 'hl' && !a.fromPen) return;
    const want = e.ctrlKey ? 'rect' : e.shiftKey ? 'arrow' : null;
    if (!want || a.tool === want) return;
    if (!a.fromPen) { a.fromPen = a.tool; a.p1 = a.pts[0]; }
    a.tool = want;
    a.p2 = [e.clientX, e.clientY];
  }
  function finish(e) {
    if (!current || (e && e.pointerId !== current.id)) return;
    const a = current;
    current = null;
    clearLive();
    delete a.id; delete a.fromPen;
    if (a.tool === 'pen' || a.tool === 'hl' || a.tool === 'eraser') delete a.p1, delete a.p2;
    else delete a.pts;
    actions.push(a);
    redrawInk();
  }
  live.addEventListener('pointerup', finish);
  live.addEventListener('pointercancel', finish);
  live.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (e.button === 2 && !current) setToolsOpen(toolbar.hidden);
  });

  function undo() {
    if (!actions.length) { msg('되돌릴 것이 없어요.'); return; }
    actions.pop();
    redrawInk();
  }
  function clearAll() {
    const hasInk = actions.length && actions[actions.length - 1].tool !== 'clear';
    if (!hasInk) return;
    actions.push({ tool: 'clear' });
    redrawInk();
    msg('모두 지웠어요. 되돌리기로 다시 살릴 수 있어요.');
  }

  // ---------- 도구 막대 ----------
  function setToolsOpen(open) {
    toolbar.hidden = !open;
    toolsToggle.setAttribute('aria-expanded', String(open));
  }
  toolsToggle.addEventListener('click', () => setToolsOpen(toolbar.hidden));

  $('#colors').innerHTML = COLORS.map((c, i) => `<button data-c="${c}" class="${i === 0 ? 'on' : ''}" title="색"><span style="background:${c}"></span></button>`).join('');
  function setTool(t) {
    pen.tool = t;
    document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    document.body.classList.toggle('tool-eraser', t === 'eraser');
  }
  function setColor(c) {
    pen.color = c;
    document.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === c));
    if (pen.tool === 'eraser') setTool('pen');
  }
  function setWidth(w) {
    pen.w = w;
    document.querySelectorAll('[data-w]').forEach(b => b.classList.toggle('on', +b.dataset.w === w));
  }
  async function freezeScreen() {
    if (!hasApp || !window.helper.captureScreen) return false;
    // 창이 닫혔다가 다시 열리면 이전 판서에서 요청한 화면을 버린다.
    const requested = session;
    const img = new Image();
    try {
      const url = await window.helper.captureScreen();
      if (!url || requested !== session) return false;
      img.src = url;
      await img.decode();
    } catch { return false; }
    if (requested !== session) return false;
    shot = img;
    crop = null;
    return true;
  }
  async function setBg(m) {
    if (m === 'screen' && bgMode !== 'screen') {
      const requested = session;
      if (!await freezeScreen()) {
        if (requested === session) msg('화면을 멈추지 못했어요.');
        return;
      }
    }
    bgMode = m;
    document.querySelectorAll('[data-bg]').forEach(b => b.classList.toggle('on', b.dataset.bg === m));
    // 어두운 칠판에서 검정 펜이면 흰색으로, 흰 화면에서 흰 펜이면 검정으로
    if (m === 'board' && pen.color === '#222222') setColor('#ffffff');
    if (m === 'white' && pen.color === '#ffffff') setColor('#222222');
    drawBg();
  }
  toolbar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) setTool(b.dataset.tool);
    else if (b.dataset.c) setColor(b.dataset.c);
    else if (b.dataset.w) setWidth(+b.dataset.w);
    else if (b.dataset.bg) setBg(b.dataset.bg);
  });
  $('#undo').addEventListener('click', undo);
  $('#clear').addEventListener('click', clearAll);
  $('#close').addEventListener('click', close);
  $('#toZoom').addEventListener('click', () => switchMode('zoom'));
  $('#moveBar').addEventListener('click', () => drawControls.classList.toggle('top'));
  $('#save').addEventListener('click', async () => {
    const requested = session;
    if (bgMode === 'live' && hasApp) {
      // captureScreen은 도구와 필기가 포함되지 않도록 판서 창 전체를 숨기고 찍는다.
      if (!await freezeScreen()) {
        if (requested === session) msg('화면을 찍지 못했어요. 다시 저장해 주세요.');
        return;
      }
      bgMode = 'screen';
      document.querySelectorAll('[data-bg]').forEach(b => b.classList.toggle('on', b.dataset.bg === 'screen'));
      drawBg();
    }
    const out = document.createElement('canvas');
    out.width = bg.width; out.height = bg.height;
    const o = out.getContext('2d');
    o.drawImage(bg, 0, 0); o.drawImage(ink, 0, 0);
    const url = out.toDataURL('image/png');
    if (hasApp) {
      const r = await window.helper.saveDrawing(url);
      if (requested === session && r && r.ok) msg('그림으로 저장했어요.');
    } else {
      const a = document.createElement('a'); a.href = url; a.download = '판서.png'; a.click();
    }
  });

  // ---------- 모드 ----------
  async function switchMode(m) {
    if (m === 'zoom' && (bgMode !== 'screen' || !shot) && mode !== 'zoom') {
      const requested = session;
      if (!await freezeScreen()) {
        if (requested === session) msg('화면을 찍지 못해서 확대를 쓸 수 없어요.');
        return;
      }
    }
    setMode(m);
  }
  function setMode(m) {
    cancelAnimationFrame(Z.raf);
    setToolsOpen(false);
    if (m === 'zoom' && !shot) m = 'draw';
    if (m === 'draw' && mode === 'zoom') {
      // 확대한 그대로 멈추고 판서
      crop = Z.level > 1.01 ? zoomCrop(Z.level, Z.mx, Z.my) : null;
      bgMode = 'screen';
      document.querySelectorAll('[data-bg]').forEach(b => b.classList.toggle('on', b.dataset.bg === 'screen'));
    }
    if (m === 'zoom') {
      crop = null;
      Z.level = Z.target = INITIAL_ZOOM;
      $('#zoomHud').classList.remove('dim');
    }
    mode = m;
    document.body.classList.toggle('mode-zoom', m === 'zoom');
    document.body.classList.toggle('mode-draw', m === 'draw');
    if (m === 'zoom') {
      actions.length = 0; redrawInk();
      drawZoom();
    } else {
      drawBg(); redrawInk();
    }
  }

  function close() {
    if (hasApp) window.helper.closeOverlay(); else window.close();
  }

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') { close(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (mode === 'draw') undo(); return; }
    if (e.key.toLowerCase() === 'd' && mode === 'zoom') { setMode('draw'); return; }
    if (mode === 'draw' && e.code === 'KeyT' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) {
      setToolsOpen(toolbar.hidden);
      toolsToggle.focus();
      return;
    }
    if (mode === 'draw' && !e.ctrlKey) {
      const tools = ['pen', 'hl', 'line', 'arrow', 'rect', 'ellipse', 'eraser'];
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 7) setTool(tools[n - 1]);
    }
  });

  // ---------- 시작 ----------
  function resetAll() {
    session++;
    cancelAnimationFrame(Z.raf);
    clearTimeout(msg.t);
    $('#msg').classList.remove('show');
    mode = null;
    document.body.classList.remove('mode-zoom', 'mode-draw');
    actions.length = 0; current = null;
    shot = null; crop = null;
    setTool('pen');
    setColor(COLORS[0]);
    setWidth(1);
    bgMode = 'live';
    document.querySelectorAll('[data-bg]').forEach(b => b.classList.toggle('on', b.dataset.bg === 'live'));
    setToolsOpen(false);
    drawControls.classList.remove('top');
    clearLive();
  }
  function start(data) {
    resetAll();
    resize();
    Z.mx = data.cursor ? data.cursor.x : W / 2;
    Z.my = data.cursor ? data.cursor.y : H / 2;
    const go = () => {
      if (data.mode === 'zoom' && !shot) msg('화면을 찍지 못해서 판서로 시작해요.');
      setMode(data.mode);
    };
    if (data.image) {
      const startingSession = session;
      const img = new Image();
      img.onload = () => { if (session === startingSession) { shot = img; go(); } };
      img.onerror = () => { if (session === startingSession) go(); };
      img.src = data.image;
    } else go();
  }

  if (hasApp) {
    window.helper.onOverlayInit(start);
    window.helper.onOverlayMode(switchMode);
    window.helper.onOverlayHidden(() => { resetAll(); redrawInk(); clearBg(); });
  } else {
    // 브라우저에서 미리 보기용: ?img=주소&mode=draw
    const q = new URLSearchParams(location.search);
    start({ mode: q.get('mode') || 'draw', image: q.get('img') || null, cursor: null });
  }
})();
