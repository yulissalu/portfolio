// @ts-nocheck
import React from "react"
import { addPropertyControls, ControlType } from "framer"

// Liquid glass: a clear, thick lens over the text behind it (same shader as js/liquid-glass.js
// on the GitHub site). Place it as an absolutely positioned layer filling a card, behind the
// card's own text. It finds the element whose text matches `target`, redraws that text with
// the same font metrics, and renders refraction, a slow fluid warp, a smooth edge bend,
// chromatic fringes, frost under the copy and specular light.

  const VS = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }`;
const FS = `
precision highp float;
uniform vec2 uSize;      // card size, css px
uniform float uDpr;
uniform float uRad;      // corner radius, css px
uniform vec4 uTexRect;   // text layer rect relative to the card (x, y, w, h), css px
uniform sampler2D uTex;  // sharp text layer (alpha)
uniform sampler2D uBlur; // blurred text layer (alpha)
uniform vec3 uBg;        // page background
uniform vec3 uInk;       // text colour
uniform float uDark;
uniform float uEdge;     // width of the curved rim, css px
uniform float uBend;     // how far the rim bends the background, css px
uniform float uTime;

float sdRound(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }

float inkAt(vec2 p, float frost){
vec2 uv = (p - uTexRect.xy) / uTexRect.zw;
if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
return mix(texture2D(uTex, uv).a, texture2D(uBlur, uv).a, frost);
}

void main(){
vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;   // css px, top-left origin
vec2 c = uSize * 0.5;
float d = sdRound(p - c, c, uRad);                       // < 0 inside

// Smooth normals: the gradient of a rounder, inset copy of the shape, so the bend
// flows around the corners instead of creasing.
float rr = uRad + uEdge * 0.6;
vec2 cb = c - uEdge * 0.6;
float e = 2.0;
vec2 g = vec2(sdRound(p - c + vec2(e, 0.0), cb, rr) - sdRound(p - c - vec2(e, 0.0), cb, rr),
              sdRound(p - c + vec2(0.0, e), cb, rr) - sdRound(p - c - vec2(0.0, e), cb, rr));
vec2 n = g / max(length(g), 1e-4);                        // outward

// Rim profile: 0 in the flat middle, rising smoothly to 1 at the edge.
float rim = clamp(1.0 + d / uEdge, 0.0, 1.0);
float lens = rim * rim * (3.0 - 2.0 * rim);
float bevel = 1.0 - sqrt(max(0.0, 1.0 - lens * lens));    // circular bevel: gentle, then steeper

// Refraction: slight magnification through the whole body, stronger bend in the rim.
vec2 q = c + (p - c) * 0.965;
float sz = clamp(uBend / 16.0, 0.4, 1.0);                 // small cards get gentler optics
vec2 disp = n * bevel * uBend;
// Displacement: a slow, fluid warp.
float t = uTime * 0.35;
disp += vec2(sin(p.y * 0.021 + t * 1.3) + 0.6 * sin(p.x * 0.013 - t),
             cos(p.x * 0.017 + t) + 0.6 * cos(p.y * 0.026 + t * 0.8)) * (1.2 + 2.2 * lens) * sz;

// Frost: soft under the copy, clear at the rim.
float frost = mix(0.85, 0.12, lens);

// Chromatic aberration grows toward the rim.
vec2 ca = n * (0.3 + 2.4 * bevel) * sz;
float ar = inkAt(q + disp + ca, frost);
float ag = inkAt(q + disp, frost);
float ab = inkAt(q + disp - ca, frost);
vec3 col = vec3(mix(uBg.r, uInk.r, ar), mix(uBg.g, uInk.g, ag), mix(uBg.b, uInk.b, ab));

// Body tint: barely there at the rim, a little milkier under the copy.
vec3 milk = uDark > 0.5 ? mix(uBg, vec3(1.0), 0.07) : vec3(1.0);
col = mix(col, milk, (uDark > 0.5 ? 0.02 : 0.02) + (1.0 - lens) * (uDark > 0.5 ? 0.12 : 0.14));

// Specular light.
vec2 L = normalize(vec2(-0.55, -0.85));
float facing = max(dot(n, L), 0.0), back = max(dot(n, -L), 0.0);
float edgeLine = smoothstep(-2.5, -0.6, d) * (1.0 - smoothstep(-0.6, 0.6, d));
float edgeGlow = smoothstep(-uEdge * 0.7, -0.5, d) * (1.0 - smoothstep(-0.5, 0.6, d));
// Highlights blend toward white (no additive blow-out), kept narrow and sparing.
float k = uDark > 0.5 ? 0.7 : 1.0;
col = mix(col, vec3(1.0), clamp(edgeLine * (0.15 + 0.55 * facing) * k, 0.0, 1.0));
col = mix(col, vec3(1.0), clamp(edgeGlow * pow(facing, 4.0) * 0.12 * k, 0.0, 1.0));
col = mix(col, vec3(1.0), clamp(edgeGlow * pow(back, 4.0) * 0.05 * k, 0.0, 1.0));
float ang = atan(n.y, n.x);
vec3 iri = 0.5 + 0.5 * cos(ang * 2.0 + uTime * 0.2 + vec3(0.0, 2.1, 4.2));
col += (iri - 0.5) * edgeGlow * 0.07;

float alpha = 1.0 - smoothstep(-0.6, 0.6, d);
gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}`;

function parseRGB(s) {
  const m = (s || "").match(/[\d.]+/g) || [0, 0, 0];
  return [m[0] / 255, m[1] / 255, m[2] / 255];
}
function pageBg(el) {
  for (let n = el; n; n = n.parentElement) {
    const c = getComputedStyle(n).backgroundColor;
    const m = c.match(/[\d.]+/g);
    if (m && (m.length < 4 || +m[3] > 0.5)) return c;
  }
  return getComputedStyle(document.body).backgroundColor || "rgb(250,250,250)";
}

// Draw the text element into a canvas, matching CSS text layout (line box, half-leading, letter-spacing, alignment).
// Where the glyphs actually render on screen, after any CSS/SVG scaling or fit-to-width.
function textRect(textEl) {
  const r = document.createRange();
  r.selectNodeContents(textEl);
  return r.getBoundingClientRect();
}
// Redraw the text into a texture that matches its on-screen box exactly. The font is drawn
// at its computed size, then scaled so its measured width equals the rendered width, which
// keeps the texture right even when a breakpoint scales or squeezes the heading.
function rasterizeText(textEl, rect, dpr) {
  const cs = getComputedStyle(textEl);
  const fontSize = parseFloat(cs.fontSize) || 16;
  const W = Math.max(1, Math.round(rect.width * dpr)), H = Math.max(1, Math.round(rect.height * dpr));
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fontSize}px ${cs.fontFamily}`;
  const ls = cs.letterSpacing === "normal" ? 0 : parseFloat(cs.letterSpacing) || 0;
  if ("letterSpacing" in ctx) ctx.letterSpacing = ls + "px";
  ctx.textBaseline = "alphabetic";
  const text = textEl.textContent.trim();
  const m = ctx.measureText(text);
  const k = m.width > 0 ? rect.width / m.width : 1;
  const asc = m.fontBoundingBoxAscent ?? fontSize * 0.8, desc = m.fontBoundingBoxDescent ?? fontSize * 0.2;
  ctx.scale(dpr * k, dpr * k);
  const y0 = (rect.height / k - (asc + desc)) / 2;
  ctx.fillStyle = "#fff";
  ctx.fillText(text, 0, y0 + asc);
  return cv;
}
// Smooth blur at low cost: draw down to a small canvas (blurred there) and back up.
function blurCanvas(src, radiusPx) {
  const f = Math.max(2, Math.round(radiusPx / 3));
  const w = Math.max(1, Math.round(src.width / f)), h = Math.max(1, Math.round(src.height / f));
  const a = document.createElement("canvas"); a.width = w; a.height = h;
  const ac = a.getContext("2d"); ac.imageSmoothingQuality = "high";
  if ("filter" in ac) ac.filter = `blur(${Math.max(1, radiusPx / f)}px)`;
  ac.drawImage(src, 0, 0, w, h);
  const b = document.createElement("canvas"); b.width = src.width; b.height = src.height;
  const bc = b.getContext("2d"); bc.imageSmoothingQuality = "high";
  bc.drawImage(a, 0, 0, src.width, src.height);
  return b;
}

