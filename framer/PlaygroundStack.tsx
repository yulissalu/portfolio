// @ts-nocheck
// Playground 3D stack — Framer version.
// Reads the archived works from the page's Archive List (image + title), hides
// that list on the live site and shows the shared 3D stack instead (same code
// as js/playground-stack.js on GitHub). On the canvas it shows a placeholder,
// so the list stays editable.
import { useEffect, useRef } from "react"
import { RenderTarget } from "framer"

// Playground: a 3D stack of the archived works, each one a sheet of frosted glass.
//
// Overview: the works stand in a receding diagonal line of thin glass panes.
// Scrolling the page walks through the stack (the stage is sticky, so the
// site's own smooth scroll drives it); every sheet eases toward its place with
// the same honey easing as the home-page pills. Each work is printed into its
// sheet once, in WebGL: frosted diffusion with fine grain, a slow refractive
// warp, stronger bending and chromatic fringing toward the edges, and halation (bright areas bloom warmly into the glass and spill past
// its edges). A light sheen slides across each sheet as it turns.
// Navigation matches the case studies' section nav: the works listed down the
// bottom right (number + title, the current one larger and darker). The site's cursor ring follows the pointer and opens into a
// pill with the work's title on hover.
// Detail: clicking a sheet flies it flat into the middle and clears the glass,
// sized to its own aspect ratio and the window. Arrows, swipes, the wheel or the
// edges of the screen move to the next work. "Info" blurs the work and shows its
// details; Esc or the close button returns to the stack.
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
.pgs-card { position: absolute; left: 50%; top: 50%; margin: 0; cursor: pointer; transform-style: preserve-3d;
  will-change: transform; -webkit-tap-highlight-color: transparent; --half: 4px; }
/* Each work is a thin pane of glass: the front face carries the work, four
   thin side faces give it its thickness. */
.pgs-face { position: absolute; inset: 0; transform: translateZ(var(--half)); backface-visibility: hidden; pointer-events: none; }
.pgs-back { -webkit-backdrop-filter: blur(12px) saturate(1.3); backdrop-filter: blur(12px) saturate(1.3); }
.pgs-card img { display: block; width: 100%; height: 100%; object-fit: cover; user-select: none; -webkit-user-drag: none;
  opacity: calc(0.8 + 0.2 * var(--clear, 0)); transition: filter .9s ${EASE}; }
/* the glass print of the work (WebGL), a little larger than the pane so the halation can spill past its edges */
.pgs-print { position: absolute; pointer-events: none; opacity: calc(1 - var(--clear, 0)); transform: translateZ(var(--half)); }
.pgs-card.has-print img { opacity: var(--clear, 0); }
/* sheen: a soft band of light that slides across the pane as it turns */
/* Fresnel reflection and specular highlight: stronger the more the slab is
   turned away from you (--fres), the highlight moving with its angle.
   No blend mode: it would flatten the pane's 3D. */
.pgs-sheen { opacity: calc(var(--fres, .15) * (1 - var(--clear, 0)));
  background:
    radial-gradient(55% 40% at var(--spec-x, 70%) var(--spec-y, 25%), rgba(255,255,255,.55), rgba(255,255,255,0) 70%),
    linear-gradient(105deg, rgba(255,255,255,0) 30%, rgba(255,255,255,.7) 46%, rgba(255,255,255,.18) 52%, rgba(255,255,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,.2), rgba(255,255,255,0) 35%);
  background-size: 100% 100%, 260% 100%, 100% 100%; background-position: 0 0, var(--sheen, 50%) 0, 0 0; }
