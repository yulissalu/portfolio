// Grainy-gradient pills (homepage hero).
// Each pill holds a small 2D fluid simulation (stable fluids, on the CPU) that
// carries soft blobs of the site's colors. Real forces move the fluid:
//   - the cursor drags the color along as it moves across a pill,
//   - pressing pushes the color outward from the finger,
//   - throwing or spinning a pill sloshes the color inside it (inertia),
//   - pills hitting each other or a wall swirl the color at the contact point.
// The colors slowly relax back toward each pill's own composition, so the
// palette never turns to mud. A WebGL canvas behind the text draws the result
// with film grain and a soft colored aura; the text stays real DOM text.
(function () {
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  // Site colors: Docket lime, CVS reds, the blues, plus teal / pink / orange
  // from the project imagery (Time-Based Media, Gopher, Eclipse).
  const C = {
    lime: hex("#D4F54C"), red: hex("#ff3838"), deepRed: hex("#CC0000"), blue: hex("#0066CC"),
    sky: hex("#8EC5FF"), ice: hex("#E8F3FE"), teal: hex("#2E9AA6"), pink: hex("#F4A3C0"),
    orange: hex("#FF9A3D"), ink: hex("#0b1517"),
  };
  const PAPER = hex("#f4f3ef"), NIGHT = hex("#101415");
  // Blob recipes, given per pill in page order (cycled if there are more).
  const RECIPES = [
    [["blue", .8], ["pink", .95], ["lime", .75]],
    [["blue", 1], ["pink", .75]],
    [["blue", .9], ["lime", 1], ["sky", .7]],
    [["red", 1], ["orange", .9], ["pink", .75]],
    [["teal", 1], ["lime", .95]],
    [["lime", 1], ["teal", .85], ["sky", .6]],
  ];

  const VERT = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
  const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uDpr;
uniform vec2 uC; uniform vec2 uHalf; uniform float uRad; uniform float uAng;
uniform vec2 uTexel; uniform sampler2D uDye; uniform float uAura;
float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 dye(vec2 uv){
  vec2 o = uTexel * .7;
  return (texture2D(uDye, uv).rgb * 2. + texture2D(uDye, uv + vec2(o.x, 0.)).rgb + texture2D(uDye, uv - vec2(o.x, 0.)).rgb
        + texture2D(uDye, uv + vec2(0., o.y)).rgb + texture2D(uDye, uv - vec2(0., o.y)).rgb) / 6.;
}
void main(){
  vec2 frag = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 rel = frag - uC;
  float c = cos(uAng), s = sin(uAng);
  vec2 p = vec2(c * rel.x + s * rel.y, -s * rel.x + c * rel.y);
  float d = sdRR(p, uHalf, uRad);
  vec2 uv = clamp(p / uHalf * .5 + .5, 0., 1.);
  vec3 col = dye(uv);
  float g = hash(floor(frag * uDpr)) - .5;
  float alpha = 1. - smoothstep(-.7, .7, d);
  // Soft aura of the pill's own colors, fading out past the edge.
  float aura = uAura * exp(-max(d, 0.) / 11.) * (1. - alpha);
  col += g * .13;                                   // film grain
  col *= 1. - .07 * (1. - smoothstep(0., 2.5, -d)); // faint rim for definition
  col = clamp(col, 0., 1.);
  float aa = aura * (.85 + g * .6);
  gl_FragColor = vec4(col * alpha, alpha) + vec4(col * aa, aa);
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

  // ---------- Fluid (one per pill) ----------
  function Fluid(nx, ny) {
    const N = nx * ny;
    const f = () => new Float32Array(N);
    this.nx = nx; this.ny = ny;
    this.u = f(); this.v = f(); this.u0 = f(); this.v0 = f();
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
      u[j * nx + i] += fx * w; v[j * nx + i] += fy * w;
    }
  };
  Fluid.prototype.radial = function (x, y, strength, radius) {
    const { nx, ny, u, v } = this, r2 = radius * radius;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const dx = i - x, dy = j - y, d2 = dx * dx + dy * dy;
      if (d2 > r2 * 9) continue;
      const w = Math.exp(-d2 / (2 * r2)) * strength / (Math.sqrt(d2) + 1);
      u[j * nx + i] += dx * w; v[j * nx + i] += dy * w;
    }
  };
  Fluid.prototype.step = function (body, relax) {
    const { nx, ny, u, v, u0, v0, p, div, curl } = this;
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
    const eps = 0.12;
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
      u[k] = this.sample(u0, x, y) * 0.985; v[k] = this.sample(v0, x, y) * 0.985;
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
  window.createFlowPills = function (stage, { bodies, els, sizes, engine, drag, Events, reduced }) {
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
    stage.prepend(canvas);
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
    ["uRes", "uDpr", "uC", "uHalf", "uRad", "uAng", "uTexel", "uDye", "uAura"].forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));
    gl.uniform1i(U.uDye, 0);

    let dark = false;
    const pills = bodies.map((body, i) => {
      const el = els[i].querySelector(".pill");
      const { w, h } = sizes[i];
      const rad = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
      const cell = Math.max(3, Math.min(6, h / 14));
      const nx = Math.max(10, Math.round(w / cell)), ny = Math.max(8, Math.round(h / cell));
      const fl = new Fluid(nx, ny);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, nx, ny, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      // Blob layout: a few soft blobs at random spots, stretched along the pill.
      const blobs = RECIPES[i % RECIPES.length].map(([name, amt]) => ({
        col: C[name], amt,
        x: 0.1 + Math.random() * 0.8, y: 0.15 + Math.random() * 0.7,
        sx: 0.26 + Math.random() * 0.22, sy: 0.5 + Math.random() * 0.4,
      }));
      return {
        body, el, hw: w / 2, hh: h / 2, rad, nx, ny, cell, fl, tex, blobs,
        solid: el.classList.contains("solid"), buf: new Uint8Array(nx * ny * 4),
        pv: { x: 0, y: 0, a: 0 }, last: null,
      };
    });

    // Paint each pill's target composition (and reset its color to it).
    const compose = (pl, reset) => {
      const { fl, nx, ny, blobs } = pl;
      const ink = pl.solid;                    // circles are dark with a white icon, in both themes
      const tint = blobs[0].col;
      const base = ink ? NIGHT : PAPER.map((v, n) => v + (tint[n] * .9 + .1 - v) * .3);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, x = i / (nx - 1), y = j / (ny - 1);
        let c = base.slice();
        blobs.forEach((bl) => {
          const w = bl.amt * Math.exp(-(((x - bl.x) / bl.sx) ** 2 + ((y - bl.y) / bl.sy) ** 2) / 2);
          let col = bl.col;
          if (!ink) col = col.map((v) => v * 0.9 + 0.1);     // lifted a little so black text stays readable
          c = c.map((v, n) => v + (col[n] - v) * w);
        });
        fl.tr[k] = c[0]; fl.tg[k] = c[1]; fl.tb[k] = c[2];
      }
      if (reset) { fl.r.set(fl.tr); fl.g.set(fl.tg); fl.b.set(fl.tb); }
    };
    const readTheme = () => {
      const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
      const m = bg.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
      const d = m ? (parseInt(m[1], 16) + parseInt(m[2], 16) + parseInt(m[3], 16)) / 3 < 128 : false;
      if (d === dark && pills[0].fl.tr[0]) return;
      dark = d;
      pills.forEach((pl) => compose(pl, true));
    };
    readTheme();
    new MutationObserver(readTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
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

    // Collisions swirl the color at the contact point.
    const byBody = new Map(pills.map((pl) => [pl.body, pl]));
    Events.on(engine, "collisionStart", (ev) => {
      if (reduced.matches) return;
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
          const k = Math.min(sp, 12) * 0.08 / sp * 4 / pl.cell;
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
    stage.addEventListener("pointerenter", (e) => { setPtr(e); ptr.px = ptr.x; ptr.py = ptr.y; ptr.in = true; });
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

    let cw = 0, ch = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      cw = stage.clientWidth; ch = stage.clientHeight;
      canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    };
    resize();

    const frame = () => {
      if (stage.clientWidth !== cw || stage.clientHeight !== ch) resize();
      const mdx = ptr.x - ptr.px, mdy = ptr.y - ptr.py;
      ptr.px = ptr.x; ptr.py = ptr.y;

      pills.forEach((pl) => {
        const b = pl.body, fl = pl.fl;
        // Inertia: the fluid lags behind the pill's acceleration.
        const ax = b.velocity.x - pl.pv.x, ay = b.velocity.y - pl.pv.y;
        const alpha = b.angularVelocity - pl.pv.a;
        pl.pv.x = b.velocity.x; pl.pv.y = b.velocity.y; pl.pv.a = b.angularVelocity;
        const [lax, lay] = toLocalVec(pl, ax, ay);
        const g = reduced.matches ? 0 : 0.9 / pl.cell;
        // Cursor drags the color along with it.
        if (ptr.in && !reduced.matches) {
          const [gx, gy, lx, ly] = toGrid(pl, ptr.x, ptr.y);
          if (sdRR(lx, ly, pl.hw, pl.hh, pl.rad) < 4 && (mdx || mdy)) {
            const [fx, fy] = toLocalVec(pl, mdx, mdy);
            const k = 0.9 / pl.cell;
            fl.splat(gx, gy, fx * k, fy * k, Math.max(1.6, pl.ny * 0.22));
          }
          if (ptr.down && drag.body === b) fl.radial(gx, gy, 0.12, Math.max(2, pl.ny * 0.3));
        }
        fl.step({ ax: -lax * g, ay: -lay * g, alpha: reduced.matches ? 0 : alpha * 0.6 }, 0.004);

        // Upload color.
        const { buf, nx, ny } = pl;
        for (let k = 0, n = nx * ny; k < n; k++) {
          buf[k * 4] = Math.max(0, Math.min(255, fl.r[k] * 255));
          buf[k * 4 + 1] = Math.max(0, Math.min(255, fl.g[k] * 255));
          buf[k * 4 + 2] = Math.max(0, Math.min(255, fl.b[k] * 255));
          buf[k * 4 + 3] = 255;
        }
        gl.bindTexture(gl.TEXTURE_2D, pl.tex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, ny, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      });

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.uniform2f(U.uRes, cw, ch);
      gl.uniform1f(U.uDpr, dpr);
      gl.uniform1f(U.uAura, dark ? 0.32 : 0.42);
      gl.activeTexture(gl.TEXTURE0);
      pills.forEach((pl) => {
        const b = pl.body, bd = b.bounds, m = 40;
        const x0 = Math.max(0, Math.floor((bd.min.x - m) * dpr));
        const y0 = Math.max(0, Math.floor((ch - bd.max.y - m) * dpr));
        const x1 = Math.min(canvas.width, Math.ceil((bd.max.x + m) * dpr));
        const y1 = Math.min(canvas.height, Math.ceil((ch - bd.min.y + m) * dpr));
        if (x1 <= x0 || y1 <= y0) return;
        gl.scissor(x0, y0, x1 - x0, y1 - y0);
        gl.bindTexture(gl.TEXTURE_2D, pl.tex);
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
})();