function create(canvas) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  ["uSize", "uDpr", "uRad", "uTexRect", "uTex", "uBlur", "uBg", "uInk", "uDark", "uEdge", "uBend", "uTime"].forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));
  const mk = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  const sharp = mk(), blur = mk();
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  return {
    upload(cv, dpr) {
      gl.bindTexture(gl.TEXTURE_2D, sharp); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.bindTexture(gl.TEXTURE_2D, blur); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, blurCanvas(cv, 14 * dpr));
    },
    render(o) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(U.uSize, o.w, o.h);
      gl.uniform1f(U.uDpr, o.dpr);
      gl.uniform1f(U.uRad, Math.min(o.rad, o.h / 2));
      gl.uniform4f(U.uTexRect, o.tx, o.ty, o.tw, o.th);
      gl.uniform3f(U.uBg, o.bg[0], o.bg[1], o.bg[2]);
      gl.uniform3f(U.uInk, o.ink[0], o.ink[1], o.ink[2]);
      gl.uniform1f(U.uDark, o.dark);
      gl.uniform1f(U.uEdge, Math.min(40, o.h * 0.3, o.w * 0.06));
      gl.uniform1f(U.uBend, Math.min(o.bend, o.h * 0.12, o.w * 0.025));
      gl.uniform1f(U.uTime, o.time);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sharp); gl.uniform1i(U.uTex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, blur); gl.uniform1i(U.uBlur, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}


function findText(target) {
    const all = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6,p,span,div"))
    let best = null
    for (const el of all) {
        if ((el.textContent || "").trim() !== target) continue
        if (el.closest("[data-liquid-glass]")) continue
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height) continue          // skip copies hidden at other breakpoints
        if (!best || best.contains(el)) best = el
    }
    return best
}

