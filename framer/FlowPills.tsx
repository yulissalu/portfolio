// Grainy-gradient pills (homepage hero).
// Each pill holds a small 2D fluid simulation (stable fluids, on the CPU) that
// carries soft bands of color. Real forces move the fluid:
//   - the cursor drags the color along as it moves across a pill,
//   - pressing pushes the color outward from the cursor,
//   - throwing or spinning a pill sloshes the color inside it (inertia),
//   - pills hitting each other or a wall swirl the color at the contact point.
// The colors slowly relax back toward each pill's own composition. The fluid
// carries a position along each pill's color path rather than RGB, so colors never mix
// into mud.
// The color only moves when the visitor touches, drags or throws a pill. A WebGL
// canvas draws the result flat, with grain and a soft glow of each pill's own
// colors past its edge. The pill's text or icon is drawn into a mask (same
// font and size as the DOM text) and rendered in the same material — a deep
// tone of the hue over light color, a bright tone over deep color — so it
// flows with the gradient. The DOM text stays for layout and
// is made transparent once the mask is ready.
// @ts-nocheck
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  // Black/white inversion with gradient accents. Word pills sit on a white
  // base (black text), circles on a black base (light icon); dark mode flips
  // them. Each pill's color runs out from its base along its own path through
  // the orb palette, always ending on a strong color for contrast.
  const PAPER_BASE = hex("#FFFFFF"), INK_BASE = hex("#07080F");
  const P = (h) => hex(h);
  const ON_PAPER = [   // color paths that start from white
    [P("#C9C2F2"), P("#72C6EE"), P("#2F86E0"), P("#1838B0")],
    [P("#F4B4D8"), P("#FF8B57"), P("#FF5A1E")],
    [P("#72C6EE"), P("#2F86E0"), P("#1838B0"), P("#0A0F2E")],
    [P("#F4B4D8"), P("#C9C2F2"), P("#2F86E0")],
  ];
  const ON_INK = [     // color paths that start from black
    [P("#0A0F2E"), P("#1838B0"), P("#2F86E0"), P("#72C6EE")],
    [P("#5A1A0A"), P("#FF5A1E"), P("#FF8B57"), P("#F4B4D8")],
  ];
  const buildLut = (base, path) => {
    const stops = [[0, base], ...path.map((c, n) => [0.22 + (0.78 * n) / Math.max(1, path.length - 1), c])];
    const lut = new Uint8Array(256 * 3);
    for (let n = 0; n < 256; n++) {
      const t = n / 255;
      let c = stops[stops.length - 1][1];
      for (let m = 1; m < stops.length; m++) if (t <= stops[m][0]) {
        const [t0, a] = stops[m - 1], [t1, b] = stops[m];
        let f = (t - t0) / (t1 - t0); f = f * f * (3 - 2 * f);
        c = a.map((v, i) => v + (b[i] - v) * f); break;
      }
      c.forEach((v, i) => (lut[n * 3 + i] = Math.round(v * 255)));
    }
    return lut;
  };

  const VERT = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
  const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uDpr;
