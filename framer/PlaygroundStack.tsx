// @ts-nocheck
// Playground 3D stack — Framer version.
// Reads the archived works from the page's Archive List (image + title), hides
// that list on the live site and shows the shared 3D stack instead (same code
// as js/playground-stack.js on GitHub). On the canvas it shows a placeholder,
// so the list stays editable.
import { useEffect, useRef } from "react"
import { RenderTarget } from "framer"

// Playground: a 3D stack of the archived works.
//
// Overview: the works stand in a receding diagonal line of planes. Scrolling
// the page walks through the stack (the stage is sticky, so the site's own
// smooth scroll drives it); every plane eases toward its place with the same
// honey easing as the home-page pills. Hovering lifts a plane and shows its
// title; glass chips at the bottom filter by medium.
// Detail: clicking a plane flies it flat into the middle, sized to its own
// aspect ratio and the window. Arrows, swipes, the wheel or the edges of the
// screen move to the next work, which swings in on a slight 3D turn. "Info"
// blurs the work and shows its details; Esc or the close button returns to
// the stack.
// Shared by the GitHub site (js/playground-stack.js) and Framer
// (framer/PlaygroundStack.tsx).
(function (root) {
  root.__FRAMER_PLAYGROUND__ = true;
  const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
  // The controls follow the rest of the site: outlined pills like the footer
  // links, round outlined icon buttons like the project pages, muted
  // uppercase text like the navigation, and small outlined tags.
  const CSS = `
.pgs { position: relative; --pgs-h3: 20px;
  --pgs-muted: color-mix(in srgb, var(--pgs-fg) 44%, var(--pgs-bg)); --pgs-icon: color-mix(in srgb, var(--pgs-fg) 37%, var(--pgs-bg));
  --pgs-veil: color-mix(in srgb, var(--pgs-bg) 72%, transparent); }
@media (max-width: 1148px) { .pgs { --pgs-h3: 15px; } }
.pgs-sticky { position: sticky; top: 0; height: 100vh; height: 100svh; overflow: hidden; }
.pgs-scene { position: absolute; inset: 0; perspective: 1500px; perspective-origin: 50% 45%; }

/* Works: frosted glass panes. A little of what's behind shows through,
   blurred; the one you hover or open turns clear. */
.pgs-card { position: absolute; left: 50%; top: 50%; margin: 0; cursor: pointer; transform-style: flat;
  backface-visibility: hidden; will-change: transform, opacity; -webkit-tap-highlight-color: transparent;
  outline: 1px solid transparent; /* smoother edges on tilted planes */
  background: color-mix(in srgb, var(--pgs-bg) 22%, transparent);
  -webkit-backdrop-filter: blur(16px) saturate(1.25); backdrop-filter: blur(16px) saturate(1.25); }
.pgs-card img { display: block; width: 100%; height: 100%; object-fit: cover; user-select: none; -webkit-user-drag: none;
  opacity: calc(0.8 + 0.2 * var(--clear, 0)); transition: filter .9s ${EASE}; }
.pgs-card::before { content: ""; position: absolute; inset: 0; pointer-events: none; opacity: calc(1 - var(--clear, 0));
  background: linear-gradient(115deg, transparent 35%, color-mix(in srgb, var(--pgs-bg) 38%, transparent) 100%),
    linear-gradient(180deg, color-mix(in srgb, #fff 14%, transparent), transparent 40%);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, #fff 32%, transparent); }
.pgs-card::after { content: ""; position: absolute; inset: 0; background: var(--pgs-bg); opacity: var(--fog, 0); pointer-events: none; }
.pgs.is-detail .pgs-card { cursor: default; }
.pgs.is-detail .pgs-card.is-side { cursor: pointer; }
.pgs.is-info .pgs-card.is-current img { filter: blur(26px) saturate(.6); }

.pgs-ui { position: absolute; inset: 0; pointer-events: none; font-family: var(--pgs-font); color: var(--pgs-fg); }
.pgs-bar { position: absolute; bottom: var(--pgs-pad); display: flex; gap: 8px; align-items: flex-end; }
.pgs-bar.left { left: var(--pgs-pad); }
.pgs-bar.right { right: var(--pgs-pad); flex-direction: column; align-items: flex-end; }
.pgs-row { display: flex; gap: 8px; align-items: center; }

/* Outlined pill, like the footer's Email / LinkedIn / Resume */
.pgs-pill { pointer-events: auto; display: inline-flex; align-items: center; padding: 8px 18.4px 9px; border-radius: 13px;
  font: inherit; font-size: var(--pgs-h3); line-height: 1.2; color: var(--pgs-muted); white-space: nowrap; border: 0; cursor: pointer;
  background: var(--pgs-veil); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
  box-shadow: inset 0 0 0 1px var(--pgs-muted); transition: color .4s ${EASE}, box-shadow .4s ${EASE}, opacity .6s ${EASE}, transform .8s ${EASE}; }
.pgs-pill:hover, .pgs-pill.is-on { color: var(--pgs-fg); box-shadow: inset 0 0 0 1px var(--pgs-fg); }
.pgs-pill sup { font-size: .55em; margin-left: 3px; color: var(--pgs-muted); transform: translateY(-.35em); }
@media (max-width: 634.98px) { .pgs-pill { padding: 6px 15px 7px; } }

/* Round outlined icon button, like the project pages */
.pgs-icon { pointer-events: auto; display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; padding: 0;
  border-radius: 26px; border: 0; cursor: pointer; color: var(--pgs-fg); background: var(--pgs-veil);
  -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); box-shadow: inset 0 0 0 1px var(--pgs-icon);
  transition: box-shadow .4s ${EASE}, opacity .6s ${EASE}; }
.pgs-icon:hover { box-shadow: inset 0 0 0 1px var(--pgs-fg); }
.pgs-icon svg { width: 13px; height: 13px; stroke: currentColor; fill: none; stroke-width: 1.2; }
@media (max-width: 634.98px) { .pgs-icon { width: 34px; height: 34px; } }
.pgs-pill:focus-visible, .pgs-icon:focus-visible { outline: 1px solid var(--pgs-fg); outline-offset: 2px; }

/* Plain text, like the navigation (BACK TO HOME) */
.pgs-text { pointer-events: auto; font-size: var(--pgs-h3); line-height: 1.2; text-transform: uppercase; color: var(--pgs-muted); white-space: nowrap;
  text-shadow: 0 0 3px var(--pgs-bg), 0 0 10px var(--pgs-bg), 0 0 18px var(--pgs-bg); /* stays readable over a work */ }
.pgs-title { color: var(--pgs-fg); text-transform: none; display: block; max-width: 40vw; overflow: hidden; text-overflow: ellipsis; }
.pgs-count { font-variant-numeric: tabular-nums; margin: 0 6px; }

.pgs-set { display: flex; gap: 8px; align-items: center; transition: opacity .6s ${EASE}, transform .9s ${EASE}; }
.pgs-set.is-off { opacity: 0; transform: translateY(14px); pointer-events: none; }
.pgs-set.is-off > * { pointer-events: none; }
.pgs-filters { flex-direction: column; align-items: flex-end; }

/* Small outlined tag, like the case-study tags */
.pgs-label { position: absolute; left: 0; top: 0; pointer-events: none; font-size: 12px; letter-spacing: .04em; text-transform: uppercase;
  padding: 3px 8px; border-radius: 99px; white-space: nowrap; background: var(--pgs-veil); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
  box-shadow: inset 0 0 0 1px rgba(127,127,127,.4);
  opacity: 0; transform: translate(-50%, 18px) scale(.94); transition: opacity .4s ${EASE}, transform .6s ${EASE}; }
.pgs-label.is-on { opacity: 1; transform: translate(-50%, 22px) scale(1); }

.pgs-info { position: absolute; left: var(--pgs-pad); top: 50%; width: min(320px, 70vw); transform: translateY(calc(-50% + 16px));
  opacity: 0; pointer-events: none; transition: opacity .6s ${EASE}, transform .9s ${EASE}; }
.pgs.is-info .pgs-info { opacity: 1; transform: translateY(-50%); }
.pgs-info h4 { margin: 0 0 16px; font-size: var(--pgs-h3); font-weight: 400; line-height: 1.2; }
.pgs-info dl { margin: 0; display: grid; grid-template-columns: 90px 1fr; row-gap: 6px; font-size: 15px; line-height: 1.2; text-transform: uppercase; }
.pgs-info dt { color: var(--pgs-muted); }
.pgs-info dd { margin: 0; }

.pgs-hint { position: absolute; left: 50%; bottom: var(--pgs-pad); transform: translateX(-50%); pointer-events: none; font-size: 15px; line-height: 40px;
  transition: opacity .8s ${EASE}; }
.pgs-hint.is-off { opacity: 0; }
@media (max-width: 634.98px) {
  .pgs-hint, .pgs-step { display: none; }   /* phones: swipe between works */
  .pgs-title { max-width: calc(100vw - 220px); }
}
@media (prefers-reduced-motion: reduce) { .pgs *, .pgs { transition-duration: .01s !important; } }
`;
  const ICONS = {
    close: '<svg viewBox="0 0 14 14"><path d="M2 2l10 10M12 2L2 12"/></svg>',
    back: '<svg viewBox="0 0 14 14"><path d="M8.5 2.5L4 7l4.5 4.5"/></svg>',
    next: '<svg viewBox="0 0 14 14"><path d="M5.5 2.5L10 7l-4.5 4.5"/></svg>',
    info: '<svg viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.6"/><path d="M7 6.2v3.8M7 4.1v.1"/></svg>',
  };

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad2 = (n) => String(n).padStart(2, "0");

  function colorsFrom(el) {
    const parse = (c) => { const m = c && c.match(/[\d.]+/g); return m ? { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] } : null; };
    let bg = null;
    for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0.5) { bg = c; break; } }
    if (!bg) bg = parse(getComputedStyle(document.body).backgroundColor) || { r: 250, g: 250, b: 250 };
    const fg = getComputedStyle(el).color;
    return { bg: `rgb(${bg.r}, ${bg.g}, ${bg.b})`, fg };
  }

  /**
   * items: [{ src, title, medium, w, h }]
   * opts: { font, colorEl (an element in the page's text colour), scrollTo(y, immediate), lock(bool) }
   */
  function createPlaygroundStack(host, items, opts = {}) {
    if (!host || !items.length) return { destroy() {} };
    if (!document.getElementById("pgs-style")) {
      const tag = document.createElement("style"); tag.id = "pgs-style"; tag.textContent = CSS; document.head.appendChild(tag);
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const root = document.createElement("div");
    root.className = "pgs";
    root.style.setProperty("--pgs-font", opts.font || getComputedStyle(host).fontFamily);
    const sticky = document.createElement("div"); sticky.className = "pgs-sticky";
    const scene = document.createElement("div"); scene.className = "pgs-scene";
    const ui = document.createElement("div"); ui.className = "pgs-ui";
    sticky.append(scene, ui); root.appendChild(sticky); host.appendChild(root);

    // ---- Cards
    const cards = items.map((it, i) => {
      const fig = document.createElement("figure");
      fig.className = "pgs-card";
      fig.setAttribute("role", "button");
      fig.setAttribute("tabindex", "0");
      fig.setAttribute("aria-label", it.title);
      const img = document.createElement("img");
      img.src = it.src; img.alt = it.title; img.decoding = "async"; img.draggable = false;
      fig.appendChild(img);
      scene.appendChild(fig);
      const ratio = it.w && it.h ? it.w / it.h : 1.3;
      const c = { el: fig, img, it, i, ratio, s: null, hover: 0 };
      if (!it.w) img.addEventListener("load", () => { c.ratio = img.naturalWidth / img.naturalHeight || 1.3; layout(); }, { once: true });
      return c;
    });

    // ---- UI
    const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; };
    const glassBtn = (cls, html, label) => { const b = el("button", cls || "", html); b.type = "button"; if (label) b.setAttribute("aria-label", label); return b; };

    const left = el("div", "pgs-bar left");
    const leftOverview = el("div", "pgs-set");
    const modeLabel = el("span", "pgs-text", "Overview");
    leftOverview.appendChild(modeLabel);
    const leftDetail = el("div", "pgs-set is-off");
    const backBtn = glassBtn("pgs-icon", ICONS.back, "Back to all works");
    const titleTag = el("span", "pgs-text pgs-title", "");
    leftDetail.append(backBtn, titleTag);
    const leftWrap = el("div", "pgs-row"); leftWrap.style.position = "relative";
    leftWrap.append(leftOverview, leftDetail);
    leftDetail.style.position = "absolute"; leftDetail.style.left = "0"; leftDetail.style.bottom = "0";
    left.appendChild(leftWrap);

    const right = el("div", "pgs-bar right");
    const filterSet = el("div", "pgs-set pgs-filters");
    const media = ["All", ...new Set(items.map((it) => it.medium).filter(Boolean))];
    let filter = "All";
    const chips = media.map((m) => {
      const n = m === "All" ? items.length : items.filter((it) => it.medium === m).length;
      const b = glassBtn("pgs-pill pgs-chip" + (m === "All" ? " is-on" : ""), `${m}<sup>${n}</sup>`);
      b.setAttribute("aria-pressed", m === "All" ? "true" : "false");
      b.addEventListener("click", () => setFilter(m));
      filterSet.appendChild(b);
      return b;
    });
    const detailSet = el("div", "pgs-set is-off");
    const infoBtn = glassBtn("pgs-icon", ICONS.info, "Details");
    const prevBtn = glassBtn("pgs-icon pgs-step", ICONS.back, "Previous work");
    const counter = el("span", "pgs-text pgs-count", "01 / 01");
    const nextBtn = glassBtn("pgs-icon pgs-step", ICONS.next, "Next work");
    const closeBtn = glassBtn("pgs-icon", ICONS.close, "Close");
    detailSet.append(infoBtn, prevBtn, counter, nextBtn, closeBtn);
    const rightWrap = el("div", ""); rightWrap.style.position = "relative";
    detailSet.style.position = "absolute"; detailSet.style.right = "0"; detailSet.style.bottom = "0";
    rightWrap.append(filterSet, detailSet);
    right.appendChild(rightWrap);

    const label = el("span", "pgs-label", "");
    const hint = el("span", "pgs-text pgs-hint", "Scroll to browse");
    const info = el("div", "pgs-info", "<h4></h4><dl><dt>Medium</dt><dd data-k=\"medium\"></dd><dt>Work</dt><dd data-k=\"n\"></dd></dl>");
    ui.append(left, right, label, hint, info);

    // ---- Colors follow the page (light / dark)
    const applyColors = () => {
      const c = colorsFrom(opts.colorEl && opts.colorEl.isConnected ? opts.colorEl : host);
      root.style.setProperty("--pgs-bg", c.bg);
      root.style.setProperty("--pgs-fg", c.fg);
    };
    applyColors();
    const colorTimer = setInterval(applyColors, 800);

    // ---- State
    let W = 0, H = 0, cardH = 0, step = 0, pad = 64;
    let visible = cards.slice();      // cards in the current filter, in order
    let p = 0, pGoal = 0;             // stack position (index), eased
    let mode = "stack", current = 0, cur = 0;   // detail index (rank in visible), eased
    let hovered = null, pointer = { x: 0, y: 0, in: false };
    let raf = 0, last = 0, interacted = false;

    function layout() {
      const r = sticky.getBoundingClientRect();
      W = r.width; H = r.height;
      pad = W < 635 ? 16 : W < 1200 ? 32 : 64;
      root.style.setProperty("--pgs-pad", pad + "px");
      const portrait = H > W * 1.1;
      cardH = portrait ? Math.min(W * 0.56, H * 0.32) : Math.min(H * 0.5, W * 0.3);
      // page height: one screen plus a stretch of scroll per work
      step = portrait ? H * 0.32 : H * 0.36;
      root.style.height = `${H + Math.max(0, visible.length - 1) * step}px`;
      wake();
    }

    // Where each plane sits in the overview, as a function of its distance
    // d from the front of the stack (d = 0 is the plane you're on).
    function stackPose(d, c) {
      const portrait = H > W * 1.1;
      const w = cardH * c.ratio;
      // fit odd ratios: very wide works get a little shorter
      const k = Math.min(1, (cardH * 1.55) / w);
      const sx = portrait ? W * 0.1 : W * 0.085, sy = portrait ? H * 0.075 : H * 0.085, sz = cardH * 0.5;
      const ox = portrait ? -W * 0.04 : -W * 0.14, oy = portrait ? H * 0.14 : H * 0.15;
      const fogFar = clamp((d - 3) / 6, 0, 0.92);
      const gone = clamp(-d - 0.6, 0, 1);              // planes you've walked past slide away
      return {
        x: ox + d * sx - gone * W * 0.25, y: oy - d * sy + gone * H * 0.2, z: -d * sz + gone * 300,
        ry: portrait ? -15 : -20, rx: 3, s: k,
        fog: Math.max(fogFar, d < 0 ? clamp(-d * 0.35, 0, 1) : 0), o: 1 - clamp(-d - 1.1, 0, 1),
      };
    }

    function detailPose(e, c) {
      const portrait = H > W * 1.1;
      const boxW = portrait ? W - pad * 2 : W * 0.66, boxH = portrait ? H * 0.62 : H * 0.7;
      const w = cardH * c.ratio, h = cardH;
      const s = Math.min(boxW / w, boxH / h);
      const ae = Math.abs(e);
      const gap = portrait ? W * 1.02 : W * 0.62;
      return {
        x: Math.sign(e) * Math.pow(ae, 0.85) * gap, y: portrait ? -H * 0.03 : -H * 0.02, z: -ae * 320,
        ry: clamp(e, -1.4, 1.4) * -34, rx: 0, s,
        fog: clamp(ae - 0.15, 0, 0.9) * 0.55, o: clamp(1.6 - ae, 0, 1),
      };
    }

    // works filtered out float up and fade from wherever they were
    const hiddenPose = (c) => {
      if (!c.from) c.from = { ...(c.s || { x: 0, y: 0, z: 0, ry: -30, rx: 4, s: 1 }) };
      return { ...c.from, y: c.from.y - H * 0.12, z: c.from.z - 200, fog: 1, o: 0 };
    };

    function frame(now) {
      raf = 0;
      const dt = Math.min(50, last ? now - last : 16.7) / 16.7; last = now;
      const honey = reduced.matches ? 1 : 1 - Math.pow(1 - 0.085, dt);
      const quick = reduced.matches ? 1 : 1 - Math.pow(1 - 0.14, dt);
      // scroll position -> stack position
      if (mode === "stack") {
        const top = root.getBoundingClientRect().top;
        pGoal = clamp(-top / (step || 1), 0, Math.max(0, visible.length - 1));
      }
      if (!interacted && mode === "stack" && pGoal > 0.2) { interacted = true; hint.classList.add("is-off"); }
      p = lerp(p, pGoal, quick);
      cur = lerp(cur, current, honey);
      let moving = Math.abs(p - pGoal) > 0.001 || Math.abs(cur - current) > 0.001;
      const rank = new Map(visible.map((c, i) => [c, i]));
      const info = root.classList.contains("is-info");
      for (const c of cards) {
        const r = rank.get(c);
        let goal;
        if (r !== undefined) c.from = null;
        if (r === undefined) goal = hiddenPose(c);
        else if (mode === "detail") {
          goal = detailPose(r - cur, c);
          if (info && r !== current) goal.o = 0;   // details open: only the work itself stays
        }
        else {
          goal = stackPose(r - p, c);
          c.hover = lerp(c.hover, hovered === c ? 1 : 0, quick);
          goal.y -= c.hover * cardH * 0.08; goal.z += c.hover * 40;
          if (hovered && hovered !== c) goal.fog = Math.min(1, goal.fog + 0.12);
        }
        goal.clear = mode === "detail" ? (r === current ? 1 : 0) : (r === undefined ? 0 : c.hover);
        if (!c.s) c.s = { ...goal };
        const s = c.s;
        let delta = 0;
        for (const k of ["x", "y", "z", "ry", "rx", "s", "fog", "o", "clear"]) {
          const t = k === "fog" || k === "o" || k === "clear" ? quick : honey;
          const nv = lerp(s[k], goal[k], t); delta += Math.abs(nv - goal[k]); s[k] = nv;
        }
        if (delta > 0.004) moving = true; else Object.assign(s, goal);
        const w = cardH * c.ratio, h = cardH;
        c.el.style.width = `${w}px`; c.el.style.height = `${h}px`;
        c.el.style.marginLeft = `${-w / 2}px`; c.el.style.marginTop = `${-h / 2}px`;
        c.el.style.transform = `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, ${s.z.toFixed(2)}px) rotateY(${s.ry.toFixed(3)}deg) rotateX(${s.rx.toFixed(3)}deg) scale(${s.s.toFixed(4)})`;
        c.el.style.opacity = s.o.toFixed(3);
        c.el.style.setProperty("--fog", s.fog.toFixed(3));
        c.el.style.setProperty("--clear", s.clear.toFixed(3));
        c.el.style.visibility = s.o < 0.01 ? "hidden" : "visible";
        c.el.style.pointerEvents = r === undefined || s.o < 0.3 ? "none" : "auto";
        // planes nearer the viewer draw on top
        c.el.style.zIndex = String(Math.round(5000 + s.z));
      }
      if (hovered && mode === "stack") {
        label.style.left = `${pointer.x}px`; label.style.top = `${pointer.y}px`;
      }
      if (moving) wake();
    }
    function wake() { if (!raf) raf = requestAnimationFrame(frame); }

    // ---- Overview interaction
    const onScroll = () => { if (mode === "stack") wake(); };
    window.addEventListener("scroll", onScroll, { passive: true });
    const setHover = (c) => {
      if (hovered === c) return;
      hovered = c;
      label.textContent = c ? c.it.title : "";
      label.classList.toggle("is-on", !!c && mode === "stack" && !!c.it.title);
      wake();
    };
    cards.forEach((c) => {
      c.el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") setHover(c); });
      c.el.addEventListener("pointerleave", () => { if (hovered === c) setHover(null); });
      c.el.addEventListener("click", () => onCard(c));
      c.el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onCard(c); } });
    });
    sticky.addEventListener("pointermove", (e) => {
      const r = sticky.getBoundingClientRect(); pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; if (hovered) wake();
    });

    function onCard(c) {
      const r = visible.indexOf(c);
      if (r < 0) return;
      if (mode === "stack") openDetail(r);
      else if (r !== current) go(r);
    }

    // ---- Filter
    function setFilter(m) {
      if (m === filter) return;
      const anchor = visible[Math.round(p)];
      filter = m;
      chips.forEach((b, i) => { const on = media[i] === m; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
      visible = cards.filter((c) => m === "All" || c.it.medium === m);
      // keep your place: jump to the same work if it's still there, else the start
      const keep = Math.max(0, visible.indexOf(anchor));
      layout();
      const y = window.scrollY + root.getBoundingClientRect().top + keep * step;
      if (opts.scrollTo) opts.scrollTo(y); else window.scrollTo(0, y);
      p = keep; pGoal = keep;
      wake();
    }

    // ---- Detail
    function setDetailUI(on) {
      root.classList.toggle("is-detail", on);
      leftOverview.classList.toggle("is-off", on); leftDetail.classList.toggle("is-off", !on);
      filterSet.classList.toggle("is-off", on); detailSet.classList.toggle("is-off", !on);
      hint.classList.toggle("is-off", on || interacted);
      label.classList.remove("is-on");
    }
    function updateDetailText() {
      const c = visible[current];
      titleTag.textContent = c.it.title;
      counter.textContent = `${pad2(current + 1)} / ${pad2(visible.length)}`;
      info.querySelector("h4").textContent = c.it.title;
      info.querySelector('[data-k="medium"]').textContent = c.it.medium || "—";
      info.querySelector('[data-k="n"]').textContent = `${pad2(items.indexOf(c.it) + 1)} of ${pad2(items.length)}`;
      cards.forEach((k) => { k.el.classList.toggle("is-current", k === c); k.el.classList.toggle("is-side", k !== c && visible.includes(k)); });
    }
    function openDetail(r) {
      // bring the stage fully into view first
      const top = root.getBoundingClientRect().top;
      if (Math.abs(top + p * step) > 2 && top > 0) { const y = window.scrollY + top; if (opts.scrollTo) opts.scrollTo(y, true); else window.scrollTo(0, y); }
      mode = "detail"; current = r; cur = r - (p - Math.round(p));
      setHover(null);
      if (opts.lock) opts.lock(true);
      setDetailUI(true); updateDetailText();
      wake();
    }
    function closeDetail() {
      if (mode !== "detail") return;
      root.classList.remove("is-info");
      mode = "stack";
      if (opts.lock) opts.lock(false);
      // land the stack on the work you were looking at
      const y = window.scrollY + root.getBoundingClientRect().top + current * step;
      if (opts.scrollTo) opts.scrollTo(y, true); else window.scrollTo(0, y);
      p = current; pGoal = current;
      setDetailUI(false);
      cards.forEach((k) => k.el.classList.remove("is-current", "is-side"));
      wake();
    }
    function go(r) {
      if (mode !== "detail") return;
      current = clamp(r, 0, visible.length - 1);
      root.classList.remove("is-info");
      updateDetailText(); wake();
    }
    backBtn.addEventListener("click", closeDetail);
    closeBtn.addEventListener("click", closeDetail);
    prevBtn.addEventListener("click", () => go(current - 1));
    nextBtn.addEventListener("click", () => go(current + 1));
    const toggleInfo = () => { root.classList.toggle("is-info"); wake(); };
    infoBtn.addEventListener("click", toggleInfo);
    const onKey = (e) => {
      if (mode !== "detail") return;
      if (e.key === "Escape") closeDetail();
      else if (e.key === "ArrowRight") go(current + 1);
      else if (e.key === "ArrowLeft") go(current - 1);
      else if (e.key === "i") toggleInfo();
    };
    window.addEventListener("keydown", onKey);
    // click on empty space closes; clicks on the side works move to them
    sticky.addEventListener("click", (e) => { if (mode === "detail" && e.target === scene) closeDetail(); });
    // wheel / trackpad in detail: one work per gesture
    let wheelAcc = 0, wheelLock = 0;
    const onWheel = (e) => {
      if (mode !== "detail") return;
      e.preventDefault();
      const now = performance.now();
      if (now < wheelLock) return;
      wheelAcc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(wheelAcc) > 40) { go(current + Math.sign(wheelAcc)); wheelAcc = 0; wheelLock = now + 450; }
    };
    sticky.addEventListener("wheel", onWheel, { passive: false });
    // swipe in detail
    let sx0 = null, sy0 = 0;
    sticky.addEventListener("pointerdown", (e) => { if (mode === "detail" && e.pointerType !== "mouse") { sx0 = e.clientX; sy0 = e.clientY; } });
    sticky.addEventListener("pointerup", (e) => {
      if (sx0 === null) return;
      const dx = e.clientX - sx0, dy = e.clientY - sy0; sx0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(current - Math.sign(dx));
      else if (dy > 80) closeDetail();
    });

    const ro = new ResizeObserver(layout);
    ro.observe(sticky);
    layout();

    return {
      destroy() {
        cancelAnimationFrame(raf); clearInterval(colorTimer); ro.disconnect();
        window.removeEventListener("scroll", onScroll); window.removeEventListener("keydown", onKey);
        if (mode === "detail" && opts.lock) opts.lock(false);
        root.remove();
      },
    };
  }

  root.createPlaygroundStack = createPlaygroundStack;

  // GitHub site: build the stack from the archive list on the Playground page.
  if (typeof document !== "undefined" && !root.__FRAMER_PLAYGROUND__) {
    const start = () => {
      const list = document.querySelector(".archive");
      if (!list) return;
      const items = [...list.querySelectorAll(".archive-item")].map((it) => {
        const img = it.querySelector("img");
        return { src: img.currentSrc || img.src, title: it.querySelector("p").textContent.trim(), medium: it.dataset.medium || "",
          w: +it.dataset.w || 0, h: +it.dataset.h || 0 };
      });
      const host = document.createElement("div");
      host.className = "pg-stack";
      list.after(host);
      list.hidden = true;
      const lenis = window.siteLenis;
      createPlaygroundStack(host, items, {
        scrollTo: (y, now) => (lenis ? lenis.scrollTo(y, { immediate: !!now, force: true }) : window.scrollTo(0, y)),
        lock: (on) => { if (lenis) (on ? lenis.stop() : lenis.start()); document.documentElement.style.overflow = on ? "hidden" : ""; },
      });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  }
})(typeof window !== "undefined" ? window : globalThis);

