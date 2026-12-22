// Shared behavior for every page. Each piece mirrors a component from the
// original Framer site: smooth scroll, theme toggle, live clock, custom
// cursor, falling pills (Matter.js), and the entrance/scroll animations.

// ============================================================================
// MOTION SETTINGS — every tunable number for scroll, cursor and physics.
// Change values here; the code below only reads them.
// ============================================================================
const MOTION = {
  // Smooth scrolling — Lenis 1.0.29, the exact version and settings the
  // Framer site runs (read from window.lenis.options on yulissalu.com).
  // Every wheel/trackpad input restarts a `duration`-second glide toward the
  // new target along `easing`. Turned off for prefers-reduced-motion.
  scroll: {
    duration: 1.2,                                      // seconds per glide; longer = floatier
    easing: (t) => Math.min(1, 1.001 - 2 ** (-10 * t)), // exponential ease-out
    wheelMultiplier: 1,      // distance per wheel tick / trackpad delta
    normalizeWheel: true,    // clamp each wheel event to ±100px (evens out mice vs trackpads)
    // Framer also smooths touch (smoothTouch: true, touchMultiplier: 2), which
    // replaces the phone's native momentum. Off here so phones feel native;
    // set both to the Framer values to match it exactly.
    smoothTouch: false,
    touchMultiplier: 2,
  },

  // Custom cursor ring — Framer cursor "mk8mvh" on yulissalu.com:
  // spring { stiffness: 808, damping: 100, mass: 0.2 }, placement right,
  // alignment center, offset (20, 20). The normal pointer stays visible; the
  // ring trails beside it. Desktop breakpoint only, and not on Playground.
  cursor: {
    stiffness: 808,
    damping: 100,
    mass: 0.2,
    size: 28,        // ring diameter in px (keep in sync with .cursor in CSS)
    offsetX: 20,     // ring's left edge sits this far right of the pointer
    offsetY: 20,     // ring's center sits this far below the pointer
    minWidth: 1200,  // Framer's Desktop breakpoint; no ring on Tablet/Phone
  },

  // Falling pills in the homepage hero — Matter.js settings read from the
  // Framer Physics component instances on yulissalu.com.
  physics: {
    gravityY: 0.3,         // Matter gravity scale; 1 = Matter's default
    density: 0.001,
    friction: 0.05,        // pill-on-pill and pill-on-wall sliding friction
    frictionAir: 0.01,     // air drag; higher = slower fall, faster settle
    restitution: 0,        // bounciness; 0 = no bounce (Matter default)
    wallFriction: 2,
    dragStiffness: 1,      // 1 = a dragged pill sticks to the pointer
    dragAngularStiffness: 0, // 0 = a dragged pill swings freely around the grab point
    // Framer calls Engine.update() once per animation frame, so its pills fall
    // twice as fast on a 120Hz screen as on a 60Hz one. Here the step is tied
    // to real time instead, matching the Framer site as seen on a 60Hz screen.
    stepMs: 1000 / 60,
    maxStepsPerFrame: 4,   // catch-up limit after a dropped frame
    slack: 1.5,            // px a pill may sink into an edge before the hard boundary steps in
    spawnTries: 40,        // attempts to find a non-overlapping start spot per pill
  },

  // Pill material (grainy chrome). The metal stays lit from a fixed direction,
  // so reflections slide across a pill as it tumbles; motion stretches it.
  material: {
    stretch: 0.045,        // extra length per px/step of speed
    maxStretch: 0.55,      // cap on that stretch
    grabStretch: 0.12,     // extra stretch while a pill is held
    follow: 0.14,          // how fast the highlight eases toward the cursor (0–1)
    reach: 0.9,            // cursor counts as "near" within this × pill diagonal
    drift: 0.00025,        // idle shimmer speed
  },
};

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const desktopCursor = matchMedia("(hover: hover) and (pointer: fine)");