uniform vec2 uC; uniform vec2 uHalf; uniform float uRad; uniform float uAng;
uniform vec2 uTexel;
uniform sampler2D uDye;   // fluid color
uniform sampler2D uVel;   // fluid velocity (rg) and speed (b)
uniform sampler2D uMask;  // the pill's text / icon
uniform float uHasMask; uniform float uTone; uniform float uGlow; uniform float uDarkBg; uniform float uTime;
uniform float uGrainPx;   // grain speck size in device pixels (relative to pill size)
float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 dye(vec2 uv, float spread){
  vec2 o = uTexel * spread;
  return (texture2D(uDye, uv).rgb * 2. + texture2D(uDye, uv + vec2(o.x, 0.)).rgb + texture2D(uDye, uv - vec2(o.x, 0.)).rgb
        + texture2D(uDye, uv + vec2(0., o.y)).rgb + texture2D(uDye, uv - vec2(0., o.y)).rgb) / 6.;
}
float mask(vec2 uv){ return uHasMask * texture2D(uMask, clamp(uv, 0., 1.)).r; }
void main(){
  vec2 frag = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 rel = frag - uC;
  float c = cos(uAng), s = sin(uAng);
  vec2 p = vec2(c * rel.x + s * rel.y, -s * rel.x + c * rel.y);
  float d = sdRR(p, uHalf, uRad);
  // Grain is sized relative to the pills, so it reads the same on every screen.
  // Specks can't be smaller than a device pixel; finer grain is shown as
  // softer grain instead (how finer grain averages out to the eye).
  float g = (hash(floor(frag * uDpr / max(uGrainPx, 1.))) - .5) * min(uGrainPx, 1.);
  float alpha = 1. - smoothstep(-.7, .7, d);

  vec2 nrm = normalize(vec2(sdRR(p + vec2(1., 0.), uHalf, uRad) - sdRR(p - vec2(1., 0.), uHalf, uRad),
                            sdRR(p + vec2(0., 1.), uHalf, uRad) - sdRR(p - vec2(0., 1.), uHalf, uRad)) + 1e-5);
  vec2 uv = p / uHalf * .5 + .5;
  vec2 nUv = nrm / uHalf * .5;            // one CSS px along the edge normal, in uv
  vec2 px = .5 / uHalf;                   // one CSS px, in uv

  vec3 col = vec3(0.);
  if (alpha > 0.) {
    vec4 vs = texture2D(uVel, uv);
    vec2 vel = (vs.rg - .5) * 6.4;        // cells per frame
    col = dye(uv, .7);
    // Contrast: push values apart and saturate a little, staying in-hue.
    col = mix(col, col * col * (3. - 2. * col), .45);
    float lum = dot(col, vec3(.299, .587, .114));
    col = clamp(mix(vec3(lum), col, 1.15), 0., 1.);

    // Text / icon in the same material, carried along by the flow. It takes
    // a deep tone of the hue over light color and a bright tone of the hue
    // over deep color (never white).
    float m = mask(uv + vel * uTexel * 1.4);
    // Light or dark is decided from the broader color around the letter, so a
    // letter never splits half and half.
    vec3 wide = dye(uv, 5.);
    float wl = dot(mix(wide, wide * wide * (3. - 2. * wide), .45), vec3(.299, .587, .114));
    float mx = max(col.r, max(col.g, col.b)) + 1e-4;
    vec3 hue = col / mx;
    vec3 deep = hue * hue * .1;                  // near-black, tinted by the hue
    vec3 tint = mix(hue, vec3(1.), .72);         // near-white, tinted by the hue
    vec3 ink = mix(tint, deep, smoothstep(.36, .44, wl));
    col = mix(col, ink, m);

    col += g * .13;                       // film grain
    col = clamp(col, 0., 1.);
  }

  // Corona: the pill's own colors glow past its edge (light only, no shadow).
  vec3 edge = dye(clamp(uv - nUv * max(d, 0.), 0., 1.), 3.);
  float emx = max(edge.r, max(edge.g, edge.b)), emn = min(edge.r, min(edge.g, edge.b));
  float em = (emx - emn) * (.6 + .4 * emx);
  float glow = uGlow * em * exp(-max(d, 0.) / 16.) * (1. - alpha) * (.8 + g * .7);
  // Fade the glow out before the edges of the hero area, so it's never cut off.
  vec2 toEdge = min(frag, uRes - frag);
  glow *= smoothstep(0., 36., min(toEdge.x, toEdge.y));
  vec4 halo = vec4(edge * glow, glow);
  gl_FragColor = vec4(col * alpha, alpha) + halo;
}`;

  function sdRR(x, y, hw, hh, r) {
    const qx = Math.abs(x) - hw + r, qy = Math.abs(y) - hh + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  }
  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }

  // Draw a pill's text, dots and icons into a white-on-black mask canvas, at
  // the exact positions the page lays them out (measured before rotation).
  async function buildMask(el, w, h, scale) {
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(w * scale); cv.height = Math.ceil(h * scale);
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#fff";
    const box = el.getBoundingClientRect();
    const zoom = el.offsetWidth ? box.width / el.offsetWidth : 1;   // pill scale (CSS zoom)
    const jobs = [];
    // Text
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent;
      if (!text.trim()) continue;
      const cs = getComputedStyle(node.parentElement);
      const size = parseFloat(cs.fontSize) * zoom;
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`;
      if ("letterSpacing" in ctx) ctx.letterSpacing = cs.letterSpacing === "normal" ? "0px" : `${parseFloat(cs.letterSpacing) * zoom}px`;
      const range = document.createRange();
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      const m = ctx.measureText(text);
      const asc = m.fontBoundingBoxAscent ?? size * 0.8;
      const desc = m.fontBoundingBoxDescent ?? size * 0.2;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(text, r.left - box.left, r.top - box.top + (r.height - (asc + desc)) / 2 + asc);
    }
    // Icons (SVG)
    el.querySelectorAll("svg").forEach((svg) => {
      const r = svg.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      const clone = svg.cloneNode(true);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      // Inline <use> references (Framer draws icons from a shared sprite).
      clone.querySelectorAll("use").forEach((u) => {
        const href = u.getAttribute("href") || u.getAttribute("xlink:href");
        const ref = href && href.startsWith("#") ? document.getElementById(href.slice(1)) : null;
        if (!ref) return;
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        [...ref.childNodes].forEach((c) => g.appendChild(c.cloneNode(true)));
        const vb = ref.getAttribute("viewBox");
        if (vb && !clone.getAttribute("viewBox")) clone.setAttribute("viewBox", vb);
        u.replaceWith(g);
      });
      clone.setAttribute("fill", "#fff");
      clone.setAttribute("width", r.width); clone.setAttribute("height", r.height);
      clone.querySelectorAll("*").forEach((n) => {
        const fill = n.getAttribute("fill"), stroke = n.getAttribute("stroke");
        if (fill !== "none") n.setAttribute("fill", "#fff");
        if (stroke && stroke !== "none") n.setAttribute("stroke", "#fff");
        n.removeAttribute("style");
      });
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
      jobs.push(new Promise((res) => {
        const img = new Image();
        img.onload = () => { ctx.drawImage(img, r.left - box.left, r.top - box.top, r.width, r.height); URL.revokeObjectURL(url); res(); };
        img.onerror = () => { URL.revokeObjectURL(url); res(); };
        img.src = url;
      }));
    });
    // Dots: small filled shapes with no content (e.g. the BHA dot)
    el.querySelectorAll("*").forEach((d) => {
      if (d.closest("svg") || d.children.length || d.textContent.trim()) return;
      const r = d.getBoundingClientRect();
      if (r.width < 2 || r.width > h * 0.7 || r.height > h * 0.7) return;
      const bg = getComputedStyle(d).backgroundColor;
      if (!bg || bg === "transparent" || /rgba\(.*,\s*0\)$/.test(bg)) return;
      const rad = Math.min(r.width, r.height) / 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(r.left - box.left, r.top - box.top, r.width, r.height, rad);
      else ctx.arc(r.left - box.left + rad, r.top - box.top + rad, rad, 0, Math.PI * 2);
      ctx.fill();
    });
    await Promise.all(jobs);
    return cv;
  }

  // The pill element inside a physics body: the first layer that fills the
  // body and has rounded corners or a fill.
  function pillRoot(wrapper) {
    const wr = wrapper.getBoundingClientRect();
    const queue = [...wrapper.children];
    while (queue.length) {
      const n = queue.shift();
      const r = n.getBoundingClientRect();
      const cs = getComputedStyle(n);
      if (Math.abs(r.width - wr.width) < 3 && Math.abs(r.height - wr.height) < 3 &&
          (parseFloat(cs.borderTopLeftRadius) > 0 || cs.backgroundColor !== "rgba(0, 0, 0, 0)")) return n;
      queue.push(...n.children);
    }
    return wrapper.firstElementChild || wrapper;
  }

  // Once the mask is drawn, the page's own fill, stroke, text and icons are
  // made transparent so only the gradient material shows (layout unchanged).
  function hideDom(el) {
    [el, ...el.querySelectorAll("*")].forEach((n) => {
      const st = n.style;
      if (!st) return;
      st.setProperty("background", "transparent", "important");
      st.setProperty("box-shadow", "none", "important");
      st.setProperty("border-color", "transparent", "important");
      st.setProperty("--border-color", "transparent");
      st.setProperty("color", "transparent", "important");
      st.setProperty("--framer-text-color", "transparent");
      if (n.tagName && n.tagName.toLowerCase() === "svg") st.setProperty("opacity", "0", "important");
    });
    // Framer draws borders with a pseudo-element; hide those too.
    el.setAttribute("data-flow-hidden", "");
    if (!document.getElementById("flow-pills-style")) {
      const tag = document.createElement("style");
      tag.id = "flow-pills-style";
      tag.textContent = "[data-flow-hidden]::after,[data-flow-hidden] *::after,[data-flow-hidden]::before,[data-flow-hidden] *::before{border-color:transparent!important;box-shadow:none!important;background:transparent!important}";
      document.head.appendChild(tag);
    }
  }

  // ---------- Fluid (one per pill) ----------
  function Fluid(nx, ny) {
    const N = nx * ny;
    const f = () => new Float32Array(N);
    this.nx = nx; this.ny = ny;
    this.u = f(); this.v = f(); this.u0 = f(); this.v0 = f();
    this.pu = f(); this.pv = f();   // pending forces, fed in over several frames (ease-out)
    this.p = f(); this.div = f(); this.curl = f();
    this.r = f(); this.g = f(); this.b = f(); this.r0 = f(); this.g0 = f(); this.b0 = f();
    this.tr = f(); this.tg = f(); this.tb = f();   // target composition
  }
  Fluid.prototype.sample = function (a, x, y) {
    const { nx, ny } = this;
    x = Math.max(0, Math.min(nx - 1.001, x)); y = Math.max(0, Math.min(ny - 1.001, y));
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * nx + i;
    return (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + nx] * (1 - fx) + a[k + nx + 1] * fx) * fy;
  };
  Fluid.prototype.splat = function (x, y, fx, fy, radius) {
    const { nx, ny, u, v } = this, r2 = radius * radius;
    const x0 = Math.max(0, Math.floor(x - radius * 2.5)), x1 = Math.min(nx - 1, Math.ceil(x + radius * 2.5));
    const y0 = Math.max(0, Math.floor(y - radius * 2.5)), y1 = Math.min(ny - 1, Math.ceil(y + radius * 2.5));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const w = Math.exp(-((i - x) ** 2 + (j - y) ** 2) / (2 * r2));
      this.pu[j * nx + i] += fx * w; this.pv[j * nx + i] += fy * w;
    }
  };
  Fluid.prototype.radial = function (x, y, strength, radius) {
    const { nx, ny, u, v } = this, r2 = radius * radius;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const dx = i - x, dy = j - y, d2 = dx * dx + dy * dy;
      if (d2 > r2 * 9) continue;
      const w = Math.exp(-d2 / (2 * r2)) * strength / (Math.sqrt(d2) + 1);
      this.pu[j * nx + i] += dx * w; this.pv[j * nx + i] += dy * w;
    }
  };
  Fluid.prototype.step = function (body, relax) {
    const { nx, ny, u, v, u0, v0, p, div, curl } = this;
    // Ease: each push is fed in over ~35 frames, tapering off, instead of
    // landing all at once (like the site's smooth scroll and cursor).
    {
      const { pu, pv } = this, n = nx * ny;
      for (let k = 0; k < n; k++) {
        u[k] += pu[k] * 0.06; v[k] += pv[k] * 0.06;
        pu[k] *= 0.94; pv[k] *= 0.94;
      }
    }
    // Uniform body force (inertia) and rotational force.
    const { ax, ay, alpha } = body;
    const cx = (nx - 1) / 2, cy = (ny - 1) / 2;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      u[k] += ax - alpha * -(j - cy);
      v[k] += ay - alpha * (i - cx);
    }
    // Vorticity confinement keeps the swirls alive.
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      curl[k] = (v[k + 1] - v[k - 1] - u[k + nx] + u[k - nx]) * 0.5;
    }
    const eps = 0.015;   // honey barely curls; water swirls
    for (let j = 2; j < ny - 2; j++) for (let i = 2; i < nx - 2; i++) {
      const k = j * nx + i;
      let gx = Math.abs(curl[k + 1]) - Math.abs(curl[k - 1]), gy = Math.abs(curl[k + nx]) - Math.abs(curl[k - nx]);
      const l = Math.hypot(gx, gy) + 1e-5; gx /= l; gy /= l;
      u[k] += eps * gy * curl[k]; v[k] -= eps * gx * curl[k];
    }
    // Walls: no flow through the pill's edges.
    const walls = () => {
      for (let i = 0; i < nx; i++) { v[i] = 0; v[(ny - 1) * nx + i] = 0; }
      for (let j = 0; j < ny; j++) { u[j * nx] = 0; u[j * nx + nx - 1] = 0; }
    };
    walls();
    // Advect velocity.
    u0.set(u); v0.set(v);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = i - u0[k], y = j - v0[k];
      u[k] = this.sample(u0, x, y) * 0.955; v[k] = this.sample(v0, x, y) * 0.955;   // friction: honey creeps and stops, it doesn't coast
    }
    // Viscosity: blend each cell's velocity with its neighbours (three passes,
    // honey-thick) so the whole region moves together instead of splashing.
    for (let pass = 0; pass < 3; pass++) {
      u0.set(u); v0.set(v);
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        u[k] = (u0[k] + 0.5 * (u0[k - 1] + u0[k + 1] + u0[k - nx] + u0[k + nx])) / 3;
        v[k] = (v0[k] + 0.5 * (v0[k - 1] + v0[k + 1] + v0[k - nx] + v0[k + nx])) / 3;
      }
    }
    walls();
    // Project: make the flow incompressible.
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      div[k] = -0.5 * (u[k + 1] - u[k - 1] + v[k + nx] - v[k - nx]);
    }
    p.fill(0);
    for (let it = 0; it < 14; it++) {
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        p[k] = (div[k] + p[k - 1] + p[k + 1] + p[k - nx] + p[k + nx]) / 4;
      }
      for (let i = 0; i < nx; i++) { p[i] = p[i + nx]; p[(ny - 1) * nx + i] = p[(ny - 2) * nx + i]; }
      for (let j = 0; j < ny; j++) { p[j * nx] = p[j * nx + 1]; p[j * nx + nx - 1] = p[j * nx + nx - 2]; }
    }
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      u[k] -= 0.5 * (p[k + 1] - p[k - 1]); v[k] -= 0.5 * (p[k + nx] - p[k - nx]);
    }
    walls();
    // Advect color, then ease it back toward the pill's own composition.
    const { r, g, b, r0, g0, b0, tr, tg, tb } = this;
    r0.set(r); g0.set(g); b0.set(b);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = i - u[k], y = j - v[k];
      r[k] = this.sample(r0, x, y); g[k] = this.sample(g0, x, y); b[k] = this.sample(b0, x, y);
      r[k] += (tr[k] - r[k]) * relax; g[k] += (tg[k] - g[k]) * relax; b[k] += (tb[k] - b[k]) * relax;
    }
  };

  // ---------- Renderer ----------
  export function createFlowPills(stage, { bodies, els, sizes, engine, drag, Events, reduced }) {
    const canvas = document.createElement("canvas");
    canvas.className = "gl-pills-canvas";
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) return null;
    let prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) { console.warn("Gradient pills disabled:", e); return null; }
    stage.appendChild(canvas);   // after the bodies, so their indexes stay the same
    canvas.__physics = { engine, bodies, sizes };   // read-only handle for debugging
    Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none", zIndex: "0" });
    els.forEach((e) => (e.style.zIndex = "1"));
    stage.classList.add("gl-pills");
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const U = {};
    ["uRes", "uDpr", "uC", "uHalf", "uRad", "uAng", "uTexel", "uDye", "uVel", "uMask", "uHasMask", "uTone", "uGlow", "uDarkBg", "uTime", "uGrainPx"]
      .forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));
    gl.uniform1i(U.uDye, 0); gl.uniform1i(U.uVel, 1); gl.uniform1i(U.uMask, 2);

    const makeTex = (w, h) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      return tex;
    };

    let dark = false;
    const pills = bodies.map((body, i) => {
      const el = pillRoot(els[i]);
      const { w, h } = sizes[i];
      const zoomK = el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;   // pill scale (CSS zoom)
      const rad = Math.min((parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0) * zoomK, w / 2, h / 2);
      const cell = Math.max(3, Math.min(6, h / 14));
      const nx = Math.max(10, Math.round(w / cell)), ny = Math.max(8, Math.round(h / cell));
      const solid = !el.textContent.trim();             // icon-only pills are the filled circles
      // Where the color pools in from (angle), how much of the pill it takes
      // (split: from a sliver to about half), how it falls off (power), and a
      // thin gradient edge in place of the old outline.
      const look = {
        ang: Math.random() * Math.PI * 2,
        split: -0.1 + Math.random() * 0.85,
        power: 1.1 + Math.random() * 1.4,
        rim: 0.32 + Math.random() * 0.14,
        rimW: Math.max(3, h * 0.07),
        path: i,
      };
      const pl = {
        body, el, hw: w / 2, hh: h / 2, rad, nx, ny, cell, fl: new Fluid(nx, ny), solid,
        look,
        tex: makeTex(nx, ny), vtex: makeTex(nx, ny), mtex: null,
        buf: new Uint8Array(nx * ny * 4), vbuf: new Uint8Array(nx * ny * 4),
        pv: { x: 0, y: 0, a: 0 }, seed: Math.random() * 6.28,
      };
      // The text / icon mask; the DOM text goes transparent once it's ready.
      buildMask(el, w, h, 2).then((cv) => {
        pl.mtex = makeTex();
        gl.bindTexture(gl.TEXTURE_2D, pl.mtex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
        hideDom(el);
      }).catch(() => {});
      return pl;
    });

    // Paint each pill's target composition.
    const compose = (pl) => {
      const { fl, nx, ny, cell, look } = pl;
      const onInk = pl.solid !== dark;                 // black base (light icon)
      const paths = onInk ? ON_INK : ON_PAPER;
      pl.onInk = onInk;
      pl.lut = buildLut(onInk ? INK_BASE : PAPER_BASE, paths[look.path % paths.length]);
      const ca = Math.cos(look.ang), sa = Math.sin(look.ang);
      const ext = Math.abs(pl.hw * ca) + Math.abs(pl.hh * sa);   // half-extent along the gradient
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const X = (i + 0.5) * cell - pl.hw, Y = (j + 0.5) * cell - pl.hh;
        const u = (X * ca + Y * sa) / ext;                          // -1..1 along the pill
        // 0 = the pill's base (white or black), 1 = the far end of its color
        // path. The fluid carries this position, not a color, so anything it
        // blends stays on the pill's own path and never turns muddy.
        const q = Math.max(0, (u - look.split) / (1 - look.split));
        const side = Math.pow(q, look.power);
        const edge = look.rim * Math.exp(-Math.max(0, -sdRR(X, Y, pl.hw, pl.hh, pl.rad)) / look.rimW);
        fl.tr[k] = Math.min(1, 1 - (1 - side) * (1 - edge));
      }
      fl.r.set(fl.tr);
    };
    // Light or dark: read the actual background behind the pills.
    const pageIsDark = () => {
      for (let n = stage; n; n = n.parentElement) {
        const m = getComputedStyle(n).backgroundColor.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
        if (m && (m[4] === undefined || parseFloat(m[4]) > 0.5)) return (+m[1] + +m[2] + +m[3]) / 3 < 128;
      }
      return matchMedia("(prefers-color-scheme: dark)").matches;
    };
    const readTheme = () => {
      const d = pageIsDark();
      if (d === dark && pills[0].lut) return;
      dark = d;
      pills.forEach(compose);                          // the inversion flips with the theme
    };
    readTheme();
    new MutationObserver(readTheme).observe(document.documentElement, { attributes: true, subtree: false });
    new MutationObserver(readTheme).observe(document.body, { attributes: true });
    setInterval(readTheme, 1000);
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", readTheme);

    const toGrid = (pl, x, y) => {
      const c = Math.cos(pl.body.angle), s = Math.sin(pl.body.angle);
      const rx = x - pl.body.position.x, ry = y - pl.body.position.y;
      const lx = c * rx + s * ry, ly = -s * rx + c * ry;
      return [(lx + pl.hw) / pl.cell - 0.5, (ly + pl.hh) / pl.cell - 0.5, lx, ly];
    };
    const toLocalVec = (pl, x, y) => {
      const c = Math.cos(pl.body.angle), s = Math.sin(pl.body.angle);
      return [c * x + s * y, -s * x + c * y];
    };

    // Only the visitor moves the color: inertia and collisions count only
    // while a pill is held or for a few seconds after a throw.
    let userUntil = 0;
    const userActive = () => performance.now() < userUntil;

    // Collisions swirl the color at the contact point.
    const byBody = new Map(pills.map((pl) => [pl.body, pl]));
    Events.on(engine, "collisionStart", (ev) => {
      if (reduced.matches || !userActive()) return;
      ev.pairs.forEach(({ bodyA, bodyB, collision }) => {
        const pt = collision.supports && collision.supports[0];
        if (!pt) return;
        const rvx = bodyA.velocity.x - bodyB.velocity.x, rvy = bodyA.velocity.y - bodyB.velocity.y;
        const sp = Math.hypot(rvx, rvy);
        if (sp < 0.4) return;
        [[bodyA, 1], [bodyB, -1]].forEach(([b, sign]) => {
          const pl = byBody.get(b);
          if (!pl) return;
          const [gx, gy] = toGrid(pl, pt.x, pt.y);
          const [fx, fy] = toLocalVec(pl, rvx * sign, rvy * sign);
          const k = Math.min(sp, 12) * 0.05 / sp * 4 / pl.cell;
          pl.fl.splat(gx, gy, fx * k, fy * k, Math.max(2, pl.ny * 0.3));
        });
      });
    });

    // Pointer.
    const ptr = { x: -1e4, y: -1e4, px: -1e4, py: -1e4, in: false, down: false };
    const setPtr = (e) => {
      const r = stage.getBoundingClientRect();
      ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top;
    };
    stage.addEventListener("pointerenter", (e) => { setPtr(e); ptr.sx = ptr.px = ptr.x; ptr.sy = ptr.py = ptr.y; ptr.in = true; });
    stage.addEventListener("pointerleave", () => { ptr.in = false; ptr.down = false; });
    stage.addEventListener("pointermove", setPtr);
    stage.addEventListener("pointerdown", (e) => {
      setPtr(e); ptr.in = true; ptr.down = true;
      if (reduced.matches) return;
      pills.forEach((pl) => {
        const [gx, gy, lx, ly] = toGrid(pl, ptr.x, ptr.y);
        if (sdRR(lx, ly, pl.hw, pl.hh, pl.rad) < 0) pl.fl.radial(gx, gy, 2.2, Math.max(2, pl.ny * 0.35));
      });
    });
    addEventListener("pointerup", () => { ptr.down = false; });

    const grainRefH = sizes.map((z) => z.h).sort((a, b) => a - b)[Math.floor(sizes.length / 2)] || 100;
    let cw = 0, ch = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(devicePixelRatio || 1, 3);
      cw = stage.clientWidth; ch = stage.clientHeight;
      canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    };
    resize();

    const clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
    const frame = () => {
      if (stage.clientWidth !== cw || stage.clientHeight !== ch) resize();
      // The fluid follows an eased copy of the cursor (like the cursor ring).
      if (ptr.sx === undefined) { ptr.sx = ptr.px = ptr.x; ptr.sy = ptr.py = ptr.y; }
      ptr.sx += (ptr.x - ptr.sx) * 0.08; ptr.sy += (ptr.y - ptr.sy) * 0.08;
      const mdx = ptr.sx - ptr.px, mdy = ptr.sy - ptr.py;
      ptr.px = ptr.sx; ptr.py = ptr.sy;

      pills.forEach((pl) => {
        const b = pl.body, fl = pl.fl, { nx, ny } = pl;
        // Inertia: the fluid lags behind the pill's acceleration.
        const ax = b.velocity.x - pl.pv.x, ay = b.velocity.y - pl.pv.y;
        const alpha = b.angularVelocity - pl.pv.a;
        pl.pv.x = b.velocity.x; pl.pv.y = b.velocity.y; pl.pv.a = b.angularVelocity;
        const [rax, ray] = toLocalVec(pl, ax, ay);
        // Ease the pill's acceleration too, so throws slosh smoothly.
        pl.sa = pl.sa || { x: 0, y: 0 };
        pl.sa.x += (rax - pl.sa.x) * 0.1; pl.sa.y += (ray - pl.sa.y) * 0.1;
        const lax = pl.sa.x, lay = pl.sa.y;
        if (drag.body) userUntil = performance.now() + 3500;
        const g = reduced.matches || !userActive() ? 0 : 0.55 / pl.cell;
        // Cursor drags the color along with it; holding a pill keeps pushing.
        if (ptr.in && !reduced.matches) {
          const [gx, gy, lx, ly] = toGrid(pl, ptr.sx, ptr.sy);
          if (sdRR(lx, ly, pl.hw, pl.hh, pl.rad) < 4 && (mdx || mdy)) {
            const [fx, fy] = toLocalVec(pl, mdx, mdy);
            const k = 0.8 / pl.cell;
            fl.splat(gx, gy, fx * k, fy * k, Math.max(1.6, pl.ny * 0.22));
          }
          if (ptr.down && drag.body === b) fl.radial(gx, gy, 0.12, Math.max(2, pl.ny * 0.3));
        }
        fl.step({ ax: -lax * g, ay: -lay * g, alpha: reduced.matches || !userActive() ? 0 : alpha * 0.6 }, 0.002);

        // Upload color and velocity.
        const { buf, vbuf } = pl;
        for (let k = 0, n = nx * ny; k < n; k++) {
          const o = k * 4;
          const li = Math.max(0, Math.min(255, Math.round(fl.r[k] * 255))) * 3, L = pl.lut;
          buf[o] = L[li]; buf[o + 1] = L[li + 1]; buf[o + 2] = L[li + 2]; buf[o + 3] = 255;
          const u = fl.u[k], v = fl.v[k];
          vbuf[o] = clamp8(128 + u * 40); vbuf[o + 1] = clamp8(128 + v * 40);
          vbuf[o + 2] = clamp8(Math.hypot(u, v) * 160); vbuf[o + 3] = 255;
        }
        gl.bindTexture(gl.TEXTURE_2D, pl.tex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, ny, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        gl.bindTexture(gl.TEXTURE_2D, pl.vtex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, ny, gl.RGBA, gl.UNSIGNED_BYTE, vbuf);
      });

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.uniform2f(U.uRes, cw, ch);
      gl.uniform1f(U.uDpr, dpr);
      // One speck per 1/212 of the median pill height (one device pixel on a 2x desktop).
      gl.uniform1f(U.uGrainPx, (grainRefH / 212) * dpr);
      gl.uniform1f(U.uGlow, dark ? 0.75 : 0);   // no glow on a light page: it reads as a shadow
      gl.uniform1f(U.uDarkBg, dark ? 1 : 0);
      pills.forEach((pl) => {
        const b = pl.body, bd = b.bounds, m = 90;
        const x0 = Math.max(0, Math.floor((bd.min.x - m) * dpr));
        const y0 = Math.max(0, Math.floor((ch - bd.max.y - m) * dpr));
        const x1 = Math.min(canvas.width, Math.ceil((bd.max.x + m) * dpr));
        const y1 = Math.min(canvas.height, Math.ceil((ch - bd.min.y + m) * dpr));
        if (x1 <= x0 || y1 <= y0) return;
        gl.scissor(x0, y0, x1 - x0, y1 - y0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pl.tex);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pl.vtex);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, pl.mtex || pl.tex);
        gl.uniform1f(U.uHasMask, pl.mtex ? 1 : 0);
        gl.uniform1f(U.uTone, pl.solid ? 1 : 0);
        gl.uniform2f(U.uC, b.position.x, b.position.y);
        gl.uniform2f(U.uHalf, pl.hw, pl.hh);
        gl.uniform1f(U.uRad, pl.rad);
        gl.uniform1f(U.uAng, b.angle);
        gl.uniform2f(U.uTexel, 1 / pl.nx, 1 / pl.ny);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      });
    };
    return { frame };
  };

