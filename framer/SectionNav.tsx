// @ts-nocheck
// Section nav for case studies with numbered sections (Docket, CVS) — Framer version.
// Reads the case study's numbered H4 headings ("01  Research…", "Demo: …") and
// shows the shared section rail (same code as js/section-nav.js on GitHub).
// Place one instance on the project detail page; it renders nothing itself.
import { useEffect } from "react"
import { RenderTarget } from "framer"

// Section nav for case studies with numbered sections (Docket, CVS).
// A small list of section numbers and brief labels slides in on the left side
// once you reach the first section, and slides back out after the last one.
// It sits in its own column beside the case study (the case study gets a wider
// left margin on desktop), so it never covers content. A soft liquid pill marks
// the section you're reading: as you scroll it flows to the next section like a
// drop of honey (a leading drop pulls ahead, the rest follows and they merge
// back together, with the same easing as the home-page pill gradients); clicking a
// section glides there with the site's own smooth scroll (Lenis), using the
// same expo-out easing.
// Shared by the GitHub site (js/section-nav.js) and Framer (SectionNav.tsx).
(function (root) {
  root.__FRAMER_SECTION_NAV__ = true;
  const EASE = "cubic-bezier(0.16, 1, 0.3, 1)"; // expo-out, the feel of the site's scroll and cursor
  const MIN_WIDTH = 1200;                        // desktop only: the rail lives in the 64px page margin

  const CSS = `
.snav { position: fixed; left: 26px; top: 50%; z-index: 40; font-size: 15px; line-height: 1;
  transform: translate(calc(-100% - 26px), -50%); opacity: 0; pointer-events: none;
  transition: transform .9s ${EASE}, opacity .5s ${EASE}; }
.snav.is-in { transform: translate(0, -50%); opacity: 1; pointer-events: auto; }
.snav ol { list-style: none; margin: 0; padding: 0; position: relative; display: flex; flex-direction: column; gap: 2px; }
.snav li { margin: 0; padding: 0; }
.snav button { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; height: 32px;
  padding: 0 14px 0 12px; border-radius: 16px; color: var(--snav-muted); white-space: nowrap; position: relative; z-index: 1;
  transition: color .4s ${EASE}; }
.snav button:hover, .snav button.is-active { color: var(--snav-fg); }
.snav button:focus-visible { outline: 1px solid var(--snav-fg); outline-offset: 1px; }
.snav .snav-num { font-variant-numeric: tabular-nums; min-width: 1.3em; opacity: .7; }
.snav-goo { position: absolute; inset: -12px; filter: url(#snav-goo); opacity: 0; transition: opacity .4s ${EASE}; pointer-events: none; }
.snav-goo.is-on { opacity: .07; }   /* same tint as before; drops are solid so the goo threshold works */
.snav-drop { position: absolute; left: 12px; top: 12px; height: 32px; border-radius: 16px; background: var(--snav-fg);
  transform-origin: 0 50%; will-change: transform, width; }
@media (prefers-reduced-motion: reduce) { .snav, .snav *, .snav-goo { transition: none !important; } }
`;
  // Brief labels for the known case-study sections (fallback: the first words of the title).
  const LABELS = {
    "research and competitive analysis": "Research", "turning findings into priorities": "Priorities",
    "flows and prototypes": "Flows", "design to a shipped build": "Build", "the design system": "System",
    "usability testing and iteration": "Testing", "measuring whether it works": "Metrics",
    "finding and fixing ux issues": "Fixes", "the full walkthrough": "Demo", "the problem": "Problem",
    "store visit": "Store visit", "choosing a concept": "Concept", "flows and screens": "Flows",
    "changes after testing": "Iterations", "accessibility and the design system": "Accessibility",
    "edge cases": "Edge cases", "the in-store kiosk": "Kiosk", "testing and business value": "Testing",
  };
  const labelFor = (title, num) => {
    if (num === "D") return "Demo";
    const k = title.toLowerCase().replace(/[’']/g, "'").trim();
    if (LABELS[k]) return LABELS[k];
    const words = title.replace(/^(the|a|an)\s+/i, "").split(/\s+/);
    const w = words[0].length > 3 ? words[0] : words.slice(0, 2).join(" ");
    return w.charAt(0).toUpperCase() + w.slice(1);
  };

  // Find the colors of the page right behind the case study (follows the theme).
  function colorsFor(el) {
    const fg = getComputedStyle(el).color;
    let bg = "rgb(250, 250, 250)";
    for (let n = el; n; n = n.parentElement) {
      const c = getComputedStyle(n).backgroundColor;
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (m) { const p = m[1].split(",").map(Number); if (p.length < 4 || p[3] > 0.5) { bg = c; break; } }
    }
    const mix = (pct) => `color-mix(in srgb, ${fg} ${pct}%, transparent)`;
    return { fg, bg, muted: mix(42), pill: mix(7), line: mix(10) };
  }

  function scrollToEl(el) {
    const y = el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.18;
    const lenis = root.siteLenis || (root.lenis && typeof root.lenis.scrollTo === "function" ? root.lenis : null);
    if (lenis) lenis.scrollTo(y, { duration: 1.4 });
    else window.scrollTo({ top: y, behavior: "smooth" });
  }

  // items: [{ num: "01", title: "Research…", el: <heading element> }], end: element whose bottom ends the case study
  function createSectionNav(items, opts = {}) {
    if (!items || items.length < 3) return { destroy() {} };
    if (!document.getElementById("snav-style")) {
      const tag = document.createElement("style");
      tag.id = "snav-style"; tag.textContent = CSS; document.head.appendChild(tag);
    }
    const nav = document.createElement("nav");
    nav.className = "snav";
    nav.setAttribute("aria-label", "Case study sections");
    const font = getComputedStyle(items[0].el);
    nav.style.fontFamily = font.fontFamily;
    const ol = document.createElement("ol");
    // Liquid pill: two drops eased at different speeds under a "goo" filter
    // (blur + alpha threshold), so they stretch, pinch apart on long moves
    // and merge back like a drop of honey.
    if (!document.getElementById("snav-goo")) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("aria-hidden", "true");
      svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
      svg.innerHTML = `<filter id="snav-goo" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="b"/>
        <feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" result="g"/>
        <feComposite in="SourceGraphic" in2="g" operator="atop"/></filter>`;
      document.body.appendChild(svg);
    }
    const goo = document.createElement("div");
    goo.className = "snav-goo";
    const lead = document.createElement("div"), tail = document.createElement("div");
    lead.className = tail.className = "snav-drop";
    goo.append(tail, lead);
    ol.appendChild(goo);
    const buttons = items.map((it) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = `<span class="snav-num"></span><span class="snav-label"></span>`;
      b.firstChild.textContent = it.num === "D" ? "" : it.num;   // Demo has no number
      b.lastChild.textContent = labelFor(it.title, it.num);
      b.title = it.title;
      b.setAttribute("aria-label", `${it.num} ${it.title}`);
      b.addEventListener("click", () => scrollToEl(it.el));
      li.appendChild(b); ol.appendChild(li);
      return b;
    });
    nav.appendChild(ol);
    document.body.appendChild(nav);

    const applyColors = () => {
      const c = colorsFor(items[0].el);
      nav.style.setProperty("--snav-fg", c.fg);
      nav.style.setProperty("--snav-muted", c.muted);
      nav.style.setProperty("--snav-pill", c.pill);
      nav.style.setProperty("--snav-line", c.line);
      nav.style.setProperty("--snav-bg", c.bg);
    };
    applyColors();
    const colorTimer = setInterval(applyColors, 1000);

    // Honey easing, the same per-frame rates as the home-page pill fluid
    // (cursor 0.08): the leading drop at 0.08, the trailing drop at 0.045.
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const L = { y: 0, w: 0 }, T = { y: 0, w: 0 }, goal = { y: 0, w: 0 };
    let raf = 0, last = 0, placed = false;
    const draw = () => {
      for (const [d, s] of [[lead, L], [tail, T]]) {
        const gap = Math.abs(L.y - T.y);
        // the drops thin a little while they're apart, like a stretched drop
        const sc = Math.max(0.72, 1 - gap / 260);
        d.style.width = `${s.w}px`;
        d.style.transform = `translateY(${s.y}px) scaleY(${sc})`;
      }
    };
    const tick = (now) => {
      const dt = Math.min(48, last ? now - last : 16.7) / 16.7;
      last = now;
      const ease = (s, r) => { const k = 1 - Math.pow(1 - r, dt); s.y += (goal.y - s.y) * k; s.w += (goal.w - s.w) * k; };
      ease(L, 0.08); ease(T, 0.045);
      draw();
      if (Math.abs(goal.y - T.y) + Math.abs(goal.w - T.w) + Math.abs(goal.y - L.y) > 0.2) raf = requestAnimationFrame(tick);
      else { L.y = T.y = goal.y; L.w = T.w = goal.w; draw(); raf = 0; }
    };
    const moveTo = (y, w) => {
      goal.y = y; goal.w = w;
      if (!placed || reduced.matches) { placed = true; L.y = T.y = y; L.w = T.w = w; draw(); return; }
      if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
    };

    let active = -2, shown = null, queued = false;
    const update = () => {
      queued = false;
      const vh = window.innerHeight;
      const first = items[0].el.getBoundingClientRect().top;
      const endEl = opts.end ? opts.end() : null;
      const end = endEl ? endEl.getBoundingClientRect().bottom : items[items.length - 1].el.getBoundingClientRect().top + vh;
      const show = window.innerWidth >= MIN_WIDTH && first < vh * 0.4 && end > vh * 0.4;
      if (show !== shown) { shown = show; nav.classList.toggle("is-in", show); }
      let idx = -1;
      items.forEach((it, i) => { if (it.el.getBoundingClientRect().top < vh * 0.35) idx = i; });
      if (idx !== active) {
        active = idx;
        buttons.forEach((b, i) => { b.classList.toggle("is-active", i === idx); if (i === idx) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
        goo.classList.toggle("is-on", idx >= 0);
        if (idx >= 0) moveTo(buttons[idx].parentElement.offsetTop, buttons[idx].offsetWidth);
      }
    };
    const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
    return {
      destroy() {
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onScroll);
        clearInterval(colorTimer);
        cancelAnimationFrame(raf);
        nav.remove();
      },
    };
  }

  root.createSectionNav = createSectionNav;

  // GitHub site: start on any case study with numbered sections.
  if (typeof document !== "undefined" && !root.__FRAMER_SECTION_NAV__) {
    const start = () => {
      const secs = [...document.querySelectorAll(".cs-section")].filter((s) => s.querySelector(".cs-num") && s.querySelector("h2"));
      if (secs.length < 3) return;
      const cs = document.querySelector(".case-study");
      if (cs) cs.classList.add("has-snav");
      document.querySelectorAll(".cs-index").forEach((el) => el.remove());
      createSectionNav(secs.map((s) => {
        const raw = s.querySelector(".cs-num").textContent.trim();
        return { num: /^\d+$/.test(raw) ? raw : raw.charAt(0), title: s.querySelector("h2").textContent.trim(), el: s.querySelector(".cs-heading") || s };
      }), { end: () => secs[secs.length - 1] });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  }
})(typeof window !== "undefined" ? window : globalThis);

export default function SectionNav() {
    useEffect(() => {
        if (RenderTarget.current() === RenderTarget.canvas) return
        let nav = null
        let tries = 0
        let timer = null
        let room = null
        let style = null
        const find = () => {
            const items = []
            document.querySelectorAll("h4").forEach((h) => {
                if (!h.offsetParent) return
                const t = h.textContent.replace(/\s+/g, " ").trim()
                let m = t.match(/^(\d{1,2})\s+(.+)$/)
                if (m) return items.push({ num: m[1].padStart(2, "0"), title: m[2], el: h })
                m = t.match(/^Demo[:\s]+(.+)$/i)
                if (m) items.push({ num: "D", title: m[1].charAt(0).toUpperCase() + m[1].slice(1), el: h })
            })
            if (items.length >= 3) {
                // Give the case study a left column for the nav on desktop, so it never covers text.
                room = items[0].el.closest('[data-framer-name="case-study-section"]')
                if (room) {
                    style = document.createElement("style")
                    style.textContent = "@media (min-width: 1200px) { .snav-room { padding-left: 192px !important; } }"
                    document.head.appendChild(style)
                    room.classList.add("snav-room")
                }
                nav = window.createSectionNav(items, { end: () => items[items.length - 1].el.parentElement })
            } else if (tries++ < 24) {
                timer = setTimeout(find, 250)
            }
        }
        find()
        return () => {
            clearTimeout(timer)
            if (nav) nav.destroy()
            if (room) room.classList.remove("snav-room")
            if (style) style.remove()
        }
    }, [])
    return <div style={{ width: 1, height: 1, pointerEvents: "none" }} />
}
