// @ts-nocheck
// Section nav for case studies with numbered sections (Docket, CVS) — Framer version.
// Reads the case study's numbered H4 headings ("01  Research…", "Demo: …") and
// shows the shared section rail (same code as js/section-nav.js on GitHub).
// Place one instance on the project detail page; it renders nothing itself.
import { useEffect } from "react"
import { RenderTarget } from "framer"

// Section nav for case studies with numbered sections (Docket, CVS).
// A quiet vertical index slides in on the left once you reach the first
// section and slides back out after the last one: each section's number and a
// brief label. The section you're reading darkens and its number and label
// grow a little (expo-out, the site's easing). It sits in its own column
// beside the case study (the case study gets a wider left margin on desktop),
// so it never covers content. Clicking a section glides there with the site's
// own smooth scroll (Lenis).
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
  padding: 0 10px 0 0; color: var(--snav-muted); white-space: nowrap; transition: color .5s ${EASE}; }
.snav button:hover, .snav button.is-active { color: var(--snav-fg); }
.snav button:focus-visible { outline: 1px solid var(--snav-fg); outline-offset: 2px; border-radius: 4px; }
.snav .snav-num { display: inline-block; min-width: 1.3em; font-variant-numeric: tabular-nums; opacity: .7; transform-origin: 0 55%;
  transition: transform .9s ${EASE}, opacity .5s ${EASE}; }
.snav button.is-active .snav-num, .snav button:hover .snav-num { transform: scale(1.2); opacity: 1; }
.snav .snav-label { display: inline-block; transform-origin: 0 55%; transition: transform .9s ${EASE}; }
.snav button.is-active .snav-label, .snav button:hover .snav-label { transform: scale(1.2); }
@media (prefers-reduced-motion: reduce) { .snav, .snav * { transition: none !important; } }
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
    "the brief": "Brief", "what's out there": "Research", "first wireframes": "Wireframes",
    "what critique changed": "Critique", "discover and the specimen": "Specimen", "trying it on": "Try it on",
    "ask gogo": "Ask GoGo", "the style guide": "Style guide",
    "who it's for": "Audience", "one thing on home": "Critique", "making the type feel alive": "Specimen",
    "color, again": "Color", "prototyping": "Prototype",
    "early concepts": "Concepts", "meet gopher": "Specimen", "try it on": "Try it on", "color with a job": "Color", "why it matters": "Significance", "design breakdown": "Breakdown", "design system": "System",
    "target user": "User", "competitive audit": "Audit", "design principles": "Principles", "information architecture": "IA",
    "interaction design": "Interaction", "key flows": "Flows", "outcome and next steps": "Outcome", "problem": "Problem", "iteration": "Iteration", "principles and structure": "Structure",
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
    return { fg, bg, muted: mix(42), pill: mix(7), line: mix(14), dot: mix(28) };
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
      nav.style.setProperty("--snav-dot", c.dot);
      nav.style.setProperty("--snav-bg", c.bg);
    };
    applyColors();
    const colorTimer = setInterval(applyColors, 1000);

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
                // Phones: the empty paragraphs between case-study blocks each add a full
                // paragraph gap; hide them so section spacing matches Home.
                // Only spacers before a heading, or between a heading and its text, go;
                // one spacer always stays before an image so text never touches it.
                const text = items[0].el.parentElement
                if (text) {
                    const kids = [...text.children]
                    const isMedia = (el) => /^(IMG|VIDEO|IFRAME|FIGURE|DIV|PICTURE)$/.test(el.tagName) || !!el.querySelector("img, video, iframe, svg")
                    const isEmpty = (el) => el.tagName === "P" && !el.textContent.trim() && !isMedia(el)
                    kids.forEach((el, i) => {
                        if (!isEmpty(el)) return
                        let j = i + 1; while (j < kids.length && isEmpty(kids[j])) j++
                        let k = i - 1; while (k >= 0 && isEmpty(kids[k])) k--
                        const next = kids[j], prev = kids[k]
                        const firstOfRun = !(i > 0 && isEmpty(kids[i - 1]))
                        if (!next || next.tagName === "H4") el.classList.add("snav-gap")   // before a heading, or trailing at the end
                        else if (prev && prev.tagName === "H4" && next && !isMedia(next)) el.classList.add("snav-gap")
                        else if (!firstOfRun) el.classList.add("snav-gap")   // keep one spacer, drop the extras
                    })
                }
                // Give the case study a left column for the nav on desktop, so it never covers text.
                room = items[0].el.closest('[data-framer-name="case-study-section"]')
                if (room) {
                    style = document.createElement("style")
                    style.textContent = "@media (min-width: 1200px) { .snav-room { padding-left: 192px !important; } }"
                        + " @media (max-width: 634.98px) { .snav-gap { display: none !important; } }"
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
