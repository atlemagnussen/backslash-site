// Canvas textures for the post cards. Colors follow the blog's "ash" palette.
import * as THREE from "three"

export const ash = {
    bg: "#161616",
    bg2: "#1e1e1e",
    bg3: "#262626",
    fg: "#d8d8d8",
    dim: "#a0a0a0",
    muted: "#6a6a6a",
    accent: "#e06c5a",
    accent2: "#9fbf8a",
    code: "#101010",
    border: "#2c2c2c",
}

export const FONT = '"Geist Mono Variable", ui-monospace, monospace'
export const CARD_W = 1280
export const CARD_H = 800

/** Word-wrap to at most maxLines; the last line gets an ellipsis if text was cut. */
function wrap(ctx, text, maxW, maxLines) {
    const lines = []
    let line = ""
    for (const word of text.split(/\s+/).filter(Boolean)) {
        const test = line ? `${line} ${word}` : word
        if (ctx.measureText(test).width > maxW && line) {
            lines.push(line)
            line = word
        } else line = test
    }
    if (line) lines.push(line)
    if (lines.length <= maxLines) return lines
    const out = lines.slice(0, maxLines)
    let last = out[maxLines - 1]
    while (ctx.measureText(last + "…").width > maxW && last.length) last = last.slice(0, -1)
    out[maxLines - 1] = last.trimEnd() + "…"
    return out
}

function clip(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text
    while (text.length && ctx.measureText(text + "…").width > maxW) text = text.slice(0, -1)
    return text + "…"
}

function texture(canvas, renderer) {
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
    return tex
}

export function cardTexture(post, renderer) {
    const c = document.createElement("canvas")
    c.width = CARD_W
    c.height = CARD_H
    const ctx = c.getContext("2d")
    const pad = 64
    const inner = CARD_W - pad * 2

    ctx.fillStyle = ash.bg2
    ctx.fillRect(0, 0, CARD_W, CARD_H)

    // title bar: the prompt path, as on the blog's post header
    ctx.fillStyle = ash.bg3
    ctx.fillRect(0, 0, CARD_W, 72)
    ctx.font = `400 26px ${FONT}`
    ctx.textBaseline = "middle"
    const user = "atle@backslash"
    const path = `:~/posts/${post.category}/${post.slug}$`
    ctx.fillStyle = ash.accent2
    ctx.fillText(user, pad, 37)
    ctx.fillStyle = ash.muted
    ctx.fillText(clip(ctx, path, inner - ctx.measureText(user).width), pad + ctx.measureText(user).width, 37)

    // category
    ctx.textBaseline = "alphabetic"
    let y = 150
    ctx.font = `500 26px ${FONT}`
    ctx.fillStyle = ash.accent
    ctx.fillText(`[ ${post.category} ]`, pad, y)

    // title
    y += 78
    ctx.font = `650 60px ${FONT}`
    ctx.fillStyle = ash.fg
    for (const l of wrap(ctx, post.title, inner, 2)) {
        ctx.fillText(l, pad, y)
        y += 72
    }

    // description
    y += 6
    ctx.font = `400 30px ${FONT}`
    ctx.fillStyle = ash.dim
    for (const l of wrap(ctx, post.description, inner, 3)) {
        ctx.fillText(l, pad, y)
        y += 42
    }

    // first code block, as a small terminal
    const footer = CARD_H - 56
    const boxTop = y + 10
    const boxH = Math.min(footer - 50 - boxTop, post.code.length * 34 + 26)
    if (post.code.length && boxH > 50) {
        ctx.fillStyle = ash.code
        ctx.fillRect(pad, boxTop, inner, boxH)
        ctx.strokeStyle = ash.border
        ctx.lineWidth = 2
        ctx.strokeRect(pad, boxTop, inner, boxH)
        ctx.font = `400 24px ${FONT}`
        let cy = boxTop + 42
        for (const raw of post.code) {
            if (cy > boxTop + boxH - 16) break
            const isCmd = raw.startsWith("$ ")
            ctx.fillStyle = isCmd ? ash.fg : ash.muted
            ctx.fillText(clip(ctx, raw.replace(/\t/g, "    "), inner - 48), pad + 24, cy)
            cy += 34
        }
    }

    // footer: stat line
    ctx.font = `400 24px ${FONT}`
    ctx.fillStyle = ash.muted
    const tags = post.tags.slice(0, 4).map(t => `#${t.replace(/\s+/g, "-")}`).join(" ")
    ctx.fillText(clip(ctx, `${post.date ?? "----------"}  ·  ${post.minutes} min  ${tags ? "·  " + tags : ""}`, inner), pad, footer)

    return texture(c, renderer)
}

/** Small text plate, e.g. the year markers on the timeline rail. */
export function labelTexture(text, renderer, { color = ash.muted, size = 64, w = 512, h = 128 } = {}) {
    const c = document.createElement("canvas")
    c.width = w
    c.height = h
    const ctx = c.getContext("2d")
    ctx.font = `500 ${size}px ${FONT}`
    ctx.textBaseline = "middle"
    ctx.fillStyle = color
    ctx.fillText(text, 8, h / 2)
    return texture(c, renderer)
}
