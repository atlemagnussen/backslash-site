import * as THREE from "three"
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js"
import { RenderPass } from "three/addons/postprocessing/RenderPass.js"
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js"
import { OutputPass } from "three/addons/postprocessing/OutputPass.js"
import "@fontsource-variable/geist-mono"
import posts from "virtual:posts"
import { createFlyers } from "./flyers.js"
import { ash, FONT, CARD_W, CARD_H, cardTexture, labelTexture } from "./textures.js"
import "./style.css"

// deployed under the blog at /3d/, so post links stay on the site; the dev server links to the live blog
const BLOG = import.meta.env.DEV ? "https://blog.logout.work" : ""
const postUrl = p => `${BLOG}/posts/${p.id}`

// Timeline helix: post 0 (newest) at the top, each older post a step around and down.
const R = 11
const STEP_A = 0.46
const STEP_Y = 0.95
const CW = 4.2
const CH = CW * (CARD_H / CARD_W)
const FOV = 45

const angleOf = i => i * STEP_A
const yOf = i => -i * STEP_Y
const onHelix = (i, r = R, dy = 0) => new THREE.Vector3(Math.sin(angleOf(i)) * r, yOf(i) + dy, Math.cos(angleOf(i)) * r)

// --- renderer, scene ------------------------------------------------------

const canvas = document.querySelector("#scene")
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setSize(innerWidth, innerHeight)

const scene = new THREE.Scene()
scene.background = new THREE.Color(ash.bg)
scene.fog = new THREE.FogExp2(ash.bg, 0.028)
// only the flyers use lit materials; cards are unlit
scene.add(new THREE.HemisphereLight("#ffffff", "#303030", 1.4))
const sun = new THREE.DirectionalLight("#ffffff", 2)
sun.position.set(6, 10, 8)
scene.add(sun)

const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.1, 200)

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { samples: 4, type: THREE.HalfFloatType }))
composer.addPass(new RenderPass(scene, camera))
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.7, 0.5, 0.8)
composer.addPass(bloom)
composer.addPass(new OutputPass())

// The canvas text needs the font before it is drawn.
await document.fonts.load(`650 60px ${FONT}`)
await document.fonts.load(`400 30px ${FONT}`)

// --- cards ------------------------------------------------------------------

const cardGeo = new THREE.PlaneGeometry(CW, CH)
const backGeo = new THREE.BoxGeometry(CW + 0.08, CH + 0.08, 0.06)
const edgeGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(CW + 0.08, CH + 0.08))
const accent = new THREE.Color(ash.accent)

const cards = posts.map((post, i) => {
    const group = new THREE.Group()
    const pos = onHelix(i)
    group.position.copy(pos)
    group.lookAt(pos.x * 2, pos.y, pos.z * 2) // face outward

    const back = new THREE.Mesh(backGeo, new THREE.MeshBasicMaterial({ color: "#0c0c0c" }))
    back.position.z = -0.04
    const face = new THREE.Mesh(cardGeo, new THREE.MeshBasicMaterial({ map: cardTexture(post, renderer) }))
    face.userData.index = i
    const edge = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0 }))
    edge.position.z = 0.001
    group.add(back, face, edge)
    scene.add(group)
    // shake/flash: a flyer passed through; beam: a UFO is beaming it up (0..1)
    return { post, group, face, edge, hover: 0, shake: 0, flash: 0, beam: 0, lift: 0, basePos: pos.clone(), baseQuat: group.quaternion.clone() }
})
const faces = cards.map(c => c.face)
const flyers = createFlyers({ scene, camera, cards, focus: () => target, cameraAt: i => cameraAt(i), cardW: CW, cardH: CH })

// --- timeline rail and year markers ----------------------------------------

{
    const pts = []
    const last = posts.length - 1
    for (let s = -0.5; s <= last + 0.5; s += 0.05) pts.push(onHelix(s, R, -CH / 2 - 0.45))
    const rail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#3a3a3a" }))
    scene.add(rail)

    const tickGeo = new THREE.SphereGeometry(0.05, 8, 8)
    const tickMat = new THREE.MeshBasicMaterial({ color: ash.muted })
    let year = null
    posts.forEach((p, i) => {
        const tick = new THREE.Mesh(tickGeo, tickMat)
        tick.position.copy(onHelix(i, R, -CH / 2 - 0.45))
        scene.add(tick)

        const y = p.date?.slice(0, 4) ?? "????"
        if (y === year) return
        year = y
        const plate = new THREE.Mesh(
            new THREE.PlaneGeometry(1.6, 0.4),
            new THREE.MeshBasicMaterial({ map: labelTexture(`── ${y}`, renderer), transparent: true, depthWrite: false }),
        )
        const at = onHelix(i, R, -CH / 2 - 0.8)
        plate.position.copy(at)
        plate.lookAt(at.x * 2, at.y, at.z * 2)
        plate.translateX(-CW / 2 + 0.8)
        scene.add(plate)
    })
}