// ---------- Smooth scrolling ----------
let lenis = null;
const LenisCtor = window.Lenis || window.lenis; // the 1.0.29 build exposes `lenis`
if (typeof LenisCtor === "function" && !reducedMotion.matches) {
  const S = MOTION.scroll;
  lenis = new LenisCtor({
    duration: S.duration,
    easing: S.easing,
    orientation: "vertical",
    gestureOrientation: "vertical",
    smoothWheel: true,
    smoothTouch: S.smoothTouch,
    wheelMultiplier: S.wheelMultiplier,
    touchMultiplier: S.touchMultiplier,
    normalizeWheel: S.normalizeWheel,
  });
  const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
  window.siteLenis = lenis;   // used by the case-study section nav

  // Same-page #links glide with the same easing instead of jumping.
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || a.getAttribute("href").length < 2) return;
    const target = document.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)));
    if (!target) return;
    e.preventDefault();
    lenis.scrollTo(target);
    history.pushState(null, "", a.getAttribute("href"));
  });
}

// ---------- Light/dark toggle ----------
// The saved choice is applied early by the inline script in each page's <head>.
function currentTheme() {
  const set = document.documentElement.dataset.theme;
  if (set) return set;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

document.querySelectorAll(".theme-toggle").forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) {}
  });
});

// ---------- Live clock in the footer ----------
const clocks = document.querySelectorAll("[data-clock]");
function tick() {
  const t = new Date().toLocaleTimeString("en-US");
  clocks.forEach((el) => (el.textContent = t));
}
if (clocks.length) { tick(); setInterval(tick, 1000); }

// ---------- Custom cursor ----------
// Exact solution of a damped spring (the same model as Framer's spring
// transition), advanced by the real frame time. Because it's exact rather
// than stepped, it can't blow up at any frame rate.
function springStep(d, v, dt, k, c, m) {
  // d = position minus target, v = velocity. Returns [d, v] after dt seconds.
  const a = c / m, w2 = k / m, disc = a * a - 4 * w2;
  if (disc > 1e-6) {                       // overdamped (the cursor's case)
    const s = Math.sqrt(disc), r1 = (-a + s) / 2, r2 = (-a - s) / 2;
    const A = (v - r2 * d) / (r1 - r2), B = d - A;
    const e1 = Math.exp(r1 * dt), e2 = Math.exp(r2 * dt);
    return [A * e1 + B * e2, A * r1 * e1 + B * r2 * e2];
  }
  if (disc < -1e-6) {                      // underdamped (bouncy)
    const wd = Math.sqrt(-disc) / 2, h = -a / 2, e = Math.exp(h * dt);
    const C2 = (v - h * d) / wd, cos = Math.cos(wd * dt), sin = Math.sin(wd * dt);
    return [e * (d * cos + C2 * sin), e * ((h * d + wd * C2) * cos + (h * C2 - wd * d) * sin)];
  }
  const r = -a / 2, C2 = v - r * d, e = Math.exp(r * dt); // critically damped
  return [e * (d + C2 * dt), e * (r * (d + C2 * dt) + C2)];
}

