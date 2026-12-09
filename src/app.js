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
      seats: { rows: 4, cols: 6, layout: [], fixed: {}, prev: null, pairHistory: [], teacherView: false, duty: {},
        dutyList: ['교실 앞쪽 쓸기', '교실 뒤쪽 쓸기', '칠판 지우기', '분리수거함 정리', '창틀 닦기', '청소 검사 당번'],
        rules: { history: 2, avoidSame: true, apart: [], front: [] }, keepOrder: true },
      pick: { count: 1, picked: [], excludeAbsent: true, noRepeat: false, unit: 'student', view: 'slot', numOnly: false, pickedGroups: [] },
      timer: { total: 300, sound: true, warn1: false, style: 'ring' },
      clean: { areas: JSON.parse(JSON.stringify(window.DEFAULT_CLEAN_AREAS || [])), plans: {}, mode: 'week' },
      today: {
        timetable: [[], [], [], [], []],
        periods: JSON.parse(JSON.stringify(window.DEFAULT_PERIODS || [])),
        lunch: { ...(window.DEFAULT_LUNCH || { after: 4, start: '12:10', end: '13:00' }) },
        days: {},
        scene: 'auto', morningTodo: '', events: [], alarms: [],
        meal: { office: '', school: '', schoolName: '', days: {}, show: true, key: '', fetched: 0 }
      },
      signal: { act: 0, lamp: null, show: { act: true, light: true, noise: true }, threshold: 70, bell: true, thresholds: {}, quietBest: { day: '', sec: 0 } },
      ui: { hidden: [] }, markDay: '',
      roles: {
        jobs: ['배움공책 나눠 주기', '우유 나르기', '칠판 정리', '공기청정기 켜기', '창문 열기·닫기', '불 끄기', '책꽂이 정리',
          '화분 물 주기', '분리수거', '급식 돕기', '알림장 확인', '심부름', '신발장 정리', '컴퓨터 끄기', '사물함 정리',
          '체육 도구 챙기기', '학급문고 정리', '게시판 정리', '줄 반장', '출석 확인', '교실 문 닫기', '휴지 줍기', '모둠 바구니 정리']
          .map(name => ({ name, count: 1 })),
        method: 'rotate', period: 'month', assign: [], history: [], startedAt: 0, check: false, done: null
      },
      submit: { items: [], cur: null, onlyMissing: false, nextId: 1 },
      praise: {
        mode: 'student', sort: 'no', scores: {}, groupCount: 6, groupScores: [], groupOf: {},
        goal: { target: 100, reward: '', progress: 0, stages: [] },
        reasons: ['친절', '협동', '노력', '정리정돈', '발표'], reason: null, log: [],
        coop: true, showMinus: false, reasonPop: true
      }
    };
  }

  // 자료는 이 컴퓨터 브라우저 저장소와 자료 파일(설치한 프로그램) 두 곳에 함께 저장해요.
  // 학교 복원 프로그램이 저장소를 되돌려도, 자료 파일이 더 새로우면 파일을 써요.
  const META_KEY = 'woori-helper-meta';
  let thisComputer = '';
  function pickStartData() {
    let localRaw = null, localAt = 0;
    try {
      localRaw = localStorage.getItem(STORE_KEY);
      localAt = Date.parse((JSON.parse(localStorage.getItem(META_KEY) || '{}')).savedAt || '') || 0;
    } catch (e) { /* 없음 */ }
    if (!hasApp || !window.helper.loadDataSync) return localRaw;
    let info = null;
    try { info = window.helper.loadDataSync(); } catch (e) { info = null; }
    if (!info) return localRaw;
    thisComputer = info.computer || '';
    const f = info.file;
    if (!f) return localRaw;
    const fileAt = Date.parse(f.savedAt || '') || 0;
    if (localRaw && fileAt <= localAt) return localRaw;
    let st;
    try { const d = JSON.parse(f.text); st = d.state || d; } catch (e) { return localRaw; }
    if (localRaw && localAt && f.computer && f.computer !== thisComputer) {
      const when = new Date(fileAt).toLocaleString('ko-KR');
      if (!confirm(`다른 컴퓨터(${f.computer})에서 ${when}에 저장한 더 새로운 자료가 있어요.\n그 자료를 불러올까요?\n\n[취소]를 누르면 이 컴퓨터의 자료를 그대로 써요.`)) return localRaw;
    }
    return JSON.stringify(st);
  }

  function load(rawIn) {
    try {
      const raw = rawIn !== undefined ? rawIn : localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      const data = JSON.parse(raw);
      const base = defaultState();
      return {
        ...base,
        ...data,
        seats: { ...base.seats, ...(data.seats || {}), rules: { ...base.seats.rules, ...((data.seats || {}).rules || {}) } },
        pick: { ...base.pick, ...(data.pick || {}) },
        timer: { ...base.timer, ...(data.timer || {}) },
        clean: { ...base.clean, ...(data.clean || {}) },
        today: { ...base.today, ...(data.today || {}), meal: { ...base.today.meal, ...((data.today || {}).meal || {}) } },
        signal: { ...base.signal, ...(data.signal || {}) },
        ui: { ...base.ui, ...(data.ui || {}) },
        roles: { ...base.roles, ...(data.roles || {}) },
        submit: { ...base.submit, ...(data.submit || {}) },
        praise: { ...base.praise, ...(data.praise || {}), goal: { ...base.praise.goal, ...((data.praise || {}).goal || {}) } }
      };
    } catch (e) {
      return defaultState();
    }
  }

  let state = load(pickStartData());
  let fileTimer = null, filePending = false;
  function filePayload() {
    return JSON.stringify({ app: 'woori-class-helper', version: 1, savedAt: new Date().toISOString(), computer: thisComputer, state });
  }
  function save() {
    const at = new Date().toISOString();
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      localStorage.setItem(META_KEY, JSON.stringify({ savedAt: at }));
    } catch (e) { toast('저장하지 못했어요: ' + e.message); }
    if (hasApp && window.helper.saveData) {
      filePending = true;
      clearTimeout(fileTimer);
      fileTimer = setTimeout(flushFile, 700);
    }
  }
  let fileWarned = false;
  function flushFile() {
    if (!filePending) return;
    filePending = false;
    window.helper.saveData(filePayload()).then(r => {
      if (r && !r.ok && !fileWarned) { fileWarned = true; toast('자료 파일에 저장하지 못했어요. 설정에서 자료 폴더를 확인해 주세요.'); }
    });
  }
  window.addEventListener('beforeunload', () => {
    if (filePending && hasApp && window.helper.saveDataSync) { filePending = false; window.helper.saveDataSync(filePayload()); }
  });
  // 처음 켰는데 자료 파일이 아직 없으면 바로 만들기
  if (hasApp && window.helper.saveData) save();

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
  async function saveTextFile(name, text, label, ext) {
    if (hasApp && window.helper.saveTextFile) {
      const r = await window.helper.saveTextFile(name, text, label, ext);
      if (r && r.ok) toast('파일을 저장했어요.');
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = name;
    a.click();
  }
  function updateBrand() {
    $('#brandSub').textContent = `학생 ${state.students.length}명`;
  }

  // ---------------- 탭 ----------------
  let currentTab = 'seats';
  $$('.nav-btn').forEach(btn => btn.addEventListener('click', () => showTab(btn.dataset.tab)));
  function showTab(tab) {
    if (currentTab === 'seats' && tab !== 'seats' && activity) seatsHardReset();
    currentTab = tab;
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + tab));
    if (tab === 'seats' && !activity) renderSeats();
    if (tab === 'roster') renderRoster();
    if (tab === 'clean') renderClean();
    if (tab === 'pick') renderPickIdle();
    if (tab === 'board') refreshShortcutStatus();
    if (tab === 'today') renderToday();
    if (tab === 'signal') renderSignal();
    if (tab === 'praise') renderPraise();
    if (tab === 'roles') renderRoles();
    if (tab === 'submit') renderSubmit();
  }

  // =====================================================
  // 자리 바꾸기 (3D 교실)
  // =====================================================
  const AVATARS = ['🐻', '🐰', '🦊', '🐼', '🐯', '🐨', '🐸', '🐵', '🐧', '🐤', '🦁', '🐶', '🐱', '🐹', '🐮', '🐷', '🦄', '🐙', '🦉', '🐳', '🦒', '🐢', '🦔', '🐝'];
  const avatarOf = id => AVATARS[(id * 7 + 3) % AVATARS.length];
  const SEAT = { editing: false, editMode: 'desk', duty: null, clickMode: 'fix', swapSel: null };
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
    const duty = {};
    Object.keys(S.duty || {}).forEach(k => { if (+k < n && S.desks[+k] && S.duty[k]) duty[k] = S.duty[k]; });
    S.duty = duty;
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
      cols = Math.min(12, Math.max(n - 18, n > 14 ? 9 : n > 8 ? 7 : 5));
      rows = Math.max(3, Math.ceil((n - (cols - 2)) / 2));
      desk = (r, c) => c === 0 || c === cols - 1 || r === rows - 1;
    }
    rows = Math.min(10, Math.max(1, rows)); cols = Math.min(12, Math.max(1, cols));
    // 지금 앉은 순서(앞줄 왼쪽부터) 그대로 새 책상에 옮기기
    const order = (S.keepOrder && !silent && Array.isArray(S.layout)) ? S.layout.filter(v => v != null) : [];
    S.rows = rows; S.cols = cols;
    S.desks = Array.from({ length: rows * cols }, (_, i) => desk(Math.floor(i / cols), i % cols));
    S.layout = []; S.fixed = {}; S.duty = {}; S.prev = null;
    if (order.length) {
      let k = 0;
      S.layout = S.desks.map(d => (d && k < order.length ? order[k++] : null));
    } else S.pairHistory = [];
    normalizeSeats();
    save();
    if (!silent) { renderSeats(); toast('학생 수에 맞춰 책상을 놓았어요.'); }
  }

  function resizeSeats(rows, cols) {
    const S = SS();
    const oldCols = S.cols, old = S.layout.slice(), oldDesk = (S.desks || []).slice();
    const n = rows * cols;
    const layout = new Array(n).fill(null), desks = new Array(n).fill(true), fixed = {};
    for (let i = 0; i < old.length; i++) {
      const r = Math.floor(i / oldCols), c = i % oldCols;
      if (r >= rows || c >= cols) continue;
      const dest = r * cols + c;
      layout[dest] = old[i];
      desks[dest] = oldDesk[i] !== false;
      if (S.fixed[i]) fixed[dest] = true;
    }
    S.rows = rows; S.cols = cols; S.layout = layout; S.desks = desks; S.fixed = fixed; S.prev = null;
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

  // 대각선까지 붙어 있는지 (떼어 앉힐 학생용)
  function touching(i, j) {
    const a = rcOf(i), b = rcOf(j);
    return Math.abs(a.r - b.r) <= 1 && Math.abs(a.c - b.c) <= 1;
  }
  // 책상이 있는 앞쪽 두 줄
  function frontRows() {
    const S = SS(), rows = [];
    for (let r = 0; r < S.rows && rows.length < 2; r++) {
      if (S.desks.slice(r * S.cols, (r + 1) * S.cols).some(Boolean)) rows.push(r);
    }
    return new Set(rows);
  }

  function makeNewLayout() {
    const S = SS();
    const R = S.rules || {};
    const n = cellCount();
    const ids = new Set(state.students.map(s => s.id));
    const fixedIdx = Object.keys(S.fixed).map(Number).filter(i => S.layout[i] != null);
    const fixedIds = new Set(fixedIdx.map(i => S.layout[i]));
    const movers = state.students.map(s => s.id).filter(id => !fixedIds.has(id));
    const freeSeats = [];
    for (let i = 0; i < n; i++) if (S.desks[i] && !S.fixed[i]) freeSeats.push(i);
    if (movers.length > freeSeats.length) return null;
    const fr = frontRows();
    // 남는 책상은 뒤쪽에
    const ordered = freeSeats.map(i => ({ i, r: Math.floor(i / S.cols), k: Math.random() }))
      .sort((a, b) => a.r - b.r || a.k - b.k).slice(0, movers.length).map(o => o.i);
    const H = Math.max(1, Math.min(4, R.history || 2));
    const recent = new Set([...neighborsOf(S.layout), ...(S.pairHistory || []).slice(0, H).flat()]);
    const apart = (R.apart || []).filter(([a, b]) => ids.has(a) && ids.has(b));
    const front = new Set((R.front || []).filter(id => ids.has(id)));
    const before = S.layout.slice();
    const BIG = 100000;
    const scoreOf = layout => {
      let score = 0;
      for (const p of neighborsOf(layout)) if (recent.has(p)) score += n + 1;
      const where = new Map();
      layout.forEach((id, i) => {
        if (id == null) return;
        where.set(id, i);
        if (before[i] === id && !S.fixed[i]) score += R.avoidSame !== false ? 3 * (n + 1) : 1;
        if (front.has(id) && !fr.has(Math.floor(i / S.cols))) score += BIG;
      });
      for (const [a, b] of apart) if (where.has(a) && where.has(b) && touching(where.get(a), where.get(b))) score += BIG;
      return score;
    };
    const build = perm => {
      const layout = new Array(n).fill(null);
      fixedIdx.forEach(i => { layout[i] = S.layout[i]; });
      ordered.forEach((seat, k) => { layout[seat] = perm[k]; });
      return layout;
    };
    // 앞줄 학생은 앞쪽 자리부터 채우기
    const frontSlots = ordered.map((seat, k) => (fr.has(Math.floor(seat / S.cols)) ? k : -1)).filter(k => k >= 0);
    const randomPerm = () => {
      const perm = new Array(ordered.length);
      const fm = shuffle(movers.filter(id => front.has(id)));
      const rest = shuffle(movers.filter(id => !front.has(id)));
      const slots = shuffle(frontSlots);
      fm.forEach((id, k) => { if (k < slots.length) perm[slots[k]] = id; else rest.push(id); });
      for (let k = 0; k < perm.length; k++) if (perm[k] == null) perm[k] = rest.shift();
      return perm;
    };
    let best = null, bestScore = Infinity, bestPerm = null;
    for (let t = 0; t < 300 && bestScore > 0; t++) {
      const perm = randomPerm();
      const sc = scoreOf(build(perm));
      if (sc < bestScore) { bestScore = sc; bestPerm = perm; }
    }
    // 두 자리씩 바꿔 보며 더 낫게
    for (let t = 0; t < 4000 && bestScore > 0 && bestPerm.length > 1; t++) {
      const a = Math.floor(Math.random() * bestPerm.length), b = Math.floor(Math.random() * bestPerm.length);
      if (a === b) continue;
      const perm = bestPerm.slice();
      [perm[a], perm[b]] = [perm[b], perm[a]];
      const sc = scoreOf(build(perm));
      if (sc <= bestScore) { bestScore = sc; bestPerm = perm; }
    }
    best = build(bestPerm || []);
    return { layout: best, repeats: Math.floor((bestScore % BIG) / (n + 1)), broken: Math.floor(bestScore / BIG) };
  }

  // 바닥 좌표와 화면 좌표를 분리합니다. 창 크기가 바뀌어도 걷던 경로는 그대로입니다.
  const ROW_DEPTH = 76, WALL = 70;
  const room = $('#seatRoom');
  const pawnEls = new Map();
  let scene;
  let activity = null;

  function measureRoom() {
    const S = SS();
    const columnWidths = Array.from({ length: S.cols }, (_, c) => {
      const hasDesk = S.desks.some((desk, i) => desk && i % S.cols === c);
      return (hasDesk || SEAT.editing) ? 110 : 48;
    });
    const gridWidth = columnWidths.reduce((total, width) => total + width, 0);
    const queue = activity?.line || [];
    const queueColumns = Math.min(10, Math.ceil(Math.sqrt(queue.length * 3)));
    const width = Math.max(490, gridWidth + 110, queueColumns * 112 + 70);
    let x = (width - gridWidth) / 2;
    const centers = columnWidths.map(w => { x += w; return x - w / 2; });
    const perLine = Math.max(1, Math.floor((width - 70) / 112));
    const queueDepth = queue.length ? 20 + Math.ceil(queue.length / perLine) * 43 : 0;
    const front = queueDepth + 26;
    const depth = front + S.rows * ROW_DEPTH + 22;
    const floorTop = S.teacherView ? 40 : WALL;
    return { width, centers, front, perLine, depth, floorTop, height: depth + WALL + 8 + (S.teacherView ? 40 : 0) };
  }

  // 정면 벽에 가까울수록 좌우 폭이 좁아지는 사다리꼴 투영.
  function project(x, y) {
    const { width, depth } = scene;
    if (SS().teacherView) { x = width - x; y = depth - y; }
    return {
      x: width / 2 + (x - width / 2) * (.90 + .10 * y / depth),
      y: scene.floorTop + y
    };
  }

  function deskCenter(i) {
    const { r, c } = rcOf(i);
    return { x: scene.centers[c], y: scene.front + (r + .5) * ROW_DEPTH };
  }

  function queuePoint(slot) {
    const row = Math.floor(slot / scene.perLine);
    const count = Math.min(scene.perLine, activity.line.length - row * scene.perLine);
    return {
      x: scene.width / 2 + (slot % scene.perLine - (count - 1) / 2) * 112,
      y: 37 + row * 43
    };
  }

  function fitRoom() {
    if (!scene || !seatStage.clientHeight || !seatStage.clientWidth) return;
    const scale = Math.min((seatStage.clientWidth - 18) / scene.width,
      (seatStage.clientHeight - 18) / scene.height);
    room.style.setProperty('--seat-hit', (44.1 / scale) + 'px');
    room.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
  }
  new ResizeObserver(fitRoom).observe(seatStage);

  function position(el, point) {
    const p = project(point.x, point.y);
    el.style.left = p.x + 'px';
    el.style.top = p.y + 'px';
  }

  function renderSeats() {
    normalizeSeats();
    const S = SS();
    scene = measureRoom();
    // 터치 가능한 책상은 인접한 줄과 누름 영역이 겹치지 않게 합니다.
    seatStage.style.minHeight = activity ? '' : Math.ceil(scene.height * 44.1 / ROW_DEPTH + 18) + 'px';
    room.style.width = scene.width + 'px';
    room.style.height = scene.height + 'px';
    room.style.setProperty('--wall-y', (S.teacherView ? scene.depth + scene.floorTop : 0) + 'px');
    room.style.setProperty('--floor-y', scene.floorTop + 'px');
    room.style.setProperty('--depth', scene.depth + 'px');
    seatStage.classList.toggle('teacher', !!S.teacherView);
    seatStage.classList.toggle('editing', SEAT.editing);
    $('#seatRows').value = S.rows;
    $('#seatCols').value = S.cols;
    $('#seatView').textContent = S.teacherView ? '학생 시점으로 보기' : '교사 시점으로 보기';
    const desks = document.createDocumentFragment();
    if (activity?.line) {
      const line = document.createElement('div');
      line.className = 'wait-zone';
      line.innerHTML = '<span>줄 서는 곳</span>';
      line.style.height = (scene.front - 10) + 'px';
      line.style.top = (scene.floorTop + (S.teacherView ? scene.depth - scene.front + 5 : 5)) + 'px';
      desks.appendChild(line);
    }
    const focusedDesk = seatFloor.contains(document.activeElement) ? document.activeElement.dataset.idx : null;
    for (let i = 0; i < cellCount(); i++) {
      if (!S.desks[i] && !SEAT.editing) continue;
      const desk = document.createElement('button');
      desk.type = 'button';
      desk.className = S.desks[i] ? 'desk3d' : 'tile-empty';
      desk.dataset.idx = i;
      const name = S.layout[i] != null ? nameOf(S.layout[i]) : '';
      const { r, c } = rcOf(i);
      desk.title = name;
      desk.setAttribute('aria-label', (r + 1) + '줄 ' + (c + 1) + '칸 · ' + (name || (S.desks[i] ? '빈 책상' : '통로')));
      desk.classList.toggle('fixed', !!S.fixed[i]);
      desk.classList.toggle('sel', SEAT.swapSel === i);
      desk.disabled = !!activity;
      if (S.desks[i]) desk.innerHTML = '<i class="chair"></i><i class="desktop"></i>' + (S.fixed[i] ? '<b class="pin">📌</b>' : '') +
        (S.duty[i] ? `<b class="duty-tag" title="${esc(S.duty[i])}">🧹 ${esc(S.duty[i])}</b>` : '');
      if (S.duty[i]) desk.classList.add('has-duty');
      position(desk, deskCenter(i));
      desks.appendChild(desk);
    }
    seatFloor.replaceChildren(desks);
    if (focusedDesk != null) seatFloor.querySelector('[data-idx="' + focusedDesk + '"]')?.focus({ preventScroll: true });
    const queued = new Set(activity?.queue || []);
    const alive = new Set();
    S.layout.forEach((id, idx) => {
      if (id == null) return;
      alive.add(id);
      let pawn = pawnEls.get(id);
      if (!pawn) {
        pawn = document.createElement('div');
        pawn.dataset.id = id;
        pawn.innerHTML = '<span class="pawn-face"></span><span class="pawn-name"></span>';
        room.appendChild(pawn);
        pawnEls.set(id, pawn);
      }
      const student = byId(id);
      pawn.className = 'pawn';
      pawn.classList.toggle('waiting', queued.has(id));
      pawn.classList.toggle('absent', student.absent);
      pawn.classList.toggle('fixed', !!S.fixed[idx]);
      pawn.classList.toggle('sel', SEAT.swapSel === idx);
      pawn.firstElementChild.textContent = avatarOf(id);
      pawn.lastElementChild.textContent = student.name;
      position(pawn, queued.has(id) ? queuePoint(activity.line.indexOf(id)) : deskCenter(idx));
    });
    for (const [id, el] of pawnEls) if (!alive.has(id)) { el.remove(); pawnEls.delete(id); }
    const fixed = Object.keys(S.fixed).length, count = deskCount(), shortage = state.students.length - count;
    $('#seatInfo').textContent = '책상 ' + count + '개 · 학생 ' + state.students.length + '명' +
      (fixed ? ' · 고정 ' + fixed + '자리' : '') + (shortage > 0 ? ' · 책상 ' + shortage + '개를 더 놓아 주세요.' : '');
    $('#seatEditInfo').textContent = SEAT.editMode === 'duty'
      ? (SEAT.duty ? `책상을 누르면 '${SEAT.duty}'을(를) 붙여요. 다시 누르면 떼어요.` : '위에서 붙일 청소 구역이나 역할을 고르세요.')
      : '책상 ' + count + '개 / 학생 ' + state.students.length + '명 · 칸을 누르면 책상을 놓거나 빼요.';
    fitRoom();
  }

  // 노드는 각 책상 뒤의 가로 통로에 있습니다. 세로로는 빈 칸과 양옆 통로를 이용합니다.
  // 책상을 모두 채운 배치에서도 양옆 통로를 돌아 모든 의자에 도착할 수 있습니다.
  function aislePath(from, to) {
    const { rows, cols, desks } = SS();
    const key = (r, c) => (r + 1) * (cols + 2) + c + 1;
    const target = key(to.r, to.c);
    const queue = [from], previous = new Map([[key(from.r, from.c), null]]);
    for (let head = 0; head < queue.length; head++) {
      const { r, c } = queue[head], here = key(r, c);
      if (here === target) break;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr < -1 || nr >= rows || nc < -1 || nc > cols) continue;
        if (dr && c >= 0 && c < cols && desks[Math.max(nr, r) * cols + c]) continue;
        const next = key(nr, nc);
        if (previous.has(next)) continue;
        previous.set(next, here);
        queue.push({ r: nr, c: nc });
      }
    }
    const path = [];
    for (let k = target; k != null; k = previous.get(k)) {
      const c = k % (cols + 2) - 1, row = Math.floor(k / (cols + 2));
      const x = c < 0 ? 48 : c === cols ? scene.width - 48 : scene.centers[c];
      path.unshift({ x, y: scene.front + row * ROW_DEPTH });
    }
    return path;
  }

  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  async function walkTo(run, id, fromIdx, toIdx, delay = 0) {
    const el = pawnEls.get(id);
    if (fromIdx === toIdx) return;
    const waiting = fromIdx == null;
    const start = waiting ? queuePoint(run.line.indexOf(id)) : deskCenter(fromIdx);
    const end = deskCenter(toIdx);
    let startCell;
    if (waiting) {
      const nearest = scene.centers.reduce((best, x, i) =>
        Math.abs(x - start.x) < Math.abs(scene.centers[best] - start.x) ? i : best, 0);
      startCell = { r: -1, c: nearest };
    } else startCell = rcOf(fromIdx);
    const path = [start, ...aislePath(startCell, rcOf(toIdx)), end];
    const points = path.map(p => project(p.x, p.y));
    let distance = 0;
    const frames = points.map((p, i) => {
      if (i) distance += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
      return { left: p.x + 'px', top: p.y + 'px', offset: distance };
    });
    frames.forEach(f => { f.offset /= distance; });
    el.classList.remove('waiting', 'sit');
    el.classList.add('walking');
    const animation = el.animate(frames, {
      duration: reducedMotion() ? 1 : Math.max(420, Math.min(3300, distance * (run.bulk ? 1.6 : 2.9))),
      delay: reducedMotion() ? 0 : delay, fill: 'both', easing: 'linear'
    });
    try {
      await animation.finished;
    } catch (error) {
      if (error.name !== 'AbortError') throw error;
      return;
    }
    if (activity !== run) return;
    position(el, end);
    animation.cancel();
    el.classList.remove('walking');
    el.classList.add('sit');
    if (!run.bulk) beep(784, .10, .12);
  }

  function syncSeatControls() {
    const run = activity, session = !!run?.line;
    for (const id of ['seatShuffle','seatAllAtOnce','seatEditBtn','seatView','seatUndo','seatUnfix']) {
      $('#' + id).disabled = !!run;
    }
    $$('#seatClickMode button').forEach(b => { b.disabled = !!run; });
    $('#seatSession').classList.toggle('hidden', !session);
    seatStage.classList.toggle('running', !!run);
    if (session) {
      $('#seatRemain').textContent = run.queue.length ? '줄 선 학생 ' + run.queue.length + '명' : '자리에 앉는 중…';
      $('#seatNext').disabled = $('#seatRest').disabled = run.busy || !run.queue.length;
    }
  }

  function finishRun(run) {
    if (run !== activity) return;
    activity = null;
    syncSeatControls();
    renderSeats();
    if (run.repeats != null) {
      beep(784, .12, .12); beep(1046, .16, .12, .13);
      toast(run.broken ? '모두 앉았어요. 자리 조건을 다 지킬 수 없어서 ' + run.broken + '곳은 조건과 달라요.'
        : run.repeats ? '모두 앉았어요! 지난 짝과 다시 붙은 곳이 ' + run.repeats + '곳 있어요.' : '모두 새 자리에 앉았어요! 🎉');
    }
  }

  function beginShuffle(oneByOne) {
    if (activity) return;
    if (SEAT.editing) setEditing(false);
    if (!state.students.length) { toast('학생 명단을 먼저 넣어 주세요.'); return; }
    const S = SS(), result = makeNewLayout();
    if (!result) { toast('책상이 모자라요. 자리 배치에서 책상을 늘려 주세요.'); return; }
    const movers = shuffle(result.layout.filter((id, i) => id != null && !S.fixed[i]));
    if (!movers.length) { toast('모든 자리가 고정되어 있어요.'); return; }
    const before = S.layout.slice();
    S.prev = before;
    S.layout = result.layout;
    S.pairHistory = [neighborsOf(result.layout), ...(S.pairHistory || [])].slice(0, 5);
    SEAT.swapSel = null;
    save();
    const run = activity = { repeats: result.repeats, broken: result.broken, bulk: !oneByOne, busy: false };
    if (oneByOne) {
      run.line = movers.slice();
      run.queue = shuffle(movers);
    }
    syncSeatControls();
    renderSeats();
    if (!oneByOne) {
      Promise.all(movers.map((id, i) => walkTo(run, id, before.indexOf(id), S.layout.indexOf(id), (i % 7) * 45)))
        .then(() => finishRun(run));
    }
  }

  async function seatNext(all) {
    const run = activity;
    if (!run?.queue?.length || run.busy) return;
    run.busy = true;
    run.bulk = all;
    const ids = run.queue.splice(0, all ? run.queue.length : 1);
    syncSeatControls();
    if (!all) $('#seatRemain').textContent = nameOf(ids[0]) + ' · 자리로 가는 중';
    await Promise.all(ids.map((id, k) => walkTo(run, id, null, SS().layout.indexOf(id), k * 65)));
    if (activity !== run) return;
    run.busy = false;
    if (run.queue.length) syncSeatControls();
    else finishRun(run);
  }

  $('#seatShuffle').addEventListener('click', () => beginShuffle(true));
  $('#seatAllAtOnce').addEventListener('click', () => beginShuffle(false));
  $('#seatNext').addEventListener('click', () => seatNext(false));
  $('#seatRest').addEventListener('click', () => seatNext(true));
  seatStage.addEventListener('click', () => seatNext(false));
  document.addEventListener('keydown', e => {
    if (currentTab !== 'seats' || !activity?.line || e.repeat) return;
    if (e.target.closest('button:enabled') && (e.key === 'Enter' || e.code === 'Space')) return;
    if (e.code === 'Space' || e.key === 'ArrowRight' || e.key === 'Enter') {
      e.preventDefault();
      seatNext(false);
    }
  });

  // ---------- 누르기: 고정 / 맞바꾸기 / 배치 편집 ----------
  seatFloor.addEventListener('click', e => {
    if (activity) return;
    const S = SS();
    const deskEl = e.target.closest('.desk3d, .tile-empty');
    if (!deskEl) return;
    const idx = +deskEl.dataset.idx;
    if (SEAT.editing && SEAT.editMode === 'duty') {
      if (!S.desks[idx]) return;
      if (!SEAT.duty) { toast('먼저 붙일 청소 구역이나 역할을 고르세요.'); return; }
      if (S.duty[idx] === SEAT.duty) delete S.duty[idx]; else S.duty[idx] = SEAT.duty;
      save(); renderSeats();
      return;
    }
    if (SEAT.editing) {
      S.desks[idx] = !S.desks[idx];
      S.prev = null;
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
    const run = activity = { bulk: true };
    syncSeatControls();
    const jobs = [];
    if (ida != null) jobs.push(walkTo(run, ida, a, b));
    if (idb != null) jobs.push(walkTo(run, idb, b, a));
    Promise.all(jobs).then(() => finishRun(run));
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
    if (!on) $('#seatRules').classList.add('hidden');
    renderDutyBar();
    renderSeats();
  }

  // ---------- 책상 칸에 청소 구역·역할 붙이기 ----------
  function dutyNames() {
    const S = SS();
    const names = [...(S.dutyList || [])];
    Object.values(S.duty).forEach(d => { if (!names.includes(d)) names.push(d); });
    return names;
  }
  function renderDutyBar() {
    $$('#seatEditMode button').forEach(b => b.classList.toggle('on', b.dataset.em === SEAT.editMode));
    $('#seatDutyBar').classList.toggle('hidden', SEAT.editMode !== 'duty');
    const used = {};
    Object.values(SS().duty).forEach(d => { used[d] = (used[d] || 0) + 1; });
    $('#seatDutyList').innerHTML = dutyNames().map(d =>
      `<button class="chip-btn${SEAT.duty === d ? ' on' : ''}" data-duty="${esc(d)}">${esc(d)}${used[d] ? ` <small>${used[d]}</small>` : ''}</button>`).join('');
  }
  $('#seatEditMode').addEventListener('click', e => {
    const b = e.target.closest('[data-em]'); if (!b) return;
    SEAT.editMode = b.dataset.em;
    renderDutyBar(); renderSeats();
  });
  $('#seatDutyList').addEventListener('click', e => {
    const b = e.target.closest('[data-duty]'); if (!b) return;
    SEAT.duty = SEAT.duty === b.dataset.duty ? null : b.dataset.duty;
    renderDutyBar(); renderSeats();
  });
  function addDuty() {
    const v = $('#seatDutyNew').value.trim();
    if (!v) return;
    const S = SS();
    if (!S.dutyList.includes(v)) S.dutyList.push(v);
    SEAT.duty = v;
    $('#seatDutyNew').value = '';
    save(); renderDutyBar(); renderSeats();
  }
  $('#seatDutyAdd').addEventListener('click', addDuty);
  $('#seatDutyNew').addEventListener('keydown', e => { if (e.key === 'Enter') addDuty(); });
  $('#seatDutyRemove').addEventListener('click', () => {
    const S = SS();
    if (!SEAT.duty) { toast('목록에서 지울 이름을 먼저 고르세요.'); return; }
    if (!confirm(`'${SEAT.duty}'을(를) 목록과 모든 책상에서 지울까요?`)) return;
    S.dutyList = S.dutyList.filter(d => d !== SEAT.duty);
    Object.keys(S.duty).forEach(k => { if (S.duty[k] === SEAT.duty) delete S.duty[k]; });
    SEAT.duty = null;
    save(); renderDutyBar(); renderSeats();
  });
  $('#seatDutyClear').addEventListener('click', () => {
    if (!Object.keys(SS().duty).length) return;
    if (!confirm('책상에 붙인 청소 구역과 역할을 모두 뗄까요?')) return;
    SS().duty = {}; save(); renderDutyBar(); renderSeats();
  });
  // 지금 자리 기준 학생별 청소·역할
  function seatDutyRows() {
    const S = SS(), rows = [];
    Object.keys(S.duty).map(Number).sort((a, b) => a - b).forEach(i => {
      rows.push({ duty: S.duty[i], id: S.layout[i], cell: i });
    });
    return rows;
  }
  window.__seatDutyRows = seatDutyRows;

  // ---------- 자리 조건 (선생님만 보는 곳) ----------
  function renderRules() {
    const R = SS().rules;
    $('#ruleHistory').value = String(R.history || 2);
    $('#ruleSame').checked = R.avoidSame !== false;
    const opts = '<option value="">학생 고르기</option>' + state.students.map(st => `<option value="${st.id}">${esc(st.name)}</option>`).join('');
    $('#ruleApartA').innerHTML = opts; $('#ruleApartB').innerHTML = opts;
    $('#ruleApartList').innerHTML = (R.apart || []).map(([a, b], k) => byId(a) && byId(b)
      ? `<span class="chip">${esc(nameOf(a))} ↔ ${esc(nameOf(b))} <button class="chip-x" data-apart="${k}" title="지우기">✕</button></span>` : '').join('') || '<span class="hint">아직 없어요.</span>';
    $('#ruleFront').innerHTML = state.students.map(st =>
      `<label class="chip-check"><input type="checkbox" value="${st.id}" ${(R.front || []).includes(st.id) ? 'checked' : ''}> ${esc(st.name)}</label>`).join('');
  }
  $('#seatRulesBtn').addEventListener('click', () => { $('#seatRules').classList.toggle('hidden'); renderRules(); });
  $('#seatRulesDone').addEventListener('click', () => $('#seatRules').classList.add('hidden'));
  $('#ruleHistory').addEventListener('change', e => { SS().rules.history = +e.target.value; save(); });
  $('#ruleSame').addEventListener('change', e => { SS().rules.avoidSame = e.target.checked; save(); });
  $('#ruleApartAdd').addEventListener('click', () => {
    const a = +$('#ruleApartA').value, b = +$('#ruleApartB').value;
    if (!a || !b || a === b) { toast('서로 다른 두 학생을 골라 주세요.'); return; }
    const R = SS().rules;
    if (!R.apart.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) R.apart.push([a, b]);
    save(); renderRules();
  });
  $('#ruleApartList').addEventListener('click', e => {
    const x = e.target.closest('[data-apart]'); if (!x) return;
    SS().rules.apart.splice(+x.dataset.apart, 1); save(); renderRules();
  });
  $('#ruleFront').addEventListener('change', () => {
    SS().rules.front = $$('#ruleFront input:checked').map(i => +i.value); save();
  });
  $('#seatKeepOrder').addEventListener('change', e => { SS().keepOrder = e.target.checked; save(); });
  $('#seatKeepOrder').checked = SS().keepOrder !== false;
  $('#seatEditBtn').addEventListener('click', () => { if (!activity) setEditing(!SEAT.editing); });
  $('#seatEditDone').addEventListener('click', () => setEditing(false));
  $$('[data-preset]').forEach(b => b.addEventListener('click', () => {
    const keep = SS().keepOrder !== false;
    if (state.seats.layout.some(v => v != null) && !confirm(keep
      ? '책상을 새로 놓아요. 앉은 순서는 그대로 옮기고, 고정과 책상에 붙인 청소·역할은 지워져요. 바꿀까요?'
      : '책상을 새로 놓으면 지금 자리와 고정, 책상에 붙인 청소·역할이 지워져요. 바꿀까요?')) return;
    applyPreset(b.dataset.preset);
  }));
  $('#seatFillAll').addEventListener('click', () => { SS().desks.fill(true); SS().prev = null; normalizeSeats(); save(); renderSeats(); });
  $('#seatClearAll').addEventListener('click', () => { SS().desks.fill(false); SS().fixed = {}; SS().prev = null; normalizeSeats(); save(); renderSeats(); });

  $('#seatUnfix').addEventListener('click', () => { SS().fixed = {}; save(); renderSeats(); });
  $('#seatUndo').addEventListener('click', () => {
    const S = SS();
    if (activity) return;
    if (!S.prev) { toast('되돌릴 이전 자리가 없어요.'); return; }
    if (S.prev.length !== cellCount()) { toast('책상 배치가 바뀌어서 되돌릴 수 없어요.'); return; }
    const cur = S.layout; S.layout = S.prev; S.prev = cur;
    save(); renderSeats();
  });
  $('#seatView').addEventListener('click', () => {
    if (activity) return;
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
        cells += S.desks[i] ? `<td>${esc(S.layout[i] != null ? nameOf(S.layout[i]) : '')}${S.duty[i] ? `<div class="p-duty">${esc(S.duty[i])}</div>` : ''}</td>` : '<td class="aisle"></td>';
      }
      rowsHtml += `<tr>${cells}</tr>`;
    }
    const top = S.teacherView ? '' : '<div class="p-board">칠 판</div>';
    const bottom = S.teacherView ? '<div class="p-board">교 탁</div>' : '';
    const d = new Date();
    const duties = seatDutyRows();
    const dutyTable = duties.length ? `<h3 class="p-sub">청소·역할</h3><table class="p-list">${duties.map(r =>
      `<tr><th>${esc(r.duty)}</th><td>${esc(r.id != null ? nameOf(r.id) : '(빈자리)')}</td></tr>`).join('')}</table>` : '';
    printHTML(`<h2>우리반 자리표 <small>${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.</small></h2>${top}<table class="p-seats">${rowsHtml}</table>${bottom}${dutyTable}`);
  });
  $('#seatExport').addEventListener('click', () => {
    const S = SS();
    const q = v => `"${String(v).replace(/"/g, '""')}"`;
    const lines = ['우리반 자리표 (앞쪽이 칠판)', ''];
    for (let r = 0; r < S.rows; r++) {
      const cells = [];
      for (let c = 0; c < S.cols; c++) {
        const i = r * S.cols + c;
        cells.push(q(S.desks[i] ? (S.layout[i] != null ? nameOf(S.layout[i]) : '') + (S.duty[i] ? ` (${S.duty[i]})` : '') : ''));
      }
      lines.push(cells.join(','));
    }
    const duties = seatDutyRows();
    if (duties.length) {
      lines.push('', '청소·역할,학생');
      duties.forEach(r => lines.push(q(r.duty) + ',' + q(r.id != null ? nameOf(r.id) : '')));
    }
    const d = new Date();
    saveTextFile(`우리반자리표_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.csv`,
      '\ufeff' + lines.join('\r\n'), '엑셀 파일(CSV)', 'csv');
  });
  function seatsHardReset() {
    activity = null;
    for (const el of pawnEls.values()) {
      el.getAnimations().forEach(a => a.cancel());
      el.remove();
    }
    pawnEls.clear();
    SEAT.swapSel = null;
    syncSeatControls();
  }

  $('#seatFull').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else $('#tab-seats').requestFullscreen().catch(() => toast('크게 보기를 열 수 없어요.'));
  });
  document.addEventListener('fullscreenchange', () => {
    $('#seatFull').textContent = document.fullscreenElement === $('#tab-seats') ? '⛶ 크게 보기 끝내기' : '⛶ 크게 보기';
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
  // 학생 번호 (명단 순서)
  const stNo = id => state.students.findIndex(s => s.id === id) + 1;
  // 뽑을 수 있는 것: 학생 또는 모둠
  function pickEntries() {
    const P = state.pick;
    if (P.unit === 'group') {
      const n = state.praise.groupCount || 6;
      return Array.from({ length: n }, (_, i) => ({ id: i, name: groupName(i) }))
        .filter(g => !(P.noRepeat && P.pickedGroups.includes(g.id)));
    }
    return pickPool().map(s => ({ id: s.id, name: P.numOnly ? `${stNo(s.id)}번` : s.name }));
  }
  const pickedList = () => state.pick.unit === 'group' ? state.pick.pickedGroups : state.pick.picked;
  function renderPickIdle(keepWheel = false) {
    const P = state.pick;
    $$('#pickUnit button').forEach(b => b.classList.toggle('on', b.dataset.u === P.unit));
    $$('#pickView button').forEach(b => b.classList.toggle('on', b.dataset.v === P.view));
    $('#pickNumOnly').checked = !!P.numOnly;
    $('#slotArea').classList.toggle('hidden', P.view === 'wheel');
    $('#wheelArea').classList.toggle('hidden', P.view !== 'wheel');
    if (P.view === 'wheel' && !picking && !keepWheel) drawWheel(pickEntries());
    $('#pickCount').textContent = P.count;
    $('#pickExcludeAbsent').checked = P.excludeAbsent;
    $('#pickNoRepeat').checked = P.noRepeat;
    if (!picking && !$('#slotArea').dataset.done) {
      $('#slotArea').innerHTML = Array.from({ length: P.count }, () =>
        '<div class="reel"><div class="reel-win"><div class="reel-name idle">?</div></div></div>').join('');
    }
    $('#pickInfo').textContent = P.unit === 'group' ? `뽑을 수 있는 모둠 ${pickEntries().length}개` : `뽑을 수 있는 학생 ${pickPool().length}명`;
    const log = P.unit === 'group' ? P.pickedGroups.map(groupName) : P.picked.map(id => P.numOnly ? `${stNo(id)}번` : nameOf(id)).filter(Boolean);
    $('#pickedLog').innerHTML = log.length ? (P.unit === 'group' ? '뽑힌 모둠: ' : '뽑힌 학생: ') + log.map(n => `<span class="chip">${esc(n)}</span>`).join('') : '';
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
  $('#pickReset').addEventListener('click', () => { state.pick.picked = []; state.pick.pickedGroups = []; save(); renderPickIdle(); toast('뽑힌 기록을 지웠어요.'); });
  $('#pickNumOnly').addEventListener('change', e => { state.pick.numOnly = e.target.checked; delete $('#slotArea').dataset.done; save(); renderPickIdle(); });
  $('#pickUnit').addEventListener('click', e => {
    const b = e.target.closest('[data-u]'); if (!b || picking) return;
    state.pick.unit = b.dataset.u; delete $('#slotArea').dataset.done; save(); renderPickIdle();
  });
  $('#pickView').addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b || picking) return;
    state.pick.view = b.dataset.v; delete $('#slotArea').dataset.done; $('#wheelResult').textContent = ''; save(); renderPickIdle();
  });
  // 돌림판
  const WHEEL_COLORS = ['#ff8787', '#ffa94d', '#ffd43b', '#8ce99a', '#66d9e8', '#74c0fc', '#b197fc', '#f783ac'];
  let wheelAngle = 0;
  function drawWheel(list) {
    const w = $('#wheel');
    const n = list.length;
    $('#wheelKey').innerHTML = list.map(x => `<li>${esc(x.name)}</li>`).join('');
    if (!n) { w.style.background = '#dee2e6'; w.innerHTML = ''; return; }
    const seg = 360 / n;
    w.style.background = `conic-gradient(${list.map((x, i) => `${WHEEL_COLORS[i % 8]} ${i * seg}deg ${(i + 1) * seg}deg`).join(',')})`;
    const labelStride = Math.ceil(n / 32);
    w.innerHTML = list.map((x, i) => i % labelStride ? '' : `<span style="--angle:${i * seg + seg / 2}deg"><b>${i + 1}</b></span>`).join('');
    w.classList.toggle('many', n > 16);
  }
  function spinWheel(pool) {
    const n = pool.length, seg = 360 / n;
    const k = Math.floor(Math.random() * n);
    const winner = pool[k];
    drawWheel(pool);
    const w = $('#wheel');
    // 바늘은 위쪽: k번째 칸 가운데가 위로 오게
    const target = 360 - (k * seg + seg / 2) + (Math.random() - 0.5) * seg * 0.6;
    wheelAngle = wheelAngle - (wheelAngle % 360) + 360 * 6 + target;
    w.style.setProperty('--turn', wheelAngle + 'deg');
    w.style.transition = 'transform 4.2s cubic-bezier(.12,.7,.15,1)';
    w.style.transform = `rotate(${wheelAngle}deg)`;
    $('#wheelResult').textContent = '';
    picking = true; $('#pickGo').disabled = true;
    const tick = setInterval(() => beep(660, 0.03, 0.08), 160);
    setTimeout(() => clearInterval(tick), 3300);
    setTimeout(() => {
      picking = false; $('#pickGo').disabled = false;
      $('#wheelResult').textContent = '🎉 ' + winner.name;
      beep(880, 0.12, 0.2); beep(1318, 0.25, 0.2, 0.12);
      const list = pickedList();
      if (!list.includes(winner.id)) list.push(winner.id);
      save(); renderPickIdle(true);
    }, 4300);
  }

  $('#pickGo').addEventListener('click', () => {
    if (picking) return;
    const pool = pickEntries();
    if (!pool.length) { toast(state.pick.noRepeat ? '모두 한 번씩 뽑혔어요. 기록을 지우고 다시 해 주세요.' : '뽑을 학생이 없어요.'); return; }
    if (state.pick.view === 'wheel') { spinWheel(pool); return; }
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
            const plist = pickedList();
            winners.forEach(w => { if (!plist.includes(w.id)) plist.push(w.id); });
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
  $('#timerWarn1').checked = !!state.timer.warn1;
  $('#timerWarn1').addEventListener('change', e => { state.timer.warn1 = e.target.checked; save(); });
  function timerStyleRender() {
    const st = state.timer.style || 'ring';
    $('.timer-wrap').classList.toggle('style-bar', st === 'bar');
    $$('#timerStyle button').forEach(b => b.classList.toggle('on', b.dataset.st === st));
  }
  $('#timerStyle').addEventListener('click', e => {
    const b = e.target.closest('[data-st]'); if (!b) return;
    state.timer.style = b.dataset.st; save(); timerStyleRender();
  });
  timerStyleRender();

  function timerRender() {
    const rem = T.running ? (T.endAt - Date.now()) / 1000 : T.remaining;
    $('#timerText').textContent = fmt(rem);
    const ratio = T.total > 0 ? Math.max(0, Math.min(1, rem / T.total)) : 0;
    $('#timerRing').style.strokeDashoffset = RING_LEN * (1 - ratio);
    $('#timerBarFill').style.width = (ratio * 100).toFixed(2) + '%';
    $('#timerBarFill').classList.toggle('warn', rem <= 60 && rem > 0);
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
    const remNow = (T.endAt - Date.now()) / 1000;
    // 1분 남았을 때 한 번 알림
    if (state.timer.warn1 && T.total > 90 && remNow <= 60 && remNow > 58 && !T.warned) {
      T.warned = true;
      [0, 0.3].forEach(w => beep(784, 0.25, 0.3, w));
      toast('⏰ 1분 남았어요!');
    }
    if (remNow > 61) T.warned = false;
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
    (document.fullscreenElement || document.body).appendChild($('#bigAlert'));
    $('#bigAlertText').textContent = text;
    $('#bigAlert').classList.remove('hidden');
  }
  $('#bigAlert').addEventListener('click', () => {
    $('#bigAlert').classList.add('hidden');
    document.body.appendChild($('#bigAlert'));
  });
  document.addEventListener('fullscreenchange', () => {
    if (!$('#bigAlert').classList.contains('hidden')) (document.fullscreenElement || document.body).appendChild($('#bigAlert'));
  });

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
  // 자리마다 구역: 자리 바꾸기에서 책상에 붙인 청소·역할을 그대로 보여 줘요
  function renderCleanSeat() {
    const rows = seatDutyRows();
    $('#cleanPrintTitle').textContent = '자리별 청소·역할';
    $('#cleanTable').innerHTML = rows.length
      ? `<table class="clean-table"><thead><tr><th>청소 구역·역할</th><th>학생</th></tr></thead><tbody>` +
        rows.map(r => `<tr><th>${esc(r.duty)}</th><td>${r.id != null ? `<span class="chip">${esc(nameOf(r.id))}</span>` : '<span class="hint">빈자리</span>'}</td></tr>`).join('') +
        '</tbody></table>'
      : `<div class="empty">아직 책상에 청소 구역을 붙이지 않았어요.<br>자리 바꾸기 → 🛠️ 자리 배치 → 🧹 청소·역할 붙이기에서 정해 주세요.<br>자리를 바꾸면 청소 당번도 저절로 바뀌어요.</div>`;
    $('#cleanInfo').textContent = rows.length ? '자리를 바꾸면 이 표도 저절로 바뀌어요.' : '';
  }
  function renderClean() {
    const seatMode = state.clean.mode === 'seat';
    $$('#cleanMode button').forEach(b => b.classList.toggle('on', b.dataset.cm === state.clean.mode));
    $$('.clean-week-only').forEach(el => el.classList.toggle('hidden', seatMode));
    if (seatMode) { $('#cleanAreas').classList.add('hidden'); renderCleanSeat(); return; }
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
  $('#cleanMode').addEventListener('click', e => {
    const b = e.target.closest('[data-cm]'); if (!b) return;
    state.clean.mode = b.dataset.cm; save(); renderClean();
  });
  $('#cleanPrint').addEventListener('click', () => {
    if (state.clean.mode !== 'seat' && !state.clean.plans[monthInput.value]) { toast('먼저 배정해 주세요.'); return; }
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
        <div class="roster-card${s.absent ? ' absent' : ''}${s.mark ? ' mark-' + MARK_CLS[s.mark] : ''}" data-id="${s.id}">
          <span class="no">${i + 1}</span>
          <input class="r-name" value="${esc(s.name)}" maxlength="20" aria-label="이름">
          <input class="r-birth" value="${esc(s.birth || '')}" maxlength="5" placeholder="생일" title="생일 (예: 3-15)" aria-label="생일">
          <button class="r-absent" title="누를 때마다 결석 → 지각 → 조퇴 → 체험학습 → 출석">${s.mark || (s.absent ? '결석' : '출석')}</button>
          <button class="r-del" title="명단에서 지우기">✕</button>
        </div>`).join('');
    }
    updateBrand();
  }
  // 출결 표시: 결석·조퇴·체험학습은 뽑기 등에서 빠져요
  const dayKeyNow = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const MARKS = ['', '결석', '지각', '조퇴', '체험학습'];
  const MARK_CLS = { '결석': 'absent', '지각': 'late', '조퇴': 'early', '체험학습': 'trip' };
  function setMark(st, mark) {
    st.mark = mark || '';
    st.absent = mark === '결석' || mark === '조퇴' || mark === '체험학습';
    if (!st.mark) delete st.mark;
    state.markDay = dayKeyNow();
  }
  // 날짜가 바뀌면 출결 표시 지우기
  function clearOldMarks() {
    const today = dayKeyNow();
    if (state.markDay && state.markDay !== today) {
      state.students.forEach(s => { s.absent = false; delete s.mark; });
      state.markDay = today; save();
    }
  }
  clearOldMarks();
  setInterval(clearOldMarks, 60000);
  // "3/15" "0315" "2015-03-15" → "3-15"
  function normBirth(t) {
    t = String(t || '').trim();
    let m = t.match(/^(?:\d{4}|\d{2})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})일?$/) || t.match(/^(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?$/) || t.match(/^(\d{2})(\d{2})$/);
    if (!m) return null;
    const mo = +m[1], d = +m[2];
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${mo}-${d}` : null;
  }
  $('#rosterGrid').addEventListener('change', e => {
    if (e.target.classList.contains('r-birth')) {
      const st = byId(+e.target.closest('.roster-card').dataset.id);
      const v = e.target.value.trim();
      if (!v) delete st.birth;
      else { const b = normBirth(v); if (!b) { toast('생일은 3-15처럼 적어 주세요.'); e.target.value = st.birth || ''; return; } st.birth = b; e.target.value = b; }
      save(); return;
    }
    if (!e.target.classList.contains('r-name')) return;
    const st = byId(+e.target.closest('.roster-card').dataset.id);
    const v = e.target.value.trim();
    if (!v) { e.target.value = st.name; return; }
    st.name = v; save();
  });
  $('#rosterGrid').addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.target.classList.contains('r-name') || e.target.classList.contains('r-birth'))) e.target.blur();
  });
  $('#rosterGrid').addEventListener('click', e => {
    const card = e.target.closest('.roster-card'); if (!card) return;
    const st = byId(+card.dataset.id);
    if (e.target.classList.contains('r-absent')) {
      const cur = st.mark || (st.absent ? '결석' : '');
      setMark(st, MARKS[(MARKS.indexOf(cur) + 1) % MARKS.length]); save(); renderRoster();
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
  $('#rosterClearAbsent').addEventListener('click', () => { state.students.forEach(s => { s.absent = false; delete s.mark; }); save(); renderRoster(); });

  $('#rosterPasteBtn').addEventListener('click', () => {
    $('#rosterPaste').classList.toggle('hidden');
    $('#rosterPasteText').value = state.students.map((s, i) => `${i + 1}\t${s.name}${s.birth ? '\t' + s.birth : ''}`).join('\n');
    $('#rosterPasteText').focus();
  });
  $('#rosterPasteCancel').addEventListener('click', () => $('#rosterPaste').classList.add('hidden'));
  $('#rosterPasteApply').addEventListener('click', () => {
    // 줄마다 번호·이름·생일 (탭, 쉼표, 띄어쓰기로 나뉜 칸)
    const rows = $('#rosterPasteText').value.split(/\r?\n/).map(l => {
      const line = l.trim(); if (!line) return null;
      const cells = line.split(/\t|,|\s{2,}/).map(x => x.trim()).filter(Boolean);
      let parts = cells.length > 1 ? cells : line.split(/\s+/);
      let birth = null, name = '';
      parts.forEach(p => {
        const b = normBirth(p);
        if (b && !birth && (name || /\D/.test(p) || p.length === 4)) { birth = b; return; }
        if (!name && /^\d+\s*[.)번:\-]?$/.test(p)) return;
        if (!name) name = p.replace(/^\d+\s*[.)번:\-]\s*/, '');
      });
      return name ? { name, birth } : null;
    }).filter(Boolean);
    if (!rows.length) { toast('이름이 없어요.'); return; }
    // 이름이 같은 학생은 그대로 두어 자리·기록 유지
    const pool = state.students.slice();
    const next = rows.map(r => {
      const i = pool.findIndex(s => s.name === r.name);
      const st = i >= 0 ? pool.splice(i, 1)[0] : { id: state.nextId++, name: r.name, absent: false };
      if (r.birth) st.birth = r.birth;
      return st;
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
      state = load(JSON.stringify(s));
      save();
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

  // 새 학년 시작 · 모든 자료 지우기
  function resetAll(keepSettings) {
    const old = state, base = defaultState();
    base.students = []; base.nextId = 1;
    if (keepSettings) {
      base.today.periods = old.today.periods;
      base.today.lunch = old.today.lunch;
      base.today.alarms = old.today.alarms;
      base.today.morningTodo = old.today.morningTodo;
      base.today.meal = { ...old.today.meal, days: {} };
      base.roles.jobs = old.roles.jobs; base.roles.method = old.roles.method; base.roles.period = old.roles.period;
      base.clean.areas = old.clean.areas; base.clean.mode = old.clean.mode;
      ['rows', 'cols', 'desks', 'dutyList', 'keepOrder', 'teacherView'].forEach(k => { if (old.seats[k] !== undefined) base.seats[k] = old.seats[k]; });
      base.seats.duty = old.seats.duty || {};
      base.seats.rules = { ...old.seats.rules, apart: [], front: [] };
      base.praise.reasons = old.praise.reasons; base.praise.coop = old.praise.coop;
      base.praise.goal = { ...old.praise.goal, progress: 0 };
      base.praise.groupCount = old.praise.groupCount; base.praise.showMinus = old.praise.showMinus; base.praise.reasonPop = old.praise.reasonPop;
      base.signal = { ...old.signal, lamp: null, quietBest: { day: '', sec: 0 } };
      base.timer = old.timer; base.ui = old.ui;
      base.pick = { ...base.pick, count: old.pick.count, view: old.pick.view, unit: old.pick.unit, numOnly: old.pick.numOnly, excludeAbsent: old.pick.excludeAbsent };
    }
    state = base;
    save();
    seatsHardReset();
    T.total = state.timer.total; T.remaining = T.total; timerRender();
    showTab('roster');
    updateBrand();
  }
  $('#rosterNewYear').addEventListener('click', () => {
    if (!confirm('새 학년을 시작할까요?\n\n지워져요: 학생 명단, 자리, 점수, 역할, 청소·제출 기록, 시간표, 안내판 내용\n남아요: 교시 시간, 알람, 역할 목록, 청소 구역, 책상 모양, 칭찬 이유 같은 설정\n\n먼저 💾 백업 저장을 해 두면 안전해요.')) return;
    if (!confirm('정말 시작할까요? 되돌릴 수 없어요. (설정 → 자동 백업에서 이전 날짜로 되돌릴 수는 있어요)')) return;
    resetAll(true);
    toast('새 학년을 시작했어요. 학생 명단을 넣어 주세요.');
    $('#rosterPaste').classList.remove('hidden');
    $('#rosterPasteText').value = '';
  });
  $('#rosterWipe').addEventListener('click', () => {
    if (!confirm('이 컴퓨터에서 학생 이름과 모든 기록, 설정을 지울까요?\n학교를 옮기거나 컴퓨터를 넘겨줄 때 쓰세요.')) return;
    if (!confirm('정말 모두 지울까요? 되돌릴 수 없어요.' + (hasApp ? '\n자동 백업 폴더의 파일은 남아 있으니 필요 없으면 설정 → 백업 폴더 열기에서 직접 지워 주세요.' : ''))) return;
    resetAll(false);
    toast('모든 자료를 지웠어요.');
  });

  // 메뉴 숨기기
  function applyHiddenMenus() {
    const hid = new Set((state.ui && state.ui.hidden) || []);
    $$('.nav-btn').forEach(b => b.classList.toggle('hidden', hid.has(b.dataset.tab)));
  }
  function renderSetMenus() {
    const hid = new Set(state.ui.hidden || []);
    $('#setMenus').innerHTML = $$('.nav-btn').filter(b => b.dataset.tab !== 'roster').map(b =>
      `<label class="check"><input type="checkbox" data-menu="${b.dataset.tab}" ${hid.has(b.dataset.tab) ? '' : 'checked'}> ${esc(b.textContent.trim())}</label>`).join('');
    if (hasApp && window.helper.appVersion) window.helper.appVersion().then(v => { $('#verText').textContent = `지금 버전 ${v}`; });
  }
  $('#setMenus').addEventListener('change', e => {
    const c = e.target.closest('[data-menu]'); if (!c) return;
    const hid = new Set(state.ui.hidden || []);
    if (c.checked) hid.delete(c.dataset.menu); else hid.add(c.dataset.menu);
    state.ui.hidden = [...hid]; save(); applyHiddenMenus();
  });
  applyHiddenMenus();
  // 새 버전 확인
  const verNum = v => String(v || '0').split('.').map(n => parseInt(n, 10) || 0);
  const verNewer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  $('#verCheck').addEventListener('click', async () => {
    if (!hasApp || !window.helper.checkUpdate) return;
    $('#verText').textContent = '확인하는 중…';
    const r = await window.helper.checkUpdate();
    if (!r.ok) { $('#verText').textContent = `지금 버전 ${r.current} · 확인하지 못했어요 (인터넷 연결을 확인해 주세요)`; return; }
    const newer = verNewer(r.latest, r.current);
    $('#verText').textContent = newer ? `새 버전 ${r.latest}이 나왔어요! (지금 ${r.current})` : `지금 버전 ${r.current} · 가장 새 버전이에요.`;
    $('#verOpen').classList.toggle('hidden', !newer);
  });
  $('#verOpen').addEventListener('click', () => { if (hasApp && window.helper.openDownload) window.helper.openDownload(); });

  // =====================================================
  // 판서·확대
  // =====================================================
  $$('[data-overlay]').forEach(b => b.addEventListener('click', () => {
    if (!hasApp) { toast('판서·확대는 설치한 프로그램에서만 쓸 수 있어요.'); return; }
    window.helper.openOverlay(b.dataset.overlay);
  }));
  // ---------- 단축키 표시와 설정 ----------
  const keyLabel = acc => (acc || '없음').replace('CommandOrControl', 'Ctrl').split('+');
  const keyHTML = (acc, spaced) => keyLabel(acc).map(k => `<kbd>${esc(k)}</kbd>`).join(spaced ? ' + ' : '+');
  let scState = null;
  function showShortcuts(st) {
    if (!st) return;
    scState = st;
    $$('.sc-keys').forEach(el => { el.innerHTML = keyHTML(st.keys[el.dataset.sc], el.classList.contains('kbd-big')); });
    const msg = ok => !st.on ? '⏸️ 단축키를 잠시 꺼 두었어요. 설정에서 다시 켤 수 있어요.'
      : ok ? '✅ 단축키 준비됨' : '⚠️ 다른 프로그램이 이 단축키를 쓰고 있어요. 설정에서 바꾸거나 위 버튼으로 쓰세요.';
    $('#scZoom').textContent = msg(st.zoom);
    $('#scDraw').textContent = msg(st.draw);
    $$('.key-in').forEach(b => { if (!b.classList.contains('listening')) b.textContent = keyLabel(st.keys[b.dataset.key]).join(' + '); });
    const stEl = (el, ok) => {
      el.textContent = !st.on ? '꺼짐' : ok ? '✅ 쓸 수 있어요' : '⚠️ 이 단축키는 다른 프로그램이 쓰고 있어요';
      el.className = 'set-status ' + (!st.on ? '' : ok ? 'good' : 'bad');
    };
    stEl($('#scStZoom'), st.zoom); stEl($('#scStDraw'), st.draw);
    $('#scOn').checked = st.on;
  }
  async function refreshShortcutStatus() {
    if (!hasApp) return;
    showShortcuts(await window.helper.shortcutStatus());
  }
  if (hasApp) {
    document.body.classList.add('is-app');
    if (window.helper.onShortcutsChanged) window.helper.onShortcutsChanged(showShortcuts);
    refreshShortcutStatus();
  }

  // 키 입력 받기
  let listening = null;
  function accFromEvent(e) {
    const k = e.key;
    if (['Control', 'Shift', 'Alt', 'Meta', 'Process'].includes(k)) return null;
    let main = null;
    if (/^Digit\d$/.test(e.code)) main = e.code.slice(5);
    else if (/^Key[A-Z]$/.test(e.code)) main = e.code.slice(3);
    else if (/^F\d{1,2}$/.test(k)) main = k;
    else if (/^Numpad\d$/.test(e.code)) main = 'num' + e.code.slice(6);
    if (!main) return { error: '숫자, 알파벳, F1~F12 키만 쓸 수 있어요.' };
    const mods = [];
    if (e.ctrlKey) mods.push('CommandOrControl');
    if (e.altKey) mods.push('Alt');
    if (e.shiftKey) mods.push('Shift');
    const onlyShift = mods.length === 1 && mods[0] === 'Shift';
    if ((!mods.length || onlyShift) && !/^F\d/.test(main)) return { error: 'Ctrl이나 Alt를 함께 눌러 주세요.' };
    return { acc: [...mods, main].join('+') };
  }
  function stopListening() {
    if (!listening) return;
    listening.classList.remove('listening');
    listening = null;
    if (hasApp) window.helper.pauseShortcuts(false);
  }
  $$('.key-in').forEach(b => b.addEventListener('click', async () => {
    if (listening === b) { stopListening(); return; }
    stopListening();
    listening = b;
    b.classList.add('listening');
    b.textContent = '키를 누르세요… (Esc: 취소)';
    // 받는 동안에는 단축키를 잠깐 풀어야 눌러 볼 수 있어요
    await window.helper.pauseShortcuts(true);
  }));
  document.addEventListener('keydown', async e => {
    if (!listening) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { stopListening(); return; }
    const r = accFromEvent(e);
    if (!r) return;
    if (r.error) { toast(r.error); return; }
    const which = listening.dataset.key, other = which === 'zoom' ? 'draw' : 'zoom';
    if (scState && scState.keys[other] === r.acc) { toast('확대와 판서에 같은 단축키를 쓸 수 없어요.'); return; }
    const btn = listening;
    btn.classList.remove('listening');
    listening = null;
    const st = await window.helper.setShortcuts({ [which]: r.acc });
    showShortcuts(st);
    toast(!st.on ? `${keyLabel(r.acc).join('+')}로 바꿨어요. (지금은 단축키가 꺼져 있어요)`
      : st[which] ? `${keyLabel(r.acc).join('+')}로 바꿨어요.` : '그 단축키는 다른 프로그램이 쓰고 있어요. 다른 키를 골라 주세요.');
  }, true);
  $('#scOn').addEventListener('change', async e => showShortcuts(await window.helper.enableShortcuts(e.target.checked)));
  $('#scDefault').addEventListener('click', async () => { showShortcuts(await window.helper.setShortcuts('default')); toast('Ctrl+1, Ctrl+2로 되돌렸어요.'); });

  // ---------- 설정 창 ----------
  async function renderDataSettings() {
    if (!hasApp) return;
    const info = await window.helper.dataInfo();
    $('#dataDirText').textContent = info.dir + (info.isDefault ? '  (처음 위치)' : '');
    $('#dataDirDefault').classList.toggle('hidden', info.isDefault);
    const sel = $('#backupList');
    sel.innerHTML = info.backups.length ? info.backups.map(b =>
      `<option value="${esc(b.name)}">${esc(b.date)} · 학생 ${b.students}명${b.savedAt ? ' · ' + esc(new Date(b.savedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })) + ' 저장' : ''}</option>`).join('')
      : '<option value="">아직 백업이 없어요</option>';
    $('#backupRestore').disabled = !info.backups.length;
  }
  function openSettings() {
    $('#settingsModal').classList.remove('hidden');
    renderSetMenus();
    $('.app').inert = true;
    $('#settingsClose').focus();
    refreshShortcutStatus();
    renderDataSettings();
  }
  function closeSettings() {
    stopListening();
    $('#settingsModal').classList.add('hidden');
    $('.app').inert = false;
    $('#settingsBtn').focus();
  }
  $('#settingsBtn').addEventListener('click', openSettings);
  $('#settingsClose').addEventListener('click', closeSettings);
  $('#settingsModal').addEventListener('click', e => { if (e.target.id === 'settingsModal') closeSettings(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !listening && !$('#settingsModal').classList.contains('hidden')) closeSettings(); });

  function adoptState(text) {
    const d = JSON.parse(text);
    const s2 = d.state || d;
    if (!Array.isArray(s2.students)) throw new Error('명단이 없어요');
    state = load(JSON.stringify(s2));
    save();
    seatsHardReset();
    T.total = state.timer.total; T.remaining = T.total; timerRender();
    showTab(currentTab);
    updateBrand();
  }
  $('#dataDirChoose').addEventListener('click', async () => {
    const r = await window.helper.chooseDataDir();
    if (!r.ok) { if (r.error) toast(r.error); return; }
    let useExisting = false;
    if (r.existing) {
      const when = r.existing.savedAt ? new Date(r.existing.savedAt).toLocaleString('ko-KR') : '알 수 없음';
      useExisting = confirm(`그 폴더에 이미 자료가 있어요.\n(학생 ${r.existing.students}명, ${r.existing.computer || '다른 컴퓨터'}에서 ${when} 저장)\n\n[확인] 그 폴더의 자료를 불러와요.\n[취소] 지금 자료로 그 폴더의 자료를 바꿔요.`);
      if (!useExisting && !confirm('그 폴더에 있던 자료는 지금 자료로 바뀌어요. 계속할까요?')) return;
    }
    clearTimeout(fileTimer); filePending = false;
    const res = await window.helper.setDataDir(r.dir, useExisting, filePayload());
    if (useExisting && res.text) { try { adoptState(res.text); } catch (e) { toast('그 폴더의 자료를 읽지 못했어요.'); } }
    renderDataSettings();
    toast('이제 이 폴더에 자료를 저장해요.');
  });
  $('#dataDirDefault').addEventListener('click', async () => {
    if (!confirm('처음 위치에 지금 자료를 저장하고, 앞으로 그곳에 저장할까요?')) return;
    clearTimeout(fileTimer); filePending = false;
    await window.helper.setDataDir(null, false, filePayload());
    renderDataSettings();
    toast('처음 위치로 바꿨어요.');
  });
  $('#dataDirOpen').addEventListener('click', () => window.helper.openDataDir('data'));
  $('#backupOpen').addEventListener('click', () => window.helper.openDataDir('backup'));
  $('#backupRestore').addEventListener('click', async () => {
    const name = $('#backupList').value; if (!name) return;
    const opt = $('#backupList').selectedOptions[0].textContent;
    if (!confirm(`${opt} 백업으로 되돌릴까요?\n지금 자료가 걱정되면 먼저 '학생 명단 → 백업 저장'을 해 두세요.`)) return;
    const r = await window.helper.readBackup(name);
    if (!r.ok) { toast('백업 파일을 읽지 못했어요.'); return; }
    try { adoptState(r.text); toast('백업으로 되돌렸어요.'); } catch (e) { toast('백업 파일이 올바르지 않아요.'); }
  });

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
    renderBoardExtras(now, list, st);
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

  // ---------- 안내판 장면 · 생일 · 디데이 · 급식 · 알람 ----------
  function birthdaysOn(d) {
    const md = `${d.getMonth() + 1}-${d.getDate()}`;
    return state.students.filter(st => st.birth && st.birth.split('-').map(Number).join('-') === md);
  }
  function upcomingEvents(d) {
    const base = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return (state.today.events || []).map(ev => {
      const t = Date.parse(ev.date + 'T00:00:00');
      return { ...ev, days: Math.round((t - base) / 86400000) };
    }).filter(ev => !isNaN(ev.days) && ev.days >= 0 && ev.days <= 60).sort((a, b) => a.days - b.days);
  }
  function mealOn(d) { return ((state.today.meal || {}).days || {})[dkey(d)] || ''; }
  // 다음 학교 가는 날 (주말 건너뛰기)
  function nextSchoolDay(d) {
    const n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    while (n.getDay() === 0 || n.getDay() === 6) n.setDate(n.getDate() + 1);
    return n;
  }
  function boardScene(list, st) {
    const want = state.today.scene || 'auto';
    if (want !== 'auto') return want;
    if (!list || !list.length || !st) return 'normal';
    const now = new Date(), m = now.getHours() * 60 + now.getMinutes();
    if (m < toMin(list[0].start)) return 'morning';
    if (st.done) return 'home';
    return 'normal';
  }
  function renderBoardExtras(now, list, st) {
    const scene = boardScene(list, st);
    const board = $('#todayBoard');
    ['normal', 'morning', 'home'].forEach(sc => board.classList.toggle('scene-' + sc, scene === sc));
    $$('#todayScene button').forEach(b => b.classList.toggle('on', b.dataset.sc === (state.today.scene || 'auto')));
    // 생일, 디데이, 급식 띠
    const chips = [];
    const bdays = birthdaysOn(now);
    if (bdays.length) chips.push(`<div class="tb-chip birthday">🎂 오늘은 <b>${bdays.map(s => esc(s.name)).join(', ')}</b>의 생일이에요!</div>`);
    upcomingEvents(now).slice(0, 2).forEach(ev =>
      chips.push(`<div class="tb-chip dday">📅 ${esc(ev.name)} <b>${ev.days === 0 ? '오늘!' : 'D-' + ev.days}</b></div>`));
    const meal = mealOn(now);
    if (meal && (state.today.meal || {}).show !== false) chips.push(`<div class="tb-chip meal">🍚 ${esc(meal.replace(/\n/g, ' · '))}</div>`);
    $('#tbExtra').innerHTML = chips.join('');
    $('#tbExtra').classList.toggle('hidden', !chips.length);
    // 아침 장면
    if (scene === 'morning') {
      const todo = lines(state.today.morningTodo);
      $('#tbMorningTodo').innerHTML = todo.length ? todo.map(x => `<li>${esc(x)}</li>`).join('') : '<li class="tb-empty">안내판 설정에서 적어 주세요</li>';
      const roles = currentRoles();
      $('#tbMorningRoles').innerHTML = roles.length
        ? roles.map(r => `<li><span class="rj">${esc(r.job)}</span> <b>${esc(nameOf(r.id))}</b></li>`).join('')
        : '<li class="tb-empty">역할 배정 메뉴에서 정하면 여기에 나와요</li>';
    }
    // 하교 장면: 다음 학교 가는 날 준비물과 알림
    if (scene === 'home') {
      const nd = nextSchoolDay(now), nx = dayData(nd), td = dayData(now);
      const items = lines(nx.items).length ? lines(nx.items) : lines(td.items);
      const notes = lines(nx.notices).length ? lines(nx.notices) : lines(td.notices);
      $('#tbHomeDay').textContent = `${nd.getMonth() + 1}월 ${nd.getDate()}일 (${WEEK[nd.getDay()]})`;
      const bul = arr => arr.length ? arr.map(x => `<li>${esc(x)}</li>`).join('') : '<li class="tb-empty">없어요</li>';
      $('#tbHomeItems').innerHTML = bul(items);
      $('#tbHomeNotices').innerHTML = bul(notes);
    }
  }
  $('#todayScene').addEventListener('click', e => {
    const b = e.target.closest('[data-sc]'); if (!b) return;
    state.today.scene = b.dataset.sc; save(); renderBoardLive();
  });

  // 정해진 시각 알람 (어느 화면에 있어도)
  const firedAlarms = new Set();
  function checkAlarms() {
    const now = new Date();
    if (now.getDay() === 0 || now.getDay() === 6) return;
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    (state.today.alarms || []).forEach(a => {
      if (!a.on || a.time !== hm || !a.text) return;
      const key = dkey(now) + ' ' + a.time + ' ' + a.text;
      if (firedAlarms.has(key)) return;
      firedAlarms.add(key);
      [0, 0.25, 0.5].forEach(w => beep(1175, 0.25, 0.3, w));
      showBigAlert('🔔 ' + a.text);
    });
  }
  setInterval(checkAlarms, 5000);

  // 안내판 설정
  function renderTodayMore() {
    const T2 = state.today;
    $('#tmTodo').value = T2.morningTodo || '';
    $('#tmEvents').innerHTML = (T2.events || []).map((ev, i) => `
      <div class="area-row" data-i="${i}"><input type="text" class="ev-name" value="${esc(ev.name)}" maxlength="20" placeholder="행사 이름">
      <input type="date" class="ev-date" value="${esc(ev.date)}"><button class="btn ghost ev-del" title="지우기">✕</button></div>`).join('') || '<div class="hint">아직 없어요.</div>';
    $('#tmAlarms').innerHTML = (T2.alarms || []).map((a, i) => `
      <div class="area-row" data-i="${i}"><input type="checkbox" class="al-on" ${a.on ? 'checked' : ''} title="켜기">
      <input type="time" class="al-time" value="${esc(a.time)}"><input type="text" class="al-text" value="${esc(a.text)}" maxlength="30" placeholder="예: 우유 마시기">
      <button class="btn ghost al-del" title="지우기">✕</button></div>`).join('') || '<div class="hint">아직 없어요.</div>';
    const M = T2.meal;
    $('#mealSchool').textContent = M.schoolName ? `${M.schoolName}` : '아직 학교를 정하지 않았어요.';
    $('#mealShow').checked = M.show !== false;
    const cnt = Object.keys(M.days || {}).length;
    $('#mealCount').textContent = cnt ? `급식 ${cnt}일 치가 들어 있어요.` : '';
  }
  $('#todayMoreBtn').addEventListener('click', () => { $('#todayMore').classList.toggle('hidden'); renderTodayMore(); });
  $('#todayMoreDone').addEventListener('click', () => { $('#todayMore').classList.add('hidden'); renderBoardLive(); });
  $('#tmTodo').addEventListener('input', e => { state.today.morningTodo = e.target.value; save(); renderBoardLive(); });
  $('#tmEventAdd').addEventListener('click', () => { state.today.events.push({ name: '', date: dkey(new Date()) }); save(); renderTodayMore(); });
  $('#tmAlarmAdd').addEventListener('click', () => { state.today.alarms.push({ time: '09:10', text: '', on: true }); save(); renderTodayMore(); });
  $('#tmEvents').addEventListener('input', e => {
    const row = e.target.closest('.area-row'); if (!row) return;
    const ev = state.today.events[+row.dataset.i];
    if (e.target.classList.contains('ev-name')) ev.name = e.target.value;
    if (e.target.classList.contains('ev-date')) ev.date = e.target.value;
    save(); renderBoardLive();
  });
  $('#tmEvents').addEventListener('click', e => {
    const d = e.target.closest('.ev-del'); if (!d) return;
    state.today.events.splice(+d.closest('.area-row').dataset.i, 1); save(); renderTodayMore(); renderBoardLive();
  });
  $('#tmAlarms').addEventListener('input', e => {
    const row = e.target.closest('.area-row'); if (!row) return;
    const a = state.today.alarms[+row.dataset.i];
    if (e.target.classList.contains('al-time')) a.time = e.target.value;
    if (e.target.classList.contains('al-text')) a.text = e.target.value;
    if (e.target.classList.contains('al-on')) a.on = e.target.checked;
    save();
  });
  $('#tmAlarms').addEventListener('change', e => {
    const row = e.target.closest('.area-row'); if (!row || !e.target.classList.contains('al-on')) return;
    state.today.alarms[+row.dataset.i].on = e.target.checked; save();
  });
  $('#tmAlarms').addEventListener('click', e => {
    const d = e.target.closest('.al-del'); if (!d) return;
    state.today.alarms.splice(+d.closest('.area-row').dataset.i, 1); save(); renderTodayMore();
  });

  // 급식: 나이스 교육정보 개방 포털 (인터넷이 안 되면 붙여 넣기)
  const NEIS = 'https://open.neis.go.kr/hub/';
  async function neis(path, params) {
    if (!hasApp || !window.helper.neis) throw new Error('설치한 프로그램에서만 급식을 가져올 수 있어요.');
    const q = new URLSearchParams({ Type: 'json', ...params });
    const key = (state.today.meal.key || '').trim();
    if (key) q.set('KEY', key);
    const r = await window.helper.neis(NEIS + path + '?' + q.toString());
    if (!r || !r.ok) throw new Error('나이스에 연결하지 못했어요. 학교 인터넷이 막혀 있으면 아래에 붙여 넣어 주세요.');
    const d = JSON.parse(r.text);
    const block = d[path];
    if (!block) {
      const res = d.RESULT || {};
      if (res.CODE === 'INFO-200') return [];
      throw new Error(res.MESSAGE || '나이스에서 자료를 받지 못했어요.');
    }
    return (block[1] && block[1].row) || [];
  }
  const cleanDish = t => String(t || '').split(/<br\s*\/?>/i).map(x => x.replace(/\([\d.\s]*\)/g, '').replace(/[*#]/g, '').trim()).filter(Boolean).join('\n');
  $('#mealSearch').addEventListener('click', async () => {
    const name = $('#mealSchoolName').value.trim();
    if (!name) { toast('학교 이름을 적어 주세요.'); return; }
    $('#mealResults').innerHTML = '<span class="hint">찾는 중…</span>';
    try {
      const rows = await neis('schoolInfo', { pIndex: 1, pSize: 5, SCHUL_NM: name });
      $('#mealResults').innerHTML = rows.length ? rows.map(r =>
        `<button class="chip-btn" data-of="${esc(r.ATPT_OFCDC_SC_CODE)}" data-sc="${esc(r.SD_SCHUL_CODE)}" data-nm="${esc(r.SCHUL_NM)}">${esc(r.SCHUL_NM)} <small>${esc((r.ORG_RDNMA || '').split(' ').slice(0, 2).join(' '))}</small></button>`).join('')
        : '<span class="hint">찾는 학교가 없어요. 이름을 다시 확인해 주세요.</span>';
    } catch (err) { $('#mealResults').innerHTML = `<span class="hint">${esc(err.message)}</span>`; }
  });
  $('#mealResults').addEventListener('click', async e => {
    const b = e.target.closest('[data-sc]'); if (!b) return;
    Object.assign(state.today.meal, { office: b.dataset.of, school: b.dataset.sc, schoolName: b.dataset.nm });
    save(); $('#mealResults').innerHTML = '';
    renderTodayMore();
    await fetchMeals(true);
  });
  async function fetchMeals(loud) {
    const M = state.today.meal;
    if (!M.school || !hasApp) return;
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), 1), to = new Date(now.getFullYear(), now.getMonth() + 2, 0);
    const ymd = d => dkey(d).replace(/-/g, '');
    try {
      const key = (M.key || '').trim();
      const size = key ? 100 : 5;
      let all = [];
      for (let page = 1; page <= (key ? 1 : 14); page++) {
        const rows = await neis('mealServiceDietInfo', { ATPT_OFCDC_SC_CODE: M.office, SD_SCHUL_CODE: M.school, MLSV_FROM_YMD: ymd(from), MLSV_TO_YMD: ymd(to), pIndex: page, pSize: size });
        all = all.concat(rows);
        if (rows.length < size) break;
      }
      let n = 0;
      all.forEach(r => {
        if (r.MMEAL_SC_NM && r.MMEAL_SC_NM !== '중식') return;
        const y = String(r.MLSV_YMD);
        M.days[`${y.slice(0, 4)}-${y.slice(4, 6)}-${y.slice(6, 8)}`] = cleanDish(r.DDISH_NM); n++;
      });
      M.fetched = Date.now();
      save(); renderBoardLive();
      if (loud) toast(n ? `급식 ${n}일 치를 가져왔어요.` : '이번 달 급식 정보가 아직 없어요.');
      if ($('#todayMore') && !$('#todayMore').classList.contains('hidden')) renderTodayMore();
    } catch (err) { if (loud) toast(err.message); }
  }
  $('#mealFetch').addEventListener('click', () => {
    if (!state.today.meal.school) { toast('먼저 학교를 찾아 골라 주세요.'); return; }
    fetchMeals(true);
  });
  $('#mealShow').addEventListener('change', e => { state.today.meal.show = e.target.checked; save(); renderBoardLive(); });
  $('#mealKey').addEventListener('change', e => { state.today.meal.key = e.target.value.trim(); save(); });
  // 붙여 넣기: "12/9 밥, 국" "9일 밥 국" "2026-12-09 ..." 같은 줄
  $('#mealPasteApply').addEventListener('click', () => {
    const text = $('#mealPaste').value;
    const now = new Date();
    let y = now.getFullYear(), mo = now.getMonth() + 1, n = 0, cur = null;
    const M = state.today.meal;
    text.split(/\r?\n/).forEach(raw => {
      const line = raw.trim(); if (!line) return;
      let m = line.match(/^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?\s*(.*)$/) ||
        line.match(/^()(\d{1,2})\s*[/.월-]\s*(\d{1,2})\s*일?\s*(?:\([^)]*\))?\s*(.*)$/) ||
        line.match(/^()()(\d{1,2})\s*일\s*(?:\([^)]*\))?\s*(.*)$/);
      if (m) {
        const yy = m[1] ? +m[1] : y, mm = m[2] ? +m[2] : mo, dd = +m[3];
        if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
          cur = `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
          M.days[cur] = cleanDish(m[4].replace(/[,·]/g, '<br>'));
          if (M.days[cur]) n++;
          return;
        }
      }
      if (cur) { M.days[cur] = (M.days[cur] ? M.days[cur] + '\n' : '') + cleanDish(line); }
    });
    // 오래된 급식 정리
    const old = dkey(new Date(Date.now() - 40 * 86400000));
    Object.keys(M.days).forEach(k => { if (k < old) delete M.days[k]; });
    save(); renderTodayMore(); renderBoardLive();
    toast(n ? `급식 ${n}일 치를 넣었어요.` : '날짜를 찾지 못했어요. "12/9 밥, 국"처럼 줄마다 날짜를 적어 주세요.');
  });
  // 켤 때 이번 달 급식이 없으면 조용히 가져오기
  setTimeout(() => {
    const M = state.today.meal;
    if (M.school && (!M.fetched || Date.now() - M.fetched > 3 * 86400000)) fetchMeals(false);
  }, 4000);

  // 주간학습안내 인쇄
  $('#todayWeekPrint').addEventListener('click', () => {
    const base = new Date(editDate.getFullYear(), editDate.getMonth(), editDate.getDate());
    const mon = new Date(base); mon.setDate(base.getDate() - ((base.getDay() + 6) % 7));
    const days = [0, 1, 2, 3, 4].map(k => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + k));
    const T2 = state.today;
    const weekNo = Math.ceil((mon.getDate() + new Date(mon.getFullYear(), mon.getMonth(), 1).getDay() - 1) / 7) + (new Date(mon.getFullYear(), mon.getMonth(), 1).getDay() === 0 ? 1 : 0);
    let html = `<h2>${mon.getMonth() + 1}월 ${weekNo}주 주간학습안내 <small>${mon.getMonth() + 1}. ${mon.getDate()}. ~ ${days[4].getMonth() + 1}. ${days[4].getDate()}.</small></h2>`;
    html += `<table class="p-week"><thead><tr><th></th>${days.map(d => `<th>${d.getMonth() + 1}/${d.getDate()} (${WEEK[d.getDay()]})</th>`).join('')}</tr></thead><tbody>`;
    T2.periods.forEach((p, i) => {
      html += `<tr><th>${i + 1}교시</th>${days.map((d, k) => `<td>${esc((T2.timetable[k] || [])[i] || '')}</td>`).join('')}</tr>`;
    });
    const cellLines = t => lines(t).map(esc).join('<br>');
    html += `<tr><th>준비물</th>${days.map(d => `<td class="p-tall">${cellLines(dayData(d).items)}</td>`).join('')}</tr>`;
    html += `<tr><th>알림</th>${days.map(d => `<td class="p-tall">${cellLines(dayData(d).notices)}</td>`).join('')}</tr>`;
    if (Object.keys(T2.meal.days || {}).length) html += `<tr><th>급식</th>${days.map(d => `<td class="p-tall">${esc(mealOn(d)).replace(/\n/g, '<br>')}</td>`).join('')}</tr>`;
    html += '</tbody></table>';
    const ev = upcomingEvents(mon).filter(e => e.days <= 13);
    if (ev.length) html += `<p><b>다가오는 행사</b> · ${ev.map(e => `${esc(e.name)} (${e.date.slice(5).replace('-', '/')})`).join(', ')}</p>`;
    printHTML(html);
  });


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
  // 자료를 통째로 바꿔도(백업 되돌리기, 새 학년) 늘 지금 자료를 가리키게
  const SG = new Proxy({}, { get: (_, k) => state.signal[k], set: (_, k, v) => { state.signal[k] = v; return true; } });
  $('#sgActPick').innerHTML = ACTS.map((a, i) =>
    `<button class="act-btn" data-act="${i}" style="--c:${a.color}"><span>${a.ico}</span><i>${a.name}</i></button>`).join('');

  function renderSignal() {
    const a = ACTS[SG.act] || ACTS[0];
    $('#sgActMain').innerHTML = `<div class="act-ico">${a.ico}</div><div class="act-name">${a.name}</div><div class="act-desc">${a.desc}</div>`;
    $('#sgActMain').style.setProperty('--c', a.color);
    $$('.act-btn').forEach(b => {
      const on = b.classList.toggle('on', +b.dataset.act === SG.act);
      b.setAttribute('aria-pressed', String(on));
    });
    $$('.lamp').forEach(l => {
      const on = l.classList.toggle('on', l.dataset.lamp === SG.lamp);
      l.setAttribute('aria-pressed', String(on));
    });
    $('#sgShowAct').checked = SG.show.act;
    $('#sgShowLight').checked = SG.show.light;
    $('#sgShowNoise').checked = SG.show.noise;
    $('#sgAct').classList.toggle('hidden', !SG.show.act);
    $('#sgLight').classList.toggle('hidden', !SG.show.light);
    $('#sgNoise').classList.toggle('hidden', !SG.show.noise);
    $('.sg-side').classList.toggle('hidden', !SG.show.light && !SG.show.noise);
    $('#sgStage').classList.toggle('no-act', !SG.show.act);
    $('#nzThreshold').value = nzTh();
    $('#nzBell').checked = SG.bell;
    $('#nzLimit').style.left = nzTh() + '%';
    $('#sgPie').style.setProperty('--c', (ACTS[SG.act] || ACTS[0]).color);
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
    if (el.requestFullscreen) el.requestFullscreen().catch(() => { el.classList.add('pseudo-full'); renderPraise(); });
    else { el.classList.add('pseudo-full'); renderPraise(); }
  });
  $('#sgExit').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    $('#sgStage').classList.remove('pseudo-full');
  });

  // ---------- 소음 측정기 ----------
  const NZ = { stream: null, ctx: null, analyser: null, buf: null, raf: 0, level: 0, overSince: 0, lastAlarm: 0, count: 0 };
  // 활동마다 한계가 달라요 (모둠 활동은 크게, 조용히는 작게)
  function nzTh() { const v = (SG.thresholds || {})[SG.act]; return v != null ? v : SG.threshold; }
  $('#nzThreshold').addEventListener('input', e => {
    SG.thresholds = SG.thresholds || {};
    SG.thresholds[SG.act] = +e.target.value; $('#nzLimit').style.left = e.target.value + '%'; save();
  });
  $('#nzCalib').addEventListener('click', () => {
    if (!NZ.stream) { toast('먼저 🎤 측정 시작을 눌러 주세요.'); return; }
    NZ.calib = { until: performance.now() + 3000, sum: 0, n: 0 };
    toast('3초 동안 조용히 해 주세요…');
  });
  const fmtSec = s => s >= 60 ? `${Math.floor(s / 60)}분 ${Math.floor(s % 60)}초` : `${Math.floor(s)}초`;
  // 활동 시간: 줄어드는 원
  const SGT = { endAt: 0, total: 0, iv: null };
  function sgTimerRender() {
    const pie = $('#sgPie');
    if (!SGT.endAt) { pie.classList.add('hidden'); return; }
    const rem = Math.max(0, (SGT.endAt - Date.now()) / 1000);
    const r = SGT.total ? rem / SGT.total : 0;
    pie.classList.remove('hidden');
    pie.style.setProperty('--p', r.toFixed(4));
    pie.style.setProperty('--s', (0.45 + 0.55 * r).toFixed(4));
    $('#sgPieText').textContent = fmt(rem);
    if (rem <= 0) {
      clearInterval(SGT.iv); SGT.endAt = 0;
      pie.classList.add('hidden');
      endChime();
      showBigAlert(`⏰ ${(ACTS[SG.act] || ACTS[0]).name} 시간 끝!`);
    }
  }
  $('#sgTimer').addEventListener('click', e => {
    const b = e.target.closest('[data-min]'); if (!b) return;
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    clearInterval(SGT.iv);
    const m = +b.dataset.min;
    if (!m) { SGT.endAt = 0; sgTimerRender(); return; }
    SGT.total = m * 60; SGT.endAt = Date.now() + SGT.total * 1000;
    SGT.iv = setInterval(sgTimerRender, 250);
    sgTimerRender();
  });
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
    NZ.count = 0; NZ.level = 0; NZ.quietSince = performance.now(); NZ.calib = null;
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
    const lv = NZ.level, th = nzTh();
    if (NZ.calib) {
      NZ.calib.sum += lv; NZ.calib.n++;
      if (performance.now() >= NZ.calib.until) {
        const avg = NZ.calib.sum / Math.max(1, NZ.calib.n);
        const v = Math.round(Math.max(20, Math.min(100, avg + 25)));
        SG.thresholds = SG.thresholds || {}; SG.thresholds[SG.act] = v; NZ.calib = null; save(); renderSignal();
        toast(`'${(ACTS[SG.act] || ACTS[0]).name}' 한계를 ${v}로 맞췄어요.`);
      }
    }
    $('#nzFill').style.width = lv.toFixed(1) + '%';
    const ratio = lv / th;
    const face = ratio < 0.6 ? ['😊', '조용해요'] : ratio < 0.9 ? ['🙂', '적당해요'] : ratio < 1 ? ['😐', '조금 커요'] : ['😣', '너무 시끄러워요!'];
    $('#nzFace').textContent = face[0];
    $('#nzLabel').textContent = face[1];
    $('#sgNoise').classList.toggle('loud', lv >= th);
    $('#nzFill').style.background = ratio < 0.6 ? '#40c057' : ratio < 1 ? '#fab005' : '#fa5252';
    const now = performance.now();
    // 조용히 유지한 시간과 오늘 최고 기록
    if (lv < th) {
      const q = (now - NZ.quietSince) / 1000;
      const day = dkey(new Date());
      if (!SG.quietBest || SG.quietBest.day !== day) SG.quietBest = { day, sec: 0 };
      if (q > SG.quietBest.sec + 1) { SG.quietBest.sec = Math.floor(q); if (Math.floor(q) % 10 === 0) save(); }
      if (!NZ.lastQ || now - NZ.lastQ > 500) {
        NZ.lastQ = now;
        $('#nzQuiet').innerHTML = `🤫 조용히 유지 <b>${fmtSec(q)}</b> · 오늘 최고 ${fmtSec(SG.quietBest.sec)}`;
      }
    }
    if (lv >= th) {
      if (!NZ.overSince) NZ.overSince = now;
      // 2초 넘게 계속 시끄러우면 알림 (4초에 한 번까지)
      if (now - NZ.overSince > 2000) NZ.quietSince = now;
      if (now - NZ.overSince > 2000 && now - NZ.lastAlarm > 4000) {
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
  // 크게 보기(학생들이 보는 화면)인지
  const prBig = () => { const el = $('#prStage'); return document.fullscreenElement === el || el.classList.contains('pseudo-full'); };
  // 공동 목표 모드: 큰 화면에는 학급 목표와 모둠 점수만
  const prViewMode = () => (prBig() && PR().coop !== false) ? 'group' : PR().mode;
  const prHasGroups = () => Object.keys(PR().groupOf).length > 0;
  const prMinusOn = () => !!PR().showMinus && !prBig();
  function renderPraise() {
    const P = PR();
    const viewMode = prViewMode();
    const goalOnly = prBig() && P.coop !== false && !prHasGroups();
    $('#prStage').classList.toggle('coop-big', prBig() && P.coop !== false);
    $('#prStage').classList.toggle('goal-only', goalOnly);
    while (P.groupScores.length < P.groupCount) P.groupScores.push(0);
    $$('#prMode button').forEach(b => b.classList.toggle('on', b.dataset.mode === P.mode));
    $('#prSort').value = P.sort;
    $('#prReasons').innerHTML = '<span class="hint">칭찬 이유:</span>' + P.reasons.map(r =>
      `<button class="chip-btn${P.reason === r ? ' on' : ''}" data-reason="${esc(r)}">${esc(r)}</button>`).join('');
    // 목표
    const g = P.goal, gi = goalNow();
    const pct = Math.min(100, (g.progress / Math.max(1, gi.target)) * 100);
    $('#prGoalNum').textContent = `${g.progress} / ${gi.target}점${gi.step ? ` (${gi.step}단계)` : ''}`;
    $('#prGoalReward2').textContent = gi.reward ? `→ ${gi.reward}` : '';
    $('#prGoalFill').style.width = pct + '%';
    $('#prGoal').classList.toggle('done', g.progress >= gi.target);
    const stg = goalStages(), top = stg.length ? stg[stg.length - 1].at : 0;
    $('#prGoal .pr-goal-track').innerHTML = `<div class="pr-goal-fill" id="prGoalFill" style="width:${pct}%"></div>` +
      (stg.length > 1 ? stg.slice(0, -1).filter(s => s.at < gi.target).map(s => `<i class="pr-stage-mark" style="left:${(s.at / gi.target * 100).toFixed(1)}%" title="${esc(s.reward)}">${s.at}</i>`).join('') : '');
    // 카드
    let items;
    if (goalOnly) {
      items = [];
    } else if (viewMode === 'student') {
      items = state.students.map((st, i) => ({ key: st.id, no: i + 1, name: st.name, score: P.scores[st.id] || 0,
        sub: P.groupOf[st.id] != null && P.groupOf[st.id] < P.groupCount ? groupName(P.groupOf[st.id]) : '', color: P.groupOf[st.id] != null ? GROUP_COLORS[P.groupOf[st.id] % 8] : null, absent: st.absent }));
    } else {
      items = Array.from({ length: P.groupCount }, (_, i) => ({ key: i, no: i + 1, name: groupName(i), score: P.groupScores[i] || 0,
        sub: state.students.filter(st => P.groupOf[st.id] === i).map(st => st.name).join(' · ') || '모둠원 없음', color: GROUP_COLORS[i % 8] }));
    }
    if (P.sort === 'score') items = items.slice().sort((a, b) => b.score - a.score || a.no - b.no);
    const grid = $('#prGrid');
    grid.classList.toggle('groups', viewMode === 'group');
    grid.style.setProperty('--cols', P.groupCount <= 4 ? P.groupCount : Math.ceil(P.groupCount / 2));
    grid.innerHTML = items.length ? items.map(it => `
      <div class="pr-card${it.absent ? ' absent' : ''}" data-key="${it.key}" style="${it.color ? `--gc:${it.color}` : ''}">
        ${prMinusOn() ? '<button class="pr-minus" title="−1점">−</button>' : ''}
        <div class="pr-name">${esc(it.name)}</div>
        <div class="pr-score">${it.score}</div>
        <div class="pr-stars">${stars(it.score)}</div>
        ${it.sub ? `<div class="pr-sub">${esc(it.sub)}</div>` : ''}
      </div>`).join('') : goalOnly ? '' : '<div class="empty">학생 명단을 먼저 넣어 주세요.</div>';
    // 최근 기록
    const recent = P.log.slice(-4).reverse().map(l => {
      const who = l.kind === 'g' ? groupName(l.key) : (l.key === 'all' ? '우리 반 모두' : nameOf(l.key));
      return `<span>${esc(who)} ${l.d > 0 ? '+' : ''}${l.d}${l.reason ? ` · ${esc(l.reason)}` : ''}</span>`;
    });
    $('#prLog').innerHTML = recent.length ? '최근: ' + recent.join('') : '';
  }

  // 단계 목표
  function goalStages() {
    return (PR().goal.stages || []).filter(s => s.at > 0).sort((x, y) => x.at - y.at);
  }
  function goalNow() {
    const g = PR().goal, st = goalStages();
    if (!st.length) return { target: g.target, reward: g.reward, step: 0 };
    let k = st.findIndex(s => s.at > g.progress);
    if (k < 0) k = st.length - 1;
    return { target: st[k].at, reward: st[k].reward, step: k + 1 };
  }
  // 이번에 넘어선 목표 (없으면 null)
  function goalCrossed(before, after) {
    const st = goalStages();
    const list = st.length ? st : [{ at: PR().goal.target, reward: PR().goal.reward }];
    return list.filter(s => before < s.at && after >= s.at).pop() || null;
  }
  function praisePop(kind, key) {
    const P = PR();
    if (!P.reason || P.reasonPop === false) return;
    const who = kind === 's' ? nameOf(key) : groupName(key);
    const pop = $('#prPop');
    pop.innerHTML = `👏 <b>${esc(who)}</b><br>'${esc(P.reason)}' 칭찬해요!`;
    pop.classList.remove('hidden', 'show'); void pop.offsetWidth; pop.classList.add('show');
    clearTimeout(praisePop.t);
    praisePop.t = setTimeout(() => pop.classList.add('hidden'), 1800);
  }
  function renderPraiseStatus() {
    const P = PR();
    const last = {};
    P.log.forEach(l => { if (l.kind === 's' && l.d > 0) last[l.key] = l.t; });
    const day = 86400000;
    const rows = state.students.map(st => ({ st, score: P.scores[st.id] || 0, last: last[st.id] || 0 }))
      .sort((x, y) => x.score - y.score || x.last - y.last);
    $('#prStatus').innerHTML = rows.length ? rows.map((r, i) => {
      const ago = r.last ? Math.floor((Date.now() - r.last) / day) : null;
      const when = ago == null ? '기록 없음' : ago === 0 ? '오늘' : `${ago}일 전`;
      return `<div class="ps-row${i < 5 ? ' low' : ''}"><span>${stNo(r.st.id)}. ${esc(r.st.name)}</span><b>${r.score}점</b><small>마지막 칭찬 ${when}</small></div>`;
    }).join('') : '<div class="hint">학생이 없어요.</div>';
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
      praisePop(kind, key);
      beep(1318, 0.12, 0.2); beep(1760, 0.18, 0.18, 0.08);
      if (newScore % 10 === 0) { card && card.classList.add('medal'); beep(2093, 0.3, 0.2, 0.2); }
    }
    const hit = goalCrossed(before, P.goal.progress);
    if (hit) { $('#prPop').classList.add('hidden'); celebrate(hit); }
  }
  function celebrate(hit) {
    const { reward, at } = hit;
    const stage = goalStages().findIndex(s => s.at === at);
    const symbol = ['🌱', '🌼', '🏆'][Math.min(2, Math.max(0, stage))];
    const host = document.fullscreenElement || document.body;
    const box = document.createElement('div');
    box.className = 'confetti milestone-' + Math.min(3, Math.max(1, stage + 1));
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
    msg.innerHTML = `${symbol} ${at}점 달성!${reward ? `<small>${esc(reward)}</small>` : ''}`;
    box.appendChild(msg);
    host.appendChild(box);
    [0, 0.15, 0.3, 0.5].forEach((w, i) => beep([1047, 1319, 1568, 2093][i], 0.35, 0.25, w));
    box.addEventListener('click', () => box.remove());
    setTimeout(() => box.remove(), 6000);
  }

  $('#prGrid').addEventListener('click', e => {
    const card = e.target.closest('.pr-card'); if (!card) return;
    const kind = prViewMode() === 'student' ? 's' : 'g';
    const key = +card.dataset.key;
    addPoint(kind, key, e.target.closest('.pr-minus') && prMinusOn() ? -1 : 1);
  });
  $('#prGrid').addEventListener('contextmenu', e => {
    const card = e.target.closest('.pr-card'); if (!card) return;
    e.preventDefault();
    if (!prMinusOn()) return;
    addPoint(prViewMode() === 'student' ? 's' : 'g', +card.dataset.key, -1);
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
    const vm = prViewMode();
    if (vm === 'student') state.students.forEach(st => { if (!st.absent) { P.scores[st.id] = (P.scores[st.id] || 0) + 1; n++; } });
    else for (let i = 0; i < P.groupCount; i++) { P.groupScores[i] = (P.groupScores[i] || 0) + 1; n++; }
    if (!n) return;
    P.goal.progress += n;
    P.log.push({ kind: vm === 'student' ? 'S' : 'G', key: 'all', d: 1, n, reason: P.reason, t: Date.now() });
    save(); renderPraise();
    $$('#prGrid .pr-card').forEach(c => { if (!c.classList.contains('absent')) floatText(c, '+1'); });
    [0, 0.1, 0.2].forEach((w, i) => beep([1047, 1319, 1568][i], 0.2, 0.2, w));
    const hit = goalCrossed(before, P.goal.progress);
    if (hit) celebrate(hit);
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
    $('#prCoop').checked = P.coop !== false;
    $('#prShowMinus').checked = !!P.showMinus;
    $('#prReasonPop').checked = P.reasonPop !== false;
    if (document.activeElement !== $('#prStages')) $('#prStages').value = (P.goal.stages || []).map(s => `${s.at} ${s.reward}`.trim()).join('\n');
    renderPraiseStatus();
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
  $('#prCoop').addEventListener('change', e => { PR().coop = e.target.checked; save(); renderPraise(); });
  $('#prShowMinus').addEventListener('change', e => { PR().showMinus = e.target.checked; save(); renderPraise(); });
  $('#prReasonPop').addEventListener('change', e => { PR().reasonPop = e.target.checked; save(); });
  $('#prStages').addEventListener('change', e => {
    PR().goal.stages = e.target.value.split(/\r?\n/).map(l => {
      const m = l.trim().match(/^(\d+)\s*(?:점)?\s*[:\-]?\s*(.*)$/);
      return m ? { at: +m[1], reward: m[2].trim() } : null;
    }).filter(s => s && s.at > 0).slice(0, 10);
    save(); renderPraise();
  });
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
    if (el.requestFullscreen) el.requestFullscreen().catch(() => { el.classList.add('pseudo-full'); renderPraise(); });
    else { el.classList.add('pseudo-full'); renderPraise(); }
  });
  $('#prExit').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    $('#prStage').classList.remove('pseudo-full');
    renderPraise();
  });
  document.addEventListener('fullscreenchange', () => { if (currentTab === 'praise') setTimeout(renderPraise, 30); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('#prStage').classList.contains('pseudo-full')) { $('#prStage').classList.remove('pseudo-full'); renderPraise(); }
  });

  // =====================================================
  // 역할 배정 (1인 1역)
  // =====================================================
  const RL = () => state.roles;
  const ROLE_PERIOD = { week: 7, twoweek: 14, month: 30, semester: 120 };
  const ROLE_PERIOD_NAME = { week: '매주', twoweek: '2주마다', month: '매달', semester: '한 학기마다' };
  let rolePreview = null;
  const dateKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // 일자리마다 인원만큼 칸으로 펼치기
  function roleSlots() {
    const out = [];
    RL().jobs.forEach((j, ji) => { for (let k = 0; k < Math.max(1, j.count || 1); k++) out.push(ji); });
    return out;
  }
  function makeRoleAssign(method) {
    const R = RL(), slots = roleSlots();
    const ids = state.students.map(s => s.id);
    const prev = R.assign || [];
    let order;
    if (method === 'order') {
      order = ids.slice();
    } else if (method === 'rotate' && prev.some(v => v != null)) {
      // 지금 칸에서 한 칸씩 다음 일로
      order = new Array(Math.max(slots.length, ids.length)).fill(null);
      const placed = new Set();
      prev.forEach((id, k) => {
        if (id == null || !ids.includes(id)) return;
        order[(k + 1) % Math.max(slots.length, ids.length)] = id; placed.add(id);
      });
      const rest = ids.filter(id => !placed.has(id));
      for (let k = 0; k < order.length && rest.length; k++) if (order[k] == null) order[k] = rest.shift();
    } else {
      // 지난번과 같은 일을 피해서 섞기
      const recent = (R.history || []).slice(0, 2);
      let best = null, bestScore = Infinity;
      for (let t = 0; t < 400 && bestScore > 0; t++) {
        const perm = shuffle(ids);
        let score = 0;
        perm.forEach((id, k) => {
          if (k >= slots.length) return;
          recent.forEach((h, w) => { const was = h.indexOf(id); if (was >= 0 && slots[was] === slots[k]) score += w ? 1 : 5; });
        });
        if (score < bestScore) { bestScore = score; best = perm; }
      }
      order = best;
    }
    return slots.map((_, k) => (order[k] != null ? order[k] : null));
  }
  function roleNextDate() {
    const R = RL();
    if (!R.startedAt) return null;
    return new Date(R.startedAt + ROLE_PERIOD[R.period || 'week'] * 86400000);
  }
  function renderRoles() {
    const R = RL(), slots = roleSlots();
    $$('#roleMethod button').forEach(b => b.classList.toggle('on', b.dataset.m === R.method));
    $('#rolePeriod').value = R.period;
    $('#roleCheck').checked = !!R.check;
    const assign = rolePreview || R.assign || [];
    const today = dateKey();
    const done = (R.done && R.done.date === today) ? R.done.slots : {};
    const ids = new Set(state.students.map(s => s.id));
    const prevAssign = R.assign || [];
    $('#roleGrid').innerHTML = slots.length ? slots.map((ji, k) => {
      const id = assign[k] != null && ids.has(assign[k]) ? assign[k] : null;
      const before = rolePreview && prevAssign[k] != null && ids.has(prevAssign[k]) ? nameOf(prevAssign[k]) : '';
      return `<div class="role-card${!rolePreview && R.check && done[k] ? ' done' : ''}${id == null ? ' empty' : ''}" data-k="${k}">
        <div class="role-job">${esc(R.jobs[ji].name)}</div>
        <div class="role-name">${id != null ? esc(nameOf(id)) : '빈칸'}</div>
        ${before ? `<div class="role-before">지금: ${esc(before)}</div>` : ''}
        ${!rolePreview && R.check && done[k] ? '<div class="role-stamp">완료</div>' : ''}
      </div>`;
    }).join('') : '<div class="empty">역할 목록을 먼저 만들어 주세요.</div>';
    const assigned = new Set(assign.filter(v => v != null));
    const free = state.students.filter(s => !assigned.has(s.id));
    $('#roleFree').innerHTML = free.length ? '역할이 없는 학생: ' + free.map(s => `<span class="chip">${esc(s.name)}</span>`).join('') : '';
    $('#rolePreviewBar').classList.toggle('hidden', !rolePreview);
    $('#roleMake').classList.toggle('hidden', !!rolePreview);
    const next = roleNextDate();
    let info = `역할 ${slots.length}칸 · 학생 ${state.students.length}명 · ${ROLE_PERIOD_NAME[R.period]} 바꿔요.`;
    if (next) info += ` 다음 바꿀 날: ${next.getMonth() + 1}월 ${next.getDate()}일` + (next <= new Date() ? ' (바꿀 때가 됐어요!)' : '');
    if (R.check && !rolePreview) info += ' · 하교 전에 맡은 일을 했으면 카드를 눌러 완료 표시해요.';
    $('#roleInfo').textContent = info;
  }
  function renderRoleJobs() {
    $('#roleJobList').innerHTML = RL().jobs.map((j, i) => `
      <div class="area-row" data-i="${i}">
        <input type="text" class="job-name" value="${esc(j.name)}" maxlength="20" placeholder="역할 이름">
        <label class="field"><select class="job-count">${[1, 2, 3, 4].map(n => `<option ${n === (j.count || 1) ? 'selected' : ''}>${n}</option>`).join('')}</select> 명</label>
        <button class="btn ghost job-del" title="지우기">✕</button>
      </div>`).join('') + `<div class="hint">역할 ${roleSlots().length}칸 · 학생 ${state.students.length}명</div>`;
  }
  $('#roleMethod').addEventListener('click', e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    RL().method = b.dataset.m; save(); renderRoles();
  });
  $('#rolePeriod').addEventListener('change', e => { RL().period = e.target.value; save(); renderRoles(); });
  $('#roleCheck').addEventListener('change', e => { RL().check = e.target.checked; save(); renderRoles(); });
  $('#roleMake').addEventListener('click', () => {
    if (!state.students.length) { toast('학생 명단을 먼저 넣어 주세요.'); return; }
    if (!RL().jobs.length) { toast('역할 목록을 먼저 만들어 주세요.'); return; }
    rolePreview = makeRoleAssign(RL().method);
    renderRoles();
  });
  $('#roleAgain').addEventListener('click', () => { rolePreview = makeRoleAssign(RL().method === 'order' ? 'shuffle' : RL().method); renderRoles(); });
  $('#roleCancel').addEventListener('click', () => { rolePreview = null; renderRoles(); });
  $('#roleApply').addEventListener('click', () => {
    const R = RL();
    if (R.assign && R.assign.some(v => v != null)) R.history = [R.assign, ...(R.history || [])].slice(0, 4);
    R.assign = rolePreview; R.startedAt = Date.now(); R.done = null;
    rolePreview = null;
    save(); renderRoles();
    toast('새 역할을 정했어요! 안내판 아침 화면에도 보여요.');
  });
  $('#roleGrid').addEventListener('click', e => {
    const card = e.target.closest('.role-card'); if (!card || rolePreview) return;
    const R = RL();
    if (!R.check) return;
    const today = dateKey();
    if (!R.done || R.done.date !== today) R.done = { date: today, slots: {} };
    const k = card.dataset.k;
    if (R.done.slots[k]) delete R.done.slots[k]; else { R.done.slots[k] = true; beep(1046, 0.1, 0.15); }
    save(); renderRoles();
  });
  $('#roleJobsBtn').addEventListener('click', () => { $('#roleJobs').classList.toggle('hidden'); renderRoleJobs(); });
  $('#roleJobsDone').addEventListener('click', () => { $('#roleJobs').classList.add('hidden'); renderRoles(); });
  $('#roleJobAdd').addEventListener('click', () => { RL().jobs.push({ name: '', count: 1 }); save(); renderRoleJobs(); });
  $('#roleJobList').addEventListener('input', e => {
    const row = e.target.closest('.area-row'); if (!row || !e.target.classList.contains('job-name')) return;
    RL().jobs[+row.dataset.i].name = e.target.value; save();
  });
  $('#roleJobList').addEventListener('change', e => {
    const row = e.target.closest('.area-row'); if (!row || !e.target.classList.contains('job-count')) return;
    RL().jobs[+row.dataset.i].count = +e.target.value; save(); renderRoleJobs();
  });
  $('#roleJobList').addEventListener('click', e => {
    const del = e.target.closest('.job-del'); if (!del) return;
    RL().jobs.splice(+del.closest('.area-row').dataset.i, 1); RL().assign = []; save(); renderRoleJobs();
  });
  $('#rolePrint').addEventListener('click', () => {
    const R = RL(), slots = roleSlots();
    if (!(R.assign || []).some(v => v != null)) { toast('먼저 역할을 정해 주세요.'); return; }
    printHTML(`<h2>우리 반 1인 1역</h2><table class="p-list">${slots.map((ji, k) =>
      `<tr><th>${esc(R.jobs[ji].name)}</th><td>${esc(R.assign[k] != null ? nameOf(R.assign[k]) : '')}</td></tr>`).join('')}</table>`);
  });
  $('#roleFull').addEventListener('click', () => {
    const el = $('#roleStage');
    if (document.fullscreenElement) document.exitFullscreen();
    else el.requestFullscreen().catch(() => toast('크게 보기를 열 수 없어요.'));
  });
  // 안내판에서 쓰는 오늘의 역할
  function currentRoles() {
    const R = RL(), slots = roleSlots(), ids = new Set(state.students.map(s => s.id));
    return slots.map((ji, k) => ({ job: R.jobs[ji].name, id: (R.assign || [])[k] })).filter(r => r.id != null && ids.has(r.id));
  }

  // =====================================================
  // 제출 확인판
  // =====================================================
  const SB = () => state.submit;
  function curSubmit() { return SB().items.find(it => it.id === SB().cur) || SB().items[0] || null; }
  function renderSubmit() {
    const S = SB();
    const it = curSubmit();
    $('#subList').innerHTML = S.items.length ? S.items.map(x => {
      const n = state.students.filter(st => x.done[st.id]).length;
      return `<button class="sub-item${it && x.id === it.id ? ' on' : ''}" data-id="${x.id}"><b>${esc(x.title)}</b><small>${esc(x.date.slice(5).replace('-', '/'))} · ${n}/${state.students.length}</small></button>`;
    }).join('') : '<div class="hint">왼쪽 위 ＋ 새 확인으로 만들어요.</div>';
    $('#subMissingOnly').checked = !!S.onlyMissing;
    if (!it) {
      $('#subTitle').textContent = '';
      $('#subGrid').innerHTML = '<div class="empty">과제나 안내장 회신을 확인할 때 써요.<br>＋ 새 확인을 눌러 주세요.</div>';
      $('#subCount').textContent = '';
      return;
    }
    $('#subTitle').textContent = it.title;
    const list = state.students.filter(st => !S.onlyMissing || !it.done[st.id]);
    $('#subGrid').innerHTML = list.length ? list.map(st => {
      const no = state.students.indexOf(st) + 1;
      return `<button class="sub-card${it.done[st.id] ? ' done' : ''}${st.absent ? ' absent' : ''}" data-id="${st.id}">
        <span class="no">${no}</span><span class="nm">${esc(st.name)}</span>${it.done[st.id] ? '<span class="stamp">냈어요</span>' : ''}</button>`;
    }).join('') : '<div class="empty">🎉 모두 냈어요!</div>';
    const doneN = state.students.filter(st => it.done[st.id]).length;
    $('#subCount').innerHTML = `낸 학생 <b>${doneN}</b> / ${state.students.length}명 · 아직 <b>${state.students.length - doneN}</b>명`;
  }
  function addSubmit() {
    const title = $('#subNew').value.trim();
    if (!title) { $('#subNew').focus(); toast('무엇을 확인할지 적어 주세요. 예: 수학 익힘책'); return; }
    const S = SB();
    const id = (S.nextId = (S.nextId || 1) + 1);
    S.items.unshift({ id, title, date: dateKey(), done: {} });
    if (S.items.length > 60) S.items.length = 60;
    S.cur = id;
    $('#subNew').value = '';
    save(); renderSubmit();
  }
  $('#subAdd').addEventListener('click', addSubmit);
  $('#subNew').addEventListener('keydown', e => { if (e.key === 'Enter') addSubmit(); });
  $('#subList').addEventListener('click', e => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    SB().cur = +b.dataset.id; save(); renderSubmit();
  });
  $('#subGrid').addEventListener('click', e => {
    const b = e.target.closest('.sub-card'); if (!b) return;
    const it = curSubmit(); if (!it) return;
    const id = +b.dataset.id;
    if (it.done[id]) delete it.done[id]; else { it.done[id] = true; beep(988, 0.08, 0.15); }
    save(); renderSubmit();
  });
  $('#subMissingOnly').addEventListener('change', e => { SB().onlyMissing = e.target.checked; save(); renderSubmit(); });
  $('#subAll').addEventListener('click', () => {
    const it = curSubmit(); if (!it) return;
    state.students.forEach(st => { if (!st.absent) it.done[st.id] = true; });
    save(); renderSubmit();
  });
  $('#subClear').addEventListener('click', () => {
    const it = curSubmit(); if (!it) return;
    if (!confirm(`'${it.title}' 표시를 모두 지울까요?`)) return;
    it.done = {}; save(); renderSubmit();
  });
  $('#subDelete').addEventListener('click', () => {
    const it = curSubmit(); if (!it) return;
    if (!confirm(`'${it.title}' 확인을 지울까요?`)) return;
    SB().items = SB().items.filter(x => x !== it); SB().cur = SB().items[0] ? SB().items[0].id : null;
    save(); renderSubmit();
  });
  $('#subPrint').addEventListener('click', () => {
    const it = curSubmit(); if (!it) return;
    const missing = state.students.filter(st => !it.done[st.id]);
    printHTML(`<h2>${esc(it.title)} <small>${esc(it.date)}</small></h2><p>아직 안 낸 학생 ${missing.length}명</p>` +
      `<table class="p-list">${missing.map(st => `<tr><td>${state.students.indexOf(st) + 1}</td><td>${esc(st.name)}</td></tr>`).join('')}</table>`);
  });
  $('#subFull').addEventListener('click', () => {
    const el = $('#subStage');
    if (document.fullscreenElement) document.exitFullscreen();
    else el.requestFullscreen().catch(() => toast('크게 보기를 열 수 없어요.'));
  });

  // ---------------- 시작 ----------------
  updateBrand();
  renderSeats();
  renderPickIdle();
})();
