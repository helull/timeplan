/* Skjul sveipeveiledningen når timeplanen faktisk er tegnet.
   Krever ikke at fremdriftslinjen treffer nøyaktig 100 %. */
(() => {
  const overlay = document.getElementById('loadingOverlay');
  const bar = document.getElementById('progressBar');
  const label = document.getElementById('loadingText');
  if (!overlay) return;

  // PC med berøringsskjerm må fortsatt få PC-veiledningen.
  const guide = overlay.querySelector('.swipe-guide');
  const isDesktopTimeplanDevice = () => {
    const ua = navigator.userAgent || '';
    const mobile = /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return !mobile && window.innerWidth >= 1100;
  };
  const touchDevice = !isDesktopTimeplanDevice();
  let mode = 'desktop';
  if (touchDevice) {
    // Hver nye oppstart på samme enhet veksler mellom sveiping og rotasjon.
    try {
      const previous = localStorage.getItem('timeplanStartupGuide');
      mode = previous === 'swipe' ? 'rotate' : 'swipe';
      localStorage.setItem('timeplanStartupGuide', mode);
    } catch (_) { mode = 'swipe'; }
  }
  if (guide) guide.dataset.guideMode = mode;
  const stage = guide?.querySelector('.swipe-guide-stage');
  const horizontal = guide?.querySelector('.swipe-guide-instruction-h');
  const vertical = guide?.querySelector('.swipe-guide-instruction-v');
  if (mode === 'desktop') {
    if (horizontal) horizontal.textContent = '';
    if (vertical) vertical.innerHTML = 'Bruk piltastene ↑ og ↓ <small>for å bytte uke</small>';
  } else if (mode === 'rotate') {
    if (stage) {
      const card = stage.querySelector('.swipe-guide-card');
      if (card) card.innerHTML = '<div class="guide-phone-content"><i></i><i></i><i></i></div><div class="guide-week-content"><i></i><i></i><i></i><i></i><i></i></div>';
    }
    if (horizontal) horizontal.innerHTML = 'Portrett: dag · Landskap: uke <small>Roter telefonen for å se hele uken</small>';
    if (vertical) vertical.textContent = '';
  }

  const started = performance.now();
  const trace = (name) => { try { window.timeplanStartupTrace?.(name); } catch (_) {} };
  trace('guideLoaded');
  let finished = false, queued = false, timer = null;
  function finish() {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    window.removeEventListener('schedule-ready', onReady);
    trace('fadeStart');
    overlay.classList.add('swipe-guide-done');
    setTimeout(() => {
      trace('hideTimer');
      overlay.hidden = true;
      overlay.style.display = 'none';
    }, 280);
  }
  function onReady() {
    if (finished || queued) return;
    queued = true;
    trace('readyReceived');
    requestAnimationFrame(() => { trace('frame1'); requestAnimationFrame(() => { trace('frame2'); finish(); }); });
  }
  function check() {
    if (finished) return;
    if (document.querySelector('.register-screen')) { finish(); return; }
    if (document.body.dataset.scheduleReady === 'true') { onReady(); return; }
    if (performance.now() - started > 8000 && label)
      label.textContent = 'Innlastingen tar lengre tid enn vanlig …';
    // Preserve an escape route on failed startup, not a readiness heuristic.
    if (performance.now() - started > 15000) finish();
  }
  window.addEventListener('schedule-ready', onReady);
  timer = setInterval(check, 120);
  check();
})();
