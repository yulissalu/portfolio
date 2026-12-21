import React from "react"
import { addPropertyControls, ControlType } from "framer"

// Liquid glass: a clear lens that refracts the text behind it.
// Place this as an absolutely positioned layer filling a card (behind the card's own text).
// It finds the element whose text matches `target` (the big name), redraws that text into a
// texture with the same font metrics, and a fragment shader bends it near the rounded edges
// with slight chromatic dispersion, a soft lens blur under the copy and a specular rim.

const VS = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }`
const FS = `
precision highp float;
uniform vec2 uSize;      // card size, css px
uniform float uDpr;
uniform float uRad;      // corner radius, css px
uniform vec4 uTexRect;   // background texture rect relative to the card (x, y, w, h), css px
uniform sampler2D uTex;  // premultiplied text layer
uniform vec3 uBg;        // page background
uniform vec3 uInk;       // text colour (for the texture's alpha)
uniform float uDark;
uniform float uEdge;     // width of the refracting band, css px
uniform float uBend;     // how far the band bends the background, css px

float sdRound(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }

vec3 bgAt(vec2 p){
  vec2 uv = (p - uTexRect.xy) / uTexRect.zw;
  float a = 0.0;
  if (uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0) a = texture2D(uTex, uv).a;
  return mix(uBg, uInk, a);
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;   // css px, top-left origin
  vec2 c = uSize * 0.5;
  float d = sdRound(p - c, c, uRad);                 // < 0 inside
  float e = 0.75;
  vec2 g = vec2(sdRound(p - c + vec2(e, 0.0), c, uRad) - sdRound(p - c - vec2(e, 0.0), c, uRad),
                sdRound(p - c + vec2(0.0, e), c, uRad) - sdRound(p - c - vec2(0.0, e), c, uRad));
  vec2 n = normalize(g + 1e-6);                       // outward normal

  // Refraction: a thick rim that bends light, flat in the middle.
  float t = clamp(1.0 + d / uEdge, 0.0, 1.0);         // 0 inside the flat area, 1 at the edge
  float k = t * t * (3.0 - 2.0 * t);
  float bend = pow(k, 1.6) * uBend;
  vec2 mag = c + (p - c) * 0.985;                     // a touch of magnification overall
  vec2 off = n * bend;
  // chromatic dispersion: each channel bends a little differently
  float r = bgAt(mag + off * 0.92).r;
  float gch = bgAt(mag + off * 1.00).g;
  float b = bgAt(mag + off * 1.10).b;
  vec3 col = vec3(r, gch, b);
  // Under the copy the glass is slightly thicker: a soft lens blur that fades out toward the clear rim.
  float soft = pow(1.0 - k, 1.5) * 7.0;
  {
    vec3 acc = col;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5236;
      float rr = soft * (i < 6 ? 0.55 : 1.0);
      acc += bgAt(mag + vec2(cos(a), sin(a)) * rr);
    }
    col = acc / 13.0;
  }

  // Clear body: barely tinted, slightly brighter than the page.
  // Clear at the rim, a little milkier under the copy so it stays readable.
  float inner = 1.0 - k;
  col = mix(col, uDark > 0.5 ? mix(uBg, vec3(1.0), 0.06) : vec3(1.0), (uDark > 0.5 ? 0.05 : 0.08) + inner * (uDark > 0.5 ? 0.34 : 0.40));

  // Fresnel: the refracting band catches more light.
  col += vec3(1.0) * pow(k, 3.0) * (uDark > 0.5 ? 0.05 : 0.10);

  // Specular rim: bright where the edge faces the light (top-left), dimmer elsewhere.
  vec2 L = normalize(vec2(-0.6, -0.8));
  float facing = max(dot(n, L), 0.0);
  float rim = smoothstep(-2.2, -0.4, d) * (1.0 - smoothstep(-0.4, 0.6, d));
  float rimB = smoothstep(-6.0, -0.5, d) * (1.0 - smoothstep(-0.5, 0.6, d));
  col += vec3(1.0) * rim * (0.35 + 0.65 * facing) * (uDark > 0.5 ? 0.7 : 0.9);
  col += vec3(1.0) * rimB * pow(max(dot(n, -L), 0.0), 2.0) * 0.25;   // softer bounce light bottom-right
  // faint iridescence along the rim
  float ang = atan(n.y, n.x);
  vec3 iri = 0.5 + 0.5 * cos(ang * 2.0 + vec3(0.0, 2.1, 4.2));
  col += iri * rimB * 0.10;

  float alpha = 1.0 - smoothstep(-0.6, 0.6, d);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}`

function parseRGB(s) {
    const m = (s || "").match(/[\d.]+/g) || ["0", "0", "0"]
    return [+m[0] / 255, +m[1] / 255, +m[2] / 255]
}
function pageBg(el) {
    for (let n = el; n; n = n.parentElement) {
        const c = getComputedStyle(n).backgroundColor
        const m = c.match(/[\d.]+/g)
        if (m && (m.length < 4 || +m[3] > 0.5)) return c
    }
    return getComputedStyle(document.body).backgroundColor || "rgb(250,250,250)"
}
function findText(target) {
    const all = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6,p,span,div"))
    let best = null
    for (const el of all) {
        if ((el.textContent || "").trim() !== target) continue
        if (el.closest("[data-liquid-glass]")) continue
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
        const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false })
        if (!gl) return
        const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s }
        const prog = gl.createProgram()
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS))
        gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS))
        gl.linkProgram(prog)
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return
        gl.useProgram(prog)
        const buf = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buf)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
        const loc = gl.getAttribLocation(prog, "a")
        gl.enableVertexAttribArray(loc)
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
        const U = {}
        ;["uSize", "uDpr", "uRad", "uTexRect", "uTex", "uBg", "uInk", "uDark", "uEdge", "uBend"].forEach((n) => (U[n] = gl.getUniformLocation(prog, n)))
        const tex = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, tex)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)

        let texKey = "", textEl = null, alive = true
        const rebuild = (br, dpr) => {
            const cs = getComputedStyle(textEl)
            const key = [br.width.toFixed(1), br.height.toFixed(1), dpr, cs.font, cs.color].join("|")
            if (key === texKey) return
            texKey = key
            const fontSize = parseFloat(cs.fontSize)
            const lineH = cs.lineHeight === "normal" ? fontSize * 1.2 : parseFloat(cs.lineHeight)
            const ls = cs.letterSpacing === "normal" ? 0 : parseFloat(cs.letterSpacing)
            const W = Math.max(1, Math.round(br.width * dpr)), H = Math.max(1, Math.round(br.height * dpr))
            const cv = document.createElement("canvas")
            cv.width = W; cv.height = H
            const ctx = cv.getContext("2d")
            ctx.scale(dpr, dpr)
            ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fontSize}px ${cs.fontFamily}`
            if ("letterSpacing" in ctx) ctx.letterSpacing = ls + "px"
            ctx.textBaseline = "alphabetic"
            const text = (textEl.textContent || "").trim()
            const m = ctx.measureText(text)
            const asc = m.fontBoundingBoxAscent ?? fontSize * 0.8
            const desc = m.fontBoundingBoxDescent ?? fontSize * 0.2
            const lines = Math.max(1, Math.round(br.height / lineH))
            const top = (br.height - lines * lineH) / 2
            const baseline = top + (lineH - (asc + desc)) / 2 + asc
            let x = 0
            if (cs.textAlign === "center") x = (br.width - m.width) / 2
            else if (cs.textAlign === "right" || cs.textAlign === "end") x = br.width - m.width
            ctx.fillStyle = "#fff"
            ctx.fillText(text, x, baseline)
            gl.bindTexture(gl.TEXTURE_2D, tex)
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv)
        }
        const draw = () => {
            if (!alive) return
            if (!textEl || !document.contains(textEl)) { textEl = findText(props.target); texKey = "" }
            const cr = host.getBoundingClientRect()
            if (!cr.width || !textEl) return
            const dpr = Math.min(window.devicePixelRatio || 1, 2)
            const W = Math.round(cr.width * dpr), H = Math.round(cr.height * dpr)
            if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
            const br = textEl.getBoundingClientRect()
            rebuild(br, dpr)
            const bg = parseRGB(pageBg(host.parentElement))
            const ink = parseRGB(getComputedStyle(textEl).color)
            const dark = (bg[0] + bg[1] + bg[2]) / 3 < 0.5 ? 1 : 0
            gl.viewport(0, 0, W, H)
            gl.clearColor(0, 0, 0, 0)
            gl.clear(gl.COLOR_BUFFER_BIT)
            gl.uniform2f(U.uSize, cr.width, cr.height)
            gl.uniform1f(U.uDpr, dpr)
            gl.uniform1f(U.uRad, Math.min(props.radius, cr.height / 2))
            gl.uniform4f(U.uTexRect, br.left - cr.left, br.top - cr.top, br.width, br.height)
            gl.uniform3f(U.uBg, bg[0], bg[1], bg[2])
            gl.uniform3f(U.uInk, ink[0], ink[1], ink[2])
            gl.uniform1f(U.uDark, dark)
            gl.uniform1f(U.uEdge, Math.min(34, cr.height * 0.24))
            gl.uniform1f(U.uBend, Math.min(props.bend, cr.height * 0.14))
            gl.activeTexture(gl.TEXTURE0)
            gl.bindTexture(gl.TEXTURE_2D, tex)
            gl.uniform1i(U.uTex, 0)
            gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
        // Redraw every frame while on screen: parallax and scroll effects move the card and the name.
        let raf = 0, visible = true
        const loop = () => { raf = requestAnimationFrame(loop); if (visible) draw() }
        loop()
        const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
        io.observe(host)
        if (document.fonts) document.fonts.ready.then(() => (texKey = ""))
        return () => { alive = false; cancelAnimationFrame(raf); io.disconnect(); canvas.remove() }
    }, [props.target, props.radius, props.bend])
    return <div ref={ref} data-liquid-glass="" style={{ position: "relative", width: "100%", height: "100%", borderRadius: props.radius, overflow: "hidden" }} />
}

LiquidGlass.defaultProps = { target: "YULISSA LU", radius: 32, bend: 18 }

addPropertyControls(LiquidGlass, {
    target: { type: ControlType.String, title: "Text behind", defaultValue: "YULISSA LU" },
    radius: { type: ControlType.Number, title: "Radius", defaultValue: 32, min: 0, max: 80 },
    bend: { type: ControlType.Number, title: "Bend", defaultValue: 18, min: 0, max: 40 },
})
