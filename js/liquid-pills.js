// Liquid-metal pills (homepage hero).
// One WebGL canvas sits behind the pill text and draws every pill as a 3D
// chrome slab: a rounded bevel reflecting a studio environment, with film
// grain and a little rainbow dispersion on the steep edges. The surface is a
// height field, so touching it really deforms it:
//   - the cursor presses a soft dent, deeper while the mouse is down,
//   - moving across a pill sends out ripples,
//   - pills hitting each other or a wall ripple at the contact point,
//   - acceleration sloshes the surface, so reflections lag behind a throw.
// The text stays real DOM text above the canvas. If WebGL is unavailable the
// CSS gradient material in style.css is used instead.
(function () {
  const RIPPLES = 8;

  const VERT = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

  const FRAG = `
precision highp float;
uniform vec2 uRes;      // canvas size in CSS px
uniform float uDpr;
uniform vec2 uC;        // pill center (CSS px, y down)
uniform vec2 uHalf;     // half size
uniform float uRad;     // corner radius
uniform float uBev;     // bevel width
uniform float uAng;     // rotation (rad)
uniform float uTone;    // 0 = bright chrome, 1 = dark chrome
uniform float uTime;
uniform vec4 uR[${RIPPLES}];   // ripples: local x, y, start time, amplitude
uniform vec3 uPtr;      // local pointer x, y, hover amount
uniform float uPress;
uniform vec2 uSlosh;

float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ return vnoise(p) * .55 + vnoise(p * 2.1 + 3.7) * .3 + vnoise(p * 4.3 - 1.3) * .15; }

// Surface height in CSS px.
float H(vec2 p){
  float d = sdRR(p, uHalf, uRad);
  float e = clamp(-d / uBev, 0., 1.);
  float h = uBev * .9 * sqrt(1. - (1. - e) * (1. - e));        // rounded bevel
  vec2 q = p / uHalf;
  h += min(uHalf.y, 30.) * .4 * (1. - .3 * q.x * q.x - q.y * q.y);     // dome
  h += 3. * (vnoise(p * .018 + vec2(uTime * .12, 4.1)) - .5) * smoothstep(0., uBev, -d); // slow molten swell
  h += dot(q, uSlosh);                                         // slosh tilt
  float w = 0.;
  for (int i = 0; i < ${RIPPLES}; i++) {
    vec4 R = uR[i];
    float t = uTime - R.z;
    if (R.w == 0. || t < 0. || t > 3.5) continue;
    float r = length(p - R.xy);
    float x = r - t * 170.;
    float s = 16. + t * 30.;
    w += R.w * exp(-t * 1.4) * exp(-x * x / (2. * s * s)) * cos(x * .15);
    w -= R.w * 1.6 * exp(-t * 6.) * exp(-r * r / 1100.);      // initial splash dent
  }
  vec2 dp = p - uPtr.xy;
  w -= exp(-dot(dp, dp) / 1500.) * (uPtr.z * 4. + uPress * 9.);
  return h + w * smoothstep(0., uBev * .7, -d);
}

// Studio environment, lit from the upper left. r is in screen space (y down).
float env(vec3 r){
  vec2 w = r.xy + .32 * vec2(vnoise(r.xy * 1.3 + uTime * .06) - .5, vnoise(r.yx * 1.3 - uTime * .05 + 9.) - .5);
  float hz = -w.y + .25 * w.x + .5;
  float v = mix(.03, .97, smoothstep(-.12, .14, hz));                      // sky above, floor below
  v += .45 * exp(-pow((hz + .55) * 4., 2.));                               // floor bounce under the horizon
  v *= .82 + .18 * smoothstep(-.6, .2, -w.y);                              // sky falloff
  v *= 1. - .85 * exp(-pow((w.x + .35 * w.y + .62) * 4.5, 2.));             // dark wall
  v += .9 * exp(-pow((.7 * w.x - .7 * w.y - .42) * 5., 2.));                // diagonal softbox
  v += 1.6 * exp(-dot(w - vec2(-.45, -.6), w - vec2(-.45, -.6)) * 14.);     // key light
  v += .7 * exp(-dot(w - vec2(.55, .35), w - vec2(.55, .35)) * 30.);        // rim light
  return v;
}

void main(){
  vec2 frag = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 rel = frag - uC;
  float c = cos(uAng), s = sin(uAng);
  vec2 p = vec2(c * rel.x + s * rel.y, -s * rel.x + c * rel.y);
  float d = sdRR(p, uHalf, uRad);

  // Contact shadow on the page.
  vec2 so = vec2(c * 0. + s * 7., -s * 0. + c * 7.);
  float sd = sdRR(p - so, uHalf, uRad);
  float sha = .16 * (1. - smoothstep(-6., 16., sd)) * (1. - uTone * .4);

  float alpha = 1. - smoothstep(-.7, .7, d);
  if (alpha <= 0.) { gl_FragColor = vec4(0., 0., 0., sha); return; }

  float hx = H(p + vec2(1., 0.)) - H(p - vec2(1., 0.));
  float hy = H(p + vec2(0., 1.)) - H(p - vec2(0., 1.));
  vec3 nl = normalize(vec3(-hx * .5, -hy * .5, 1.));
  vec3 n = vec3(c * nl.x - s * nl.y, s * nl.x + c * nl.y, nl.z);  // back to screen space
  vec3 r = vec3(2. * n.z * n.xy, 2. * n.z * n.z - 1.);

  // Dispersion: each channel reflects a slightly different direction.
  float k = .09 * length(n.xy);
  vec3 col = vec3(env(r + vec3(n.xy * k, 0.)), env(r), env(r - vec3(n.xy * k, 0.)));

  if (uTone < .5) col = .07 + .9 * col * vec3(.97, .99, 1.);
  else col = .025 + vec3(.82, .97, .98) * (smoothstep(.72, 1.6, col) * 1.2);

  col += (1. - n.z) * (1. - n.z) * .12;                          // fresnel
  col += (hash(floor(frag * uDpr)) - .5) * .1;                   // film grain
  col = clamp(col, 0., 1.);
  gl_FragColor = vec4(col * alpha, alpha) + vec4(0., 0., 0., sha) * (1. - alpha);
}`;

  function sdRR(x, y, hw, hh, r) {
    const qx = Math.abs(x) - hw + r, qy = Math.abs(y) - hh + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  }

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }

  // Returns { frame(now), resize() } or null when WebGL isn't available.
  window.createLiquidPills = function (stage, { bodies, els, sizes, engine, drag, Events, reduced }) {
    const canvas = document.createElement("canvas");
    canvas.className = "liquid-canvas";
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) return null;
    let prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) {
      console.warn("Liquid pills disabled:", e);
      return null;
    }
    stage.prepend(canvas);
    stage.classList.add("liquid");
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);
    const U = {};
    ["uRes", "uDpr", "uC", "uHalf", "uRad", "uBev", "uAng", "uTone", "uTime", "uR", "uPtr", "uPress", "uSlosh"]
      .forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));

    // Per-pill state.
    const t0 = performance.now();
    const time = (now) => (now - t0) / 1000;
    const pills = bodies.map((body, i) => {
      const el = els[i].querySelector(".pill");
      const { w, h } = sizes[i];
      const rad = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
      return {
        body, el, hw: w / 2, hh: h / 2, rad,
        bev: Math.max(5, Math.min(rad, h / 2 * 0.85, 24)),
        solid: el.classList.contains("solid"),
        ripples: new Float32Array(RIPPLES * 4), next: 0,
        hover: 0, press: 0, lastSpawn: null,
        slosh: { x: 0, y: 0, vx: 0, vy: 0 }, pv: { x: 0, y: 0 },
      };
    });
    const toLocal = (pl, x, y) => {
      const c = Math.cos(pl.body.angle), s = Math.sin(pl.body.angle);
      const rx = x - pl.body.position.x, ry = y - pl.body.position.y;
      return [c * rx + s * ry, -s * rx + c * ry];
    };
    const ripple = (pl, lx, ly, amp, now) => {
      if (reduced.matches) return;
      const j = pl.next * 4;
      pl.ripples.set([lx, ly, time(now), amp], j);
      pl.next = (pl.next + 1) % RIPPLES;
    };

    // Collisions ripple both pills at the contact point.
    const byBody = new Map(pills.map((pl) => [pl.body, pl]));
    Events.on(engine, "collisionStart", (ev) => {
      const now = performance.now();
      ev.pairs.forEach(({ bodyA, bodyB, collision }) => {
        const pt = collision.supports && collision.supports[0];
        if (!pt) return;
        const sp = Math.hypot(bodyA.velocity.x - bodyB.velocity.x, bodyA.velocity.y - bodyB.velocity.y);
        const amp = Math.min(sp * 1.1, 5);
        if (amp < 0.5) return;
        [bodyA, bodyB].forEach((b) => {
          const pl = byBody.get(b);
          if (pl) ripple(pl, ...toLocal(pl, pt.x, pt.y), amp, now);
        });
      });
    });

    // Pointer, in stage coordinates.
    const ptr = { x: -1e4, y: -1e4, in: false, down: false, speed: 0 };
    const setPtr = (e) => {
      const r = stage.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      if (ptr.in) ptr.speed = Math.hypot(x - ptr.x, y - ptr.y);
      ptr.x = x; ptr.y = y;
    };
    stage.addEventListener("pointerenter", (e) => { setPtr(e); ptr.in = true; });
    stage.addEventListener("pointerleave", () => { ptr.in = false; ptr.down = false; });
    stage.addEventListener("pointermove", setPtr);
    stage.addEventListener("pointerdown", (e) => {
      setPtr(e); ptr.in = true; ptr.down = true;
      const now = performance.now();
      pills.forEach((pl) => {
        const [lx, ly] = toLocal(pl, ptr.x, ptr.y);
        if (sdRR(lx, ly, pl.hw, pl.hh, pl.rad) < 0) ripple(pl, lx, ly, 4.5, now);
      });
    });
    addEventListener("pointerup", () => {
      if (!ptr.down) return;
      ptr.down = false;
      const now = performance.now();
      pills.forEach((pl) => {
        if (pl.press > 0.3) ripple(pl, ...toLocal(pl, ptr.x, ptr.y), -3, now);
      });
    });

    // Theme: which pills are bright chrome and which are dark.
    let dark = false;
    const readTheme = () => {
      const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
      const m = bg.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
      dark = m ? (parseInt(m[1], 16) + parseInt(m[2], 16) + parseInt(m[3], 16)) / 3 < 128 : false;
    };
    readTheme();
    new MutationObserver(readTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", readTheme);

    let cw = 0, ch = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      cw = stage.clientWidth; ch = stage.clientHeight;
      canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    };
    resize();

    const frame = (now) => {
      if (stage.clientWidth !== cw || stage.clientHeight !== ch) resize();
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.uniform2f(U.uRes, cw, ch);
      gl.uniform1f(U.uDpr, dpr);
      const t = time(now);
      gl.uniform1f(U.uTime, t);

      pills.forEach((pl) => {
        const b = pl.body;
        const [lx, ly] = toLocal(pl, ptr.x, ptr.y);
        const inside = ptr.in && sdRR(lx, ly, pl.hw, pl.hh, pl.rad) < 2;
        pl.hover += ((inside ? 1 : 0) - pl.hover) * 0.15;
        const held = drag.body === b || (inside && ptr.down);
        pl.press += ((held ? 1 : 0) - pl.press) * 0.2;

        // Moving across the surface leaves a trail of ripples.
        if (inside) {
          const last = pl.lastSpawn;
          if (!last || Math.hypot(lx - last[0], ly - last[1]) > 18) {
            if (last) ripple(pl, lx, ly, Math.min(0.8 + ptr.speed * 0.12, 3), now);
            pl.lastSpawn = [lx, ly];
          }
        } else pl.lastSpawn = null;

        // Slosh: a damped spring pushed by acceleration, in the pill's frame.
        const ax = b.velocity.x - pl.pv.x, ay = b.velocity.y - pl.pv.y;
        pl.pv.x = b.velocity.x; pl.pv.y = b.velocity.y;
        const c = Math.cos(b.angle), s = Math.sin(b.angle);
        const lax = c * ax + s * ay, lay = -s * ax + c * ay;
        const S = pl.slosh;
        if (!reduced.matches) {
          S.vx += -lax * 2.2 - S.x * 0.09; S.vy += -lay * 2.2 - S.y * 0.09;
          S.vx *= 0.88; S.vy *= 0.88;
          S.x = Math.max(-14, Math.min(14, S.x + S.vx));
          S.y = Math.max(-14, Math.min(14, S.y + S.vy));
        }

        // Scissor to the pill's rotated bounds plus room for the shadow.
        const bd = b.bounds, m = 22;
        const x0 = Math.max(0, Math.floor((bd.min.x - m) * dpr));
        const y0 = Math.max(0, Math.floor((ch - bd.max.y - m) * dpr));
        const x1 = Math.min(canvas.width, Math.ceil((bd.max.x + m) * dpr));
        const y1 = Math.min(canvas.height, Math.ceil((ch - bd.min.y + m) * dpr));
        if (x1 <= x0 || y1 <= y0) return;
        gl.scissor(x0, y0, x1 - x0, y1 - y0);

        gl.uniform2f(U.uC, b.position.x, b.position.y);
        gl.uniform2f(U.uHalf, pl.hw, pl.hh);
        gl.uniform1f(U.uRad, pl.rad);
        gl.uniform1f(U.uBev, pl.bev);
        gl.uniform1f(U.uAng, b.angle);
        gl.uniform1f(U.uTone, pl.solid !== dark ? 1 : 0);
        gl.uniform4fv(U.uR, pl.ripples);
        gl.uniform3f(U.uPtr, lx, ly, pl.hover);
        gl.uniform1f(U.uPress, pl.press);
        gl.uniform2f(U.uSlosh, S.x, S.y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      });
      ptr.speed *= 0.6;
    };
    return { frame };
  };
})();
