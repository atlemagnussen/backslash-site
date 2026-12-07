// UFOs and small ships that fly through the scene now and then.
// They pass through cards (the card wobbles), and some UFOs stop to beam up the current post.
import * as THREE from "three"
import { ash } from "./textures.js"

const rand = (a, b) => a + Math.random() * (b - a)
const glow = (color, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) })
const easeOut = x => 1 - (1 - x) ** 2
const easeIn = x => x * x

// shared geometry and materials; per-flyer materials are marked userData.own and disposed with the flyer
const geo = {
    hull: new THREE.SphereGeometry(1, 32, 16),
    dome: new THREE.SphereGeometry(0.45, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    rim: new THREE.TorusGeometry(1, 0.05, 8, 48),
    bulb: new THREE.SphereGeometry(0.07, 8, 6),
    beam: new THREE.ConeGeometry(1.3, 3.2, 32, 1, true),
    body: new THREE.CylinderGeometry(0.18, 0.28, 2, 12),
    nose: new THREE.ConeGeometry(0.18, 0.7, 12),
    canopy: new THREE.SphereGeometry(0.16, 12, 8),
    wing: new THREE.BoxGeometry(2.2, 0.05, 0.7),
    tip: new THREE.BoxGeometry(0.12, 0.08, 0.5),
    fin: new THREE.BoxGeometry(0.05, 0.5, 0.5),
    engine: new THREE.SphereGeometry(0.2, 12, 8),
}
const mat = {
    metal: new THREE.MeshStandardMaterial({ color: "#a8adb4", metalness: 0.35, roughness: 0.35 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: "#5a5a5a", metalness: 0.4, roughness: 0.4 }),
    hull: new THREE.MeshStandardMaterial({ color: "#c8c8c8", metalness: 0.6, roughness: 0.35 }),
    dome: new THREE.MeshStandardMaterial({ color: ash.accent2, emissive: ash.accent2, emissiveIntensity: 0.7, transparent: true, opacity: 0.85, roughness: 0.1 }),
    canopy: new THREE.MeshStandardMaterial({ color: "#6fa8c8", emissive: "#2a4a5a", metalness: 0.2, roughness: 0.05 }),
    tip: glow(ash.accent, 2.5),
    engine: glow("#ffb080", 3),
}
const BULB_COLORS = [ash.accent, ash.accent2, "#e8c070", "#80b0e0"].map(c => new THREE.Color(c))

/** Tractor beam: bright at the saucer, fading toward the ground, with moving scan bands. */
function beamMaterial() {
    return new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color(ash.accent2) }, opacity: { value: 0 }, time: { value: 0 } },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            uniform vec3 color;
            uniform float opacity;
            uniform float time;
            varying vec2 vUv;
            void main() {
                // With MSAA, varyings are extrapolated at triangle edges, so vUv.y can dip below 0.
                // pow() of a negative is NaN, and the bloom pass smears one NaN over the whole screen.
                float y = clamp(vUv.y, 0.0, 1.0);
                float fade = y * sqrt(y);
                float bands = 0.75 + 0.25 * sin(y * 40.0 + time * 8.0);
                gl_FragColor = vec4(color * fade * bands * opacity, 1.0);
            }`,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
    })
}

function own(m) {
    m.userData.own = true
    return m
}

function makeUfo() {
    const obj = new THREE.Group()
    const hull = new THREE.Mesh(geo.hull, mat.metal)
    hull.scale.set(1, 0.22, 1)
    const dome = new THREE.Mesh(geo.dome, mat.dome)
    dome.position.y = 0.12
    const rim = new THREE.Mesh(geo.rim, mat.darkMetal)
    rim.rotation.x = Math.PI / 2
    const ring = new THREE.Group()
    const bulbs = []
    for (let i = 0; i < 10; i++) {
        const b = new THREE.Mesh(geo.bulb, own(new THREE.MeshBasicMaterial()))
        const a = (i / 10) * Math.PI * 2
        b.position.set(Math.sin(a) * 0.92, -0.03, Math.cos(a) * 0.92)
        ring.add(b)
        bulbs.push(b)
    }
    // apex at the hull, opening downward
    const beam = new THREE.Mesh(geo.beam, own(beamMaterial()))
    beam.position.y = -1.6
    beam.visible = false
    obj.add(hull, dome, rim, ring, beam)
    obj.scale.setScalar(0.7)
    return { obj, ring, bulbs, beam, exhaust: null }
}

function makeShip() {
    const obj = new THREE.Group() // nose along +z, so lookAt() points it where it flies
    const body = new THREE.Mesh(geo.body, mat.hull)
    body.rotation.x = Math.PI / 2
    const nose = new THREE.Mesh(geo.nose, mat.hull)
    nose.rotation.x = Math.PI / 2
    nose.position.z = 1.35
    const canopy = new THREE.Mesh(geo.canopy, mat.canopy)
    canopy.position.set(0, 0.17, 0.45)
    canopy.scale.set(1, 0.7, 1.8)
    const wing = new THREE.Mesh(geo.wing, mat.hull)
    wing.position.z = -0.4
    const tips = [-1, 1].map(s => {
        const t = new THREE.Mesh(geo.tip, mat.tip)
        t.position.set(s * 1.1, 0, -0.4)
        return t
    })
    const fin = new THREE.Mesh(geo.fin, mat.hull)
    fin.position.set(0, 0.3, -0.75)
    const engine = new THREE.Mesh(geo.engine, mat.engine)
    engine.position.z = -1.05
    engine.scale.set(1, 1, 1.5)
    obj.add(body, nose, canopy, wing, ...tips, fin, engine)
    obj.scale.setScalar(0.6)
    return { obj, exhaust: engine }
}

/** A fading line behind a point, drawn additively so the tail melts into the background. */
function makeTrail(scene, color, length = 48) {
    const positions = new Float32Array(length * 3)
    const colors = new Float32Array(length * 3)
    const c = new THREE.Color(color)
    for (let i = 0; i < length; i++) {
        const k = (1 - i / length) ** 2
        colors.set([c.r * k, c.g * k, c.b * k], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3))
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3))
    g.setDrawRange(0, 0)
    const line = new THREE.Line(g, own(new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })))
    line.frustumCulled = false
    scene.add(line)
    let count = 0
    return {
        line,
        push(p) {
            positions.copyWithin(3, 0, (length - 1) * 3)
            positions.set([p.x, p.y, p.z], 0)
            count = Math.min(length, count + 1)
            g.setDrawRange(0, count)
            g.attributes.position.needsUpdate = true
        },
    }
}

/**
 * @param {object} o
 * @param {THREE.Scene} o.scene
 * @param {THREE.Camera} o.camera
 * @param {Array} o.cards      card state from main.js: { group, shake, flash, beam }
 * @param {() => number} o.focus  index of the selected card
 * @param {(i: number) => THREE.Vector3} o.cameraAt  where the camera sits when card i is selected
 * @param {number} o.cardW
 * @param {number} o.cardH
 */
// Flight paths keep this far from the camera, now and at the nearby posts it may move to:
// a hull right in front of the lens fills the screen with a grey wall.
const CLEARANCE = 7
const NEAR = [2.5, 6] // a flyer closer than this anyway shrinks away (fully gone at NEAR[0])

export function createFlyers({ scene, camera, cards, focus, cameraAt, cardW, cardH }) {
    const flyers = []
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches
    let nextSpawn = 3

    const fwd = new THREE.Vector3()
    const right = new THREE.Vector3()
    const up = new THREE.Vector3()
    const local = new THREE.Vector3()
    const tmp = new THREE.Vector3()

    const cardCenter = i => cards[i].group.getWorldPosition(new THREE.Vector3())

    /** A direction across the view, mostly sideways, so ships cross the screen rather than fly into the lens. */
    function crossDir() {
        camera.getWorldDirection(fwd)
        right.crossVectors(fwd, camera.up).normalize()
        up.crossVectors(right, fwd).normalize()
        const th = rand(0, Math.PI * 2)
        return new THREE.Vector3()
            .addScaledVector(right, Math.cos(th))
            .addScaledVector(up, Math.sin(th) * 0.6)
            .addScaledVector(fwd, rand(-0.35, 0.35))
            .normalize()
    }

    /** Closest any of the curves gets to the camera, or to where it would be for posts near the selected one. */
    function clearance(curves) {
        const f = focus()
        const eyes = [camera.position.clone()]
        for (let i = Math.max(0, f - 3); i <= Math.min(cards.length - 1, f + 3); i++) eyes.push(cameraAt(i))
        let min = Infinity
        for (const c of curves)
            for (let k = 0; k <= 80; k++) {
                const p = c.getPointAt(k / 80)
                for (const e of eyes) min = Math.min(min, p.distanceToSquared(e))
            }
        return Math.sqrt(min)
    }

    /** make() returns a route ({ curves, ... }); retry until it stays clear of the camera, else keep the best. */
    function clearRoute(make) {
        let best = null
        let bestClear = -1
        for (let n = 0; n < 24; n++) {
            const route = make()
            const c = clearance(route.curves)
            if (c >= CLEARANCE) return route
            if (c > bestClear) [best, bestClear] = [route, c]
        }
        return best
    }

    /** A wavy path that goes exactly through `through`. */
    function pathThrough(through, length = 32) {
        const dir = crossDir()
        const jitter = () => new THREE.Vector3(rand(-3, 3), rand(-2, 2), rand(-3, 3))
        const start = through.clone().addScaledVector(dir, -length)
        const end = through.clone().addScaledVector(dir, length)
        return new THREE.CatmullRomCurve3([
            start,
            start.clone().lerp(through, 0.5).add(jitter()),
            through,
            through.clone().lerp(end, 0.5).add(jitter()),
            end,
        ])
    }

    /** Usually right through the selected card, sometimes a neighbour or the gap between. */
    function pickTarget() {
        const f = focus()
        const r = Math.random()
        if (r < 0.55) return cardCenter(f).add(new THREE.Vector3(rand(-0.6, 0.6), rand(-0.4, 0.4), 0))
        if (r < 0.85) return cardCenter(THREE.MathUtils.clamp(f + Math.round(rand(-3, 3)), 0, cards.length - 1))
        return cardCenter(f).add(new THREE.Vector3(rand(-5, 5), rand(-3, 3), rand(-5, 5)))
    }

    function spawn(kind = Math.random() < 0.45 ? "ufo" : "ship") {
        const f = {
            kind,
            t: 0,
            seed: Math.random() * 100,
            ...(kind === "ufo" ? makeUfo() : makeShip()),
        }
        if (kind === "ship") {
            f.curve = clearRoute(() => ({ curves: [pathThrough(pickTarget(), 36)] })).curves[0]
            f.duration = f.curve.getLength() / rand(18, 30)
            f.roll = Math.random() < 0.35 // barrel roll on the way
            f.trail = makeTrail(scene, "#ff9a6a")
        } else if (Math.random() < 0.5) {
            // drift straight through
            f.phase = "through"
            f.curve = clearRoute(() => ({ curves: [pathThrough(pickTarget(), 30)] })).curves[0]
            f.duration = f.curve.getLength() / rand(8, 13)
        } else {
            // come over to the selected post, beam it, leave
            const i = focus()
            const card = cards[i].group
            const hover = card.localToWorld(new THREE.Vector3(rand(-0.6, 0.6), cardH / 2 + 0.75, 0.6))
            const route = clearRoute(() => {
                const dir = crossDir()
                const exit = hover.clone().add(new THREE.Vector3(rand(-20, 20), rand(18, 30), rand(-20, 20)))
                // the last stretch into the hover point is short and at the card, so only check the rest
                const approach = new THREE.CatmullRomCurve3([hover.clone().addScaledVector(dir, -30).add(new THREE.Vector3(0, rand(2, 8), 0)), hover.clone().addScaledVector(dir, -8).add(new THREE.Vector3(0, 2, 0)), hover])
                const leave = new THREE.LineCurve3(hover.clone(), exit)
                return { approach, exit, curves: [approach, leave] }
            })
            f.phase = "approach"
            f.card = i
            f.hover = hover
            f.curve = route.approach
            f.duration = f.curve.getLength() / 12
            f.exit = route.exit
        }
        f.size = f.obj.scale.x
        f.obj.position.copy(f.curve.getPointAt(0))
        scene.add(f.obj)
        flyers.push(f)
        return f
    }

    function remove(f) {
        scene.remove(f.obj)
        if (f.trail) {
            scene.remove(f.trail.line)
            f.trail.line.geometry.dispose()
            f.trail.line.material.dispose()
        }
        f.obj.traverse(o => o.material?.userData.own && o.material.dispose())
        if (f.card != null) cards[f.card].beam = 0
        flyers.splice(flyers.indexOf(f), 1)
    }

    /** Wobble any card the flyer is passing through. */
    function collide(pos) {
        for (const c of cards) {
            if (c.group.position.distanceToSquared(pos) > 9) continue
            c.group.worldToLocal(local.copy(pos))
            if (Math.abs(local.x) < cardW / 2 + 0.2 && Math.abs(local.y) < cardH / 2 + 0.2 && Math.abs(local.z) < 0.5 && c.shake < 0.25) {
                c.shake = 1
                c.flash = 1
            }
        }
    }

    function updateUfo(f, dt, time) {
        f.ring.rotation.y += dt * 2.5
        f.bulbs.forEach((b, i) => {
            const on = Math.sin(time * 6 - i * 0.9 + f.seed) > 0.2
            b.material.color.copy(BULB_COLORS[THREE.MathUtils.euclideanModulo(i + Math.floor(time * 3), BULB_COLORS.length)]).multiplyScalar(on ? 3 : 0.3)
        })
        const bob = Math.sin(time * 2.2 + f.seed) * 0.15
        f.obj.rotation.set(Math.sin(time * 1.7 + f.seed) * 0.12, 0, Math.cos(time * 1.3 + f.seed) * 0.12)

        if (f.phase === "through" || f.phase === "approach") {
            f.t = Math.min(1, f.t + dt / f.duration)
            const k = f.phase === "approach" ? easeOut(f.t) : f.t
            f.obj.position.copy(f.curve.getPointAt(k)).y += bob
            if (f.t < 1) return
            if (f.phase === "through") return true
            f.phase = "hover"
            f.t = 0
        } else if (f.phase === "hover") {
            f.t += dt
            f.obj.position.copy(f.hover).y += bob
            const beam = Math.min(1, f.t * 2) * Math.min(1, Math.max(0, (3.6 - f.t) * 2))
            f.beam.material.uniforms.opacity.value = beam * (0.5 + Math.sin(time * 20) * 0.06)
            f.beam.material.uniforms.time.value = time
            f.beam.visible = beam > 0.01
            f.beam.scale.set(1, Math.max(beam, 0.01), 1)
            f.beam.position.y = -1.6 * beam
            cards[f.card].beam = beam
            if (f.t < 4) return
            cards[f.card].beam = 0
            f.beam.visible = false
            f.phase = "leave"
            f.t = 0
            f.curve = new THREE.LineCurve3(f.hover.clone(), f.exit)
        } else if (f.phase === "leave") {
            f.t = Math.min(1, f.t + dt / 1.6)
            f.obj.position.copy(f.curve.getPointAt(easeIn(f.t)))
            return f.t >= 1
        }
    }

    function updateShip(f, dt, time) {
        f.t = Math.min(1, f.t + dt / f.duration)
        const pos = f.curve.getPointAt(f.t)
        f.obj.position.copy(pos)
        f.obj.lookAt(tmp.copy(pos).add(f.curve.getTangentAt(f.t)))
        const roll = f.roll && f.t > 0.3 && f.t < 0.7 ? ((f.t - 0.3) / 0.4) * Math.PI * 2 : Math.sin(time * 1.5 + f.seed) * 0.35
        f.obj.rotateZ(roll)
        f.trail.push(f.exhaust.getWorldPosition(tmp))
        f.exhaust.scale.set(1, 1, 1.4 + Math.random() * 0.5)
        return f.t >= 1
    }

    return {
        spawn,
        update(dt, time) {
            nextSpawn -= dt
            if (nextSpawn <= 0) {
                nextSpawn = rand(6, 14)
                if (!reduceMotion && flyers.length < 3 && !document.hidden) spawn()
            }
            for (const f of [...flyers]) {
                const done = f.kind === "ufo" ? updateUfo(f, dt, time) : updateShip(f, dt, time)
                // the camera can still move into a path (dragging, fast navigation): shrink rather than block the view
                const near = THREE.MathUtils.smoothstep(f.obj.position.distanceTo(camera.position), NEAR[0], NEAR[1])
                f.obj.scale.setScalar(f.size * Math.max(near, 0.001))
                collide(f.obj.position)
                if (done) remove(f)
            }
        },
    }
}