const cursor = document.querySelector(".cursor");
if (cursor && desktopCursor.matches) {
  const C = MOTION.cursor;
  // Pointer target (where the ring wants to be) vs. rendered ring position.
  let tx = 0, ty = 0, x = 0, y = 0, vx = 0, vy = 0;
  let shown = false, running = false, last = 0;

  const render = () => (cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`);
  const loop = (now) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    [x, vx] = springStep(x - tx, vx, dt, C.stiffness, C.damping, C.mass); x += tx;
    [y, vy] = springStep(y - ty, vy, dt, C.stiffness, C.damping, C.mass); y += ty;
    render();
    // Sleep once the ring has caught up; the next mousemove wakes it.
    if (Math.abs(x - tx) + Math.abs(y - ty) < 0.05 && Math.abs(vx) + Math.abs(vy) < 0.05) {
      x = tx; y = ty; vx = vy = 0; render(); running = false; return;
    }
    requestAnimationFrame(loop);
  };
  const wake = () => {
    if (running) return;
    running = true; last = performance.now(); requestAnimationFrame(loop);
  };

  const hideRing = () => { cursor.style.opacity = 0; shown = false; };
  const desktopWidth = matchMedia(`(min-width: ${C.minWidth}px)`);
  desktopWidth.addEventListener("change", () => { if (!desktopWidth.matches) hideRing(); });

  addEventListener("mousemove", (e) => {
    if (!desktopWidth.matches) return;
    tx = e.clientX + C.offsetX;
    ty = e.clientY - C.size / 2 + C.offsetY;
    if (!shown) {
      x = tx; y = ty; vx = vy = 0; shown = true; render();
      cursor.style.opacity = 1;
    }
    wake();
  }, { passive: true });

  document.addEventListener("mouseleave", hideRing);
  // The page stops getting mousemove inside an iframe (Glyph Clock, the
  // interactive embeds), so hide the ring there instead of leaving it frozen.
  document.querySelectorAll("iframe").forEach((f) => f.addEventListener("mouseenter", hideRing));
}

// ---------- Falling pills (homepage hero) ----------
// Port of the Framer "Physics" component: random start positions, gravity,
// walls on all sides, drag with mouse or touch. Pills are the real DOM
// elements, moved with transforms.
function startPhysics(stage, { sleeping }) {
  const { Engine, World, Bodies, Body, Mouse, MouseConstraint, Composite, Bounds, Sleeping, Events } = Matter;
  const P = MOTION.physics;
  const engine = Engine.create({ enableSleeping: sleeping, gravity: { x: 0, y: P.gravityY } });
  // More solver passes so stacked pills settle instead of sinking into each other and popping apart.
  engine.positionIterations = 14; engine.velocityIterations = 10; engine.constraintIterations = 4;
  let W = stage.clientWidth, H = stage.clientHeight;

  // Walls: 100px thick, just outside the visible stage on all four sides.
  const T = 100;
  const wallOpts = { isStatic: true, friction: P.wallFriction };
  const walls = [0, 1, 2, 3].map(() => Bodies.rectangle(0, 0, 1, 1, wallOpts));
  const placeWalls = () => {
    const spec = [
      [W / 2, H + T / 2, W + 2 * T, T], [W / 2, -T / 2, W + 2 * T, T],
      [W + T / 2, H / 2, T, H + 2 * T], [-T / 2, H / 2, T, H + 2 * T],
    ];
    walls.forEach((wall, i) => {
      const [cx, cy, w, h] = spec[i];
      Body.setVertices(wall, [{ x: cx - w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy - h / 2 },
        { x: cx + w / 2, y: cy + h / 2 }, { x: cx - w / 2, y: cy + h / 2 }]);
      Body.setPosition(wall, { x: cx, y: cy });
    });
  };
  placeWalls();
  World.add(engine.world, walls);

  // Pills: measured once (they're rigid), spawned at random spots inside the
  // stage, retrying so they don't start overlapping each other or a wall.
  const els = [...stage.querySelectorAll(":scope > .body")];
  const sizes = els.map((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height }; });
  const bodies = new Array(sizes.length);
  const placed = [];
  const ghosts = new Set();
  const PILL = 0x0002, GHOST = 0x0004;
  // Biggest pills first, so the small ones fill the gaps on a small (phone) stage.
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].w * sizes[b].h - sizes[a].w * sizes[a].h);
  order.forEach((i) => {
    const { w, h } = sizes[i];
    const free = (cx, cy) => {
      const box = { min: { x: cx - w / 2, y: cy - h / 2 }, max: { x: cx + w / 2, y: cy + h / 2 } };
      return !placed.some((b) => Bounds.overlaps(b.bounds, box));
    };
    let x, y, ok = false;
    for (let t = 0; t < P.spawnTries && !ok; t++) {
      // Framer's component uses random * (stage - pill) as the pill's center,
      // which leans the layout up and to the left. Keep that lean, but clamp
      // so a pill never starts half inside a wall.
      x = Math.min(Math.max(Math.floor(Math.random() * (W - w)), w / 2), W - w / 2);
      y = Math.min(Math.max(Math.floor(Math.random() * (H - h)), h / 2), H - h / 2);
      ok = free(x, y);
    }
    // Out of random luck: scan for any free spot.
    for (let yy = h / 2; !ok && yy <= H - h / 2; yy += 4)
      for (let xx = w / 2; !ok && xx <= W - w / 2; xx += 6) if (free(xx, yy)) { x = xx; y = yy; ok = true; }
    // Rounded ends like the pills themselves (a round pill is a circle), so nothing
    // snags or balances on corners that aren't drawn.
    const body = Bodies.rectangle(x, y, w, h, {
      density: P.density, friction: P.friction, frictionAir: P.frictionAir, restitution: P.restitution,
      chamfer: { radius: Math.max(0, Math.min(w, h) / 2 - 0.5), quality: 12 },
      collisionFilter: { category: PILL, mask: 0xffffffff },
    });
    // Still no room: it starts as a ghost that only touches the walls and turns solid
    // once it has drifted clear, instead of popping the others apart.
    if (!ok) { body.collisionFilter = { category: GHOST, mask: 0x0001, group: 0 }; ghosts.add(body); }
    bodies[i] = body;
    placed.push(body);
  });
  const settleGhosts = () => {
    ghosts.forEach((g) => {
      if (bodies.some((b) => b !== g && Matter.Collision.collides(g, b))) return;
      g.collisionFilter = { category: PILL, mask: 0xffffffff, group: 0 };
      ghosts.delete(g);
    });
  };
  World.add(engine.world, bodies);

  // Dragging. Matter's wheel/touch listeners are removed so the page still
  // scrolls over the hero; touch is re-added so a pill can be dragged on phones.
  const mouse = Mouse.create(stage);
  const drag = MouseConstraint.create(engine, {
    mouse,
    constraint: { stiffness: P.dragStiffness, angularStiffness: P.dragAngularStiffness, render: { visible: false } },
  });
  Composite.add(engine.world, drag);
  ["mousewheel", "DOMMouseScroll", "wheel", "touchstart", "touchmove", "touchend"].forEach((type) =>
    mouse.element.removeEventListener(type, mouse[type])
  );
  stage.addEventListener("touchstart", mouse.mousedown, { passive: true });
  // Passive, so a finger on the hero never holds up page scrolling. The pills have
  // touch-action: none (css), so dragging one still doesn't scroll the page.
  stage.addEventListener("touchmove", (e) => {
    if (!drag.body) return;
    mouse.mousemove(e);
  }, { passive: true });
  stage.addEventListener("touchend", (e) => { if (drag.body) mouse.mouseup(e); });
  stage.addEventListener("mouseleave", (e) => mouse.mouseup(e));

  // Hard boundary: whatever happens (a fast fling, a drag past the edge, the
  // stage resizing when a phone's browser bar shows or hides), every pill is
  // put back inside the stage and bounces off the edge like it would off a
  // wall. A pill too long for the stage at its tilt (wedged diagonally on a
  // short phone stage) is eased back toward flat first.
  const contain = (body) => {
    let b = body.bounds;
    if (b.max.y - b.min.y > H || b.max.x - b.min.x > W) {
      const flat = Math.round(body.angle / Math.PI) * Math.PI;
      Body.rotate(body, (flat - body.angle) * 0.3);
      Body.setAngularVelocity(body, body.angularVelocity * 0.5);
      b = body.bounds;
      if (b.max.y - b.min.y > H || b.max.x - b.min.x > W) { Body.setAngle(body, flat); Body.setAngularVelocity(body, 0); b = body.bounds; }
    }
    const bw = b.max.x - b.min.x, bh = b.max.y - b.min.y, s = P.slack;
    let dx = 0, dy = 0;
    // Resting contact with a wall sinks a pill a fraction of a pixel; the walls handle that.
    // Only a real escape (more than `slack` px) is corrected here, so piles don't jitter.
    if (bw >= W) dx = W / 2 - (b.min.x + bw / 2); else if (b.min.x < -s) dx = -b.min.x; else if (b.max.x > W + s) dx = W - b.max.x;
    if (bh >= H) dy = H / 2 - (b.min.y + bh / 2); else if (b.min.y < -s) dy = -b.min.y; else if (b.max.y > H + s) dy = H - b.max.y;
    if (!dx && !dy) return;
    Body.translate(body, { x: dx, y: dy });
    const e = body.restitution || 0;
    let { x: vx, y: vy } = body.velocity;
    if ((dx > 0 && vx < 0) || (dx < 0 && vx > 0)) vx = -vx * e;
    if ((dy > 0 && vy < 0) || (dy < 0 && vy > 0)) vy = -vy * e;
    Body.setVelocity(body, { x: vx, y: vy });
    Sleeping.set(body, false);
    // a pill dragged past the edge is let go there
    if (drag.body === body) {
      const m = mouse.position;
      if (m.x < 0 || m.x > W || m.y < 0 || m.y > H) { mouse.button = -1; drag.body = null; drag.constraint.bodyB = null; }
    }
  };

  // Material state per pill: highlight position (% of the metal layer),
  // smoothed speed and direction of travel.
  const M = MOTION.material;
  const pills = els.map((el) => el.querySelector(".pill"));
  const mat = sizes.map(({ w, h }, i) => {
    const d = Math.ceil(Math.hypot(w, h) * 1.15);
    pills[i].style.setProperty("--d0", d + "px");
    return { d, gx: 38, gy: 40, speed: 0, dir: 0, seed: Math.random() * 6.28, last: "" };
  });
  let hovering = false;
  stage.addEventListener("pointerenter", () => (hovering = true));
  stage.addEventListener("pointerleave", () => (hovering = false));

  const shade = (now) => {
    bodies.forEach((body, i) => {
      const m = mat[i];
      const v = body.velocity;
      const sp = Math.hypot(v.x, v.y);
      if (sp > 0.05) m.dir = Math.atan2(v.y, v.x);
      m.speed += (sp - m.speed) * 0.2;
      const held = drag.body === body;
      const k = 1 + Math.min(m.speed * M.stretch, M.maxStretch) + (held ? M.grabStretch : 0);

      // Highlight: follow the cursor when it's near, otherwise drift slowly.
      let tx = 38 + Math.sin(now * M.drift + m.seed) * 10;
      let ty = 40 + Math.cos(now * M.drift * 0.8 + m.seed) * 8;
      if (hovering) {
        const dx = mouse.position.x - body.position.x, dy = mouse.position.y - body.position.y;
        if (Math.hypot(dx, dy) < m.d * M.reach) { tx = 50 + (dx / m.d) * 100; ty = 50 + (dy / m.d) * 100; }
      }
      m.gx += (tx - m.gx) * M.follow;
      m.gy += (ty - m.gy) * M.follow;

      // Counter-rotate so the light stays put, then stretch along travel.
      const t = `rotate(${(-body.angle).toFixed(3)}rad) rotate(${m.dir.toFixed(3)}rad) ` +
        `scale(${k.toFixed(3)}, ${(1 / Math.sqrt(k)).toFixed(3)}) rotate(${(-m.dir).toFixed(3)}rad)`;
      const key = t + m.gx.toFixed(1) + m.gy.toFixed(1);
      if (key === m.last) return;
      m.last = key;
      const st = pills[i].style;
      st.setProperty("--m", t);
      st.setProperty("--gx", m.gx.toFixed(1) + "%");
      st.setProperty("--gy", m.gy.toFixed(1) + "%");
    });
  };

  // Grainy-gradient fluid surface (js/flow-pills.js); falls back to the CSS material.
  const liquid = window.createFlowPills
    ? window.createFlowPills(stage, { bodies, els, sizes, engine, drag, Events, reduced: reducedMotion })
    : null;

  const render = (now = performance.now()) => {
    bodies.forEach((body, i) => {
      const { w, h } = sizes[i];
      els[i].style.transform =
        `translate3d(${body.position.x - w / 2}px, ${body.position.y - h / 2}px, 0) rotate(${body.angle}rad)`;
    });
    if (liquid) liquid.frame(now);
    else if (!reducedMotion.matches) shade(now);
  };
  render();
  els.forEach((el) => (el.style.visibility = "visible"));

  // Fixed-step loop: same fall speed on 60Hz and 120Hz screens. Paused while
  // the hero is off-screen, hidden by a breakpoint, or the tab is hidden.
  let running = false, onScreen = false, last = 0, acc = 0;
  const loop = (now) => {
    if (!running) return;
    acc += Math.min(now - last, P.stepMs * P.maxStepsPerFrame);
    last = now;
    // follow the stage's live size (phones resize it as the browser bar moves)
    const w2 = stage.clientWidth, h2 = stage.clientHeight;
    if (w2 && h2 && (w2 !== W || h2 !== H)) { W = w2; H = h2; placeWalls(); }
    while (acc >= P.stepMs) { Engine.update(engine, P.stepMs); acc -= P.stepMs; }
    bodies.forEach(contain);
    if (ghosts.size) settleGhosts();
    render(now);
    requestAnimationFrame(loop);
  };
  const setRunning = () => {
    const want = onScreen && !document.hidden;
    if (want && !running) { running = true; last = performance.now(); acc = 0; requestAnimationFrame(loop); }
    if (!want) running = false;
  };
  new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; setRunning(); }).observe(stage);
  document.addEventListener("visibilitychange", setRunning);

  // On resize, move the walls to the new edges and nudge pills back inside —
  // no restart, so whatever the visitor arranged stays put.
  new ResizeObserver(() => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h || (w === W && h === H)) return;
    W = w; H = h;
    placeWalls();
    bodies.forEach(contain);
    bodies.forEach((b) => Sleeping.set(b, false));
    render();
  }).observe(stage);
}

if (window.Matter) {
  const stages = [...document.querySelectorAll("[data-physics]")];
  const started = new Set();
  // Desktop and phone each have their own pill set; start a set the first
  // time it's actually displayed (it may only appear after a resize).
  const startVisible = () => {
    stages.forEach((stage) => {
      if (started.has(stage) || stage.offsetParent === null || !stage.clientHeight) return;
      started.add(stage);
      startPhysics(stage, { sleeping: stage.dataset.physics === "sleep" });
    });
  };
  if (document.fonts) document.fonts.ready.then(startVisible); else startVisible();
  addEventListener("resize", startVisible);
}

// ---------- Homepage project list fades in after 1.2s ----------
const worksList = document.querySelector(".works-list");
if (worksList) setTimeout(() => worksList.classList.add("is-visible"), 1200);

// ---------- Selected works: preview video plays on hover ----------
// The cover image stays up until the video is actually playing, then hides;
// leaving the card pauses and rewinds. Touch screens just show the cover.
if (matchMedia("(hover: hover)").matches) {
  document.querySelectorAll(".work-card.has-video").forEach((card) => {
    const video = card.querySelector("video");
    if (!video) return;
    let hovering = false, primed = false;

    // Start buffering before the visitor reaches the card. Safari mostly
    // ignores preload="auto", so it also gets a muted play/pause, which makes
    // it download the opening seconds the way Chrome already does.
    const prime = () => {
      if (primed) return;
      primed = true;
      video.preload = "auto";
      video.load();
      const p = video.play();
      if (p) p.then(() => { if (!hovering) { video.pause(); video.currentTime = 0; } }).catch(() => {});
    };
    new IntersectionObserver((entries, io) => {
      if (entries[0].isIntersecting) { prime(); io.disconnect(); }
    }, { rootMargin: "600px 0px" }).observe(card);

    // Safari in Low Power Mode only lets a video start after a click or key
    // press. A play() made during the visitor's first click/key anywhere on
    // the page unlocks this video, so every hover after that plays it.
    const unlock = () => {
      ["pointerdown", "keydown"].forEach((t) => document.removeEventListener(t, unlock, true));
      if (hovering || !video.paused) return;
      const p = video.play();
      if (p) p.then(() => { if (!hovering) { video.pause(); video.currentTime = 0; } }).catch(() => {});
    };
    ["pointerdown", "keydown"].forEach((t) => document.addEventListener(t, unlock, true));

    video.addEventListener("playing", () => { if (hovering) card.classList.add("is-playing"); });
    card.addEventListener("mouseenter", () => {
      hovering = true;
      prime();
      const p = video.play();
      if (p) p.catch(() => {}); // if a browser refuses, the cover just stays
    });
    card.addEventListener("mouseleave", () => {
      hovering = false;
      card.classList.remove("is-playing");
      video.pause();
      video.currentTime = 0;
    });
  });
}

// ---------- Project pages: app recordings play on hover ----------
// Each clip shows its poster frame until hovered, plays while hovered, and
// rewinds when the pointer leaves. Touch screens tap to play or pause.
// Clips start buffering as they near the viewport, so hover starts instantly.
{
  const clips = [...document.querySelectorAll(".app-clip video")];
  if (clips.length) {
    const canHover = matchMedia("(hover: hover)").matches;
    const io = new IntersectionObserver((entries) => {
      entries.forEach(({ target: v, isIntersecting }) => {
        if (!isIntersecting) return;
        io.unobserve(v);
        v.preload = "auto"; v.load();
      });
    }, { rootMargin: "600px 0px" });
    clips.forEach((v) => {
      io.observe(v);
      const tile = v.closest(".app-clip");
      const play = () => { const p = v.play(); if (p) p.catch(() => {}); };
      const stop = () => { v.pause(); v.currentTime = 0; };
      if (canHover) {
        tile.addEventListener("mouseenter", play);
        tile.addEventListener("mouseleave", stop);
      } else {
        tile.addEventListener("click", () => (v.paused ? play() : v.pause()));
      }
    });
    // Safari in Low Power Mode only lets video start after a click or key press:
    // a play/pause during the first one unlocks every clip for later hovers.
    const unlock = () => {
      ["pointerdown", "keydown"].forEach((t) => document.removeEventListener(t, unlock, true));
      clips.forEach((v) => { if (!v.paused) return; const p = v.play(); if (p) p.then(() => { if (!v.matches(".app-clip:hover video")) stop(v); }).catch(() => {}); });
    };
    const stop = (v) => { v.pause(); v.currentTime = 0; };
    ["pointerdown", "keydown"].forEach((t) => document.addEventListener(t, unlock, true));
  }
}

// ---------- Project page entrance animations ----------
// Title words slide up, "OVERVIEW" letters rise in, the paragraph floats up.
function animate(el, keyframes, options) {
  if (!el.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate(keyframes, { fill: "backwards", ...options });
}

document.querySelectorAll("[data-split-words]").forEach((el) => {
  const words = el.textContent.trim().split(/\s+/);
  el.innerHTML = words.map((w) => `<span style="display:inline-block">${w}</span>`).join(" ");
  el.querySelectorAll("span").forEach((span, i) =>
    animate(span, [{ transform: "translateY(91px)" }, { transform: "none" }], {
      duration: 900, delay: 75 + i * 75, easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    })
  );
});

document.querySelectorAll("[data-split-letters]").forEach((el) => {
  const letters = [...el.textContent];
  el.innerHTML = letters.map((c) => `<span style="display:inline-block">${c === " " ? "&nbsp;" : c}</span>`).join("");
  el.querySelectorAll("span").forEach((span, i) =>
    animate(span, [{ opacity: 0.62, transform: "translateY(100px)" }, { opacity: 1, transform: "none" }], {
      duration: 1000, delay: i * 10, easing: "cubic-bezier(0.25, 0.45, 0.3, 0.73)",
    })
  );
});

document.querySelectorAll("[data-rise]").forEach((el) =>
  animate(el, [
    { opacity: 0.2, transform: "perspective(1200px) translateY(150px)" },
    { opacity: 1, transform: "perspective(1200px) translateY(0)" },
  ], { duration: 1200, delay: 200, easing: "cubic-bezier(0.25, 0.45, 0.26, 0.95)" })
);

// ---------- YouTube: show the thumbnail, load the player on click ----------
document.querySelectorAll("[data-youtube]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const iframe = document.createElement("iframe");
    iframe.className = btn.className;
    iframe.style.cssText = btn.style.cssText;
    iframe.src = `https://www.youtube.com/embed/${btn.dataset.youtube}?autoplay=1&iv_load_policy=3&rel=0&modestbranding=1&playsinline=1`;
    iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    iframe.allowFullscreen = true;
    btn.replaceWith(iframe);
  });
});

