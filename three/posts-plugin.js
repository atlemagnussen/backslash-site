// Vite plugin: `import posts from "virtual:posts"` gives post metadata read from ../content/posts.
// Only metadata and a short code snippet reach the browser, not the markdown itself.
import { readdirSync, readFileSync } from "node:fs"
import { join, relative, resolve, sep } from "node:path"
import { parse as parseYaml } from "yaml"

const CONTENT = resolve(import.meta.dirname, "../content/posts")
const ID = "virtual:posts"

function walk(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap(e =>
        e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".md") ? [join(dir, e.name)] : [])
}

const plain = s => s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*_]/g, "")
    .trim()

/** First real paragraph: not a heading, code, list, directive or html. */
function firstParagraph(body) {
    const blocks = body.replace(/```[\s\S]*?```/g, "").split(/\n\s*\n/)
    for (const b of blocks) {
        const t = b.trim()
        if (!t || /^(#|:::|<|\||-|\*|\d+\.|>|!\[)/.test(t)) continue
        const p = plain(t.replace(/\n/g, " "))
        if (p.length > 20) return p
    }
    return ""
}

/** The first 7 code lines of the post, across code blocks. */
function firstCode(body) {
    return [...body.matchAll(/```[^\n]*\n([\s\S]*?)```/g)]
        .flatMap(m => m[1].split("\n").filter(l => l.trim()))
        .slice(0, 7)
}

function readPost(file) {
    const id = relative(CONTENT, file).split(sep).join("/").replace(/\.md$/, "")
    const parts = id.split("/")
    if (parts.length < 2) return null // root-level pages (index, links): same as the astro tree
    const src = readFileSync(file, "utf8")
    const fm = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
    const data = fm ? parseYaml(fm[1]) ?? {} : {}
    const body = fm ? src.slice(fm[0].length) : src
    const date = data.date ? new Date(data.date) : null
    return {
        id,
        category: parts[0],
        slug: parts.at(-1),
        title: data.title ?? body.match(/^#\s+(.+)$/m)?.[1].trim() ?? parts.at(-1),
        description: data.description ?? firstParagraph(body),
        date: date && !isNaN(date) ? date.toISOString().slice(0, 10) : null,
        tags: (data.tag ?? []).map(String),
        minutes: Math.max(1, Math.round(body.split(/\s+/).length / 200)),
        code: firstCode(body),
    }
}

/** Newest first; undated posts last. */
export function loadPosts() {
    return walk(CONTENT).map(readPost).filter(Boolean)
        .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.id.localeCompare(b.id))
}

export function posts() {
    const resolved = "\0" + ID
    return {
        name: "backslash-posts",
        resolveId: id => (id === ID ? resolved : undefined),
        load(id) {
            if (id !== resolved) return
            return `export default ${JSON.stringify(loadPosts())}`
        },
        configureServer(server) {
            server.watcher.add(CONTENT)
            const reload = file => {
                if (!file.startsWith(CONTENT)) return
                const mod = server.moduleGraph.getModuleById(resolved)
                if (mod) server.moduleGraph.invalidateModule(mod)
                server.ws.send({ type: "full-reload" })
            }
            for (const ev of ["add", "change", "unlink"]) server.watcher.on(ev, reload)
        },
    }
}