// --- the backslash through the middle --------------------------------------

const spineH = posts.length * STEP_Y + 60 // ends fade out in the fog
const spine = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, spineH, 0.12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(ash.accent).multiplyScalar(1.6) }),
)
spine.position.y = yOf(posts.length / 2)
spine.rotation.z = 0.22
const spineHolder = new THREE.Group()
spineHolder.add(spine)
scene.add(spineHolder)

// --- dust -------------------------------------------------------------------

const dust = (() => {
    const n = 1800
    const arr = new Float32Array(n * 3)
    const top = 8
    const bottom = yOf(posts.length) - 8
    for (let i = 0; i < n; i++) {
        const r = 4 + Math.random() * 45
        const a = Math.random() * Math.PI * 2
        arr.set([Math.sin(a) * r, bottom + Math.random() * (top - bottom), Math.cos(a) * r], i * 3)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3))
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: "#5a5a5a", size: 0.06, sizeAttenuation: true }))
    scene.add(pts)
    return pts
})()

// --- navigation state -------------------------------------------------------

let target = 0 // index of the selected post
let t = 0 // animated position along the helix
let yaw = 0 // drag offsets, spring back to 0
let pitch = 0
let hovered = -1
let autoplay = null

const hud = {
    prompt: document.querySelector("#prompt"),
    count: document.querySelector("#count"),
    cats: document.querySelector("#cats"),
    play: document.querySelector("#play"),
}

const categories = [...new Set(posts.map(p => p.category))].sort()
for (const cat of categories) {
    const b = document.createElement("button")
    b.textContent = cat
    b.dataset.cat = cat
    b.addEventListener("click", () => {
        // next post in this category, after the current one (wraps)
        for (let k = 1; k <= posts.length; k++) {
            const i = (target + k) % posts.length
            if (posts[i].category === cat) return go(i)
        }
    })
    hud.cats.append(b)
}

function go(i) {
    target = Math.max(0, Math.min(posts.length - 1, i))
    const p = posts[target]
    hud.prompt.innerHTML = `<span class="user">atle@backslash</span>:~/posts/${p.category}/${p.slug}$ <span class="cursor"></span>`
    hud.count.textContent = `${String(target + 1).padStart(2, "0")}/${posts.length}`
    for (const b of hud.cats.children) b.classList.toggle("on", b.dataset.cat === p.category)
    history.replaceState(null, "", `#${p.id}`)
}

const open = () => window.open(postUrl(posts[target]), "_blank", "noopener")

function setAutoplay(on) {
    clearInterval(autoplay)
    autoplay = on ? setInterval(() => go((target + 1) % posts.length), 3500) : null
    hud.play.textContent = on ? "[ pause ]" : "[ play ]"
}
hud.play.addEventListener("click", () => setAutoplay(!autoplay))

// --- input --------------------------------------------------------------------

addEventListener("keydown", e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const step = { j: 1, ArrowDown: 1, ArrowRight: 1, n: 1, k: -1, ArrowUp: -1, ArrowLeft: -1, p: -1 }[e.key]
    if (step) {
        setAutoplay(false)
        go(target + step)
    } else if (e.key === "g") go(0)
    else if (e.key === "G") go(posts.length - 1)
    else if (e.key === "Enter" || e.key === "o") open()
    else if (e.key === " ") setAutoplay(!autoplay)
    else if (e.key === "u") flyers.spawn("ufo")
    else if (e.key === "s") flyers.spawn("ship")
    else return
    e.preventDefault()
})

let wheel = 0
addEventListener("wheel", e => {
    wheel += e.deltaY
    if (Math.abs(wheel) < 60) return
    setAutoplay(false)
    go(target + Math.sign(wheel))
    wheel = 0
}, { passive: true })

const pointer = new THREE.Vector2(9, 9)
const raycaster = new THREE.Raycaster()
let drag = null

