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
      seats: { rows: 4, cols: 6, layout: [], fixed: {}, prev: null, pairHistory: [], teacherView: false,
        rules: { history: 2, avoidSame: true, apart: [], front: [] }, keepOrder: true },
      pick: { count: 1, picked: [], excludeAbsent: true, noRepeat: false, numOnly: false, gender: 'all', sound: true },
      timer: { total: 300, sound: true, warn1: false, style: 'ring' },
      clean: { areas: JSON.parse(JSON.stringify(window.DEFAULT_CLEAN_AREAS || [])), plans: {} },
      memo: { text: '', size: 48, paper: 'plain' },
      noise: { threshold: 70, bell: true, quietBest: { day: '', sec: 0 } },
      warmth: { value: 0, target: 100, reward: '' },
      ui: { hidden: [] }, markDay: '',
      submit: { items: [], cur: null, onlyMissing: false, nextId: 1 }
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
      // 2.0의 학급 공동 목표와 마이크 기준을 한 번만 이어받습니다.
      const goal = data.praise?.goal;
      const oldNoise = data.signal;
      if (!data.warmth && goal) {
        const stages = (goal.stages || []).filter(s => s.at > 0).sort((a, b) => a.at - b.at);
        const stage = stages.find(s => s.at > goal.progress) || stages.at(-1);
        data.warmth = {
          value: goal.progress || 0,
          target: stage?.at || goal.target || 100,
          reward: stage?.reward || goal.reward || ''
        };
      }
      if (!data.noise && oldNoise) {
        data.noise = {
          threshold: oldNoise.thresholds?.[oldNoise.act] ?? oldNoise.threshold ?? 70,
          bell: oldNoise.bell !== false,
          quietBest: oldNoise.quietBest || base.noise.quietBest
        };
      }
      return {
        ...base,
        ...data,
        seats: { ...base.seats, ...(data.seats || {}), rules: { ...base.seats.rules, ...((data.seats || {}).rules || {}) } },
        pick: { ...base.pick, ...(data.pick || {}) },
        timer: { ...base.timer, ...(data.timer || {}) },
        clean: { ...base.clean, ...(data.clean || {}) },
        memo: { ...base.memo, ...data.memo },
        noise: { ...base.noise, ...data.noise },
        warmth: { ...base.warmth, ...data.warmth },
        ui: { ...base.ui, ...data.ui },
        submit: { ...base.submit, ...data.submit }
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
    if (state.ui.hidden.includes(tab) && tab !== 'roster') tab = $('.nav-btn:not(.hidden)').dataset.tab;
    if (currentTab === 'noise' && tab !== 'noise') nzStop();
    if (currentTab === 'pick' && tab !== 'pick') cancelPick();
    if (currentTab === 'seats' && tab !== 'seats' && activity) seatsHardReset();
    currentTab = tab;
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + tab));
    if (tab === 'seats' && !activity) renderSeats();
    if (tab === 'roster') renderRoster();
    if (tab === 'clean') renderClean();
    if (tab === 'pick') renderPickIdle();
    if (tab === 'board') refreshShortcutStatus();
    if (tab === 'memo') {
      renderMemo();
      if (!$('.app').inert) memoText.focus();
    }
    if (tab === 'noise') renderNoise();
    if (tab === 'warmth') renderWarmth();
    if (tab === 'submit') renderSubmit();
  }

  // =====================================================
  // 자리 바꾸기 (3D 교실)
  // =====================================================
  const AVATARS = ['🐻', '🐰', '🦊', '🐼', '🐯', '🐨', '🐸', '🐵', '🐧', '🐤', '🦁', '🐶', '🐱', '🐹', '🐮', '🐷', '🦄', '🐙', '🦉', '🐳', '🦒', '🐢', '🦔', '🐝'];
  const avatarOf = id => AVATARS[(id * 7 + 3) % AVATARS.length];
  const SEAT = { editing: false, clickMode: 'fix', swapSel: null };
  const seatFloor = $('#seatFloor');
  const seatStage = $('#seatStage');
  const SS = () => state.seats;
  const cellCount = () => SS().rows * SS().cols;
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
      cols = Math.min(12, Math.max(n - 18, n > 14 ? 9 : n > 8 ? 7 : 5));
      rows = Math.max(3, Math.ceil((n - (cols - 2)) / 2));
      desk = (r, c) => c === 0 || c === cols - 1 || r === rows - 1;
    }
    rows = Math.min(10, Math.max(1, rows)); cols = Math.min(12, Math.max(1, cols));
    // 지금 앉은 순서(앞줄 왼쪽부터) 그대로 새 책상에 옮기기
    const order = (S.keepOrder && !silent && Array.isArray(S.layout)) ? S.layout.filter(v => v != null) : [];
    S.rows = rows; S.cols = cols;
    S.desks = Array.from({ length: rows * cols }, (_, i) => desk(Math.floor(i / cols), i % cols));
    S.layout = []; S.fixed = {}; S.prev = null;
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
  const ROW_DEPTH = 114;
  const classroom = $('#classroomCanvas');
  const camera = $('#seatCamera');
  const room = $('#seatRoom');
  const pawnEls = new Map();
  let scene;
  let activity = null;

  function measureRoom() {
    const S = SS();
    const columnWidths = Array.from({ length: S.cols }, (_, c) => {
      const hasDesk = S.desks.some((desk, i) => desk && i % S.cols === c);
      return (hasDesk || SEAT.editing) ? 124 : 56;
    });
    const gridWidth = columnWidths.reduce((total, width) => total + width, 0);
    const queue = activity?.line || [];
    const queueColumns = Math.min(10, Math.ceil(Math.sqrt(queue.length * 3)));
    const width = Math.max(490, gridWidth + 126, queueColumns * 120 + 90);
    let x = (width - gridWidth) / 2;
    const centers = columnWidths.map(w => { x += w; return x - w / 2; });
    const perLine = Math.max(1, Math.floor((width - 90) / 120));
    const queueDepth = queue.length ? Math.ceil(queue.length / perLine) * 69 : 0;
    const front = queueDepth + (S.teacherView ? 44 : 32);
    const depth = front + S.rows * ROW_DEPTH + (S.teacherView ? 32 : 12);
    const view = new ClassroomView(width, depth, +camera.value, S.teacherView);
    return { width, centers, front, perLine, depth, view, desks: [] };
  }

  function floorPoint(x, y) {
    return SS().teacherView ? { x: scene.width - x, y: scene.depth - y } : { x, y };
  }

  function project(x, y) {
    const point = floorPoint(x, y);
    return scene.view.project(point.x, point.y);
  }

  function deskCenter(i) {
    const { r, c } = rcOf(i);
    return { x: scene.centers[c], y: scene.front + (r + .5) * ROW_DEPTH };
  }

  function queuePoint(slot) {
    const row = Math.floor(slot / scene.perLine);
    const count = Math.min(scene.perLine, activity.line.length - row * scene.perLine);
    return {
      x: scene.width / 2 + (slot % scene.perLine - (count - 1) / 2) * 120,
      y: (SS().teacherView ? 72 : 47) + row * 69
    };
  }

  function fitRoom() {
    if (!scene || !seatStage.clientHeight || !seatStage.clientWidth) return;
    const { view } = scene;
    const scale = Math.min((seatStage.clientWidth - 12) / view.viewWidth,
      (seatStage.clientHeight - 12) / view.viewHeight);
    room.style.setProperty('--seat-hit', (44.1 / scale) + 'px');
    room.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
    view.draw(classroom, scene.desks, scale * devicePixelRatio);
  }
  new ResizeObserver(fitRoom).observe(seatStage);
  camera.addEventListener('input', () => {
    if (!activity) renderSeats();
  });

  function position(el, point) {
    const p = project(point.x, point.y);
    el.style.left = p.x + 'px';
    el.style.top = p.y + 'px';
    el.style.setProperty('--depth-scale', p.scale);
  }

  function renderSeats() {
    normalizeSeats();
    const S = SS();
    scene = measureRoom();
    // 앞줄에서도 책상을 누를 수 있도록 편집할 때 최소 높이를 확보한다.
    seatStage.style.minHeight = SEAT.editing ? Math.ceil(scene.view.viewHeight * .68 + 12) + 'px' : '';
    room.style.width = scene.view.viewWidth + 'px';
    room.style.height = scene.view.viewHeight + 'px';
    room.style.setProperty('--chair-shift', scene.view.sin * 24 + 'px');
    camera.setAttribute('aria-valuetext', camera.value + '도');
    seatStage.classList.toggle('teacher', !!S.teacherView);
    seatStage.classList.toggle('editing', SEAT.editing);
    $('#seatRows').value = S.rows;
    $('#seatCols').value = S.cols;
    $('#seatView').textContent = S.teacherView ? '학생 시점' : '교사 시점';
    const desks = document.createDocumentFragment();
    const queued = new Set(activity?.queue || []);
    const focusedDesk = seatFloor.contains(document.activeElement) ? document.activeElement.dataset.idx : null;
    for (let i = 0; i < cellCount(); i++) {
      if (!S.desks[i] && !SEAT.editing) continue;
      const desk = document.createElement('button');
      desk.type = 'button';
      desk.className = S.desks[i] ? 'desk3d' : 'tile-empty';
      desk.dataset.idx = i;
      const name = S.layout[i] != null && !queued.has(S.layout[i]) ? nameOf(S.layout[i]) : '';
      const { r, c } = rcOf(i);
      desk.title = name;
      desk.setAttribute('aria-label', (r + 1) + '줄 ' + (c + 1) + '칸 · ' +
        (name || (S.desks[i] ? '빈 책상' : '통로')) + (S.fixed[i] ? ' · 고정' : ''));
      const pressed = SEAT.editing ? S.desks[i] : SEAT.clickMode === 'fix' ? !!S.fixed[i] : SEAT.swapSel === i;
      desk.setAttribute('aria-pressed', pressed);
      desk.classList.toggle('fixed', !!S.fixed[i]);
      desk.classList.toggle('sel', SEAT.swapSel === i);
      desk.disabled = !!activity;
      const point = deskCenter(i);
      if (S.desks[i]) {
        scene.desks.push({ ...floorPoint(point.x, point.y), pinned: !!S.fixed[i], selected: SEAT.swapSel === i });
        if (S.fixed[i]) desk.innerHTML = '<b class="pin">📌</b>';
      }
      position(desk, point);
      desks.appendChild(desk);
    }
    seatFloor.replaceChildren(desks);
    if (focusedDesk != null) seatFloor.querySelector('[data-idx="' + focusedDesk + '"]')?.focus({ preventScroll: true });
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
      pawn.classList.toggle('absent', !!student.absent);
      pawn.classList.toggle('fixed', !!S.fixed[idx]);
      pawn.classList.toggle('sel', SEAT.swapSel === idx);
      pawn.firstElementChild.textContent = avatarOf(id);
      pawn.firstElementChild.setAttribute('aria-hidden', 'true');
      pawn.lastElementChild.textContent = student.name;
      position(pawn, queued.has(id) ? queuePoint(activity.line.indexOf(id)) : deskCenter(idx));
    });
    for (const [id, el] of pawnEls) if (!alive.has(id)) { el.remove(); pawnEls.delete(id); }
    const fixed = Object.keys(S.fixed).length, count = deskCount(), shortage = state.students.length - count;
    $('#seatInfo').textContent = '책상 ' + count + '개 · 학생 ' + state.students.length + '명' +
      (fixed ? ' · 고정 ' + fixed + '자리' : '') + (shortage > 0 ? ' · 책상 ' + shortage + '개를 더 놓아 주세요.' : '');
    $('#seatEditInfo').textContent = '책상 ' + count + '개 / 학생 ' + state.students.length + '명';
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
    for (const id of ['seatShuffle','seatAllAtOnce','seatEditBtn','seatView','seatUndo','seatUnfix','seatCamera']) {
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
    renderSeats();
  }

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
      ? '앉은 순서를 유지하고 고정을 풀어 책상을 새로 놓을까요?'
      : '지금 자리와 고정을 초기화하고 책상을 새로 놓을까요?')) return;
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
        cells += S.desks[i] ? `<td>${esc(S.layout[i] != null ? nameOf(S.layout[i]) : '')}</td>` : '<td class="aisle"></td>';
      }
      rowsHtml += `<tr>${cells}</tr>`;
    }
    const top = S.teacherView ? '' : '<div class="p-board">칠 판</div>';
    const bottom = S.teacherView ? '<div class="p-board">교 탁</div>' : '';
    const d = new Date();
    printHTML(`<h2>우리반 자리표 <small>${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.</small></h2>${top}<table class="p-seats">${rowsHtml}</table>${bottom}`);
  });
  $('#seatExport').addEventListener('click', () => {
    const S = SS();
    const q = v => `"${String(v).replace(/"/g, '""')}"`;
    const lines = ['우리반 자리표 (앞쪽이 칠판)', ''];
    for (let r = 0; r < S.rows; r++) {
      const cells = [];
      for (let c = 0; c < S.cols; c++) {
        const i = r * S.cols + c;
        cells.push(q(S.desks[i] && S.layout[i] != null ? nameOf(S.layout[i]) : ''));
      }
      lines.push(cells.join(','));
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
    $('#seatFull').textContent = document.fullscreenElement === $('#tab-seats') ? '⛶ 크게 보기 닫기' : '⛶ 크게 보기';
  });

  // =====================================================
  // 랜덤 뽑기
  // =====================================================
  let pickTimer = null;

  function pickEntries() {
    const p = state.pick;
    const picked = new Set(p.picked);
    return state.students.map((student, i) => {
      let reason = '';
      if (p.gender !== 'all' && student.gender !== p.gender) reason = '대상 아님';
      else if (p.excludeAbsent && student.absent) reason = student.mark || '결석';
      else if (p.noRepeat && picked.has(student.id)) reason = '이미 뽑힘';
      return {
        id: student.id, number: i + 1, reason,
        label: p.numOnly ? `${i + 1}번` : student.name
      };
    });
  }

  function renderPickIdle(winners = []) {
    if (pickTimer !== null) return;
    const p = state.pick;
    const entries = pickEntries();
    const available = entries.filter(entry => !entry.reason).length;
    const selected = new Set(winners.map(entry => entry.id));
    const grid = $('#pickGrid');
    const columns = Math.min(entries.length, Math.ceil(Math.sqrt(entries.length * 1.45)));
    grid.style.setProperty('--pick-cols', Math.max(1, columns));
    grid.classList.toggle('numbers-only', p.numOnly);
    grid.innerHTML = entries.length ? entries.map(entry => {
      const status = selected.has(entry.id) ? ' won' : entry.reason ? ' out' : '';
      return `<li class="pick-card${status}" data-id="${entry.id}" title="${esc(entry.reason)}">
        ${p.numOnly ? '' : `<span class="pick-no">${entry.number}</span>`}
        <b>${esc(entry.label)}</b>
      </li>`;
    }).join('') : '<li class="empty">학생 명단에 학생을 추가해 주세요.</li>';

    $$('#pickGender button').forEach(button => {
      const selected = button.dataset.gender === p.gender;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    $('#pickNumOnly').checked = p.numOnly;
    $('#pickExcludeAbsent').checked = p.excludeAbsent;
    $('#pickNoRepeat').checked = p.noRepeat;
    $('#pickSound').checked = p.sound;
    $('#pickCount').textContent = p.count;
    $('#pickMinus').disabled = p.count <= 1;
    $('#pickPlus').disabled = p.count >= 10;
    $('#pickGo').disabled = !available;
    $('#pickGo').textContent = winners.length ? '다시 뽑기' : '뽑기';
    $('#pickReset').disabled = !p.picked.length;
    $('#pickResult').textContent = winners.map(entry => entry.label).join(' · ');

    const info = $('#pickInfo');
    info.textContent = `후보 ${available}명`;
    if (!available && entries.length) {
      if (p.gender !== 'all' && !state.students.some(s => s.gender === p.gender)) {
        info.textContent = '학생 명단에서 성별을 지정해 주세요.';
      } else if (entries.some(entry => entry.reason === '이미 뽑힘')) {
        info.textContent = '모두 뽑혔어요. 기록을 지우면 다시 뽑을 수 있어요.';
      } else {
        info.textContent = '출결과 뽑기 대상을 확인해 주세요.';
      }
    }
    const labels = new Map(entries.map(entry => [entry.id, entry.label]));
    const history = p.picked.map(id => labels.get(id)).filter(Boolean);
    $('#pickedLog').textContent = history.length ? '뽑힌 학생  ' + history.join(' · ') : '';
  }

  function updatePick(changes) {
    Object.assign(state.pick, changes);
    save();
    renderPickIdle();
  }
  $('#pickMinus').addEventListener('click', () => updatePick({ count: state.pick.count - 1 }));
  $('#pickPlus').addEventListener('click', () => updatePick({ count: state.pick.count + 1 }));
  $('#pickExcludeAbsent').addEventListener('change', e => updatePick({ excludeAbsent: e.target.checked }));
  $('#pickNoRepeat').addEventListener('change', e => updatePick({ noRepeat: e.target.checked }));
  $('#pickNumOnly').addEventListener('change', e => updatePick({ numOnly: e.target.checked }));
  $('#pickSound').addEventListener('change', e => {
    state.pick.sound = e.target.checked;
    save();
  });
  $('#pickReset').addEventListener('click', () => updatePick({ picked: [] }));
  $('#pickGender').addEventListener('click', e => {
    const button = e.target.closest('[data-gender]');
    if (button) updatePick({ gender: button.dataset.gender });
  });

  function setPicking(active) {
    $$('#tab-pick button, #tab-pick input:not(#pickSound)').forEach(el => { el.disabled = active; });
    $('#pickGrid').setAttribute('aria-busy', String(active));
  }
  function cancelPick() {
    if (pickTimer === null) return;
    clearTimeout(pickTimer);
    pickTimer = null;
    setPicking(false);
  }
  $('#pickGo').addEventListener('click', () => {
    if (pickTimer !== null) return;
    const pool = pickEntries().filter(entry => !entry.reason);
    if (!pool.length) return;
    const winners = shuffle(pool).slice(0, state.pick.count);
    if (winners.length < state.pick.count) toast(`후보 ${pool.length}명을 모두 뽑아요.`);
    renderPickIdle();
    setPicking(true);
    $('#pickGo').textContent = '뽑는 중…';
    const cards = $$('#pickGrid .pick-card:not(.out)');
    // 당첨자는 먼저 고르고, 효과의 마지막 박자를 당첨 카드에 맞춥니다.
    const beats = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 7 : 28;
    const first = pool.findIndex(entry => entry.id === winners[0].id);
    let beat = 0;
    let previous;
    function scan() {
      previous?.classList.remove('scanning');
      if (beat === beats) {
        pickTimer = null;
        setPicking(false);
        const picked = new Set(state.pick.picked);
        winners.forEach(entry => picked.add(entry.id));
        state.pick.picked = [...picked];
        save();
        renderPickIdle(winners);
        if (state.pick.sound) {
          beep(784, .13, .14);
          beep(988, .14, .14, .09);
          beep(1319, .34, .17, .18);
        }
        return;
      }
      const remaining = beats - beat;
      const index = (first + cards.length - remaining % cards.length) % cards.length;
      previous = cards[index];
      previous.classList.add('scanning');
      if (state.pick.sound) beep([523, 659, 784, 988][beat % 4], .058, .085);
      const delay = 53 + 125 * Math.pow(1 - beat / beats, 6) + 310 * Math.pow(beat / beats, 6);
      beat++;
      pickTimer = setTimeout(scan, delay);
    }
    scan();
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
        <div class="roster-card${s.absent ? ' absent' : ''}${s.mark ? ' mark-' + MARK_CLS[s.mark] : ''}" data-id="${s.id}">
          <span class="no">${i + 1}</span>
          <input class="r-name" value="${esc(s.name)}" maxlength="20" aria-label="이름">
          <select class="r-gender" aria-label="${i + 1}번 성별" title="랜덤 뽑기 성별">
            <option value="">성별 미지정</option>
            <option value="male" ${s.gender === 'male' ? 'selected' : ''}>남학생</option>
            <option value="female" ${s.gender === 'female' ? 'selected' : ''}>여학생</option>
          </select>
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
    if (e.target.classList.contains('r-gender')) {
      const st = byId(+e.target.closest('.roster-card').dataset.id);
      st.gender = e.target.value;
      save();
      return;
    }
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
    $('#rosterPasteText').value = state.students.map((s, i) => {
      const gender = s.gender === 'male' ? '남' : s.gender === 'female' ? '여' : '';
      return [i + 1, s.name, s.birth || '', gender].join('\t').trimEnd();
    }).join('\n');
    $('#rosterPasteText').focus();
  });
  $('#rosterPasteCancel').addEventListener('click', () => $('#rosterPaste').classList.add('hidden'));
  $('#rosterPasteApply').addEventListener('click', () => {
    // 성별은 명단에서 직접 지정하거나 이름 다음 칸에 적은 값만 사용합니다.
    const rows = $('#rosterPasteText').value.split(/\r?\n/).map(l => {
      const line = l.trim(); if (!line) return null;
      const cells = line.split(/\t|,|\s{2,}/).map(x => x.trim()).filter(Boolean);
      const parts = cells.length > 1 ? cells : line.split(/\s+/);
      const numbered = /^\d+\s*[.)번:\-]?$/.test(parts[0]);
      if (numbered) parts.shift();
      let birth = null, name = '', gender;
      parts.forEach(p => {
        if (name && /^(남|여)(자|학생)?$/.test(p)) {
          gender = p.startsWith('남') ? 'male' : 'female';
          return;
        }
        if (name && p === '미지정') { gender = ''; return; }
        const b = normBirth(p);
        if (b && !birth && (name || /\D/.test(p) || p.length === 4)) { birth = b; return; }
        if (!name) name = numbered ? p : p.replace(/^\d+\s*[.)번:\-]\s*/, '');
      });
      return name ? { name, birth, gender } : null;
    }).filter(Boolean);
    if (!rows.length) { toast('이름이 없어요.'); return; }
    // 이름이 같은 학생은 그대로 두어 자리·기록 유지
    const pool = state.students.slice();
    const next = rows.map(r => {
      const i = pool.findIndex(s => s.name === r.name);
      const st = i >= 0 ? pool.splice(i, 1)[0] : { id: state.nextId++, name: r.name, absent: false };
      if (r.birth) st.birth = r.birth;
      if (r.gender !== undefined) st.gender = r.gender;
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
      adoptState(text);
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

  function restoreControls() {
    $('#seatKeepOrder').checked = SS().keepOrder !== false;
    $('#timerSound').checked = state.timer.sound;
    $('#timerWarn1').checked = !!state.timer.warn1;
    if (!T.miniOpen) {
      clearInterval(T.tick);
      T.running = T.warned = false;
      T.total = T.remaining = state.timer.total;
    }
    timerStyleRender();
    timerRender();
  }

  // 새 학년 시작 · 모든 자료 지우기
  function resetAll(keepSettings) {
    const old = state, base = defaultState();
    base.students = []; base.nextId = 1;
    if (keepSettings) {
      base.memo.size = old.memo.size;
      base.memo.paper = old.memo.paper;
      base.noise.threshold = old.noise.threshold;
      base.noise.bell = old.noise.bell;
      base.warmth.target = old.warmth.target;
      base.warmth.reward = old.warmth.reward;
      base.clean.areas = old.clean.areas;
      ['rows', 'cols', 'desks', 'keepOrder', 'teacherView'].forEach(k => {
        if (old.seats[k] !== undefined) base.seats[k] = old.seats[k];
      });
      base.seats.rules = { ...old.seats.rules, apart: [], front: [] };
      base.timer = old.timer; base.ui = old.ui;
      base.pick = { ...base.pick, count: old.pick.count, numOnly: old.pick.numOnly, excludeAbsent: old.pick.excludeAbsent, noRepeat: old.pick.noRepeat, sound: old.pick.sound };
    }
    cancelPick();
    nzStop();
    state = base;
    applyHiddenMenus();
    renderMemo();
    editWarmth(false);
    renderWarmth();
    save();
    seatsHardReset();
    restoreControls();
    showTab('roster');
    updateBrand();
  }
  $('#rosterNewYear').addEventListener('click', () => {
    if (!confirm('새 학년을 시작할까요?\n\n지워져요: 학생 명단, 자리, 학급 온도, 청소·제출 기록, 메모와 이전 버전 기록\n남아요: 청소 구역, 책상 모양, 온도 목표와 화면 설정\n\n먼저 💾 백업 저장을 해 두면 안전해요.')) return;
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
    $$('.nav-btn').forEach(b => b.classList.toggle('hidden', b.dataset.tab !== 'roster' && hid.has(b.dataset.tab)));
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
    state.ui.hidden = [...hid];
    save();
    applyHiddenMenus();
    if ($('.nav-btn.active.hidden')) showTab($('.nav-btn:not(.hidden)').dataset.tab);
  });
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
    cancelPick();
    nzStop();
    state = load(JSON.stringify(s2));
    clearOldMarks();
    applyHiddenMenus();
    renderMemo();
    editWarmth(false);
    renderWarmth();
    renderNoise();
    save();
    seatsHardReset();
    restoreControls();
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
  // 메모장 · 소음 측정기 · 학급 온도계
  $$('[data-full]').forEach(button => button.addEventListener('click', async () => {
    try {
      await document.getElementById(button.dataset.full).requestFullscreen();
      if (currentTab === 'memo') $('#memoText').focus();
    } catch {
      toast('크게 보기를 열 수 없어요.');
    }
  }));
  $$('[data-exit]').forEach(button => button.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
  }));

  // 기존 안내판을 대체하는 한 장짜리 메모
  const memoText = $('#memoText');
  function renderMemo() {
    const memo = state.memo;
    if (memoText.value !== memo.text) memoText.value = memo.text;
    memoText.style.fontSize = memo.size + 'px';
    $('#memoSize').textContent = memo.size + 'px';
    $('#memoMinus').disabled = memo.size <= 16;
    $('#memoPlus').disabled = memo.size >= 160;
    $('#memoClear').disabled = !memo.text;
    $('#memoSheet').classList.toggle('chalk', memo.paper === 'chalk');
    $$('#memoPaper button').forEach(button => {
      const active = button.dataset.paper === memo.paper;
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }
  memoText.addEventListener('input', () => {
    state.memo.text = memoText.value;
    $('#memoClear').disabled = !memoText.value;
    save();
  });
  function setMemoSize(size) {
    state.memo.size = Math.min(160, Math.max(16, size));
    renderMemo();
    save();
  }
  $('#memoMinus').addEventListener('click', () => setMemoSize(state.memo.size - 4));
  $('#memoPlus').addEventListener('click', () => setMemoSize(state.memo.size + 4));
  document.addEventListener('keydown', e => {
    if (currentTab !== 'memo' || !e.ctrlKey || e.altKey || e.isComposing || $('.app').inert) return;
    if (!['+', '=', '-', '_', '0'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === '0') setMemoSize(48);
    else setMemoSize(state.memo.size + (['-', '_'].includes(e.key) ? -4 : 4));
  });
  $('#memoPaper').addEventListener('click', e => {
    const button = e.target.closest('[data-paper]');
    if (!button) return;
    state.memo.paper = button.dataset.paper;
    renderMemo();
    save();
  });
  $('#memoClear').addEventListener('click', () => {
    if (!confirm('메모 내용을 모두 지울까요?')) return;
    state.memo.text = '';
    renderMemo();
    save();
    memoText.focus();
  });

  // 학급 온도계
  function renderWarmth() {
    const { value, target, reward } = state.warmth;
    const reached = value >= target;
    $('#heatStage').classList.toggle('reached', reached);
    $('#heatStage').style.setProperty('--heat', Math.min(100, value / target * 100) + '%');
    $('#heatGoal').textContent = (reached ? '목표 달성! ' : '우리 반 목표 ') + target + '°C';
    $('#heatNumber').textContent = value;
    $('#heatValue').classList.toggle('long', value >= 1000);
    $('#heatPromise').classList.toggle('long', reward.length > 24);
    $('#heatPromise').textContent = reward;
    $$('[data-heat]').forEach(button => {
      button.disabled = Number(button.dataset.heat) < 0 ? value === 0 : value >= target;
    });
    $('#heatReset').disabled = value === 0;
  }
  $$('[data-heat]').forEach(button => button.addEventListener('click', () => {
    const heat = state.warmth;
    const change = Number(button.dataset.heat);
    heat.value = change > 0 ? Math.min(heat.target, heat.value + change) : Math.max(0, heat.value + change);
    renderWarmth();
    save();
  }));
  $('#heatReset').addEventListener('click', () => {
    if (!confirm('학급 온도를 0°C로 되돌릴까요?')) return;
    state.warmth.value = 0;
    renderWarmth();
    save();
  });
  function editWarmth(open) {
    $('#heatEdit').setAttribute('aria-expanded', String(open));
    $('#heatSettings').classList.toggle('hidden', !open);
    if (open) {
      $('#heatTarget').value = state.warmth.target;
      $('#heatReward').value = state.warmth.reward;
      $('#heatTarget').select();
    }
  }
  $('#heatEdit').addEventListener('click', () => editWarmth($('#heatSettings').classList.contains('hidden')));
  $('#heatCancel').addEventListener('click', () => editWarmth(false));
  $('#heatSettings').addEventListener('submit', e => {
    e.preventDefault();
    state.warmth.target = $('#heatTarget').valueAsNumber;
    state.warmth.reward = $('#heatReward').value.trim();
    editWarmth(false);
    renderWarmth();
    save();
  });

  // 소음 측정기: 마이크 스트림은 이 탭을 보는 동안에만 유지해요.
  const NZ = { stream: null, ctx: null, raf: 0, request: 0 };
  const fmtSec = s => s >= 60 ? Math.floor(s / 60) + '분 ' + Math.floor(s % 60) + '초' : Math.floor(s) + '초';
  function renderNoise() {
    const { threshold, bell, quietBest } = state.noise;
    $('#nzThreshold').value = threshold;
    $('#nzValue').textContent = threshold;
    $('#nzLimit').style.left = threshold + '%';
    $('#nzBell').checked = bell;
    $('#nzCalib').disabled = !NZ.stream || !!NZ.calib;
    $('#nzBest').textContent = fmtSec(quietBest.day === dayKeyNow() ? quietBest.sec : 0);
  }
  $('#nzThreshold').addEventListener('input', e => {
    state.noise.threshold = Number(e.target.value);
    renderNoise();
    save();
  });
  $('#nzBell').addEventListener('change', e => { state.noise.bell = e.target.checked; save(); });
  $('#nzCalib').addEventListener('click', () => {
    NZ.calib = { until: performance.now() + 3000, sum: 0, n: 0 };
    $('#nzCalib').textContent = '3초간 조용히';
    $('#nzCalib').disabled = true;
  });
  function nzStop() {
    NZ.request++;
    cancelAnimationFrame(NZ.raf);
    if (NZ.stream) {
      NZ.stream.getTracks().forEach(track => track.stop());
      save();
    }
    if (NZ.ctx) NZ.ctx.close();
    NZ.stream = NZ.ctx = NZ.analyser = NZ.calib = null;
    $('#nzStart').disabled = false;
    $('#nzStart').textContent = '측정 시작';
    $('#nzCalib').textContent = '자동 맞춤';
    $('#sgNoise').classList.remove('running', 'loud', 'alarm');
    $('#nzFill').style.width = '0%';
    $('#nzGauge').setAttribute('aria-valuenow', '0');
    $('#nzFace').textContent = '🎙️';
    $('#nzLabel').textContent = '측정 대기 중';
    $('#nzQuiet').textContent = '0초';
    $('#nzCount').textContent = '0회';
    renderNoise();
  }
  async function nzStart() {
    if (NZ.stream) { nzStop(); return; }
    const request = ++NZ.request;
    $('#nzStart').disabled = true;
    $('#nzStart').textContent = '마이크 연결 중';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
      if (request !== NZ.request) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      NZ.stream = stream;
      stream.getAudioTracks()[0].addEventListener('ended', () => {
        if (NZ.stream === stream) nzStop();
      });
      NZ.ctx = new AudioContext();
      NZ.analyser = NZ.ctx.createAnalyser();
      NZ.analyser.fftSize = 2048;
      NZ.buf = new Float32Array(NZ.analyser.fftSize);
      NZ.ctx.createMediaStreamSource(stream).connect(NZ.analyser);
      NZ.count = NZ.level = NZ.overSince = NZ.lastQ = 0;
      NZ.lastAlarm = -Infinity;
      NZ.quietSince = performance.now();
      $('#nzStart').disabled = false;
      $('#nzStart').textContent = '측정 멈춤';
      $('#sgNoise').classList.add('running');
      renderNoise();
      nzLoop();
    } catch (err) {
      if (request !== NZ.request) return;
      nzStop();
      $('#nzLabel').textContent = err.name === 'NotFoundError' ? '마이크를 연결해 주세요' : '마이크 권한을 확인해 주세요';
    }
  }
  function nzLoop() {
    NZ.analyser.getFloatTimeDomainData(NZ.buf);
    let sum = 0;
    for (const sample of NZ.buf) sum += sample * sample;
    const db = 20 * Math.log10(Math.sqrt(sum / NZ.buf.length) + 1e-8);
    // 마이크의 -65 ~ -10 dBFS 구간을 상대 크기 0 ~ 100으로 표시해요.
    const target = Math.max(0, Math.min(100, (db + 65) / 55 * 100));
    NZ.level += (target - NZ.level) * (target > NZ.level ? 0.35 : 0.08);
    const now = performance.now();
    const noise = state.noise;
    if (NZ.calib) {
      NZ.calib.sum += NZ.level;
      NZ.calib.n++;
      if (now >= NZ.calib.until) {
        noise.threshold = Math.round(Math.min(100, NZ.calib.sum / NZ.calib.n + 25));
        NZ.calib = null;
        $('#nzCalib').textContent = '자동 맞춤';
        renderNoise();
        save();
      }
    }
    const ratio = NZ.level / noise.threshold;
    const loud = ratio >= 1;
    $('#nzFill').style.width = NZ.level.toFixed(1) + '%';
    $('#nzGauge').setAttribute('aria-valuenow', Math.round(NZ.level));
    $('#nzFill').style.backgroundColor = loud ? '#e26152' : ratio >= 0.8 ? '#f5b441' : '#24a781';
    const [face, label] = loud ? ['😣', '조금만 작게'] : ratio < 0.6 ? ['😊', '조용해요'] : ['🙂', '적당해요'];
    if ($('#nzLabel').textContent !== label) {
      $('#nzFace').textContent = face;
      $('#nzLabel').textContent = label;
      $('#sgNoise').classList.toggle('loud', loud);
    }
    if (loud) {
      if (!NZ.overSince) NZ.overSince = now;
      if (now - NZ.overSince > 2000) {
        NZ.quietSince = now;
        $('#nzQuiet').textContent = '0초';
        if (now - NZ.lastAlarm > 4000) {
          NZ.lastAlarm = now;
          $('#nzCount').textContent = ++NZ.count + '회';
          if (noise.bell) [0, .25, .5].forEach(delay => beep(1568, .35, .3, delay));
        }
      }
    } else {
      NZ.overSince = 0;
      if (now - NZ.lastQ >= 250) {
        NZ.lastQ = now;
        const day = dayKeyNow();
        if (noise.quietBest.day !== day) noise.quietBest = { day, sec: 0 };
        const sec = Math.floor((now - NZ.quietSince) / 1000);
        if (sec > noise.quietBest.sec) {
          noise.quietBest.sec = sec;
          if (sec % 10 === 0) save();
        }
        $('#nzQuiet').textContent = fmtSec(sec);
        $('#nzBest').textContent = fmtSec(noise.quietBest.sec);
      }
    }
    NZ.raf = requestAnimationFrame(nzLoop);
  }
  $('#nzStart').addEventListener('click', nzStart);

  // 제출 확인판
  // =====================================================
  const submitHistory = new WeakMap();

  function curSubmit() {
    const { items, cur } = state.submit;
    return items.find(item => item.id === cur) || items[0];
  }

  function renderSubmit() {
    const { items, onlyMissing } = state.submit;
    const current = curSubmit();
    $('#tab-submit .sub-body').classList.toggle('hidden', !current);
    $('#subWelcome').classList.toggle('hidden', !!current);
    const list = $('#subList');
    const grid = $('#subGrid');
    if (!current) {
      list.replaceChildren();
      grid.replaceChildren();
      return;
    }

    const total = state.students.length;
    const countDone = item => state.students.filter(st => item.done[st.id]).length;
    const completed = countDone(current);
    const remaining = total - completed;
    const focusedIndex = Array.from(grid.children).indexOf(document.activeElement);
    const focusedTask = list.contains(document.activeElement);
    const oldTaskId = $('#subList .on')?.dataset.id;
    list.innerHTML = items.map(item => {
      const active = item === current;
      const done = countDone(item);
      return `<button class="sub-item${active ? ' on' : ''}" data-id="${esc(item.id)}" aria-pressed="${active}">
        <b>${esc(item.title)}</b>
        <small>${esc(item.date.slice(5).replace('-', '/'))} <span>${done} / ${total}</span></small>
      </button>`;
    }).join('');
    if (focusedTask) $('#subList .on').focus({ preventScroll: true });
    if (oldTaskId !== String(current.id)) $('#subList .on').scrollIntoView({ block: 'nearest' });

    $('#subMissingOnly').checked = !!onlyMissing;
    $('#subTitle').textContent = current.title;
    $('#subCount').innerHTML = total && !remaining && !onlyMissing
      ? '<b>모두 다 했어요!</b>'
      : `완료 <b>${completed}</b> / ${total}명 <strong>남은 학생 ${remaining}명</strong>`;
    $('#subProgress').max = total || 1;
    $('#subProgress').value = completed;
    $('#subUndo').disabled = !submitHistory.get(current)?.length;
    $('#subAll').disabled = !state.students.some(st => !st.absent && !current.done[st.id]);
    $('#subClear').disabled = !completed;
    $('#subPrint').disabled = !remaining;
    const cards = state.students.map((st, index) => {
      const done = !!current.done[st.id];
      if (onlyMissing && done) return '';
      const attendance = st.absent ? esc(st.mark || '결석') : '';
      return `<button class="sub-card${done ? ' done' : ''}${st.absent ? ' absent' : ''}" data-id="${esc(st.id)}"
          aria-pressed="${done}" aria-label="${index + 1}번 ${esc(st.name)} ${done ? '완료' : '미완료'} ${attendance}">
        <span class="no">${index + 1}</span><span class="stamp">${done ? '✓ 다 했어요' : attendance}</span>
        <span class="nm">${esc(st.name)}</span>
      </button>`;
    }).join('');
    grid.innerHTML = cards || `<div class="empty">${total ? '모두 다 했어요!' : '학생 명단에서 학생을 추가해 주세요.'}</div>`;
    if (focusedIndex >= 0) {
      // 남은 학생만 보는 중에는 방금 누른 자리를 다음 학생이 채웁니다.
      const nextCard = grid.children[focusedIndex] || grid.lastElementChild;
      const target = nextCard.matches('.sub-card') ? nextCard : $('#subMissingOnly');
      target.focus({ preventScroll: true });
    }
  }

  function selectSubmit(item) {
    state.submit.cur = item?.id ?? null;
    $('#subNumbers').value = '';
    save();
    renderSubmit();
    $('#subGrid').scrollTop = 0;
  }

  function addSubmit(title) {
    title = title.trim();
    if (!title) {
      $('#subNew').focus();
      return;
    }
    const tasks = state.submit;
    tasks.nextId = Math.max(tasks.nextId || 0, ...tasks.items.map(item => item.id)) + 1;
    const task = { id: tasks.nextId, title, date: dayKeyNow(), done: {} };
    tasks.items.unshift(task);
    $('#subNew').value = '';
    selectSubmit(task);
  }

  function updateSubmit(done) {
    const task = curSubmit();
    const history = submitHistory.get(task) || [];
    history.push(task.done);
    if (history.length > 30) history.shift();
    submitHistory.set(task, history);
    task.done = done;
    save();
    renderSubmit();
  }

  $('#subAdd').addEventListener('click', () => addSubmit($('#subNew').value));
  $('#subNew').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) addSubmit(e.target.value);
  });
  $('#subWelcome').addEventListener('click', e => {
    const option = e.target.closest('button');
    if (option) addSubmit(option.textContent);
  });
  $('#subCopy').addEventListener('click', () => addSubmit(curSubmit().title));
  $('#subList').addEventListener('click', e => {
    const button = e.target.closest('.sub-item');
    if (button) selectSubmit(state.submit.items.find(item => String(item.id) === button.dataset.id));
  });
  $('#subGrid').addEventListener('click', e => {
    const card = e.target.closest('.sub-card');
    if (!card) return;
    const done = { ...curSubmit().done };
    const id = card.dataset.id;
    if (done[id]) delete done[id];
    else {
      done[id] = true;
      beep(988, 0.08, 0.15);
    }
    updateSubmit(done);
  });
  $('#subUndo').addEventListener('click', () => {
    const task = curSubmit();
    const previous = submitHistory.get(task)?.pop();
    if (!previous) return;
    task.done = previous;
    save();
    renderSubmit();
  });
  $('#subMissingOnly').addEventListener('change', e => {
    state.submit.onlyMissing = e.target.checked;
    save();
    renderSubmit();
    $('#subGrid').scrollTop = 0;
  });
  $('#subAll').addEventListener('click', () => {
    const done = { ...curSubmit().done };
    for (const st of state.students) {
      if (!st.absent) done[st.id] = true;
    }
    updateSubmit(done);
  });

  function markSubmitNumbers() {
    const field = $('#subNumbers');
    const numbers = field.value.trim().split(/[,\s]+/);
    if (numbers.some(n => !/^\d+$/.test(n) || !state.students[Number(n) - 1])) {
      field.focus();
      field.select();
      toast('명단에 있는 번호를 쉼표나 공백으로 구분해 주세요.');
      return;
    }
    const task = curSubmit();
    const ids = numbers.map(n => state.students[Number(n) - 1].id);
    if (ids.some(id => !task.done[id])) {
      const done = { ...task.done };
      for (const id of ids) done[id] = true;
      updateSubmit(done);
    }
    field.value = '';
    field.focus();
  }
  $('#subMark').addEventListener('click', markSubmitNumbers);
  $('#subNumbers').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) markSubmitNumbers();
  });
  $('#subClear').addEventListener('click', () => {
    if (confirm(`'${curSubmit().title}'의 완료 표시를 모두 지울까요?`)) updateSubmit({});
  });
  $('#subDelete').addEventListener('click', () => {
    const task = curSubmit();
    if (!confirm(`'${task.title}' 과제와 완료 기록을 삭제할까요?`)) return;
    state.submit.items = state.submit.items.filter(item => item !== task);
    selectSubmit(state.submit.items[0]);
  });
  $('#subPrint').addEventListener('click', () => {
    const task = curSubmit();
    const rows = state.students.map((st, i) => task.done[st.id] ? '' :
      `<tr><td>${i + 1}</td><td>${esc(st.name)}</td></tr>`).filter(Boolean);
    printHTML(`<h2>${esc(task.title)} <small>${esc(task.date)}</small></h2>
      <p>남은 학생 ${rows.length}명</p><table class="p-list">${rows.join('')}</table>`);
  });
  $('#subFull').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else $('#subStage').requestFullscreen().catch(() => toast('크게 보기를 열 수 없어요.'));
  });
  document.addEventListener('fullscreenchange', () => {
    $('#subFull').textContent = document.fullscreenElement === $('#subStage') ? '닫기' : '크게 보기';
  });

  // ---------------- 시작 ----------------
  updateBrand();
  applyHiddenMenus();
  showTab(currentTab);
})();
