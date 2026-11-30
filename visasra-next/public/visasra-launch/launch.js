/*  Visasra welcome card
 *  Shows the launch screen for a few seconds, then fades out and reveals the site.
 *  Add to the site (see README.md):
 *     <link rel="stylesheet" href="visasra-launch/launch.css">   (in <head>)
 *     <script src="visasra-launch/launch.js"></script>            (in <head>, NOT deferred)
 *  Nothing else is needed; the card builds itself.
 */
(function () {
  // Never play launch screen on policy, terms, customer care, admin, worker, or dev pages
  if (typeof window !== 'undefined') {
    var p = window.location.pathname || '';
    if (
      p.startsWith('/admin') ||
      p.startsWith('/worker') ||
      p.startsWith('/dev') ||
      p.startsWith('/contact') ||
      p.startsWith('/privacy') ||
      p.startsWith('/terms') ||
      p.startsWith('/refund-policy') ||
      p.startsWith('/shipping-policy') ||
      p.startsWith('/customs-policy') ||
      p.startsWith('/acceptable-use')
    ) {
      return;
    }
  }

  var CONFIG = {
    duration: 3200,          // ms the card stays before fading (was 4800)
    oncePerSession: true,    // true = only plays once per browser session
    allowTapToSkip: true
  };
  var cfg = window.VISASRA_LAUNCH || {};
  for (var k in cfg) CONFIG[k] = cfg[k];

  try { if (CONFIG.oncePerSession && sessionStorage.getItem('vl_seen')) return; } catch (e) {}

  // petals: [file, left%, top%, width%, height%, pivotX%, pivotY%, angle°]  (pivot = lotus centre point)
  var PETALS = [[1,43.007,6.968,12.72,80.516,51.08,98.08,-0.5],[2,0.0,0.0,28.744,56.258,172.22,152.75,-54.5],[3,69.714,0.387,28.855,56.0,-70.04,152.76,54.5],[4,26.046,5.419,22.412,79.613,104.67,101.13,-30.6],[5,50.22,0.258,22.026,84.645,-3.25,101.22,30.0],[6,4.846,35.355,25.441,31.097,175.54,162.66,-64.6],[7,68.667,35.355,25.441,31.097,-75.32,162.66,64.5],[8,27.863,38.065,20.76,52.645,104.24,90.93,-53.3],[9,50.0,34.452,21.2,52.645,-2.34,97.79,52.7],[10,0.0,54.71,33.26,28.387,148.84,110.0,-74.6],[11,65.529,57.161,34.471,23.871,-46.49,120.54,74.5],[12,9.857,73.161,28.524,26.839,139.0,47.6,-83.8],[13,60.848,73.161,23.789,22.452,-47.69,56.9,84.1]];
  var ASPECT = 2.343225806451613;

  var s = document.currentScript, base = s && s.src ? s.src.replace(/[^\/]*$/, '') : '/visasra-launch/';
  // background: wide picture for landscape/near-square screens, tall picture (Charminar fully in view) for portrait phones/tablets
  function pic(cls, extra) {
    return '<picture><source media="(max-aspect-ratio: 4/5)" srcset="' + base + 'assets/background-portrait.jpg">' +
      '<img class="' + cls + '" src="' + base + 'assets/background.jpg" alt=""' + extra + '></picture>';
  }
  // Pre-warm and pre-decode all petal textures to eliminate decoding latency / stutter
  PETALS.forEach(function (p) {
    try {
      var img = new Image();
      img.src = base + 'assets/petals/p' + p[0] + '.png';
      if (img.decode) img.decode().catch(function () {});
    } catch (e) {}
  });

  var petalHTML = PETALS.map(function (p) {
    var delay = (0.12 + (Math.abs(p[7]) / 84) * 0.45).toFixed(2);
    return '<img class="vl-petal" alt="" loading="eager" decoding="async" src="' + base + 'assets/petals/p' + p[0] + '.png" style="left:' + p[1] + '%;top:' + p[2] +
      '%;width:' + p[3] + '%;height:' + p[4] + '%;transform-origin:' + p[5] + '% ' + p[6] + '%;--a:' + p[7] + ';--d:' + delay + 's">';
  }).join('');

  var sparkHTML = [[22.5,69.4,.017,2.2],[48.7,54.2,.024,2.5],[71.2,41.9,.0136,2.9],[33.7,84.7,-.0102,3.1],[78.7,66.3,.0204,3.4],[15,51,.0102,3.7],[56.2,78.6,-.0136,4.0],[90,35.8,.017,4.3]].map(function (q) {
    return '<span class="vl-sp" style="left:' + q[0] + '%;top:' + q[1] + '%;--dx:' + q[2] + ';--sd:' + q[3] + 's"></span>';
  }).join('');
  var fanHTML = '<div class="vl-fx"><div class="vl-fanbox"><img class="vl-lp" alt="" src="' + base + 'assets/petals-left.png">' + sparkHTML + '</div></div>';
  var root = document.createElement('div');
  root.id = 'vl-launch';
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', 'Visasra – You choose, we shop, we ship');
  root.innerHTML =
    '<button id="vl-skip" class="vl-skip-btn" type="button" aria-label="Skip launch intro">' +
      '<span>Skip</span>' +
      '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 5l7 7-7 7"/></svg>' +
    '</button>' +
    '<div class="vl-stage">' +
      pic('vl-bg', ' decoding="async"') +
      pic('vl-glow m', '') +
      pic('vl-glow s', '') +
      '<div class="vl-plane"><img class="vl-trail" src="' + base + 'assets/plane-trail.png" alt=""><img src="' + base + 'assets/plane-body.png" alt=""></div>' +
    '</div>' +
      fanHTML +
      '<div class="vl-block">' +
        '<div class="vl-logo" style="aspect-ratio:' + ASPECT + '">' + petalHTML + '</div>' +
        '<svg class="vl-text" viewBox="0 0 544 112" aria-hidden="true">' +
          '<text class="vl-word" x="67" y="64" textLength="413" lengthAdjust="spacing">VISASRA</text>' +
          '<defs><clipPath id="vl-wclip"><text class="vl-wclip" x="67" y="64" textLength="413" lengthAdjust="spacing">VISASRA</text></clipPath>' +
          '<linearGradient id="vl-shg" x1="0" y1="0" x2="1" y2="0.35"><stop offset="0" stop-color="#ffc66b" stop-opacity="0"/><stop offset=".5" stop-color="#ffd58a" stop-opacity=".95"/><stop offset="1" stop-color="#ffc66b" stop-opacity="0"/></linearGradient></defs>' +
          '<g clip-path="url(#vl-wclip)"><rect class="vl-shine" x="0" y="0" width="90" height="112" fill="url(#vl-shg)" transform-box="fill-box"/></g>' +
          '<line class="vl-rule" x1="0" y1="95" x2="55" y2="95"/>' +
          '<text class="vl-tag" x="75" y="100" textLength="395" lengthAdjust="spacing">YOU CHOOSE WE SHOP WE SHIP</text>' +
          '<line class="vl-rule r" x1="490" y1="95" x2="544" y2="95"/>' +
        '</svg>' +
      '</div>';
  document.documentElement.appendChild(root);

  var done = false;
  function finish(e) {
    if (e && e.stopPropagation) e.stopPropagation();
    if (done) return; done = true;
    try { sessionStorage.setItem('vl_seen', '1'); } catch (err) {}
    root.classList.add('vl-out');
    setTimeout(function () {
      if (root.parentNode) root.parentNode.removeChild(root);
      try { document.dispatchEvent(new Event('visasra:launch-done')); } catch (err) {}
    }, 400);
  }

  var skipBtn = root.querySelector('#vl-skip');
  if (skipBtn) {
    skipBtn.addEventListener('click', finish);
    skipBtn.addEventListener('touchstart', finish, { passive: true });
  }

  function onKey(e) {
    if (e && (e.key === 'Escape' || e.key === ' ' || e.code === 'Space')) {
      window.removeEventListener('keydown', onKey);
      finish(e);
    }
  }
  window.addEventListener('keydown', onKey);

  if (CONFIG.allowTapToSkip) {
    root.addEventListener('click', finish);
  }

  var bg = root.querySelector('.vl-bg'), started = false;
  function start() { if (started) return; started = true; setTimeout(finish, CONFIG.duration); }
  if (bg.complete) start(); else { bg.addEventListener('load', start); bg.addEventListener('error', start); setTimeout(start, 2000); }
})();
