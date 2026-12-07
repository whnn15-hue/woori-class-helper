// 작은 타이머 창
(() => {
  const S = { total: 300, remaining: 300, running: false, endAt: 0, sound: true, done: false };
  let tick = null;
  const timeEl = document.getElementById('time');
  const barEl = document.getElementById('bar');
  const toggleEl = document.getElementById('toggle');

  function fmt(sec) {
    sec = Math.max(0, Math.ceil(sec));
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  }
  function rem() { return S.running ? (S.endAt - Date.now()) / 1000 : S.remaining; }
  function render() {
    const r = rem();
    timeEl.textContent = fmt(r);
    barEl.style.width = (S.total ? Math.max(0, Math.min(1, r / S.total)) * 100 : 0) + '%';
    document.body.classList.toggle('warn', r <= 10 && r > 0);
    toggleEl.textContent = S.running ? '⏸' : '▶';
  }
  let ctx = null;
  function beep(freq, dur, vol, when) {
    try {
      ctx = ctx || new AudioContext();
      const t0 = ctx.currentTime + when;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.05);
    } catch (e) { /* 무시 */ }
  }
  function loop() {
    if (S.running && Date.now() >= S.endAt) {
      S.running = false; S.remaining = 0; S.done = true;
      clearInterval(tick);
      document.body.classList.add('done');
      if (S.sound) [0, 0.35, 0.7, 1.4, 1.75, 2.1].forEach((w, i) => beep(i % 3 === 2 ? 1320 : 990, 0.3, 0.35, w));
    }
    render();
  }
  function start() {
    if (S.remaining <= 0) S.remaining = S.total;
    document.body.classList.remove('done');
    S.done = false;
    S.running = true;
    S.endAt = Date.now() + S.remaining * 1000;
    clearInterval(tick);
    tick = setInterval(loop, 200);
    render();
  }
  function pause() {
    S.remaining = Math.max(0, (S.endAt - Date.now()) / 1000);
    S.running = false;
    clearInterval(tick);
    render();
  }
  toggleEl.addEventListener('click', () => (S.running ? pause() : start()));
  document.body.addEventListener('click', e => {
    if (S.done && !e.target.closest('button')) { document.body.classList.remove('done'); S.done = false; }
  });
  document.getElementById('back').addEventListener('click', () => {
    window.helper.closeMiniTimer({ total: S.total, remaining: rem(), running: S.running, endAt: S.endAt });
  });
  window.helper.onTimerState(st => {
    S.total = st.total; S.sound = st.sound !== false;
    S.remaining = st.remaining;
    if (st.running) start(); else { S.running = false; render(); }
  });
  render();
})();