// ---------- Playground: images settle from 110% to 100% while scrolling ----------
const zooms = [...document.querySelectorAll(".archive-image .zoom")];
if (zooms.length && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const update = () => {
    const vh = innerHeight;
    zooms.forEach((el) => {
      const r = el.parentElement.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)));
      el.style.transform = `perspective(1200px) translateY(${44 * p}px) scale(${1.1 - 0.1 * p})`;
    });
  };
  // Like the original, images start at 110% and only react once you scroll.
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
}

// ---------- Embedded project videos: clean poster + play button ----------
// Native controls only appear once the visitor starts a video, so the poster
// has no dark control bar over it. Plays with sound (the click is the gesture).
document.querySelectorAll(".project-grid .video .play-btn").forEach((btn) => {
  const video = btn.parentElement.querySelector("video");
  if (!video) return;
  btn.addEventListener("click", () => {
    video.controls = true;
    video.muted = false;
    const p = video.play();
    if (p) p.catch(() => {});
    btn.hidden = true;
  });
});

// ---------- Minimal player: thin seek bar + sound toggle, no native controls ----------
const SPEAKER_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none"/><path d="m16 9 5 6M21 9l-5 6"/></svg>';
const SPEAKER_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
document.querySelectorAll(".mini-player").forEach((box) => {
  const video = box.querySelector("video");
  const sound = box.querySelector(".mp-sound");
  const bar = box.querySelector(".mp-bar");
  const fill = box.querySelector(".mp-fill");
  if (sound) sound.innerHTML = SPEAKER_OFF;
  const setSound = (on) => {
    if (!sound) return;
    video.muted = !on;
    sound.innerHTML = on ? SPEAKER_ON : SPEAKER_OFF;
    sound.setAttribute("aria-pressed", String(on));
    sound.setAttribute("aria-label", on ? "Mute" : "Turn sound on");
    if (video.paused) { const p = video.play(); if (p) p.catch(() => {}); }
  };
  if (sound) {
    sound.addEventListener("click", (e) => { e.stopPropagation(); setSound(video.muted); });
    video.addEventListener("click", () => setSound(video.muted));
  }
  video.addEventListener("timeupdate", () => {
    const p = video.duration ? video.currentTime / video.duration : 0;
    fill.style.width = (p * 100).toFixed(2) + "%";
    bar.setAttribute("aria-valuenow", String(Math.round(p * 100)));
  });
  const seekTo = (x) => {
    const r = bar.getBoundingClientRect();
    if (video.duration) video.currentTime = Math.min(1, Math.max(0, (x - r.left) / r.width)) * video.duration;
  };
  let dragging = false;
  bar.addEventListener("pointerdown", (e) => { dragging = true; bar.setPointerCapture(e.pointerId); seekTo(e.clientX); });
  bar.addEventListener("pointermove", (e) => { if (dragging) seekTo(e.clientX); });
  bar.addEventListener("pointerup", () => { dragging = false; });
  bar.addEventListener("keydown", (e) => {
    if (!video.duration) return;
    if (e.key === "ArrowRight") video.currentTime = Math.min(video.duration, video.currentTime + 5);
    if (e.key === "ArrowLeft") video.currentTime = Math.max(0, video.currentTime - 5);
  });
  // Play (muted) only while on screen.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([en]) => {
      if (en.isIntersecting) { const p = video.play(); if (p) p.catch(() => {}); } else video.pause();
    }, { threshold: 0.25 }).observe(video);
  }
});