// Medium of each work, used for the filter chips.
const MEDIUM = {
    "abyss": "Photo", "a safe resting place": "Painting", "fleeting dream": "Painting", "look": "Drawing",
    "the grand scheme": "Painting", "vacuum": "Painting", "immortality": "Mixed media", "abandoned": "Painting",
    "everyday routine": "Painting", "cerberus": "Mixed media", "contemplation": "Painting",
    "unplanned obsolescence": "Mixed media",
}

/**
 * @framerSupportedLayoutWidth any-prefer-fixed
 * @framerSupportedLayoutHeight auto
 */
export default function PlaygroundStack() {
    const ref = useRef(null)
    const canvas = RenderTarget.current() === RenderTarget.canvas
    useEffect(() => {
        if (canvas) return
        let stack = null, tries = 0, timer = null, section = null
        const find = () => {
            const list = document.querySelector('[data-framer-name="Archive List"]')
            const rows = list ? [...list.querySelectorAll('[data-framer-name="archive-project"]')].filter((r) => r.offsetParent) : []
            const items = rows.map((r) => {
                const img = r.querySelector("img")
                const t = r.querySelector('[data-framer-name="Title"]') || r.querySelector("p, h1, h2, h3, h4")
                if (!img || !t) return null
                const title = t.textContent.trim()
                const raw = img.currentSrc || img.src
                const src = raw.split("?")[0] + "?scale-down-to=2048"
                const textEl = t.querySelector("p, h1, h2, h3, h4, h5, h6") || t
                return { src, title, medium: MEDIUM[title.toLowerCase()] || "", w: 0, h: 0, el: textEl }
            }).filter(Boolean)
            if (items.length < 2) { if (tries++ < 30) timer = setTimeout(find, 250); return }
            section = list.closest('[data-framer-name="archive-section"]') || list
            section.style.display = "none"
            const lenis = window.lenis && typeof window.lenis.scrollTo === "function" ? window.lenis : null
            stack = window.createPlaygroundStack(ref.current, items, {
                font: getComputedStyle(items[0].el).fontFamily,
                colorEl: items[0].el,
                scrollTo: (y, now) => (lenis ? lenis.scrollTo(y, { immediate: !!now, force: true }) : window.scrollTo(0, y)),
                lock: (on) => { if (lenis) (on ? lenis.stop() : lenis.start()); document.documentElement.style.overflow = on ? "hidden" : "" },
            })
        }
        find()
        return () => { clearTimeout(timer); if (stack) stack.destroy(); if (section) section.style.display = "" }
    }, [])
    return (
        <div ref={ref} style={{ width: "100%", position: "relative" }}>
            {canvas && (
                <div style={{ height: 240, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, opacity: 0.5, border: "1px dashed currentColor" }}>
                    Playground 3D stack (shows the Archive List on the live site)
                </div>
            )}
        </div>
    )
}