canvas.addEventListener("pointerdown", e => {
    drag = { x: e.clientX, y: e.clientY, yaw, pitch, moved: false }
    canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener("pointermove", e => {
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
    if (!drag) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (Math.hypot(dx, dy) > 6) drag.moved = true
    yaw = drag.yaw - dx * 0.004
    pitch = Math.max(-4, Math.min(4, drag.pitch + dy * 0.015))
})
canvas.addEventListener("pointerup", e => {
    const d = drag
    drag = null
    if (!d) return
    if (d.moved) {
        // a horizontal swipe on touch steps through posts
        const dx = e.clientX - d.x
        if (e.pointerType !== "mouse" && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - d.y)) {
            yaw = 0
            go(target + (dx < 0 ? 1 : -1))
        }
        return
    }
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
    raycaster.setFromCamera(pointer, camera)
    const hit = raycaster.intersectObjects(faces)[0]
    if (!hit) return
    setAutoplay(false)
    const i = hit.object.userData.index
    i === target ? open() : go(i)
})
canvas.addEventListener("pointerleave", () => pointer.set(9, 9))

addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(innerWidth, innerHeight)
    composer.setSize(innerWidth, innerHeight)
})

// --- frame loop ---------------------------------------------------------------

const timer = new THREE.Timer()
timer.connect(document) // pauses while the tab is hidden
const look = new THREE.Vector3()
const wobble = new THREE.Quaternion()
const euler = new THREE.Euler()
const beamTint = new THREE.Color(ash.accent2)
const damp = (dt, rate) => 1 - Math.exp(-dt * rate)

/** Camera distance that fits the card's width on narrow screens. */
function distance() {
    const fit = (CW * 1.25) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * camera.aspect)
    return Math.max(7.5, fit)
}

/** Camera position when card i is selected, without drag or sway. */
function cameraAt(i) {
    const d = R + distance()
    return new THREE.Vector3(Math.sin(angleOf(i)) * d, yOf(i) + 0.4, Math.cos(angleOf(i)) * d)
}

function frame() {
    // no rAF timestamp: it can predate the timer's start, which gives a negative first delta
    timer.update()
    const dt = THREE.MathUtils.clamp(timer.getDelta(), 0, 0.1)
    const time = timer.getElapsed()

    t += (target - t) * damp(dt, 3.5)
    if (!drag) {
        yaw += (0 - yaw) * damp(dt, 2)
        pitch += (0 - pitch) * damp(dt, 2)
    }

    // idle sway so the scene breathes
    const swayA = Math.sin(time * 0.3) * 0.04
    const swayY = Math.sin(time * 0.23) * 0.15
    const a = angleOf(t) + yaw + swayA
    const dist = R + distance()
    camera.position.set(Math.sin(a) * dist, yOf(t) + 0.4 + pitch + swayY, Math.cos(a) * dist)
    look.copy(onHelix(t)).y += pitch * 0.3
    camera.lookAt(look)

    raycaster.setFromCamera(pointer, camera)
    hovered = drag ? -1 : (raycaster.intersectObjects(faces)[0]?.object.userData.index ?? -1)
    canvas.style.cursor = hovered < 0 ? "grab" : "pointer"

    flyers.update(dt, time)

    for (const [i, c] of cards.entries()) {
        const near = Math.max(0, 1 - Math.abs(i - t))
        c.hover += ((i === hovered ? 1 : 0) - c.hover) * damp(dt, 10)
        c.shake *= Math.exp(-dt * 2.5)
        c.flash *= Math.exp(-dt * 4)
        c.lift += (c.beam * 0.35 - c.lift) * damp(dt, 3)

        const lum = 0.25 + 0.75 * near + 0.25 * c.hover + 0.4 * c.flash
        c.face.material.color.setScalar(Math.min(1, lum)).lerp(beamTint, c.beam * 0.35)
        c.edge.material.opacity = Math.max(near, c.hover * 0.6, c.flash)
        c.group.scale.setScalar(1 + 0.03 * c.hover)

        // wobble after a fly-through, a slow float while beamed
        const w = c.shake * 0.22 * Math.sin(time * 26 + i)
        const f = c.lift * 0.08 * Math.sin(time * 3 + i)
        wobble.setFromEuler(euler.set(w * 0.6 + f, w, f * 0.5))
        c.group.quaternion.copy(c.baseQuat).multiply(wobble)
        c.group.position.copy(c.basePos).y += c.lift
    }

    spineHolder.rotation.y = time * 0.08
    dust.rotation.y = time * 0.01

    composer.render()
    requestAnimationFrame(frame)
}

// deep link: #linux/dms-niri
const linked = posts.findIndex(p => p.id === decodeURIComponent(location.hash.slice(1)))
go(Math.max(0, linked))
t = target
document.body.classList.add("ready")
frame()