// ---------- Home intro glass card: subtle scroll parallax ----------
// At rest the card sits where the layout puts it. As the page scrolls, the card rises a little
// faster than the page and the name drifts a little slower, so the overlap grows gently.
{
  const card = document.querySelector(".glass-card[data-parallax]");
  const name = document.querySelector(".hero-text .giant-name");
  const cssParallax = window.CSS && CSS.supports("animation-timeline: scroll()");
  if (card && !cssParallax && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const k = parseFloat(card.dataset.parallax) || 0.12;
    const sheen = card.querySelector(".glass-sheen");
    let pending = false;
    const update = () => {
      pending = false;
      const y = Math.max(0, Math.min(window.scrollY, window.innerHeight * 1.2));
      const phone = window.innerWidth < 640;            // phones scroll less before the card leaves, so rise faster
      const py = -y * (phone ? k * 2 : k);
      card.style.transform = `translate3d(0, ${py.toFixed(2)}px, 0)`;
      if (sheen) sheen.style.setProperty("--sheen", `${(y * 0.18).toFixed(1)}px`);
      if (name) name.style.transform = `translate3d(0, ${(y * (phone ? 0.08 : 0.06)).toFixed(2)}px, 0)`;
    };
    const req = () => { if (!pending) { pending = true; requestAnimationFrame(update); } };
    addEventListener("scroll", req, { passive: true });
    addEventListener("resize", req);
    if (window.siteLenis && window.siteLenis.on) window.siteLenis.on("scroll", req);
    update();
  }
  // Clear liquid glass that refracts the name behind it (js/liquid-glass.js); CSS glass is the fallback.
  if (card && window.attachLiquidGlass) {
    try {
      window.attachLiquidGlass(card, {
        textEl: () => document.querySelector(".hero-text .giant-name h1"),
        boxEl: () => document.querySelector(".hero-text .giant-name"),
        layoutWidth: () => 1072,
      });
    } catch (e) { console.warn("Liquid glass disabled:", e); }
  }
}