/**
 * @framerSupportedLayoutWidth any-prefer-fixed
 * @framerSupportedLayoutHeight any-prefer-fixed
 */
export default function LiquidGlass(props) {
    const ref = React.useRef(null)
    React.useEffect(() => {
        const host = ref.current
        if (!host) return
        const canvas = document.createElement("canvas")
        Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none" })
        host.appendChild(canvas)
        let glass = null
        try { glass = create(canvas) } catch (e) { console.warn("Liquid glass disabled:", e) }
        if (!glass) return
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
        let texKey = "", textEl = null, raf = 0, visible = true
        const draw = (now) => {
            if (!textEl || !document.contains(textEl) || !textEl.getBoundingClientRect().width) { textEl = findText(props.target); texKey = "" }
            const cr = host.getBoundingClientRect()
            if (!cr.width || !textEl) return
            const dpr = Math.min(window.devicePixelRatio || 1, matchMedia("(pointer: coarse)").matches ? 1.5 : 2)
            const W = Math.round(cr.width * dpr), H = Math.round(cr.height * dpr)
            if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
            const br = textRect(textEl)
            if (!br.width) return
            const cs = getComputedStyle(textEl)
            const key = [Math.round(br.width), Math.round(br.height), dpr, cs.font, cs.color].join("|")
            if (key !== texKey) { texKey = key; glass.upload(rasterizeText(textEl, br, dpr), dpr) }
            const bg = parseRGB(pageBg(host.parentElement))
            glass.render({
                w: cr.width, h: cr.height, dpr, rad: props.radius,
                tx: br.left - cr.left, ty: br.top - cr.top, tw: br.width, th: br.height,
                bg, ink: parseRGB(cs.color), dark: (bg[0] + bg[1] + bg[2]) / 3 < 0.5 ? 1 : 0,
                bend: props.bend, time: reduced.matches ? 0 : now / 1000,
            })
        }
        const loop = (now) => { raf = requestAnimationFrame(loop); if (visible) draw(now) }
        raf = requestAnimationFrame(loop)
        const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
        io.observe(host)
        if (document.fonts) document.fonts.ready.then(() => (texKey = ""))
        return () => { cancelAnimationFrame(raf); io.disconnect(); canvas.remove() }
    }, [props.target, props.radius, props.bend])

    // Scroll parallax for the card this sits in. Runs on the compositor (CSS scroll-driven
    // animation) where supported, so it stays smooth on phones; a light rAF fallback otherwise.
    React.useEffect(() => {
        const host = ref.current
        if (!host || !props.parallax || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
        let card = host.parentElement
        while (card && card !== document.body) {
            const cs = getComputedStyle(card)
            if (parseFloat(cs.borderTopLeftRadius) > 0 && cs.overflow !== "visible") break
            card = card.parentElement
        }
        if (!card || card === document.body) return
        const RANGE = 1000
        const end = -props.parallax * RANGE
        if (!document.getElementById("lg-par-kf")) {
            const st = document.createElement("style")
            st.id = "lg-par-kf"
            st.textContent = "@keyframes lgPar { from { translate: 0 0 } to { translate: 0 var(--lg-par-end) } }"
            document.head.appendChild(st)
        }
        card.style.setProperty("--lg-par-end", end + "px")
        card.style.willChange = "translate"
        if (window.CSS && CSS.supports("animation-timeline: scroll()")) {
            card.style.animation = "lgPar linear both"
            card.style.setProperty("animation-timeline", "scroll(root)")
            card.style.setProperty("animation-range", `0px ${RANGE}px`)
            return () => { card.style.animation = ""; card.style.removeProperty("animation-timeline"); card.style.removeProperty("animation-range") }
        }
        let pending = false
        const update = () => { pending = false; card.style.translate = `0 ${(Math.min(scrollY, RANGE) * -props.parallax).toFixed(1)}px` }
        const req = () => { if (!pending) { pending = true; requestAnimationFrame(update) } }
        addEventListener("scroll", req, { passive: true })
        update()
        return () => { removeEventListener("scroll", req); card.style.translate = "" }
    }, [props.parallax])
    return <div ref={ref} data-liquid-glass="" style={{ position: "relative", width: "100%", height: "100%", borderRadius: props.radius, overflow: "hidden" }} />
}

LiquidGlass.defaultProps = { target: "YULISSA LU", radius: 32, bend: 16, parallax: 0.15 }

addPropertyControls(LiquidGlass, {
    target: { type: ControlType.String, title: "Text behind", defaultValue: "YULISSA LU" },
    radius: { type: ControlType.Number, title: "Radius", defaultValue: 32, min: 0, max: 80 },
    bend: { type: ControlType.Number, title: "Bend", defaultValue: 16, min: 0, max: 40 },
    parallax: { type: ControlType.Number, title: "Parallax", defaultValue: 0.15, min: 0, max: 0.5, step: 0.01 },
})
