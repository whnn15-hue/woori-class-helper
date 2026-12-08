// 우리반 도우미 - 화면 동작
(() => {
  'use strict';

  const STORE_KEY = 'woori-helper-v1';
  const DAYS = ['월', '화', '수', '목', '금'];
  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));
  const hasApp = !!(window.helper && window.helper.isApp);

  // ---------------- 저장 ----------------
  function defaultState() {
    const students = (window.DEFAULT_STUDENTS || []).map((name, i) => ({ id: i + 1, name, absent: false }));
    return {
      students,
      nextId: students.length + 1,
      seats: { rows: 4, cols: 6, layout: [], fixed: {}, prev: null, pairHistory: [], teacherView: false },
      pick: { count: 1, picked: [], excludeAbsent: true, noRepeat: false },
      timer: { total: 300, sound: true },
      clean: { areas: JSON.parse(JSON.stringify(window.DEFAULT_CLEAN_AREAS || [])), plans: {} },
      today: {
        timetable: [[], [], [], [], []],
        periods: JSON.parse(JSON.stringify(window.DEFAULT_PERIODS || [])),
        lunch: { ...(window.DEFAULT_LUNCH || { after: 4, start: '12:10', end: '13:00' }) },
        days: {}
      },
      signal: { act: 0, lamp: null, show: { act: true, light: true, noise: true }, threshold: 70, bell: true },
      praise: {
        mode: 'student', sort: 'no', scores: {}, groupCount: 6, groupScores: [], groupOf: {},
        goal: { target: 100, reward: '', progress: 0 },
        reasons: ['친절', '협동', '노력', '정리정돈', '발표'], reason: null, log: []
      }
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      const data = JSON.parse(raw);
      const base = defaultState();
      return {
        ...base,
        ...data,
        seats: { ...base.seats, ...(data.seats || {}) },
        pick: { ...base.pick, ...(data.pick || {}) },
        timer: { ...base.timer, ...(data.timer || {}) },
        clean: { ...base.clean, ...(data.clean || {}) },
        today: { ...base.today, ...(data.today || {}) },
        signal: { ...base.signal, ...(data.signal || {}) },
        praise: { ...base.praise, ...(data.praise || {}), goal: { ...base.praise.goal, ...((data.praise || {}).goal || {}) } }
      };
    } catch (e) {
      return defaultState();
    }
  }

  let state = load();
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { toast('저장하지 못했어요: ' + e.message); }
  }

  // ---------------- 공용 ----------------
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function byId(id) { return state.students.find(s => s.id === id); }
  function nameOf(id) { const s = byId(id); return s ? s.name : ''; }
  function esc(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function printHTML(html) {
    let area = $('#printArea');
    if (!area) {
      area = document.createElement('div');
      area.id = 'printArea';
      document.body.appendChild(area);
    }
    area.innerHTML = html;
    document.body.classList.add('printing');
    setTimeout(() => {
      window.print();
      document.body.classList.remove('printing');
      area.innerHTML = '';
    }, 50);
  }
  function updateBrand() {
    $('#brandSub').textContent = `학생 ${state.students.length}명`;
  }

  // ---------------- 탭 ----------------
  let currentTab = 'seats';
  $$('.nav-btn').forEach(btn => btn.addEventListener('click', () => showTab(btn.dataset.tab)));
  function showTab(tab) {
    currentTab = tab;
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + tab));
    if (tab === 'seats') renderSeats();
    if (tab === 'roster') renderRoster();
    if (tab === 'clean') renderClean();
    if (tab === 'pick') renderPickIdle();
    if (tab === 'board') refreshShortcutStatus();
    if (tab === 'today') renderToday();
    if (tab === 'signal') renderSignal();
    if (tab === 'praise') renderPraise();
  }

  // =====================================================
  // 자리 바꾸기 (3D 교실)
  // =====================================================
  const AVATARS = ['🐻', '🐰', '🦊', '🐼', '🐯', '🐨', '🐸', '🐵', '🐧', '🐤', '🦁', '🐶', '🐱', '🐹', '🐮', '🐷', '🦄', '🐙', '🦉', '🐳', '🦒', '🐢', '🦔', '🐝'];
  const avatarOf = id => AVATARS[(id * 7 + 3) % AVATARS.length];
  const TILT = 52;
  const SEAT = { editing: false, cell: 64, session: null, walking: 0, clickMode: 'fix', swapSel: null, waitPos: {} };
  const pawnEls = new Map();
  const seatFloor = $('#seatFloor');
  const seatStage = $('#seatStage');
  const SS = () => state.seats;
  const cellCount = () => SS().rows * SS().cols;
  const isDesk = i => !!(SS().desks && SS().desks[i]);
  const rcOf = i => ({ r: Math.floor(i / SS().cols), c: i % SS().cols });

  (function fillSeatSelects() {
    const rs = $('#seatRows'), cs = $('#seatCols');
    for (let i = 1; i <= 10; i++) rs.insertAdjacentHTML('beforeend', `<option value="${i}">${i}</option>`);
    for (let i = 1; i <= 12; i++) cs.insertAdjacentHTML('beforeend', `<option value="${i}">${i}</option>`);
    rs.addEventListener('change', () => resizeSeats(+rs.value, SS().cols));
    cs.addEventListener('change', () => resizeSeats(SS().rows, +cs.value));
  })();

  // 명단과 책상에 맞춰 자리표 정리
  function normalizeSeats() {
    const S = SS();
    if (!Array.isArray(S.desks) && !(S.layout || []).some(v => v != null)) { applyPreset('pair', true); return; }
    const n = cellCount();
    if (!Array.isArray(S.desks) || S.desks.length !== n) S.desks = Array.from({ length: n }, () => true);
    const ids = new Set(state.students.map(s => s.id));
    let layout = (S.layout || []).slice(0, n);
    while (layout.length < n) layout.push(null);
    const seen = new Set();
    layout = layout.map((id, i) => {
      if (id == null || !S.desks[i] || !ids.has(id) || seen.has(id)) return null;
      seen.add(id);
      return id;
    });
    for (const st of state.students) {
      if (seen.has(st.id)) continue;
      const idx = layout.findIndex((v, i) => v == null && S.desks[i]);
      if (idx === -1) break;
      layout[idx] = st.id; seen.add(st.id);
    }
    S.layout = layout;
    const fixed = {};
    Object.keys(S.fixed || {}).forEach(k => { if (+k < n && S.desks[+k] && layout[+k] != null) fixed[k] = true; });
    S.fixed = fixed;
  }

  // 학생 수에 맞춘 모양
  function applyPreset(kind, silent) {
    const S = SS();
    const n = Math.max(1, state.students.length);
    let rows, cols, desk;
    if (kind === 'pair') {
      const pairs = n > 12 ? 3 : 2;
      cols = pairs * 3 - 1; rows = Math.ceil(n / (pairs * 2));
      desk = (r, c) => c % 3 !== 2;
    } else if (kind === 'single') {
      const per = n >= 18 ? 6 : n >= 10 ? 5 : 4;
      cols = per * 2 - 1; rows = Math.ceil(n / per);
      desk = (r, c) => c % 2 === 0;
    } else if (kind === 'group4') {
      const groups = Math.ceil(n / 4);
      const across = groups > 4 ? 3 : 2;
      const islandRows = Math.ceil(groups / across);
      cols = across * 3 - 1; rows = islandRows * 3 - 1;
      desk = (r, c) => c % 3 !== 2 && r % 3 !== 2;
    } else {
      cols = n > 14 ? 9 : n > 8 ? 7 : 5;
      rows = Math.max(3, Math.ceil((n - (cols - 2)) / 2));
      desk = (r, c) => c === 0 || c === cols - 1 || r === rows - 1;
    }
    rows = Math.min(10, Math.max(1, rows)); cols = Math.min(12, Math.max(1, cols));
    S.rows = rows; S.cols = cols;
    S.desks = Array.from({ length: rows * cols }, (_, i) => desk(Math.floor(i / cols), i % cols));
    S.layout = []; S.fixed = {}; S.prev = null; S.pairHistory = [];
    normalizeSeats();
    save();
    if (!silent) { renderSeats(); toast('학생 수에 맞춰 책상을 놓았어요.'); }
  }

  function resizeSeats(rows, cols) {
    const S = SS();
    const oldCols = S.cols, old = S.layout.slice(), oldDesk = (S.desks || []).slice();
    const n = rows * cols;
    const layout = new Array(n).fill(null), desks = new Array(n).fill(true);
    for (let i = 0; i < old.length; i++) {
      const r = Math.floor(i / oldCols), c = i % oldCols;
      if (r < rows && c < cols) { layout[r * cols + c] = old[i]; desks[r * cols + c] = oldDesk[i] !== false; }
    }
    S.rows = rows; S.cols = cols; S.layout = layout; S.desks = desks; S.fixed = {};
    normalizeSeats(); save(); renderSeats();
  }

  function deskCount() { return SS().desks.filter(Boolean).length; }

  // 앞뒤옆으로 붙어 앉은 학생 쌍
  function neighborsOf(layout) {
    const S = SS(), out = [];
    const key = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
    for (let r = 0; r < S.rows; r++) for (let c = 0; c < S.cols; c++) {
      const i = r * S.cols + c, a = layout[i];
      if (a == null) continue;
      if (c + 1 < S.cols && layout[i + 1] != null) out.push(key(a, layout[i + 1]));
      if (r + 1 < S.rows && layout[i + S.cols] != null) out.push(key(a, layout[i + S.cols]));
    }
    return out;
  }

  function makeNewLayout() {
    const S = SS();
    const n = cellCount();
    const fixedIdx = Object.keys(S.fixed).map(Number).filter(i => S.layout[i] != null);
    const fixedIds = new Set(fixedIdx.map(i => S.layout[i]));
    const movers = state.students.map(s => s.id).filter(id => !fixedIds.has(id));
    const freeSeats = [];
    for (let i = 0; i < n; i++) if (S.desks[i] && !S.fixed[i]) freeSeats.push(i);
    if (movers.length > freeSeats.length) return null;
    // 남는 책상은 뒤쪽에
    const ordered = freeSeats.map(i => ({ i, r: Math.floor(i / S.cols), k: Math.random() }))
      .sort((a, b) => a.r - b.r || a.k - b.k).slice(0, movers.length).map(o => o.i);
    const recent = new Set((S.pairHistory || []).flat());
    const before = S.layout.slice();
    let best = null, bestScore = Infinity;
    for (let t = 0; t < 500; t++) {
      const perm = shuffle(movers);
      const layout = new Array(n).fill(null);
      fixedIdx.forEach(i => { layout[i] = S.layout[i]; });
      ordered.forEach((seat, k) => { layout[seat] = perm[k]; });
      let score = 0;
      for (const p of neighborsOf(layout)) if (recent.has(p)) score += 10;
      layout.forEach((id, i) => { if (id != null && before[i] === id && !S.fixed[i]) score += 1; });
      if (score < bestScore) { best = layout; bestScore = score; }
      if (score === 0) break;
    }
    return { layout: best, repeats: Math.floor(bestScore / 10) };
  }

  // ---------- 위치 계산 ----------
  // 바닥 격자: 앞쪽 3줄(줄 서는 곳 2줄 + 통로), 양옆과 뒤쪽 1줄 통로
  const FRONT = 4; // 앞쪽: 줄 서는 곳 3줄 + 통로 1줄
  const cellXY = (r, c) => ({ x: (c + 1.5) * SEAT.cell, y: (r + FRONT + 0.5) * SEAT.cell });
  function seatPoint(i) { const { r, c } = rcOf(i); const p = cellXY(r, c); return { x: p.x, y: p.y + SEAT.cell * 0.32 }; }
  function computeWaitSpots(ids) {
    const S = SS(), W = (S.cols + 2) * SEAT.cell;
    const lines = ids.length > 8 ? 3 : ids.length > 4 ? 2 : 1;
    const perLine = Math.max(1, Math.ceil(ids.length / lines));
    const spots = {};
    ids.forEach((id, k) => {
      const line = Math.floor(k / perLine), idx = k % perLine;
      const cnt = Math.min(perLine, ids.length - line * perLine);
      const gap = (W - SEAT.cell * 0.4) / Math.max(cnt, perLine);
      const off = (W - gap * cnt) / 2 + (line % 2 ? gap * 0.25 : -gap * 0.1);
      spots[id] = { x: off + gap * (idx + 0.5), y: (line * 0.95 + 0.85) * SEAT.cell };
    });
    return spots;
  }

  function sizeFloor() {
    const S = SS(), C = SEAT.cell;
    seatFloor.style.width = (S.cols + 2) * C + 'px';
    seatFloor.style.height = (S.rows + FRONT + 1) * C + 'px';
    seatFloor.style.setProperty('--cell', C + 'px');
    $('#seatRoom').style.marginTop = C * 0.95 + 'px';
  }
  function fitCell() {
    const S = SS();
    const rect = seatStage.getBoundingClientRect();
    const byW = rect.width * 0.94 / (S.cols + 2);
    const byH = rect.height * 0.98 / ((S.rows + FRONT + 1) * Math.cos(TILT * Math.PI / 180) + 1.1);
    SEAT.cell = Math.max(30, Math.min(120, Math.floor(Math.min(byW, byH))));
  }

  // ---------- 그리기 ----------
  function renderSeats() {
    if (SEAT.walking > 0) return;
    normalizeSeats();
    const S = SS();
    $('#seatRows').value = S.rows;
    $('#seatCols').value = S.cols;
    $('#seatView').textContent = S.teacherView ? '학생 시점으로 보기' : '교사 시점으로 보기';
    fitCell();
    // 원근 때문에 실제 크기를 재서 화면에 꼭 맞게 맞춰요
    for (let k = 0; k < 4; k++) {
      sizeFloor();
      const st = seatStage.getBoundingClientRect();
      if (!st.width || !st.height) break;
      const fl = seatFloor.getBoundingClientRect();
      const top = fl.top - SEAT.cell * 0.9, h = fl.bottom - top + 6, w = fl.width + 6;
      const f = Math.min(st.width / w, st.height / h);
      if (f > 0.98 && f < 1.04) break;
      SEAT.cell = Math.max(24, Math.min(130, Math.floor(SEAT.cell * (f > 1 ? Math.min(f, 1.3) : f))));
    }
    const C = SEAT.cell, W = (S.cols + 2) * C;
    seatStage.classList.toggle('teacher', !!S.teacherView);
    seatStage.classList.toggle('editing', SEAT.editing);
    seatFloor.style.transform = `rotateX(${TILT}deg)` + (S.teacherView ? ' rotateZ(180deg)' : '');
    // 바닥 위 물건
    let html = `<div class="board3d" style="width:${W * 0.6}px;left:${W * 0.2}px"><span>칠 판</span></div>`;
    html += `<div class="wait-zone" style="height:${C * 2.9}px"><span>줄 서는 곳</span></div>`;
    for (let i = 0; i < cellCount(); i++) {
      const { r, c } = rcOf(i);
      const x = (c + 1) * C, y = (r + FRONT) * C;
      if (S.desks[i]) {
        html += `<div class="desk3d${S.fixed[i] ? ' fixed' : ''}${SEAT.swapSel === i ? ' sel' : ''}" data-idx="${i}" style="left:${x + C * 0.08}px;top:${y + C * 0.04}px;width:${C * 0.84}px;height:${C * 0.5}px"><i class="df"></i>${S.fixed[i] ? '<b class="pin">📌</b>' : ''}</div>`;
      } else if (SEAT.editing) {
        html += `<div class="tile-empty" data-idx="${i}" style="left:${x + C * 0.06}px;top:${y + C * 0.06}px;width:${C * 0.88}px;height:${C * 0.88}px"></div>`;
      }
    }
    // 학생 말은 따로 유지 (애니메이션용)
    Array.from(seatFloor.children).forEach(el => { if (!el.classList.contains('pawn')) el.remove(); });
    seatFloor.insertAdjacentHTML('afterbegin', html);
    placePawns();
    const seated = S.layout.filter(v => v != null).length;
    const fixedN = Object.keys(S.fixed).length;
    const dc = deskCount();
    $('#seatInfo').textContent = `책상 ${dc}개 · 학생 ${state.students.length}명` + (fixedN ? ` · 고정 ${fixedN}자리` : '') +
      (seated < state.students.length ? ` · ⚠️ 자리 없는 학생 ${state.students.length - seated}명 (자리 배치에서 책상을 늘려 주세요)` : '');
    $('#seatEditInfo').textContent = `책상 ${dc}개 / 학생 ${state.students.length}명` + (dc < state.students.length ? ` · 책상이 ${state.students.length - dc}개 모자라요` : '') + ' · 칸을 누르면 책상을 놓거나 빼요.';
  }

  function pawnFor(id) {
    let el = pawnEls.get(id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'pawn';
      el.dataset.id = id;
      el.innerHTML = '<div class="pawn-body"><div class="pawn-face"></div><div class="pawn-name"></div></div>';
      seatFloor.appendChild(el);
      pawnEls.set(id, el);
    }
    return el;
  }
  function setPawnPos(el, p) { el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; }
  function placePawns() {
    const S = SS();
    const alive = new Set();
    const C = SEAT.cell;
    const queued = SEAT.session ? new Set(SEAT.session.queue) : new Set();
    if (SEAT.session) SEAT.waitPos = computeWaitSpots(SEAT.session.queue);
    state.students.forEach(st => {
      const idx = S.layout.indexOf(st.id);
      if (idx < 0 && !queued.has(st.id)) return;
      alive.add(st.id);
      const el = pawnFor(st.id);
      el.style.setProperty('--pw', C * 0.78 + 'px');
      el.querySelector('.pawn-face').textContent = avatarOf(st.id);
      el.querySelector('.pawn-name').textContent = st.name;
      el.classList.toggle('absent', !!st.absent);
      el.classList.toggle('fixed', idx >= 0 && !!S.fixed[idx]);
      el.classList.toggle('sel', SEAT.swapSel != null && S.layout[SEAT.swapSel] === st.id);
      el.classList.toggle('waiting', queued.has(st.id));
      el.classList.remove('walking', 'sit');
      setPawnPos(el, queued.has(st.id) ? SEAT.waitPos[st.id] : seatPoint(idx));
    });
    for (const [id, el] of pawnEls) if (!alive.has(id)) { el.remove(); pawnEls.delete(id); }
  }

  // ---------- 걷기 ----------
  function findPath(fromCell, toIdx) {
    // fromCell: {r,c} (바닥 격자, 범위 밖 통로 포함)
    const S = SS();
    const R0 = -1, R1 = S.rows, C0 = -1, C1 = S.cols;
    const target = rcOf(toIdx);
    const ok = (r, c) => {
      if (r < R0 || r > R1 || c < C0 || c > C1) return false;
      if (r === target.r && c === target.c) return true;
      if (r < 0 || r >= S.rows || c < 0 || c >= S.cols) return true;
      return !S.desks[r * S.cols + c];
    };
    const k = (r, c) => `${r},${c}`;
    const prev = new Map([[k(fromCell.r, fromCell.c), null]]);
    const q = [fromCell];
    while (q.length) {
      const cur = q.shift();
      if (cur.r === target.r && cur.c === target.c) {
        const path = [];
        let key = k(cur.r, cur.c);
        while (key) { const [r, c] = key.split(',').map(Number); path.unshift({ r, c }); key = prev.get(key); }
        return path;
      }
      for (const [dr, dc] of [[1, 0], [0, 1], [0, -1], [-1, 0]]) {
        const nr = cur.r + dr, nc = cur.c + dc, nk = k(nr, nc);
        if (prev.has(nk) || !ok(nr, nc)) continue;
        prev.set(nk, k(cur.r, cur.c));
        q.push({ r: nr, c: nc });
      }
    }
    return [fromCell, target];
  }
  function walkTo(id, fromPoint, fromCell, toIdx, opts = {}) {
    const el = pawnFor(id);
    const cells = findPath(fromCell, toIdx);
    const pts = [fromPoint];
    // 통로 칸 가운데를 지나 책상 뒤(앉는 곳)로
    cells.slice(0, -1).forEach((cl, j) => { if (j > 0 || !opts.skipFirst) pts.push(cellXY(cl.r, cl.c)); });
    const last = cells[cells.length - 1];
    const pre = cellXY(last.r, last.c);
    pts.push({ x: pre.x, y: pre.y + SEAT.cell * 0.55 });
    pts.push(seatPoint(toIdx));
    // 일직선 위의 점 줄이기
    const simple = pts.filter((p, j) => {
      if (j === 0 || j === pts.length - 1) return true;
      const a = pts[j - 1], b = pts[j + 1];
      return !((Math.abs(a.x - p.x) < 1 && Math.abs(b.x - p.x) < 1) || (Math.abs(a.y - p.y) < 1 && Math.abs(b.y - p.y) < 1));
    });
    let total = 0; const seg = [0];
    for (let j = 1; j < simple.length; j++) { total += Math.hypot(simple[j].x - simple[j - 1].x, simple[j].y - simple[j - 1].y); seg.push(total); }
    const speed = opts.fast ? 9 : 5.2; // 칸/초
    const dur = Math.max(350, (total / SEAT.cell) / speed * 1000);
    SEAT.walking++;
    el.classList.remove('waiting', 'sit');
    el.classList.add('walking');
    const anim = el.animate(simple.map((p, j) => ({ left: p.x + 'px', top: p.y + 'px', offset: total ? seg[j] / total : j / (simple.length - 1) })), { duration: dur, easing: 'linear', fill: 'forwards' });
    return new Promise(res => {
      anim.onfinish = () => {
        setPawnPos(el, seatPoint(toIdx));
        anim.cancel();
        el.classList.remove('walking');
        void el.offsetWidth;
        el.classList.add('sit');
        SEAT.walking--;
        if (!opts.quiet) { beep(660, 0.08, 0.15); beep(990, 0.12, 0.15, 0.07); }
        res();
      };
    });
  }
  function pointToCell(p) {
    const S = SS();
    return { r: Math.max(-1, Math.min(S.rows, Math.round(p.y / SEAT.cell - FRONT - 0.5))), c: Math.max(-1, Math.min(S.cols, Math.round(p.x / SEAT.cell - 1.5))) };
  }

  // ---------- 한 명씩 앉히기 ----------
  function startSession() {
    if (SEAT.session || SEAT.walking) return;
    if (SEAT.editing) setEditing(false);
    if (!state.students.length) { toast('학생 명단을 먼저 넣어 주세요.'); return; }
    const S = SS();
    const result = makeNewLayout();
    if (!result) { toast('책상이 모자라요. 자리 배치에서 책상을 늘려 주세요.'); return; }
    const fixedIds = new Set(Object.keys(S.fixed).map(i => S.layout[+i]));
    const queue = shuffle(state.students.map(s => s.id).filter(id => !fixedIds.has(id)));
    S.prev = S.layout.slice();
    S.layout = result.layout;
    S.pairHistory = [neighborsOf(result.layout), ...(S.pairHistory || [])].slice(0, 2);
    save();
    SEAT.session = { queue, repeats: result.repeats };
    SEAT.waitPos = computeWaitSpots(queue);
    // 모두 칠판 앞으로 나가 줄 서기
    queue.forEach((id, k) => {
      const el = pawnFor(id);
      el.classList.remove('sit', 'fixed', 'sel');
      el.style.transitionDelay = (k * 25) + 'ms';
      el.classList.add('to-line');
      setPawnPos(el, SEAT.waitPos[id]);
      el.classList.add('waiting');
    });
    setTimeout(() => queue.forEach(id => { const el = pawnEls.get(id); if (el) { el.classList.remove('to-line'); el.style.transitionDelay = ''; } }), 1100 + queue.length * 25);
    $('#seatSession').classList.remove('hidden');
    $('#seatShuffle').disabled = true; $('#seatAllAtOnce').disabled = true;
    updateSessionUI();
    beep(523, 0.12, 0.15); beep(659, 0.12, 0.15, 0.1); beep(784, 0.16, 0.15, 0.2);
  }
  function updateSessionUI() {
    const s = SEAT.session; if (!s) return;
    $('#seatRemain').innerHTML = s.queue.length ? `줄 선 학생 <b>${s.queue.length}</b>명` : '모두 앉았어요!';
    $('#seatNext').disabled = !s.queue.length;
    $('#seatRest').disabled = !s.queue.length;
  }
  function seatNext(fast) {
    const s = SEAT.session;
    if (!s || !s.queue.length) return null;
    // 줄에서 아무나 한 명
    const pick = Math.floor(Math.random() * s.queue.length);
    const id = s.queue.splice(pick, 1)[0];
    const el = pawnFor(id);
    const from = SEAT.waitPos[id];
    const idx = SS().layout.indexOf(id);
    updateSessionUI();
    el.classList.add('picked');
    const go = () => {
      el.classList.remove('picked');
      return walkTo(id, from, { r: -1, c: pointToCell(from).c }, idx, { fast }).then(() => {
        if (!s.queue.length && SEAT.walking === 0 && SEAT.session === s) finishSession();
      });
    };
    return fast ? go() : new Promise(r => setTimeout(() => go().then(r), 380));
  }
  function finishSession() {
    const s = SEAT.session; if (!s) return;
    SEAT.session = null;
    $('#seatSession').classList.add('hidden');
    $('#seatShuffle').disabled = false; $('#seatAllAtOnce').disabled = false;
    [0, 0.12, 0.24, 0.4].forEach((w, i) => beep([784, 988, 1175, 1568][i], 0.2, 0.18, w));
    toast(s.repeats ? `모두 앉았어요! 지난 짝과 다시 붙은 곳이 ${s.repeats}곳 있어요.` : '모두 새 자리에 앉았어요! 🎉');
    renderSeats();
  }
  $('#seatShuffle').addEventListener('click', startSession);
  $('#seatNext').addEventListener('click', () => seatNext(false));
  $('#seatRest').addEventListener('click', () => {
    const s = SEAT.session; if (!s) return;
    const n = s.queue.length;
    for (let k = 0; k < n; k++) setTimeout(() => seatNext(true), k * 160);
  });
  seatStage.addEventListener('click', e => {
    if (SEAT.session && !e.target.closest('.desk3d, .pawn')) seatNext(false);
  });
  document.addEventListener('keydown', e => {
    if (currentTab !== 'seats' || !SEAT.session) return;
    if (e.code === 'Space' || e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); seatNext(false); }
  });

  // ---------- 한 번에 바꾸기 ----------
  function shuffleAllAtOnce() {
    if (SEAT.session || SEAT.walking) return;
    if (SEAT.editing) setEditing(false);
    if (!state.students.length) { toast('학생 명단을 먼저 넣어 주세요.'); return; }
    const S = SS();
    const result = makeNewLayout();
    if (!result) { toast('책상이 모자라요. 자리 배치에서 책상을 늘려 주세요.'); return; }
    const before = S.layout.slice();
    S.prev = before;
    S.layout = result.layout;
    S.pairHistory = [neighborsOf(result.layout), ...(S.pairHistory || [])].slice(0, 2);
    save();
    $('#seatShuffle').disabled = true; $('#seatAllAtOnce').disabled = true;
    const jobs = [];
    result.layout.forEach((id, idx) => {
      if (id == null || S.fixed[idx]) return;
      const oldIdx = before.indexOf(id);
      const el = pawnFor(id);
      const from = oldIdx >= 0 ? seatPoint(oldIdx) : { x: SEAT.cell, y: SEAT.cell };
      const fromCell = oldIdx >= 0 ? rcOf(oldIdx) : { r: -1, c: -1 };
      // 자기 책상에서 일어나 뒤쪽 통로로 나간 뒤 걷기
      jobs.push(new Promise(r => setTimeout(r, Math.random() * 500)).then(() =>
        walkTo(id, from, oldIdx >= 0 ? exitCell(fromCell) : fromCell, idx, { quiet: true })));
      el.classList.remove('sit');
    });
    beep(523, 0.12, 0.15); beep(784, 0.16, 0.15, 0.12);
    Promise.all(jobs).then(() => {
      $('#seatShuffle').disabled = false; $('#seatAllAtOnce').disabled = false;
      [0, 0.12, 0.24].forEach((w, i) => beep([784, 988, 1319][i], 0.2, 0.18, w));
      toast(result.repeats ? `지난 짝과 다시 붙은 곳이 ${result.repeats}곳 있어요.` : '새 자리가 정해졌어요! 🎉');
      renderSeats();
    });
  }
  // 책상에서 가장 가까운 통로 칸
  function exitCell(rc) {
    const S = SS();
    const free = (r, c) => r < 0 || r >= S.rows || c < 0 || c >= S.cols || !S.desks[r * S.cols + c];
    for (const [dr, dc] of [[1, 0], [0, 1], [0, -1], [-1, 0]]) if (free(rc.r + dr, rc.c + dc)) return { r: rc.r + dr, c: rc.c + dc };
    return { r: S.rows, c: rc.c };
  }
  $('#seatAllAtOnce').addEventListener('click', shuffleAllAtOnce);

  // ---------- 누르기: 고정 / 맞바꾸기 / 배치 편집 ----------
  seatFloor.addEventListener('click', e => {
    if (SEAT.session || SEAT.walking) return;
    const S = SS();
    const deskEl = e.target.closest('.desk3d, .tile-empty');
    const pawnEl = e.target.closest('.pawn');
    let idx = null;
    if (pawnEl) idx = S.layout.indexOf(+pawnEl.dataset.id);
    else if (deskEl) idx = +deskEl.dataset.idx;
    if (idx == null || idx < 0) return;
    if (SEAT.editing) {
      S.desks[idx] = !S.desks[idx];
      if (!S.desks[idx]) delete S.fixed[idx];
      normalizeSeats(); save(); renderSeats();
      return;
    }
    if (SEAT.clickMode === 'fix') {
      if (S.layout[idx] == null) { toast('빈 책상은 고정할 수 없어요.'); return; }
      if (S.fixed[idx]) delete S.fixed[idx]; else S.fixed[idx] = true;
      save(); renderSeats();
      return;
    }
    // 맞바꾸기
    if (SEAT.swapSel == null) {
      if (S.layout[idx] == null) { toast('먼저 학생을 눌러 주세요.'); return; }
      SEAT.swapSel = idx; renderSeats(); return;
    }
    const a = SEAT.swapSel, b = idx;
    SEAT.swapSel = null;
    if (a === b) { renderSeats(); return; }
    const ida = S.layout[a], idb = S.layout[b];
    S.prev = S.layout.slice();
    S.layout[a] = idb; S.layout[b] = ida;
    delete S.fixed[a]; delete S.fixed[b];
    save();
    renderSeats();
    // 다시 그린 뒤 걸어서 바꾸기
    const jobs = [];
    if (ida != null) { setPawnPos(pawnFor(ida), seatPoint(a)); jobs.push(walkTo(ida, seatPoint(a), exitCell(rcOf(a)), b, { fast: true })); }
    if (idb != null) { setPawnPos(pawnFor(idb), seatPoint(b)); jobs.push(walkTo(idb, seatPoint(b), exitCell(rcOf(b)), a, { fast: true })); }
    Promise.all(jobs).then(() => renderSeats());
  });
  $('#seatClickMode').addEventListener('click', e => {
    const b = e.target.closest('[data-cm]'); if (!b) return;
    SEAT.clickMode = b.dataset.cm; SEAT.swapSel = null;
    $$('#seatClickMode button').forEach(x => x.classList.toggle('on', x === b));
    renderSeats();
  });

  function setEditing(on) {
    SEAT.editing = on; SEAT.swapSel = null;
    $('#seatEditBar').classList.toggle('hidden', !on);
    $('#seatEditBtn').classList.toggle('on', on);
    renderSeats();
  }
  $('#seatEditBtn').addEventListener('click', () => { if (!SEAT.session && !SEAT.walking) setEditing(!SEAT.editing); });
  $('#seatEditDone').addEventListener('click', () => setEditing(false));
  $$('[data-preset]').forEach(b => b.addEventListener('click', () => {
    if (state.seats.layout.some(v => v != null) && !confirm('책상을 새로 놓으면 지금 자리와 고정이 지워져요. 바꿀까요?')) return;
    applyPreset(b.dataset.preset);
  }));
  $('#seatFillAll').addEventListener('click', () => { SS().desks = SS().desks.map(() => true); normalizeSeats(); save(); renderSeats(); });
  $('#seatClearAll').addEventListener('click', () => { SS().desks = SS().desks.map(() => false); SS().fixed = {}; normalizeSeats(); save(); renderSeats(); });

  $('#seatUnfix').addEventListener('click', () => { SS().fixed = {}; save(); renderSeats(); });
  $('#seatUndo').addEventListener('click', () => {
    const S = SS();
    if (SEAT.session || SEAT.walking) return;
    if (!S.prev) { toast('되돌릴 이전 자리가 없어요.'); return; }
    if (S.prev.length !== cellCount()) { toast('책상 배치가 바뀌어서 되돌릴 수 없어요.'); return; }
    const cur = S.layout; S.layout = S.prev; S.prev = cur;
    save(); renderSeats();
  });
  $('#seatView').addEventListener('click', () => {
    if (SEAT.walking) return;
    SS().teacherView = !SS().teacherView; save(); renderSeats();
  });
  $('#seatPrint').addEventListener('click', () => {
    const S = SS();
    let rowsHtml = '';
    for (let dr = 0; dr < S.rows; dr++) {
      let cells = '';
      for (let dc = 0; dc < S.cols; dc++) {
        let r = dr, c = dc;
        if (S.teacherView) { r = S.rows - 1 - dr; c = S.cols - 1 - dc; }
        const i = r * S.cols + c;
        cells += S.desks[i] ? `<td>${esc(S.layout[i] != null ? nameOf(S.layout[i]) : '')}</td>` : '<td class="aisle"></td>';
      }
      rowsHtml += `<tr>${cells}</tr>`;
    }
    const top = S.teacherView ? '' : '<div class="p-board">칠 판</div>';
    const bottom = S.teacherView ? '<div class="p-board">교 탁</div>' : '';
    const d = new Date();
    printHTML(`<h2>우리반 자리표 <small>${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.</small></h2>${top}<table class="p-seats">${rowsHtml}</table>${bottom}`);
  });
  function seatsHardReset() { pawnEls.forEach(el => el.remove()); pawnEls.clear(); SEAT.session = null; SEAT.walking = 0; }
  let seatResizeT = null;
  window.addEventListener('resize', () => {
    clearTimeout(seatResizeT);
    seatResizeT = setTimeout(() => { if (currentTab === 'seats') renderSeats(); }, 120);
  });

  // =====================================================
  // 랜덤 뽑기
  // =====================================================
  let picking = false;
  function pickPool() {
    const P = state.pick;
    return state.students.filter(s =>
      !(P.excludeAbsent && s.absent) && !(P.noRepeat && P.picked.includes(s.id)));
  }
  function renderPickIdle() {
    const P = state.pick;
    $('#pickCount').textContent = P.count;
    $('#pickExcludeAbsent').checked = P.excludeAbsent;
    $('#pickNoRepeat').checked = P.noRepeat;
    if (!picking && !$('#slotArea').dataset.done) {
      $('#slotArea').innerHTML = Array.from({ length: P.count }, () =>
        '<div class="reel"><div class="reel-win"><div class="reel-name idle">?</div></div></div>').join('');
    }
    $('#pickInfo').textContent = `뽑을 수 있는 학생 ${pickPool().length}명`;
    const log = P.picked.map(nameOf).filter(Boolean);
    $('#pickedLog').innerHTML = log.length ? '뽑힌 학생: ' + log.map(n => `<span class="chip">${esc(n)}</span>`).join('') : '';
  }
  function setPickCount(n) {
    state.pick.count = Math.max(1, Math.min(10, n));
    delete $('#slotArea').dataset.done;
    save(); renderPickIdle();
  }
  $('#pickMinus').addEventListener('click', () => !picking && setPickCount(state.pick.count - 1));
  $('#pickPlus').addEventListener('click', () => !picking && setPickCount(state.pick.count + 1));
  $('#pickExcludeAbsent').addEventListener('change', e => { state.pick.excludeAbsent = e.target.checked; save(); renderPickIdle(); });
  $('#pickNoRepeat').addEventListener('change', e => { state.pick.noRepeat = e.target.checked; save(); renderPickIdle(); });
  $('#pickReset').addEventListener('click', () => { state.pick.picked = []; save(); renderPickIdle(); toast('뽑힌 기록을 지웠어요.'); });

  $('#pickGo').addEventListener('click', () => {
    if (picking) return;
    const pool = pickPool();
    if (!pool.length) { toast(state.pick.noRepeat ? '모두 한 번씩 뽑혔어요. 기록을 지우고 다시 해 주세요.' : '뽑을 학생이 없어요.'); return; }
    const count = Math.min(state.pick.count, pool.length);
    if (count < state.pick.count) toast(`뽑을 수 있는 학생이 ${pool.length}명뿐이라 ${count}명만 뽑을게요.`);
    const winners = shuffle(pool).slice(0, count);
    picking = true;
    $('#pickGo').disabled = true;
    const area = $('#slotArea');
    delete area.dataset.done;
    area.innerHTML = winners.map(() =>
      '<div class="reel spinning"><div class="reel-win"><div class="reel-name"></div></div></div>').join('');
    const reels = Array.from(area.querySelectorAll('.reel'));
    const names = pool.map(s => s.name);
    let finished = 0;
    reels.forEach((reel, k) => {
      const nameEl = reel.querySelector('.reel-name');
      const stopAt = 1600 + k * 550;
      const start = performance.now();
      let delay = 50;
      const spin = () => {
        const elapsed = performance.now() - start;
        if (elapsed >= stopAt) {
          nameEl.textContent = winners[k].name;
          nameEl.classList.remove('flick');
          reel.classList.remove('spinning');
          reel.classList.add('won');
          beep(880, 0.08, 0.15);
          finished++;
          if (finished === reels.length) {
            picking = false;
            $('#pickGo').disabled = false;
            area.dataset.done = '1';
            winners.forEach(w => { if (!state.pick.picked.includes(w.id)) state.pick.picked.push(w.id); });
            save();
            renderPickIdle();
          }
          return;
        }
        nameEl.textContent = names[Math.floor(Math.random() * names.length)];
        nameEl.classList.remove('flick'); void nameEl.offsetWidth; nameEl.classList.add('flick');
        // 끝에 가까워질수록 천천히
        const remain = stopAt - elapsed;
        delay = remain < 700 ? 60 + (700 - remain) * 0.35 : 50;
        setTimeout(spin, delay);
      };
      spin();
    });
  });

  // =====================================================
  // 소리
  // =====================================================
  let audioCtx = null;
  function beep(freq = 880, dur = 0.2, vol = 0.25, when = 0) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = audioCtx.currentTime + when;
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t0); o.stop(t0 + dur + 0.05);
    } catch (e) { /* 소리 장치가 없을 때 */ }
  }
  function endChime() {
    [0, 0.35, 0.7, 1.4, 1.75, 2.1].forEach((w, i) => beep(i % 3 === 2 ? 1320 : 990, 0.3, 0.35, w));
  }

  // =====================================================
  // 타이머
  // =====================================================
  const PRESETS = [30, 60, 120, 180, 300, 600, 900];
  const T = { total: state.timer.total, remaining: state.timer.total, running: false, endAt: 0, miniOpen: false, tick: null };
  const RING_LEN = 2 * Math.PI * 88;
  $('#timerRing').style.strokeDasharray = RING_LEN;

  function fmt(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  function presetLabel(s) { return s < 60 ? `${s}초` : `${s / 60}분`; }
  $('#timerPresets').innerHTML = PRESETS.map(s => `<button class="btn preset" data-sec="${s}">${presetLabel(s)}</button>`).join('');
  $('#timerSound').checked = state.timer.sound;
  $('#timerSound').addEventListener('change', e => { state.timer.sound = e.target.checked; save(); });

  function timerRender() {
    const rem = T.running ? (T.endAt - Date.now()) / 1000 : T.remaining;
    $('#timerText').textContent = fmt(rem);
    const ratio = T.total > 0 ? Math.max(0, Math.min(1, rem / T.total)) : 0;
    $('#timerRing').style.strokeDashoffset = RING_LEN * (1 - ratio);
    $('#timerFace').classList.toggle('warn', rem <= 10 && rem > 0 && (T.running || T.remaining < T.total));
    $('#timerStart').textContent = T.running ? '⏸ 잠시 멈춤' : (T.remaining < T.total && T.remaining > 0 ? '▶ 이어서' : '▶ 시작');
    $$('#timerPresets .preset').forEach(b => b.classList.toggle('on', +b.dataset.sec === T.total));
  }
  function timerSet(sec) {
    if (T.miniOpen) return;
    sec = Math.max(5, Math.min(99 * 60, sec));
    T.total = sec; T.remaining = sec; T.running = false;
    clearInterval(T.tick);
    state.timer.total = sec; save();
    timerRender();
  }
  function timerStart() {
    if (T.remaining <= 0) T.remaining = T.total;
    T.running = true;
    T.endAt = Date.now() + T.remaining * 1000;
    clearInterval(T.tick);
    T.tick = setInterval(timerLoop, 200);
    timerRender();
  }
  function timerPause() {
    T.remaining = Math.max(0, (T.endAt - Date.now()) / 1000);
    T.running = false;
    clearInterval(T.tick);
    timerRender();
  }
  function timerLoop() {
    if (!T.running) return;
    if (Date.now() >= T.endAt) {
      T.running = false; T.remaining = 0;
      clearInterval(T.tick);
      timerRender();
      timerDone();
      return;
    }
    timerRender();
  }
  function timerDone() {
    if (state.timer.sound) endChime();
    showBigAlert('⏰ 시간 끝!');
  }
  function showBigAlert(text) {
    $('#bigAlertText').textContent = text;
    $('#bigAlert').classList.remove('hidden');
  }
  $('#bigAlert').addEventListener('click', () => $('#bigAlert').classList.add('hidden'));

  $('#timerPresets').addEventListener('click', e => {
    const b = e.target.closest('[data-sec]');
    if (b) timerSet(+b.dataset.sec);
  });
  $$('[data-adj]').forEach(b => b.addEventListener('click', () => {
    if (T.miniOpen) return;
    const d = +b.dataset.adj;
    if (T.running) {
      T.endAt = Math.max(Date.now() + 1000, T.endAt + d * 1000);
      T.total = Math.max(T.total, (T.endAt - Date.now()) / 1000);
    } else {
      const atStart = Math.abs(T.remaining - T.total) < 0.5;
      T.remaining = Math.max(5, Math.min(99 * 60, Math.round(T.remaining) + d));
      T.total = atStart ? T.remaining : Math.max(T.total, T.remaining);
      if (atStart) { state.timer.total = T.total; save(); }
    }
    timerRender();
  }));
  $('#timerStart').addEventListener('click', () => {
    if (T.miniOpen) return;
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    T.running ? timerPause() : timerStart();
  });
  $('#timerReset').addEventListener('click', () => { if (!T.miniOpen) timerSet(T.total); });

  $('#timerMini').addEventListener('click', async () => {
    if (!hasApp) { toast('작은 창은 설치한 프로그램에서만 쓸 수 있어요.'); return; }
    const payload = {
      total: T.total,
      remaining: T.running ? (T.endAt - Date.now()) / 1000 : T.remaining,
      running: T.running,
      endAt: T.endAt,
      sound: state.timer.sound
    };
    clearInterval(T.tick);
    T.running = false;
    T.remaining = payload.remaining;
    T.miniOpen = true;
    $('#tab-timer').classList.add('mini-mode');
    timerRender();
    await window.helper.openMiniTimer(payload);
  });
  if (hasApp) {
    window.helper.onTimerSync(s => {
      T.miniOpen = false;
      $('#tab-timer').classList.remove('mini-mode');
      T.total = s.total;
      T.remaining = s.running ? (s.endAt - Date.now()) / 1000 : s.remaining;
      if (s.running && T.remaining > 0) timerStart(); else { T.running = false; timerRender(); }
    });
    window.helper.onMiniClosed(() => {
      T.miniOpen = false;
      $('#tab-timer').classList.remove('mini-mode');
      timerRender();
    });
  }
  timerRender();

  // =====================================================
  // 청소 당번
  // =====================================================
  const monthInput = $('#cleanMonth');
  (function initMonth() {
    const d = new Date();
    monthInput.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  })();
  monthInput.addEventListener('change', renderClean);

  function prevMonthKey(key) {
    let [y, m] = key.split('-').map(Number);
    m -= 1; if (m === 0) { m = 12; y -= 1; }
    return `${y}-${String(m).padStart(2, '0')}`;
  }

  function makeCleanPlan(key) {
    const areas = state.clean.areas.filter(a => a.name.trim() && a.count > 0);
    if (!areas.length) return null;
    // 요일을 번갈아 가며 칸을 채워서 요일별 인원이 고르게
    const perDay = [];
    areas.forEach((a, ai) => { for (let k = 0; k < a.count; k++) perDay.push(ai); });
    const slots = [];
    perDay.forEach(ai => DAYS.forEach((_, d) => slots.push({ d, a: ai })));
    const ids = state.students.map(s => s.id);
    // 칸보다 학생이 많으면 남는 학생은 요일별 도우미
    let extra = ids.length - slots.length;
    let dd = 0;
    while (extra > 0) { slots.push({ d: dd % 5, a: -1 }); dd++; extra--; }
    const usable = slots.slice(0, ids.length);

    const last = state.clean.plans[prevMonthKey(key)];
    const lastPos = {};
    if (last) {
      Object.entries(last.assign || {}).forEach(([id, p]) => { lastPos[id] = p; });
    }
    const lastAreaName = p => (p.a === -1 ? '도우미' : (p.areaName || ''));
    let best = null, bestScore = Infinity;
    for (let t = 0; t < 500; t++) {
      const perm = shuffle(ids);
      let score = 0;
      perm.forEach((id, k) => {
        const lp = lastPos[id];
        if (!lp) return;
        const s = usable[k];
        const nowName = s.a === -1 ? '도우미' : areas[s.a].name;
        if (lp.d === s.d && lastAreaName(lp) === nowName) score += 10;
        else if (lastAreaName(lp) === nowName) score += 2;
        else if (lp.d === s.d) score += 1;
      });
      if (score < bestScore) { bestScore = score; best = perm; }
      if (score === 0) break;
    }
    const assign = {};
    best.forEach((id, k) => {
      const s = usable[k];
      assign[id] = { d: s.d, a: s.a, areaName: s.a === -1 ? '도우미' : areas[s.a].name };
    });
    return { assign, areas: areas.map(a => ({ ...a })), made: Date.now() };
  }

  let cleanSel = null;
  function renderClean() {
    const key = monthInput.value;
    const plan = state.clean.plans[key];
    const [y, m] = key.split('-').map(Number);
    $('#cleanPrintTitle').textContent = `${y}년 ${m}월 청소 당번`;
    const wrap = $('#cleanTable');
    if (!plan) {
      wrap.innerHTML = `<div class="empty">아직 ${m}월 청소 당번을 정하지 않았어요.<br>'배정하기'를 눌러 주세요.</div>`;
      $('#cleanInfo').textContent = '';
      return;
    }
    const rows = plan.areas.map((a, ai) => ({ name: a.name, ai }));
    const hasHelper = Object.values(plan.assign).some(p => p.a === -1);
    if (hasHelper) rows.push({ name: '도우미', ai: -1 });
    const cell = (d, ai) => {
      const ids = Object.keys(plan.assign).filter(id => plan.assign[id].d === d && plan.assign[id].a === ai).map(Number);
      return ids.map(id => `<span class="chip clean-chip${cleanSel === id ? ' sel' : ''}" data-id="${id}">${esc(nameOf(id) || '(지운 학생)')}</span>`).join('');
    };
    wrap.innerHTML = `<table class="clean-table"><thead><tr><th>구역</th>${DAYS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>` +
      rows.map(r => `<tr><th>${esc(r.name)}</th>${DAYS.map((_, d) => `<td>${cell(d, r.ai)}</td>`).join('')}</tr>`).join('') +
      '</tbody></table>';
    const missing = state.students.filter(s => !plan.assign[s.id]);
    $('#cleanInfo').textContent = '이름을 차례로 두 번 누르면 두 학생의 당번을 바꿀 수 있어요.' +
      (missing.length ? ` ⚠️ 배정 뒤에 추가된 학생 ${missing.length}명이 빠져 있어요. 다시 배정해 주세요.` : '');
  }
  $('#cleanTable').addEventListener('click', e => {
    const chip = e.target.closest('.clean-chip');
    if (!chip) return;
    const id = +chip.dataset.id;
    const plan = state.clean.plans[monthInput.value];
    if (cleanSel == null) { cleanSel = id; renderClean(); return; }
    if (cleanSel === id) { cleanSel = null; renderClean(); return; }
    const a = plan.assign[cleanSel], b = plan.assign[id];
    plan.assign[cleanSel] = b; plan.assign[id] = a;
    cleanSel = null;
    save(); renderClean();
    toast('당번을 바꿨어요.');
  });
  $('#cleanMake').addEventListener('click', () => {
    const key = monthInput.value;
    if (!state.students.length) { toast('학생 명단을 먼저 넣어 주세요.'); return; }
    if (state.clean.plans[key] && !confirm('이미 정한 이 달 당번이 있어요. 새로 정할까요?')) return;
    const plan = makeCleanPlan(key);
    if (!plan) { toast('청소 구역을 먼저 정해 주세요.'); return; }
    state.clean.plans[key] = plan;
    cleanSel = null;
    save(); renderClean();
    toast('청소 당번을 정했어요! 🧹');
  });
  $('#cleanPrint').addEventListener('click', () => {
    if (!state.clean.plans[monthInput.value]) { toast('먼저 배정해 주세요.'); return; }
    const table = $('#cleanTable').innerHTML.replace(/ sel"/g, '"');
    printHTML(`<h2>${esc($('#cleanPrintTitle').textContent)}</h2>${table}`);
  });

  function renderAreaList() {
    $('#cleanAreaList').innerHTML = state.clean.areas.map((a, i) => `
      <div class="area-row" data-i="${i}">
        <input type="text" class="area-name" value="${esc(a.name)}" maxlength="20" placeholder="구역 이름">
        <label class="field">하루 <select class="area-count">${[1, 2, 3, 4, 5, 6].map(n => `<option ${n === a.count ? 'selected' : ''}>${n}</option>`).join('')}</select> 명</label>
        <button class="btn ghost area-del" title="지우기">✕</button>
      </div>`).join('');
    const perDay = state.clean.areas.reduce((s, a) => s + (+a.count || 0), 0);
    $('#cleanAreaList').insertAdjacentHTML('beforeend', `<div class="hint">하루 ${perDay}명 × 5일 = ${perDay * 5}자리 · 학생 ${state.students.length}명</div>`);
  }
  $('#cleanAreasBtn').addEventListener('click', () => { $('#cleanAreas').classList.toggle('hidden'); renderAreaList(); });
  $('#cleanAreaDone').addEventListener('click', () => $('#cleanAreas').classList.add('hidden'));
  $('#cleanAreaAdd').addEventListener('click', () => { state.clean.areas.push({ name: '', count: 1 }); save(); renderAreaList(); });
  $('#cleanAreaList').addEventListener('input', e => {
    const row = e.target.closest('.area-row'); if (!row) return;
    const a = state.clean.areas[+row.dataset.i];
    if (e.target.classList.contains('area-name')) a.name = e.target.value;
    save();
  });
  $('#cleanAreaList').addEventListener('change', e => {
    const row = e.target.closest('.area-row'); if (!row) return;
    if (e.target.classList.contains('area-count')) { state.clean.areas[+row.dataset.i].count = +e.target.value; save(); renderAreaList(); }
  });
  $('#cleanAreaList').addEventListener('click', e => {
    const del = e.target.closest('.area-del'); if (!del) return;
    state.clean.areas.splice(+del.closest('.area-row').dataset.i, 1);
    save(); renderAreaList();
  });

  // =====================================================
  // 학생 명단
  // =====================================================
  function renderRoster() {
    const grid = $('#rosterGrid');
    if (!state.students.length) {
      grid.innerHTML = '<div class="empty">학생이 없어요. 위에서 추가하거나 \'한꺼번에 넣기\'를 눌러 주세요.</div>';
    } else {
      grid.innerHTML = state.students.map((s, i) => `
        <div class="roster-card${s.absent ? ' absent' : ''}" data-id="${s.id}">
          <span class="no">${i + 1}</span>
          <input class="r-name" value="${esc(s.name)}" maxlength="20" aria-label="이름">
          <button class="r-absent" title="오늘 결석">${s.absent ? '결석' : '출석'}</button>
          <button class="r-del" title="명단에서 지우기">✕</button>
        </div>`).join('');
    }
    updateBrand();
  }
  $('#rosterGrid').addEventListener('change', e => {
    if (!e.target.classList.contains('r-name')) return;
    const st = byId(+e.target.closest('.roster-card').dataset.id);
    const v = e.target.value.trim();
    if (!v) { e.target.value = st.name; return; }
    st.name = v; save();
  });
  $('#rosterGrid').addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.classList.contains('r-name')) e.target.blur();
  });
  $('#rosterGrid').addEventListener('click', e => {
    const card = e.target.closest('.roster-card'); if (!card) return;
    const st = byId(+card.dataset.id);
    if (e.target.classList.contains('r-absent')) {
      st.absent = !st.absent; save(); renderRoster();
    } else if (e.target.classList.contains('r-del')) {
      if (!confirm(`'${st.name}' 학생을 명단에서 지울까요?`)) return;
      state.students = state.students.filter(s => s.id !== st.id);
      state.pick.picked = state.pick.picked.filter(id => id !== st.id);
      save(); renderRoster();
    }
  });
  function addStudent() {
    const input = $('#rosterNewName');
    const name = input.value.trim();
    if (!name) return;
    state.students.push({ id: state.nextId++, name, absent: false });
    input.value = '';
    save(); renderRoster();
    toast(`${name} 학생을 추가했어요.`);
  }
  $('#rosterAdd').addEventListener('click', addStudent);
  $('#rosterNewName').addEventListener('keydown', e => { if (e.key === 'Enter') addStudent(); });
  $('#rosterClearAbsent').addEventListener('click', () => { state.students.forEach(s => { s.absent = false; }); save(); renderRoster(); });

  $('#rosterPasteBtn').addEventListener('click', () => {
    $('#rosterPaste').classList.toggle('hidden');
    $('#rosterPasteText').value = state.students.map(s => s.name).join('\n');
    $('#rosterPasteText').focus();
  });
  $('#rosterPasteCancel').addEventListener('click', () => $('#rosterPaste').classList.add('hidden'));
  $('#rosterPasteApply').addEventListener('click', () => {
    const names = $('#rosterPasteText').value.split(/\r?\n/)
      .map(l => l.replace(/^\s*\d+\s*[.)번:\-]?\s*/, '').trim())
      .filter(Boolean);
    if (!names.length) { toast('이름이 없어요.'); return; }
    // 이름이 같은 학생은 그대로 두어 자리·기록 유지
    const pool = state.students.slice();
    const next = names.map(name => {
      const i = pool.findIndex(s => s.name === name);
      if (i >= 0) return pool.splice(i, 1)[0];
      return { id: state.nextId++, name, absent: false };
    });
    state.students = next;
    const ids = new Set(next.map(s => s.id));
    state.pick.picked = state.pick.picked.filter(id => ids.has(id));
    $('#rosterPaste').classList.add('hidden');
    save(); renderRoster();
    toast(`학생 ${next.length}명으로 명단을 바꿨어요.`);
  });

  $('#rosterBackup').addEventListener('click', async () => {
    const json = JSON.stringify({ app: 'woori-class-helper', version: 1, savedAt: new Date().toISOString(), state }, null, 2);
    if (hasApp) {
      const r = await window.helper.saveBackup(json);
      if (r.ok) toast('백업 파일을 저장했어요.');
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      a.download = `우리반도우미_백업_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    }
  });
  function applyBackup(text) {
    try {
      const data = JSON.parse(text);
      const s = data.state || data;
      if (!Array.isArray(s.students)) throw new Error('명단이 없어요');
      if (!confirm(`백업의 학생 ${s.students.length}명과 자리·청소 기록으로 바꿀까요?\n지금 자료는 사라져요.`)) return;
      localStorage.setItem(STORE_KEY, JSON.stringify(s));
      state = load();
      seatsHardReset();
      T.total = state.timer.total; T.remaining = T.total; timerRender();
      showTab(currentTab);
      updateBrand();
      toast('백업을 불러왔어요.');
    } catch (e) {
      toast('백업 파일이 올바르지 않아요.');
    }
  }
  $('#rosterRestore').addEventListener('click', async () => {
    if (hasApp) {
      const r = await window.helper.loadBackup();
      if (r.ok) applyBackup(r.text);
    } else {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = () => { const f = inp.files[0]; if (f) f.text().then(applyBackup); };
      inp.click();
    }
  });

  // =====================================================
  // 판서·확대
  // =====================================================
  $$('[data-overlay]').forEach(b => b.addEventListener('click', () => {
    if (!hasApp) { toast('판서·확대는 설치한 프로그램에서만 쓸 수 있어요.'); return; }
    window.helper.openOverlay(b.dataset.overlay);
  }));
  async function refreshShortcutStatus() {
    if (!hasApp) return;
    const st = await window.helper.shortcutStatus();
    const msg = ok => ok ? '✅ 단축키 준비됨' : '⚠️ 다른 프로그램이 이 단축키를 쓰고 있어요. 위 버튼으로 쓰세요.';
    $('#scZoom').textContent = msg(st.zoom);
    $('#scDraw').textContent = msg(st.draw);
  }

  // =====================================================
  // 오늘의 안내판
  // =====================================================
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  let editDate = new Date();
  const dkey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const toMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
  const lines = t => String(t || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  function dayData(d) { return state.today.days[dkey(d)] || { items: '', notices: '', quote: '' }; }
  function setDayData(d, patch) {
    const k = dkey(d);
    const cur = { ...dayData(d), ...patch };
    if (!cur.items && !cur.notices && !cur.quote) delete state.today.days[k];
    else state.today.days[k] = cur;
    // 60일 넘은 기록은 정리
    const old = dkey(new Date(Date.now() - 60 * 86400000));
    Object.keys(state.today.days).forEach(x => { if (x < old) delete state.today.days[x]; });
    save();
  }
  function todaysPeriods(d) {
    const wd = d.getDay();
    if (wd === 0 || wd === 6) return null;
    const subjects = state.today.timetable[wd - 1] || [];
    return state.today.periods
      .map((p, i) => ({ n: i + 1, subject: (subjects[i] || '').trim(), start: p.start, end: p.end }))
      .filter(p => p.subject);
  }
  function nowStatus(list) {
    if (!list || !list.length) return '';
    const now = new Date();
    const m = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    const L = state.today.lunch;
    const left = t => Math.max(1, Math.ceil(toMin(t) - m));
    for (const p of list) {
      if (m >= toMin(p.start) && m < toMin(p.end)) return { cur: p.n, text: `지금 <b>${p.n}교시 ${esc(p.subject)}</b> · 끝까지 ${left(p.end)}분` };
    }
    if (L && m >= toMin(L.start) && m < toMin(L.end)) return { text: `🍚 <b>점심시간</b> · ${left(L.end)}분 남았어요` };
    if (m < toMin(list[0].start)) return { text: `🌅 <b>아침 시간</b> · 1교시까지 ${left(list[0].start)}분` };
    const next = list.find(p => m < toMin(p.start));
    if (next) return { text: `🔔 <b>쉬는 시간</b> · ${next.n}교시 ${esc(next.subject)}까지 ${left(next.start)}분`, next: next.n };
    return { text: '🏠 오늘 수업이 모두 끝났어요. 수고했어요!', done: true };
  }
  function renderBoardLive() {
    const now = new Date();
    $('#tbDate').textContent = `${now.getMonth() + 1}월 ${now.getDate()}일 ${WEEK[now.getDay()]}요일`;
    const h = now.getHours();
    $('#tbClock').textContent = `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`;
    const list = todaysPeriods(now);
    const st = nowStatus(list);
    const tt = $('#tbTimetable');
    if (list === null) tt.innerHTML = '<li class="tb-empty">오늘은 쉬는 날이에요 😊</li>';
    else if (!list.length) tt.innerHTML = '<li class="tb-empty">\'시간표 설정\'에서 시간표를 넣어 주세요</li>';
    else {
      const m = now.getHours() * 60 + now.getMinutes();
      tt.innerHTML = list.map(p => {
        const cls = st.cur === p.n ? 'now' : (m >= toMin(p.end) ? 'past' : (st.next === p.n ? 'next' : ''));
        return `<li class="${cls}"><span class="pn">${p.n}</span><span class="ps">${esc(p.subject)}</span><span class="pt">${p.start}</span></li>`;
      }).join('');
    }
    $('#tbNow').innerHTML = st ? st.text : '';
    $('#tbNow').classList.toggle('hidden', !st);
    const dd = dayData(now);
    const bul = (arr, empty) => arr.length ? arr.map(x => `<li>${esc(x)}</li>`).join('') : `<li class="tb-empty">${empty}</li>`;
    $('#tbItems').innerHTML = bul(lines(dd.items), '없어요');
    $('#tbNotices').innerHTML = bul(lines(dd.notices), '없어요');
    $('#tbQuote').textContent = dd.quote || '';
    $('#tbQuote').classList.toggle('hidden', !dd.quote);
  }
  function renderTodayEdit() {
    const isToday = dkey(editDate) === dkey(new Date());
    $('#todayEditDate').textContent = `${editDate.getMonth() + 1}월 ${editDate.getDate()}일 (${WEEK[editDate.getDay()]})${isToday ? ' · 오늘' : ''}`;
    const dd = dayData(editDate);
    $('#todayItems').value = dd.items;
    $('#todayNotices').value = dd.notices;
    $('#todayQuote').value = dd.quote;
    $('.today-edit').classList.toggle('other-day', !isToday);
  }
  function renderToday() { renderBoardLive(); renderTodayEdit(); }
  setInterval(() => { if (currentTab === 'today') renderBoardLive(); }, 5000);

  ['todayItems', 'todayNotices', 'todayQuote'].forEach(id => {
    const key = { todayItems: 'items', todayNotices: 'notices', todayQuote: 'quote' }[id];
    $('#' + id).addEventListener('input', e => { setDayData(editDate, { [key]: e.target.value }); renderBoardLive(); });
  });
  const moveDay = n => { editDate = new Date(editDate.getFullYear(), editDate.getMonth(), editDate.getDate() + n); renderTodayEdit(); };
  $('#todayPrev').addEventListener('click', () => moveDay(-1));
  $('#todayNext').addEventListener('click', () => moveDay(1));
  $('#todayToday').addEventListener('click', () => { editDate = new Date(); renderTodayEdit(); });
  $('#todayCopyPrev').addEventListener('click', () => {
    // 가장 가까운 이전 날짜의 내용
    const k = dkey(editDate);
    const prev = Object.keys(state.today.days).filter(x => x < k).sort().pop();
    if (!prev) { toast('가져올 이전 내용이 없어요.'); return; }
    const cur = dayData(editDate);
    if ((cur.items || cur.notices || cur.quote) && !confirm('지금 쓴 내용을 지우고 이전 내용으로 바꿀까요?')) return;
    setDayData(editDate, { ...state.today.days[prev] });
    renderToday();
    toast(`${prev.slice(5).replace('-', '월 ')}일 내용을 가져왔어요.`);
  });

  // 크게 보기
  $('#todayFull').addEventListener('click', () => {
    const el = $('#todayBoard');
    if (el.requestFullscreen) el.requestFullscreen().catch(() => el.classList.add('pseudo-full'));
    else el.classList.add('pseudo-full');
    renderBoardLive();
  });
  $('#todayExit').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    $('#todayBoard').classList.remove('pseudo-full');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#todayBoard').classList.remove('pseudo-full'); });

  // 시간표 설정
  function renderTodaySetup() {
    const T2 = state.today;
    const rows = T2.periods.length;
    let html = `<table class="tt-table"><thead><tr><th></th>${DAYS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>`;
    for (let i = 0; i < rows; i++) {
      html += `<tr><th>${i + 1}교시</th>` + DAYS.map((_, d) =>
        `<td><input class="tt-in" data-d="${d}" data-p="${i}" maxlength="10" value="${esc((T2.timetable[d] || [])[i] || '')}"></td>`).join('') + '</tr>';
    }
    $('#ttGrid').innerHTML = html + '</tbody></table>';
    $('#periodTimes').innerHTML = T2.periods.map((p, i) =>
      `<div class="pt-row"><b>${i + 1}교시</b><input type="time" data-pi="${i}" data-k="start" value="${p.start}"> ~ <input type="time" data-pi="${i}" data-k="end" value="${p.end}"></div>`).join('');
    $('#lunchAfter').innerHTML = T2.periods.map((_, i) => `<option value="${i + 1}" ${T2.lunch.after === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('');
    $('#lunchStart').value = T2.lunch.start;
    $('#lunchEnd').value = T2.lunch.end;
  }
  $('#todaySetupBtn').addEventListener('click', () => { $('#todaySetup').classList.toggle('hidden'); renderTodaySetup(); });
  $('#todaySetupDone').addEventListener('click', () => { $('#todaySetup').classList.add('hidden'); renderBoardLive(); });
  $('#ttGrid').addEventListener('input', e => {
    const t = e.target; if (!t.classList.contains('tt-in')) return;
    const d = +t.dataset.d, p = +t.dataset.p;
    const row = state.today.timetable[d] = state.today.timetable[d] || [];
    row[p] = t.value;
    save(); renderBoardLive();
  });
  $('#ttGrid').addEventListener('keydown', e => {
    // 엔터를 누르면 아래 칸으로
    if (e.key !== 'Enter' || !e.target.classList.contains('tt-in')) return;
    const t = e.target;
    const nx = document.querySelector(`.tt-in[data-d="${t.dataset.d}"][data-p="${+t.dataset.p + 1}"]`);
    if (nx) nx.focus();
  });
  $('#periodTimes').addEventListener('change', e => {
    const t = e.target; if (t.dataset.pi == null || !t.value) return;
    state.today.periods[+t.dataset.pi][t.dataset.k] = t.value;
    save(); renderBoardLive();
  });
  $('#lunchAfter').addEventListener('change', e => { state.today.lunch.after = +e.target.value; save(); });
  $('#lunchStart').addEventListener('change', e => { if (e.target.value) { state.today.lunch.start = e.target.value; save(); renderBoardLive(); } });
  $('#lunchEnd').addEventListener('change', e => { if (e.target.value) { state.today.lunch.end = e.target.value; save(); renderBoardLive(); } });

  // =====================================================
  // 수업 신호
  // =====================================================
  const ACTS = [
    { ico: '🤫', name: '조용히', desc: '혼자 생각하며 조용히 해요', color: '#3b5bdb' },
    { ico: '🗣️', name: '속삭이기', desc: '옆 친구만 들리게 작게 말해요', color: '#7048e8' },
    { ico: '👫', name: '짝과 이야기', desc: '짝과 함께 생각을 나눠요', color: '#2b8a3e' },
    { ico: '👥', name: '모둠 활동', desc: '모둠 친구들과 함께 해요', color: '#e8590c' },
    { ico: '✋', name: '손 들고 말하기', desc: '말하고 싶으면 손을 들어요', color: '#c2255c' }
  ];
  const SG = state.signal;
  $('#sgActPick').innerHTML = ACTS.map((a, i) =>
    `<button class="act-btn" data-act="${i}" style="--c:${a.color}"><span>${a.ico}</span><i>${a.name}</i></button>`).join('');

  function renderSignal() {
    const a = ACTS[SG.act] || ACTS[0];
    $('#sgActMain').innerHTML = `<div class="act-ico">${a.ico}</div><div class="act-name">${a.name}</div><div class="act-desc">${a.desc}</div>`;
    $('#sgActMain').style.setProperty('--c', a.color);
    $$('.act-btn').forEach(b => b.classList.toggle('on', +b.dataset.act === SG.act));
    $$('.lamp').forEach(l => l.classList.toggle('on', l.dataset.lamp === SG.lamp));
    $('#sgShowAct').checked = SG.show.act;
    $('#sgShowLight').checked = SG.show.light;
    $('#sgShowNoise').checked = SG.show.noise;
    $('#sgAct').classList.toggle('hidden', !SG.show.act);
    $('#sgLight').classList.toggle('hidden', !SG.show.light);
    $('#sgNoise').classList.toggle('hidden', !SG.show.noise);
    $('.sg-side').classList.toggle('hidden', !SG.show.light && !SG.show.noise);
    $('#sgStage').classList.toggle('no-act', !SG.show.act);
    $('#nzThreshold').value = SG.threshold;
    $('#nzBell').checked = SG.bell;
    $('#nzLimit').style.left = SG.threshold + '%';
  }
  function setAct(i) {
    SG.act = i; save(); renderSignal();
    const m = $('#sgActMain'); m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop');
  }
  function setLamp(c) { SG.lamp = SG.lamp === c ? null : c; save(); renderSignal(); }
  $('#sgActPick').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) setAct(+b.dataset.act); });
  $('#sgLight').addEventListener('click', e => { const b = e.target.closest('[data-lamp]'); if (b) setLamp(b.dataset.lamp); });
  [['sgShowAct', 'act'], ['sgShowLight', 'light'], ['sgShowNoise', 'noise']].forEach(([id, k]) =>
    $('#' + id).addEventListener('change', e => { SG.show[k] = e.target.checked; save(); renderSignal(); }));
  document.addEventListener('keydown', e => {
    if (currentTab !== 'signal' || e.ctrlKey || e.altKey || e.metaKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox' && document.activeElement.type !== 'range') return;
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= ACTS.length) setAct(n - 1);
    const k = e.key.toLowerCase();
    if (k === 'r') setLamp('red');
    if (k === 'y') setLamp('yellow');
    if (k === 'g') setLamp('green');
    if (e.key === 'Escape') $('#sgStage').classList.remove('pseudo-full');
  });
  $('#sgFull').addEventListener('click', () => {
    const el = $('#sgStage');
    if (el.requestFullscreen) el.requestFullscreen().catch(() => el.classList.add('pseudo-full'));
    else el.classList.add('pseudo-full');
  });
  $('#sgExit').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    $('#sgStage').classList.remove('pseudo-full');
  });

  // ---------- 소음 측정기 ----------
  const NZ = { stream: null, ctx: null, analyser: null, buf: null, raf: 0, level: 0, overSince: 0, lastAlarm: 0, count: 0 };
  $('#nzThreshold').addEventListener('input', e => { SG.threshold = +e.target.value; $('#nzLimit').style.left = SG.threshold + '%'; save(); });
  $('#nzBell').addEventListener('change', e => { SG.bell = e.target.checked; save(); });

  async function nzStart() {
    if (NZ.stream) { nzStop(); return; }
    try {
      NZ.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (err) {
      NZ.stream = null;
      toast(err && err.name === 'NotFoundError' ? '마이크를 찾지 못했어요. 마이크를 연결해 주세요.' : '마이크를 쓸 수 없어요. Windows 설정 → 개인 정보 → 마이크를 확인해 주세요.');
      return;
    }
    NZ.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = NZ.ctx.createMediaStreamSource(NZ.stream);
    NZ.analyser = NZ.ctx.createAnalyser();
    NZ.analyser.fftSize = 2048;
    NZ.buf = new Float32Array(NZ.analyser.fftSize);
    src.connect(NZ.analyser);
    NZ.count = 0; NZ.level = 0;
    $('#nzCount').textContent = '';
    $('#nzStart').textContent = '⏹ 측정 멈춤';
    $('#sgNoise').classList.add('running');
    nzLoop();
  }
  function nzStop() {
    cancelAnimationFrame(NZ.raf);
    if (NZ.stream) NZ.stream.getTracks().forEach(t => t.stop());
    if (NZ.ctx) NZ.ctx.close();
    NZ.stream = null; NZ.ctx = null;
    $('#nzStart').textContent = '🎤 측정 시작';
    $('#sgNoise').classList.remove('running', 'loud', 'alarm');
    $('#nzFill').style.width = '0%';
    $('#nzFace').textContent = '🎤';
    $('#nzLabel').textContent = '소음 측정기';
  }
  function nzLoop() {
    NZ.analyser.getFloatTimeDomainData(NZ.buf);
    let sum = 0;
    for (let i = 0; i < NZ.buf.length; i++) sum += NZ.buf[i] * NZ.buf[i];
    const rms = Math.sqrt(sum / NZ.buf.length);
    const db = 20 * Math.log10(rms + 1e-8);
    // -65dB(아주 조용) ~ -10dB(아주 시끄러움)을 0~100으로
    const target = Math.max(0, Math.min(100, (db + 65) / 55 * 100));
    NZ.level += (target - NZ.level) * (target > NZ.level ? 0.35 : 0.08);
    const lv = NZ.level, th = SG.threshold;
    $('#nzFill').style.width = lv.toFixed(1) + '%';
    const ratio = lv / th;
    const face = ratio < 0.6 ? ['😊', '조용해요'] : ratio < 0.9 ? ['🙂', '적당해요'] : ratio < 1 ? ['😐', '조금 커요'] : ['😣', '너무 시끄러워요!'];
    $('#nzFace').textContent = face[0];
    $('#nzLabel').textContent = face[1];
    $('#sgNoise').classList.toggle('loud', lv >= th);
    $('#nzFill').style.background = ratio < 0.6 ? '#40c057' : ratio < 1 ? '#fab005' : '#fa5252';
    const now = performance.now();
    if (lv >= th) {
      if (!NZ.overSince) NZ.overSince = now;
      // 1초 넘게 계속 시끄러우면 알림 (4초에 한 번까지)
      if (now - NZ.overSince > 1000 && now - NZ.lastAlarm > 4000) {
        NZ.lastAlarm = now; NZ.count++;
        $('#nzCount').textContent = `시끄러워진 횟수 ${NZ.count}번`;
        const box = $('#sgNoise'); box.classList.remove('alarm'); void box.offsetWidth; box.classList.add('alarm');
        if (SG.bell) [0, 0.25, 0.5].forEach(w => beep(1568, 0.35, 0.3, w));
      }
    } else NZ.overSince = 0;
    NZ.raf = requestAnimationFrame(nzLoop);
  }
  $('#nzStart').addEventListener('click', nzStart);
  renderSignal();

  // =====================================================
  // 칭찬 점수판
  // =====================================================
  const PR = () => state.praise;
  const GROUP_COLORS = ['#e8590c', '#1c7ed6', '#2b8a3e', '#9c36b5', '#e03131', '#0c8599', '#f08c00', '#5c7cfa'];
  function groupName(i) { return `${i + 1}모둠`; }
  function stars(n) {
    // 10점마다 🏅, 남은 점수는 ⭐ (최대 9개)
    const medals = Math.floor(Math.max(0, n) / 10), rest = Math.max(0, n) % 10;
    return '🏅'.repeat(Math.min(medals, 5)) + (medals > 5 ? `×${medals}` : '') + '⭐'.repeat(rest);
  }
  function renderPraise() {
    const P = PR();
    while (P.groupScores.length < P.groupCount) P.groupScores.push(0);
    $$('#prMode button').forEach(b => b.classList.toggle('on', b.dataset.mode === P.mode));
    $('#prSort').value = P.sort;
    $('#prReasons').innerHTML = '<span class="hint">칭찬 이유:</span>' + P.reasons.map(r =>
      `<button class="chip-btn${P.reason === r ? ' on' : ''}" data-reason="${esc(r)}">${esc(r)}</button>`).join('');
    // 목표
    const g = P.goal;
    const pct = Math.min(100, (g.progress / Math.max(1, g.target)) * 100);
    $('#prGoalNum').textContent = `${g.progress} / ${g.target}점`;
    $('#prGoalReward2').textContent = g.reward ? `→ ${g.reward}` : '';
    $('#prGoalFill').style.width = pct + '%';
    $('#prGoal').classList.toggle('done', g.progress >= g.target);
    // 카드
    let items;
    if (P.mode === 'student') {
      items = state.students.map((st, i) => ({ key: st.id, no: i + 1, name: st.name, score: P.scores[st.id] || 0,
        sub: P.groupOf[st.id] != null && P.groupOf[st.id] < P.groupCount ? groupName(P.groupOf[st.id]) : '', color: P.groupOf[st.id] != null ? GROUP_COLORS[P.groupOf[st.id] % 8] : null, absent: st.absent }));
    } else {
      items = Array.from({ length: P.groupCount }, (_, i) => ({ key: i, no: i + 1, name: groupName(i), score: P.groupScores[i] || 0,
        sub: state.students.filter(st => P.groupOf[st.id] === i).map(st => st.name).join(' · ') || '모둠원 없음', color: GROUP_COLORS[i % 8] }));
    }
    if (P.sort === 'score') items = items.slice().sort((a, b) => b.score - a.score || a.no - b.no);
    const grid = $('#prGrid');
    grid.classList.toggle('groups', P.mode === 'group');
    grid.style.setProperty('--cols', P.groupCount <= 4 ? P.groupCount : Math.ceil(P.groupCount / 2));
    grid.innerHTML = items.length ? items.map(it => `
      <div class="pr-card${it.absent ? ' absent' : ''}" data-key="${it.key}" style="${it.color ? `--gc:${it.color}` : ''}">
        <button class="pr-minus" title="−1점">−</button>
        <div class="pr-name">${esc(it.name)}</div>
        <div class="pr-score">${it.score}</div>
        <div class="pr-stars">${stars(it.score)}</div>
        ${it.sub ? `<div class="pr-sub">${esc(it.sub)}</div>` : ''}
      </div>`).join('') : '<div class="empty">학생 명단을 먼저 넣어 주세요.</div>';
    // 최근 기록
    const recent = P.log.slice(-4).reverse().map(l => {
      const who = l.kind === 'g' ? groupName(l.key) : (l.key === 'all' ? '우리 반 모두' : nameOf(l.key));
      return `<span>${esc(who)} ${l.d > 0 ? '+' : ''}${l.d}${l.reason ? ` · ${esc(l.reason)}` : ''}</span>`;
    });
    $('#prLog').innerHTML = recent.length ? '최근: ' + recent.join('') : '';
  }

  function floatText(card, text, minus) {
    if (!card) return;
    const f = document.createElement('div');
    f.className = 'pr-float' + (minus ? ' minus' : '');
    f.textContent = text;
    card.appendChild(f);
    setTimeout(() => f.remove(), 900);
    card.classList.remove('bump'); void card.offsetWidth; card.classList.add('bump');
  }
  function addPoint(kind, key, d) {
    const P = PR();
    const before = P.goal.progress;
    if (kind === 's') {
      if (d < 0 && !(P.scores[key] > 0)) return;
      P.scores[key] = (P.scores[key] || 0) + d;
    } else {
      if (d < 0 && !(P.groupScores[key] > 0)) return;
      P.groupScores[key] = (P.groupScores[key] || 0) + d;
    }
    P.goal.progress = Math.max(0, P.goal.progress + d);
    P.log.push({ kind, key, d, reason: d > 0 ? P.reason : null, t: Date.now() });
    if (P.log.length > 300) P.log.splice(0, P.log.length - 300);
    save();
    const newScore = kind === 's' ? P.scores[key] : P.groupScores[key];
    renderPraise();
    const card = $(`#prGrid .pr-card[data-key="${key}"]`);
    floatText(card, d > 0 ? `+${d}${P.reason ? ' ' + P.reason : ''}` : `${d}`, d < 0);
    if (d > 0) {
      beep(1318, 0.12, 0.2); beep(1760, 0.18, 0.18, 0.08);
      if (newScore % 10 === 0) { card && card.classList.add('medal'); beep(2093, 0.3, 0.2, 0.2); }
    }
    if (before < P.goal.target && P.goal.progress >= P.goal.target) celebrate();
  }
  function celebrate() {
    const P = PR();
    const host = document.fullscreenElement || document.body;
    const box = document.createElement('div');
    box.className = 'confetti';
    const colors = ['#ff6b6b', '#ffd43b', '#51cf66', '#339af0', '#cc5de8', '#ff922b'];
    for (let i = 0; i < 120; i++) {
      const c = document.createElement('i');
      c.style.left = Math.random() * 100 + '%';
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = Math.random() * 0.8 + 's';
      c.style.animationDuration = 2.2 + Math.random() * 1.6 + 's';
      c.style.transform = `rotate(${Math.random() * 360}deg)`;
      box.appendChild(c);
    }
    const msg = document.createElement('div');
    msg.className = 'confetti-msg';
    msg.innerHTML = `🎉 목표 달성! 🎉${P.goal.reward ? `<small>${esc(P.goal.reward)}</small>` : ''}`;
    box.appendChild(msg);
    host.appendChild(box);
    [0, 0.15, 0.3, 0.5].forEach((w, i) => beep([1047, 1319, 1568, 2093][i], 0.35, 0.25, w));
    box.addEventListener('click', () => box.remove());
    setTimeout(() => box.remove(), 6000);
  }

  $('#prGrid').addEventListener('click', e => {
    const card = e.target.closest('.pr-card'); if (!card) return;
    const P = PR();
    const kind = P.mode === 'student' ? 's' : 'g';
    const key = +card.dataset.key;
    addPoint(kind, key, e.target.closest('.pr-minus') ? -1 : 1);
  });
  $('#prGrid').addEventListener('contextmenu', e => {
    const card = e.target.closest('.pr-card'); if (!card) return;
    e.preventDefault();
    addPoint(PR().mode === 'student' ? 's' : 'g', +card.dataset.key, -1);
  });
  $('#prMode').addEventListener('click', e => {
    const b = e.target.closest('[data-mode]'); if (!b) return;
    PR().mode = b.dataset.mode; save(); renderPraise();
  });
  $('#prSort').addEventListener('change', e => { PR().sort = e.target.value; save(); renderPraise(); });
  $('#prReasons').addEventListener('click', e => {
    const b = e.target.closest('[data-reason]'); if (!b) return;
    const P = PR();
    P.reason = P.reason === b.dataset.reason ? null : b.dataset.reason;
    save(); renderPraise();
  });
  $('#prAllPlus').addEventListener('click', () => {
    const P = PR();
    const before = P.goal.progress;
    let n = 0;
    if (P.mode === 'student') state.students.forEach(st => { if (!st.absent) { P.scores[st.id] = (P.scores[st.id] || 0) + 1; n++; } });
    else for (let i = 0; i < P.groupCount; i++) { P.groupScores[i] = (P.groupScores[i] || 0) + 1; n++; }
    if (!n) return;
    P.goal.progress += n;
    P.log.push({ kind: P.mode === 'student' ? 'S' : 'G', key: 'all', d: 1, n, reason: P.reason, t: Date.now() });
    save(); renderPraise();
    $$('#prGrid .pr-card').forEach(c => { if (!c.classList.contains('absent')) floatText(c, '+1'); });
    [0, 0.1, 0.2].forEach((w, i) => beep([1047, 1319, 1568][i], 0.2, 0.2, w));
    if (before < P.goal.target && P.goal.progress >= P.goal.target) celebrate();
  });
  $('#prUndo').addEventListener('click', () => {
    const P = PR();
    const l = P.log.pop();
    if (!l) { toast('되돌릴 기록이 없어요.'); return; }
    if (l.key === 'all') {
      if (l.kind === 'S') state.students.forEach(st => { if (P.scores[st.id] > 0 && !st.absent) P.scores[st.id] -= 1; });
      else for (let i = 0; i < P.groupCount; i++) if (P.groupScores[i] > 0) P.groupScores[i] -= 1;
      P.goal.progress = Math.max(0, P.goal.progress - (l.n || 0));
    } else if (l.kind === 's') {
      P.scores[l.key] = Math.max(0, (P.scores[l.key] || 0) - l.d);
      P.goal.progress = Math.max(0, P.goal.progress - l.d);
    } else {
      P.groupScores[l.key] = Math.max(0, (P.groupScores[l.key] || 0) - l.d);
      P.goal.progress = Math.max(0, P.goal.progress - l.d);
    }
    save(); renderPraise();
    toast('방금 준 점수를 되돌렸어요.');
  });

  // 설정
  function renderPraiseSetup() {
    const P = PR();
    $('#prGoalTarget').value = P.goal.target;
    $('#prGoalReward').value = P.goal.reward;
    $('#prReasonsIn').value = P.reasons.join(', ');
    $('#prGroupCount').innerHTML = [2, 3, 4, 5, 6, 7, 8].map(n => `<option ${n === P.groupCount ? 'selected' : ''}>${n}</option>`).join('');
    const opts = gi => `<option value="">-</option>` + Array.from({ length: P.groupCount }, (_, i) =>
      `<option value="${i}" ${gi === i ? 'selected' : ''}>${groupName(i)}</option>`).join('');
    $('#prMember').innerHTML = state.students.map(st =>
      `<label class="pm-row" style="--gc:${P.groupOf[st.id] != null ? GROUP_COLORS[P.groupOf[st.id] % 8] : '#ccc'}"><span>${esc(st.name)}</span><select data-id="${st.id}">${opts(P.groupOf[st.id])}</select></label>`).join('');
  }
  $('#prSetupBtn').addEventListener('click', () => { $('#prSetup').classList.toggle('hidden'); renderPraiseSetup(); });
  $('#prSetupDone').addEventListener('click', () => { $('#prSetup').classList.add('hidden'); renderPraise(); });
  $('#prGoalTarget').addEventListener('change', e => { PR().goal.target = Math.max(5, +e.target.value || 100); save(); renderPraise(); });
  $('#prGoalReward').addEventListener('input', e => { PR().goal.reward = e.target.value; save(); renderPraise(); });
  $('#prGoalReset').addEventListener('click', () => {
    if (!confirm('우리 반 목표 점수를 0부터 다시 모을까요? (학생·모둠 점수는 그대로예요)')) return;
    PR().goal.progress = 0; save(); renderPraise();
  });
  $('#prReasonsIn').addEventListener('change', e => {
    const P = PR();
    P.reasons = e.target.value.split(/[,，]/).map(x => x.trim()).filter(Boolean).slice(0, 10);
    if (!P.reasons.includes(P.reason)) P.reason = null;
    save(); renderPraise();
  });
  $('#prGroupCount').addEventListener('change', e => {
    const P = PR();
    P.groupCount = +e.target.value;
    Object.keys(P.groupOf).forEach(id => { if (P.groupOf[id] >= P.groupCount) delete P.groupOf[id]; });
    save(); renderPraiseSetup(); renderPraise();
  });
  $('#prGroupRandom').addEventListener('click', () => {
    const P = PR();
    if (Object.keys(P.groupOf).length && !confirm('지금 모둠을 지우고 무작위로 다시 나눌까요?')) return;
    P.groupOf = {};
    shuffle(state.students).forEach((st, i) => { P.groupOf[st.id] = i % P.groupCount; });
    save(); renderPraiseSetup(); renderPraise();
    toast(`${P.groupCount}모둠으로 나눴어요.`);
  });
  $('#prMember').addEventListener('change', e => {
    const sel = e.target.closest('select'); if (!sel) return;
    const P = PR();
    if (sel.value === '') delete P.groupOf[sel.dataset.id]; else P.groupOf[sel.dataset.id] = +sel.value;
    save(); renderPraiseSetup(); renderPraise();
  });
  $('#prResetStudents').addEventListener('click', () => {
    if (!confirm('학생 점수를 모두 0으로 할까요?')) return;
    PR().scores = {}; PR().log = PR().log.filter(l => l.kind === 'g' || l.kind === 'G'); save(); renderPraise();
  });
  $('#prResetGroups').addEventListener('click', () => {
    if (!confirm('모둠 점수를 모두 0으로 할까요?')) return;
    PR().groupScores = []; PR().log = PR().log.filter(l => l.kind === 's' || l.kind === 'S'); save(); renderPraise();
  });
  $('#prFull').addEventListener('click', () => {
    const el = $('#prStage');
    if (el.requestFullscreen) el.requestFullscreen().catch(() => el.classList.add('pseudo-full'));
    else el.classList.add('pseudo-full');
  });
  $('#prExit').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    $('#prStage').classList.remove('pseudo-full');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#prStage').classList.remove('pseudo-full'); });

  // ---------------- 시작 ----------------
  updateBrand();
  renderSeats();
  renderPickIdle();
})();
