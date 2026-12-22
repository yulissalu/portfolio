// Framer Physics component body (synced into Framer's Physics.tsx; imports and property controls live there).
export default function Physics(props) {
    const containerRef = React.useRef(null)

    // Same simulation as js/main.js on the GitHub site. Pills are measured only after the
    // fonts load (so the physics shapes match what is drawn), start in spots that don't
    // overlap, step on a fixed clock, and the walls follow the stage when it resizes.
    React.useEffect(() => {
        const stage = containerRef.current
        if (!stage) return
        let cancelled = false
        let cleanup = () => {}

        const start = () => {
            if (cancelled || !stage.isConnected) return
            const { Engine, World, Bodies, Body, Mouse, MouseConstraint, Composite, Bounds, Sleeping, Events } = Matter
            const engine = Engine.create({ enableSleeping: props.sleeping, gravity: { x: props.gravX, y: props.gravY } })
            engine.positionIterations = 14
            engine.velocityIterations = 10
            engine.constraintIterations = 4
            let W = stage.clientWidth, H = stage.clientHeight
            if (!W || !H) return false

            // Walls: 100px thick, just outside the stage, long enough to close the corners.
            const T = 100
            const wo = props.wallOptions || {}
            const sides = ["bottom", "top", "right", "left"]
            const walls = sides.map(() => Bodies.rectangle(0, 0, 1, 1, { isStatic: true, friction: 2 }))
            const placeWalls = () => {
                const spec = [
                    [W / 2, H + T / 2, W + 2 * T, T], [W / 2, -T / 2, W + 2 * T, T],
                    [W + T / 2, H / 2, T, H + 2 * T], [-T / 2, H / 2, T, H + 2 * T],
                ]
                walls.forEach((wall, i) => {
                    const [cx, cy, w, h] = spec[i]
                    Body.setVertices(wall, [{ x: cx - w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy - h / 2 },
                        { x: cx + w / 2, y: cy + h / 2 }, { x: cx - w / 2, y: cy + h / 2 }])
                    Body.setPosition(wall, { x: cx, y: cy })
                })
            }
            placeWalls()
            World.add(engine.world, walls.filter((_, i) => wo[sides[i]] !== false))

            // Pills: measured once, spawned at random spots that don't overlap each other.
            const els = Array.from(stage.children).filter((el) => el.id === "physics-body")
            const sizes = els.map((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height } })
            const fo = props.frictionOptions || {}, dn = props.densityOptions || {}
            const bodies = new Array(sizes.length)
            const placed = []
            const ghosts = new Set()
            const PILL = 0x0002, GHOST = 0x0004
            // biggest pills first, so the small ones fill the gaps on a small (phone) stage
            const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].w * sizes[b].h - sizes[a].w * sizes[a].h)
            order.forEach((i) => {
                const { w, h } = sizes[i]
                const free = (cx, cy) => {
                    const box = { min: { x: cx - w / 2, y: cy - h / 2 }, max: { x: cx + w / 2, y: cy + h / 2 } }
                    return !placed.some((b) => Bounds.overlaps(b.bounds, box))
                }
                let x = W / 2, y = h / 2, ok = false
                for (let t = 0; t < 60 && !ok; t++) {
                    x = Math.min(Math.max(Math.random() * (W - w) + w / 2, w / 2), W - w / 2)
                    y = Math.min(Math.max(Math.random() * (H - h) + h / 2, h / 2), H - h / 2)
                    ok = free(x, y)
                }
                // out of random luck: scan for any free spot
                for (let yy = h / 2; !ok && yy <= H - h / 2; yy += 4)
                    for (let xx = w / 2; !ok && xx <= W - w / 2; xx += 6) if (free(xx, yy)) { x = xx; y = yy; ok = true }
                const body = Bodies.rectangle(x, y, w, h, {
                    density: dn.enable === false ? 0.001 : dn.density || 0.001,
                    friction: fo.friction ?? 0.1, frictionAir: fo.frictionAir ?? 0.01, restitution: 0,
                    // rounded ends like the pills (a round pill is a circle): no snagging on corners that aren't drawn
                    chamfer: { radius: Math.max(0, Math.min(w, h) / 2 - 0.5), quality: 12 },
                    collisionFilter: { category: PILL, mask: 0xffffffff, group: 0 },
                })
                // still no room: start as a ghost that only touches the walls, solid once clear
                if (!ok) { body.collisionFilter = { category: GHOST, mask: 0x0001, group: 0 }; ghosts.add(body) }
                bodies[i] = body
                placed.push(body)
            })
            const settleGhosts = () => {
                ghosts.forEach((g) => {
                    if (bodies.some((b) => b !== g && Matter.Collision.collides(g, b))) return
                    g.collisionFilter = { category: PILL, mask: 0xffffffff, group: 0 }
                    ghosts.delete(g)
                })
            }
            World.add(engine.world, bodies)

            // Dragging. Matter's wheel/touch listeners are removed so the page still scrolls over
            // the hero; touch is re-added (passive) so a pill can be dragged on phones. The pills
            // have touch-action: none, so dragging one doesn't scroll the page.
            const mo = props.mouseOptions || {}
            let mouse = null, drag = { body: null }
            if (mo.enable !== false) {
                mouse = Mouse.create(stage)
                drag = MouseConstraint.create(engine, {
                    mouse,
                    constraint: { stiffness: mo.stiffness ?? 0.2, angularStiffness: mo.angularStiffness ?? 0, render: { visible: false } },
                })
                Composite.add(engine.world, drag)
                ;["mousewheel", "DOMMouseScroll", "wheel", "touchstart", "touchmove", "touchend"].forEach((type) =>
                    mouse.element.removeEventListener(type, mouse[type]))
                stage.addEventListener("touchstart", mouse.mousedown, { passive: true })
                stage.addEventListener("touchmove", (e) => { if (drag.body) mouse.mousemove(e) }, { passive: true })
                stage.addEventListener("touchend", (e) => { if (drag.body) mouse.mouseup(e) })
                stage.addEventListener("mouseleave", (e) => mouse.mouseup(e))
            }

            // Hard boundary: a pill that really escapes (fast fling, drag past the edge, the stage
            // shrinking) is put back inside and bounces like it would off a wall.
            const SLACK = 1.5
            const contain = (body) => {
                let bb = body.bounds
                if (bb.max.y - bb.min.y > H || bb.max.x - bb.min.x > W) {
                    const flat = Math.round(body.angle / Math.PI) * Math.PI
                    Body.rotate(body, (flat - body.angle) * 0.3)
                    Body.setAngularVelocity(body, body.angularVelocity * 0.5)
                    bb = body.bounds
                    if (bb.max.y - bb.min.y > H || bb.max.x - bb.min.x > W) { Body.setAngle(body, flat); Body.setAngularVelocity(body, 0); bb = body.bounds }
                }
                const bw = bb.max.x - bb.min.x, bh = bb.max.y - bb.min.y
                let dx = 0, dy = 0
                if (bw >= W) dx = W / 2 - (bb.min.x + bw / 2); else if (bb.min.x < -SLACK) dx = -bb.min.x; else if (bb.max.x > W + SLACK) dx = W - bb.max.x
                if (bh >= H) dy = H / 2 - (bb.min.y + bh / 2); else if (bb.min.y < -SLACK) dy = -bb.min.y; else if (bb.max.y > H + SLACK) dy = H - bb.max.y
                if (!dx && !dy) return
                Body.translate(body, { x: dx, y: dy })
                let { x: vx, y: vy } = body.velocity
                if ((dx > 0 && vx < 0) || (dx < 0 && vx > 0)) vx = 0
                if ((dy > 0 && vy < 0) || (dy < 0 && vy > 0)) vy = 0
                Body.setVelocity(body, { x: vx, y: vy })
                Sleeping.set(body, false)
                if (drag.body === body && mouse) {
                    const m = mouse.position
                    if (m.x < 0 || m.x > W || m.y < 0 || m.y > H) { mouse.button = -1; drag.body = null; drag.constraint.bodyB = null }
                }
            }

            let flow = null
            if (props.gradient) {
                try {
                    flow = createFlowPills(stage, { bodies, els, sizes, engine, drag, Events, reduced: window.matchMedia("(prefers-reduced-motion: reduce)") })
                } catch (e) { console.warn("Gradient pills disabled:", e) }
            }

            const render = (now = performance.now()) => {
                bodies.forEach((body, i) => {
                    const { w, h } = sizes[i]
                    const st = els[i].style
                    st.transform = `translate3d(${body.position.x - w / 2}px, ${body.position.y - h / 2}px, 0) rotate(${body.angle}rad)`
                })
                if (flow) flow.frame(now)
            }
            els.forEach((el) => {
                Object.assign(el.style, { top: "0px", left: "0px", transformOrigin: "50% 50%", willChange: "transform", touchAction: "none" })
            })
            render()
            els.forEach((el) => (el.style.visibility = "visible"))

            // Fixed 60Hz steps (same fall speed on 60Hz and 120Hz screens), paused off screen.
            const STEP = 1000 / 60
            let running = false, onScreen = true, last = 0, acc = 0, raf = 0
            const loop = (now) => {
                if (!running) return
                acc += Math.min(now - last, STEP * 4)
                last = now
                const w2 = stage.clientWidth, h2 = stage.clientHeight
                if (w2 && h2 && (w2 !== W || h2 !== H)) { W = w2; H = h2; placeWalls(); bodies.forEach((b) => Sleeping.set(b, false)) }
                while (acc >= STEP) { Engine.update(engine, STEP); acc -= STEP }
                bodies.forEach(contain)
                if (ghosts.size) settleGhosts()
                render(now)
                raf = requestAnimationFrame(loop)
            }
            const setRunning = () => {
                const want = onScreen && !document.hidden
                if (want && !running) { running = true; last = performance.now(); acc = 0; raf = requestAnimationFrame(loop) }
                if (!want) { running = false; cancelAnimationFrame(raf) }
            }
            const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; setRunning() })
            io.observe(stage)
            document.addEventListener("visibilitychange", setRunning)
            setRunning()

            cleanup = () => {
                running = false
                cancelAnimationFrame(raf)
                io.disconnect()
                document.removeEventListener("visibilitychange", setRunning)
                World.clear(engine.world, false)
                Engine.clear(engine)
            }
            return true
        }

        // Measure after the fonts load; if the stage isn't laid out yet (hidden breakpoint), wait.
        const ready = document.fonts ? document.fonts.ready : Promise.resolve()
        let ro = null
        ready.then(() => {
            if (cancelled) return
            if (start() === false) {
                ro = new ResizeObserver(() => { if (stage.clientWidth && stage.clientHeight) { ro.disconnect(); ro = null; start() } })
                ro.observe(stage)
            }
        })
        return () => { cancelled = true; if (ro) ro.disconnect(); cleanup() }
    }, [])