.pgs-frost { opacity: calc(1 - var(--clear, 0));
  background: linear-gradient(115deg, transparent 35%, color-mix(in srgb, var(--pgs-bg) 38%, transparent) 100%),
    linear-gradient(180deg, color-mix(in srgb, #fff 14%, transparent), transparent 40%); }
.pgs-card.has-print .pgs-frost { display: none; }
.pgs-fog { background: var(--pgs-bg); opacity: var(--fog, 0); transform: translateZ(calc(var(--half) + .5px)); }
/* the pane's thickness: glass edges, the pale green-grey of real float glass */
.pgs-edge { position: absolute; pointer-events: none; backface-visibility: visible; opacity: calc(.95 * (1 - var(--fog, 0))); overflow: hidden;
  background: linear-gradient(var(--d, 90deg), color-mix(in srgb, #6f8682 85%, var(--pgs-bg)), color-mix(in srgb, #b4c6c1 85%, var(--pgs-bg)) 35%,
    color-mix(in srgb, #f1f6f4 90%, var(--pgs-bg)) 58%, color-mix(in srgb, #879c97 85%, var(--pgs-bg))); }
.pgs-edge canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.pgs-edge.has-tex { background: none; }
.pgs-edge.t { left: 0; top: 0; width: 100%; height: calc(var(--half) * 2); transform-origin: 50% 0; transform: translateZ(calc(var(--half) * -1)) rotateX(90deg); --d: 180deg; }
.pgs-edge.b { left: 0; bottom: 0; width: 100%; height: calc(var(--half) * 2); transform-origin: 50% 100%; transform: translateZ(calc(var(--half) * -1)) rotateX(-90deg); --d: 0deg; }
.pgs-edge.l { left: 0; top: 0; width: calc(var(--half) * 2); height: 100%; transform-origin: 0 50%; transform: translateZ(calc(var(--half) * -1)) rotateY(-90deg); --d: 90deg; }
.pgs-edge.r { right: 0; top: 0; width: calc(var(--half) * 2); height: 100%; transform-origin: 100% 50%; transform: translateZ(calc(var(--half) * -1)) rotateY(90deg); --d: 270deg; }
.pgs.is-detail .pgs-card { cursor: default; }
.pgs.is-detail .pgs-card.is-side { cursor: pointer; }
.pgs.is-info .pgs-card.is-current img { filter: blur(26px) saturate(.6); }

.pgs-ui { position: absolute; inset: 0; pointer-events: none; font-family: var(--pgs-font); color: var(--pgs-fg); }
.pgs-bar { position: absolute; bottom: var(--pgs-pad); display: flex; gap: 8px; align-items: flex-end; }
.pgs-bar.left { left: var(--pgs-pad); }
.pgs-bar.right { right: var(--pgs-pad); }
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

/* Navigation, the same as the case studies' section nav: number + label,
   muted; the current one (and the one under the pointer) larger and darker. */
.pgs-rail { position: absolute; right: 26px; bottom: var(--pgs-pad); font-size: 15px; line-height: 1; pointer-events: auto;
  transition: opacity .6s ${EASE}, transform .9s ${EASE}; }
.pgs.is-detail .pgs-rail { transform: translateY(-58px); }   /* make room for the controls below */
.pgs-rail ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.pgs-rail li { margin: 0; padding: 0; max-height: 34px; transition: max-height .8s ${EASE}, opacity .5s ${EASE}; }
.pgs-rail li.is-out { max-height: 0; opacity: 0; pointer-events: none; }
.pgs-rail button { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; height: 32px;
  padding: 0 10px 0 0; color: var(--pgs-muted); white-space: nowrap; transition: color .5s ${EASE};
  text-shadow: 0 0 3px var(--pgs-bg), 0 0 10px var(--pgs-bg), 0 0 18px var(--pgs-bg); }
.pgs-rail button:hover, .pgs-rail button.is-active { color: var(--pgs-fg); }
.pgs-rail button:focus-visible { outline: 1px solid var(--pgs-fg); outline-offset: 2px; border-radius: 4px; }
.pgs-rail .n { display: inline-block; min-width: 1.3em; font-variant-numeric: tabular-nums; opacity: .7; transform-origin: 0 55%;
  transition: transform .9s ${EASE}, opacity .5s ${EASE}; }
.pgs-rail .t { display: inline-block; transform-origin: 0 55%; transition: transform .9s ${EASE}; }
.pgs-rail button.is-active .n, .pgs-rail button:hover .n { transform: scale(1.2); opacity: 1; }
.pgs-rail button.is-active .t, .pgs-rail button:hover .t { transform: scale(1.2); }
@media (max-width: 1199.98px) { .pgs-rail { display: none; } }   /* like the section nav: desktop only */

/* The site's cursor ring (same spring, offset and look as on the other
   pages); over a work it opens into a pill with the work's title. */
.pgs-cursor { position: fixed; left: 0; top: 0; z-index: 1000; height: 28px; width: 28px; border-radius: 24px; pointer-events: none;
  box-shadow: inset 0 0 0 1px rgb(130, 130, 130); mix-blend-mode: difference; color: #fff; opacity: 0;
  display: flex; align-items: center; overflow: hidden; white-space: nowrap;
  font-family: "Space Mono", monospace; font-size: 11px; letter-spacing: .02em; text-transform: uppercase;
  transition: width .55s ${EASE}, opacity .3s ${EASE}; }
.pgs-cursor span { padding: 0 12px; opacity: 0; transition: opacity .35s ${EASE}; }
.pgs-cursor.is-pill span { opacity: 1; transition-delay: .08s; }
.pgs.has-cursor .pgs-card { cursor: none; }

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

  // ---- Glass print (WebGL, once per work)
  const VS = "attribute vec2 p; varying vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }";
  // Frosted optical glass with the work embedded in it. Colour, blacks and
  // contrast are kept; the satin frost only softens fine detail. Light from
  // bright, saturated areas scatters a little through the slab (and just past
  // its edge); a polished bevel catches the work's own colours.
  const FS = `precision highp float;
varying vec2 v;
uniform sampler2D img; uniform vec2 res; uniform vec4 rect; uniform float seed;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * n(p); p *= 2.07; a *= .5; } return s; }
vec3 tex(vec2 q){ return texture2D(img, clamp(q, .001, .999)).rgb; }
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
float glow(vec3 c){ float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float sat = mx > 0. ? (mx - mn) / mx : 0.; return smoothstep(.62, 1., mx) * (.3 + .7 * sat); }
void main(){
  vec2 px = v * res; px.y = res.y - px.y;
  vec2 size = rect.zw - rect.xy; float S = min(size.x, size.y);
  vec2 asp = vec2(1., size.x / size.y);
  vec2 q = (px - rect.xy) / size;
  float de = min(min(px.x - rect.x, rect.z - px.x), min(px.y - rect.y, rect.w - px.y));   // px from the edge
  float edge = exp(-max(de, 0.) / (S * .03));
  // radial falloff from the middle of the slab: frostier and more see-through toward the edges
  float rad = length((q - .5) * 2.) / 1.4142;
  float fade = smoothstep(.22, 1.05, rad);
  // refraction: a faint sandblasted undulation, and lensing into the bevel
  vec2 warp = (vec2(fbm(q * 3.1 + seed), fbm(q * 3.1 + seed + 9.1)) - .5) * .005;
  warp += (q - .5) * -edge * .018;
  vec3 sharp = tex(q + warp);
  // satin frost: a small stochastic diffusion, dispersing only near the edges
  float r0 = (.0014 + .001 * fbm(q * 6. + seed * 1.7)) * (1. + fade * 2.);
  float ca = edge * .004;
  vec3 diff = vec3(0.);
  for (int i = 0; i < 14; i++) {
    float fi = float(i);
    float a = fi * 2.39996 + h(px + fi) * 6.283;
    vec2 o = vec2(cos(a), sin(a)) * sqrt((fi + .5) / 14.) * r0 * asp;
    vec2 u = q + warp + o, d = u - .5;
    diff += vec3(tex(u + d * ca).r, tex(u).g, tex(u - d * ca).b);
  }
  diff /= 14.;
  vec3 col = mix(sharp, diff, .5 + .25 * fade);
  // keep colour and depth: restore the saturation and contrast the diffusion softens
  float L = lum(col);
  col = mix(vec3(L), col, 1.24);
  col = clamp((col - .5) * 1.05 + .5, 0., 1.);
  // satin surface: a very fine tooth, mostly in the lights
  col += (h(px + seed) - .5) * .012 * (.3 + L);
  // restrained bloom: bright, saturated areas scatter their own colour
  vec3 bl = vec3(0.); float bw = 0.;
  for (int i = 0; i < 12; i++) {
    float fi = float(i); float a = fi * 2.39996; float r = .014 + .055 * sqrt(fi / 12.);
    vec3 c = tex(q + vec2(cos(a), sin(a)) * r * asp); float w = glow(c);
    bl += c * w; bw += w;
  }
  bl /= 12.;
  vec3 halo = bl * mix(vec3(1.), vec3(1., .82, .7), .35);   // light scattering in the glass, a little warm
  col = 1. - (1. - col) * (1. - halo * .36);   // screen, so blacks stay black
  // dreamy soft focus: a wide, luminous blur of the work screened over it (lights only)
  vec3 soft = vec3(0.);
  for (int i = 0; i < 10; i++) { float fi = float(i); float a = fi * 2.39996 + 1.1; float r = .02 + .035 * sqrt(fi / 10.);
    soft += tex(q + warp + vec2(cos(a), sin(a)) * r * asp); }
  soft /= 10.;
  col = 1. - (1. - col) * (1. - soft * smoothstep(.25, .9, lum(soft)) * .1);
  // polished bevel: the work's own colour, brightened, in a thin band on the edge;
  // a faint seam where the bevel meets the face
  float bevel = smoothstep(3.2, .4, de);
  col = mix(col, clamp(col * 1.35 + .05, 0., 1.), bevel * .75);
  col *= 1. - .07 * smoothstep(1.5, 0., abs(de - 4.));
  // translucency: lights let a little more through than darks
  // opacity across the slab: nearly solid in the middle, falling away radially to almost
  // clear, then a little more solid again right at the rim, like the thick edge of real glass
  float alpha = mix(.97, .12, smoothstep(.22, .9, rad));
  alpha = max(alpha, .12 + .38 * smoothstep(S * .05, 0., de));
  alpha = max(alpha, bevel * .85);   // the polished edge stays crisp
  // outside the slab: only the scattered light of bright, saturated colours near the edge
  vec2 qc = clamp(q, 0., 1.);
  vec3 near = vec3(0.); float nw = 0.;
  for (int i = 0; i < 8; i++) { float a = float(i) * .785; vec3 c = tex(qc + vec2(cos(a), sin(a)) * .02); near += c; nw += glow(c); }
  near /= 8.; nw /= 8.;
  float spill = exp(-max(-de, 0.) / (S * .022)) * nw * .36;
  gl_FragColor = de >= 0. ? vec4(clamp(col, 0., 1.), alpha) : vec4(near * mix(vec3(1.), vec3(1., .85, .75), .3), spill);
}`;
  let baker = null;
  function getBaker() {
    if (baker !== null) return baker;
    try {
      const cv = document.createElement("canvas");
      const gl = cv.getContext("webgl", { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
      if (!gl) return (baker = false);
      const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      gl.useProgram(pr);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
      [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]
        .forEach(([k, val]) => gl.texParameteri(gl.TEXTURE_2D, k, val));
      const U = (k) => gl.getUniformLocation(pr, k);
      const u = { res: U("res"), rect: U("rect"), seed: U("seed") };
      const scratch = document.createElement("canvas");
      // returns a canvas with the glass print; margin = halation room around the sheet
      baker = (img, seed) => {
        const iw = img.naturalWidth, ih = img.naturalHeight;
        const long = 900, k = long / Math.max(iw, ih);
        const w = Math.round(iw * k), hh = Math.round(ih * k), m = Math.round(Math.min(w, hh) * 0.05);
        // texture at a modest size keeps the upload fast
        scratch.width = w; scratch.height = hh;
        scratch.getContext("2d").drawImage(img, 0, 0, w, hh);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scratch);
        cv.width = w + m * 2; cv.height = hh + m * 2;
        gl.viewport(0, 0, cv.width, cv.height);
        gl.uniform2f(u.res, cv.width, cv.height);
        gl.uniform4f(u.rect, m, m, m + w, m + hh);
        gl.uniform1f(u.seed, seed);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ZERO);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const out = document.createElement("canvas");
        out.width = cv.width; out.height = cv.height;
        out.getContext("2d").drawImage(cv, 0, 0);
        return { canvas: out, marginX: m / w, marginY: m / hh };
      };
    } catch (e) { baker = false; }
    return baker;
  }

  // Edge textures: each side of the slab is coloured by the work's outermost
  // pixels, blurred and brightened as light scatters along the polished edge;
  // a bright line on the front arris, darker toward the back.
  function paintEdges(img, edges) {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const band = Math.max(2, Math.round(Math.min(iw, ih) * 0.012));
    const sides = [
      ["t", [0, 0, iw, band], 256, 16, "y", 1], ["b", [0, ih - band, iw, band], 256, 16, "y", 0],
      ["l", [0, 0, band, ih], 16, 256, "x", 1], ["r", [iw - band, 0, band, ih], 16, 256, "x", 0],
    ];
    for (const [k, src, w, hh, axis, frontAtEnd] of sides) {
      const cv = document.createElement("canvas"); cv.width = w; cv.height = hh;
      const g = cv.getContext("2d");
      g.filter = "blur(2px) saturate(1.55) brightness(1.2)";
      // stretch the edge pixels across the thickness, overscanned so the blur doesn't fade the ends
      g.drawImage(img, src[0], src[1], src[2], src[3], -4, -4, w + 8, hh + 8);
      g.filter = "none";
      const grad = axis === "y" ? g.createLinearGradient(0, 0, 0, hh) : g.createLinearGradient(0, 0, w, 0);
      const stops = [[0, "rgba(0,0,0,.28)"], [.55, "rgba(255,255,255,.06)"], [.82, "rgba(255,255,255,.42)"], [.92, "rgba(255,255,255,.1)"], [1, "rgba(0,0,0,.12)"]];
      stops.forEach(([o, c]) => grad.addColorStop(frontAtEnd ? o : 1 - o, c));
      g.fillStyle = grad; g.fillRect(0, 0, w, hh);
      const el = edges[k];
      el.appendChild(cv); el.classList.add("has-tex");
    }
  }

  // The site's cursor spring (exact damped spring, same as js/main.js)
  function springStep(d, v, dt, k, c, m) {
    const a = c / m, w2 = k / m, disc = a * a - 4 * w2;
    if (disc > 1e-6) { const s = Math.sqrt(disc), r1 = (-a + s) / 2, r2 = (-a - s) / 2; const A = (v - r2 * d) / (r1 - r2), B = d - A;
      const e1 = Math.exp(r1 * dt), e2 = Math.exp(r2 * dt); return [A * e1 + B * e2, A * r1 * e1 + B * r2 * e2]; }
    const r = -a / 2, C2 = v - r * d, e = Math.exp(r * dt); return [e * (d + C2 * dt), e * (r * (d + C2 * dt) + C2)];
  }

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
    const printQueue = [];
    let printing = false;
    const queuePrint = (fn) => {
      printQueue.push(fn);
      if (printing) return;
      printing = true;
      const next = () => { const f = printQueue.shift(); if (!f) { printing = false; return; } f(); setTimeout(next, 30); };
      setTimeout(next, 60);
    };
    const cards = items.map((it, i) => {
      const fig = document.createElement("figure");
      fig.className = "pgs-card";
      fig.setAttribute("role", "button");
      fig.setAttribute("tabindex", "0");
      fig.setAttribute("aria-label", it.title);
      const img = document.createElement("img");
      img.crossOrigin = "anonymous";   // lets WebGL read it for the glass print
      img.src = it.src; img.alt = it.title; img.decoding = "async"; img.draggable = false;
      const face = (cls) => { const d = document.createElement("div"); d.className = cls; return d; };
      const back = face("pgs-face pgs-back");
      const imgFace = face("pgs-face");
      imgFace.appendChild(img);
      const frost = face("pgs-face pgs-frost"), sheen = face("pgs-face pgs-sheen"), fog = face("pgs-face pgs-fog");
      const edges = { t: face("pgs-edge t"), b: face("pgs-edge b"), l: face("pgs-edge l"), r: face("pgs-edge r") };
      fig.append(back, imgFace, frost, sheen, fog, edges.t, edges.b, edges.l, edges.r);
      scene.appendChild(fig);
      const ratio = it.w && it.h ? it.w / it.h : 1.3;
      const c = { el: fig, img, it, i, ratio, s: null, hover: 0 };
      const onLoad = () => {
        // (deferred: a cached image can report loaded before the stack is set up)
        if (!it.w) { c.ratio = img.naturalWidth / img.naturalHeight || 1.3; requestAnimationFrame(() => layout()); }
        const bake = getBaker();
        if (!bake) return;
        // print the glass one work at a time, between frames
        queuePrint(() => {
          try {
            const g = bake(img, i * 3.17 + 1);
            g.canvas.className = "pgs-print";
            g.canvas.style.left = `${-g.marginX * 100}%`; g.canvas.style.top = `${-g.marginY * 100}%`;
            g.canvas.style.width = `${(1 + 2 * g.marginX) * 100}%`; g.canvas.style.height = `${(1 + 2 * g.marginY) * 100}%`;
            fig.insertBefore(g.canvas, sheen);
            fig.classList.add("has-print");
            paintEdges(img, edges);
          } catch (e) { /* image not readable (CORS): keep the CSS frost */ }
        });
      };
      if (img.complete && img.naturalWidth) onLoad(); else img.addEventListener("load", onLoad, { once: true });
      return c;
    });

    // ---- UI
    const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; };
    const glassBtn = (cls, html, label) => { const b = el("button", cls || "", html); b.type = "button"; if (label) b.setAttribute("aria-label", label); return b; };

    const left = el("div", "pgs-bar left");
    const leftDetail = el("div", "pgs-set is-off");
    const backBtn = glassBtn("pgs-icon", ICONS.back, "Back to all works");
    const titleTag = el("span", "pgs-text pgs-title", "");
    leftDetail.append(backBtn, titleTag);
    const leftWrap = el("div", "pgs-row"); leftWrap.style.position = "relative";
    leftWrap.append(leftDetail);
    leftDetail.style.position = "absolute"; leftDetail.style.left = "0"; leftDetail.style.bottom = "0";
    left.appendChild(leftWrap);

    const right = el("div", "pgs-bar right");
    // rails: works on the left, mediums on the right (numbers are counts)
    const railBtn = (num, text, title) => {
      const li = el("li"); const b = el("button", "", `<span class="n"></span><span class="t"></span>`);
      b.type = "button"; b.firstChild.textContent = num; b.lastChild.textContent = text; if (title) b.title = title;
      li.appendChild(b); return [li, b];
    };
    const worksRail = el("nav", "pgs-rail works"); worksRail.setAttribute("aria-label", "Works");
    const worksList = el("ol"); worksRail.appendChild(worksList);
    const workBtns = cards.map((c, i) => {
      const [li, b] = railBtn(pad2(i + 1), c.it.title);
      b.addEventListener("click", () => jumpTo(c));
      worksList.appendChild(li); return b;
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
    rightWrap.append(detailSet);
    right.appendChild(rightWrap);

    const hint = el("span", "pgs-text pgs-hint", "Scroll to browse");
    const info = el("div", "pgs-info", "<h4></h4><dl><dt>Medium</dt><dd data-k=\"medium\"></dd><dt>Work</dt><dd data-k=\"n\"></dd></dl>");
    ui.append(worksRail, left, right, hint, info);
    // the site's cursor ring (desktop pointers only, like the rest of the site)
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const ring = el("div", "pgs-cursor", "<span></span>");
    ring.setAttribute("aria-hidden", "true");
    if (fine.matches) { document.body.appendChild(ring); root.classList.add("has-cursor"); }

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
    let raf = 0, last = 0, interacted = false, railAt = null;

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
      const fogFar = clamp((d - 4) / 8, 0, 0.65);
      const gone = clamp(-d - 0.6, 0, 1);              // planes you've walked past slide away
      return {
        x: ox + d * sx - gone * W * 0.25, y: oy - d * sy + gone * H * 0.2, z: -d * sz + gone * 300,
        ry: portrait ? -15 : -20, rx: 3, s: k,
        fog: Math.max(fogFar, d < 0 ? clamp(-d * 0.2, 0, 0.7) : 0), o: 1 - clamp(-d - 1.1, 0, 1),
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
        fog: clamp(ae - 0.15, 0, 0.9) * 0.3, o: clamp(1.6 - ae, 0, 1),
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
          if (hovered && hovered !== c) goal.fog = Math.min(1, goal.fog + 0.06);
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
        c.el.style.setProperty("--half", `${Math.max(1.5, cardH * 0.006).toFixed(2)}px`);
        c.el.style.transform = `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, ${s.z.toFixed(2)}px) rotateY(${s.ry.toFixed(3)}deg) rotateX(${s.rx.toFixed(3)}deg) scale(${s.s.toFixed(4)})`;
        c.el.style.opacity = s.o.toFixed(3);
        c.el.style.setProperty("--fog", s.fog.toFixed(3));
        c.el.style.setProperty("--clear", s.clear.toFixed(3));
        // sheen slides with the sheet's turn and place on screen
        c.el.style.setProperty("--sheen", `${(50 + s.ry * 1.6 + (s.x / (W || 1)) * 60).toFixed(1)}%`);
        // Fresnel: reflection grows with the viewing angle (screen offset adds to the turn)
        const ang = Math.min(75, Math.hypot(s.ry - (s.x / (W || 1)) * 25, s.rx + (s.y / (H || 1)) * 20));
        c.el.style.setProperty("--fres", (0.08 + 0.6 * Math.pow(ang / 75, 1.4)).toFixed(3));
        c.el.style.setProperty("--spec-x", `${(62 - s.ry * 1.4).toFixed(1)}%`);
        c.el.style.setProperty("--spec-y", `${(22 + s.rx * 3).toFixed(1)}%`);
        c.el.style.visibility = s.o < 0.01 ? "hidden" : "visible";
        c.el.style.pointerEvents = r === undefined || s.o < 0.3 ? "none" : "auto";
        // planes nearer the viewer draw on top
        c.el.style.zIndex = String(Math.round(5000 + s.z));
      }
      // rails follow the work you're on
      const at = mode === "detail" ? visible[current] : visible[Math.round(p)];
      if (at !== railAt) { railAt = at; workBtns.forEach((b, i) => { const on = cards[i] === at; b.classList.toggle("is-active", on); if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); }); }
      if (moving) wake();
    }
    function wake() { if (!raf) raf = requestAnimationFrame(frame); }

    // ---- Overview interaction
    const onScroll = () => { if (mode === "stack") wake(); };
    window.addEventListener("scroll", onScroll, { passive: true });
    const setHover = (c) => {
      if (hovered === c) return;
      hovered = c;
      setRing(c && mode === "stack" ? c.it.title : "");
      wake();
    };
    // ---- Cursor ring: same spring and offset as the site's (js/main.js)
    const RING = { k: 808, c: 100, m: 0.2, size: 28, ox: 20, oy: 20 };
    let rx = 0, ry = 0, rvx = 0, rvy = 0, rtx = 0, rty = 0, ringOn = false, ringRaf = 0, ringLast = 0;
    const ringText = ring.firstChild;
    function setRing(text) {
      if (text) {
        ringText.textContent = text;
        ring.classList.add("is-pill");
        ring.style.width = `${Math.ceil(ringText.scrollWidth) + 2}px`;
      } else {
        ring.classList.remove("is-pill");
        ring.style.width = `${RING.size}px`;
      }
    }
    const ringLoop = (now) => {
      const dt = Math.min((now - ringLast) / 1000, 0.1); ringLast = now;
      [rx, rvx] = springStep(rx - rtx, rvx, dt, RING.k, RING.c, RING.m); rx += rtx;
      [ry, rvy] = springStep(ry - rty, rvy, dt, RING.k, RING.c, RING.m); ry += rty;
      ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      if (Math.abs(rx - rtx) + Math.abs(ry - rty) < 0.05 && Math.abs(rvx) + Math.abs(rvy) < 0.05) { ringRaf = 0; return; }
      ringRaf = requestAnimationFrame(ringLoop);
    };
    const onRingMove = (e) => {
      rtx = e.clientX + RING.ox; rty = e.clientY - RING.size / 2 + RING.oy;
      if (!ringOn) { rx = rtx; ry = rty; rvx = rvy = 0; ringOn = true; ring.style.opacity = 1; ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`; }
      if (!ringRaf) { ringLast = performance.now(); ringRaf = requestAnimationFrame(ringLoop); }
    };
    const onRingLeave = () => { ringOn = false; ring.style.opacity = 0; setRing(""); };
    if (fine.matches) {
      sticky.addEventListener("mousemove", onRingMove, { passive: true });
      sticky.addEventListener("mouseleave", onRingLeave);
    }
    cards.forEach((c) => {
      c.el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") setHover(c); });
      c.el.addEventListener("pointerleave", () => { if (hovered === c) setHover(null); });
      c.el.addEventListener("click", () => onCard(c));
      c.el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onCard(c); } });
    });
    sticky.addEventListener("pointermove", (e) => {
      const r = sticky.getBoundingClientRect(); pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; if (hovered) wake();
    });

    function jumpTo(c) {
      const r = visible.indexOf(c);
      if (r < 0) return;
      if (mode === "detail") { go(r); return; }
      const y = window.scrollY + root.getBoundingClientRect().top + r * step;
      // glide through the glass to it: longer trips take a little longer
      const dur = 1.1 + Math.min(1.6, Math.abs(r - p) * 0.16);
      if (opts.scrollTo) opts.scrollTo(y, false, dur); else window.scrollTo({ top: y, behavior: "smooth" });
    }
    function onCard(c) {
      const r = visible.indexOf(c);
      if (r < 0) return;
      if (mode === "stack") openDetail(r);
      else if (r !== current) go(r);
    }

    // ---- Detail
    function setDetailUI(on) {
      root.classList.toggle("is-detail", on);
      leftDetail.classList.toggle("is-off", !on);
      detailSet.classList.toggle("is-off", !on);
      hint.classList.toggle("is-off", on || interacted);
      setRing("");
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
        cancelAnimationFrame(raf); cancelAnimationFrame(ringRaf); clearInterval(colorTimer); ro.disconnect();
        ring.remove();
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
        scrollTo: (y, now, dur) => (lenis ? lenis.scrollTo(y, { immediate: !!now, force: true, duration: dur || 1.2, easing: (t) => 1 - Math.pow(1 - t, 4) }) : window.scrollTo({ top: y, behavior: now ? "auto" : "smooth" })),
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
            const lenis = window.lenis && typeof window.lenis.scrollTo === "function" ? window.lenis : null
            try {
            stack = window.createPlaygroundStack(ref.current, items, {
                font: getComputedStyle(items[0].el).fontFamily,
                colorEl: items[0].el,
                scrollTo: (y, now, dur) => (lenis ? lenis.scrollTo(y, { immediate: !!now, force: true, duration: dur || 1.2, easing: (t) => 1 - Math.pow(1 - t, 4) }) : window.scrollTo({ top: y, behavior: now ? "auto" : "smooth" })),
                lock: (on) => { if (lenis) (on ? lenis.stop() : lenis.start()); document.documentElement.style.overflow = on ? "hidden" : "" },
            })
            } catch (e) {
                // never leave a blank page: keep the original list if the stack can't start
                console.error("PlaygroundStack", e)
                return
            }
            // only hide the original list once the stack is up
            section = list.closest('[data-framer-name="archive-section"]') || list
            section.style.display = "none"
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
