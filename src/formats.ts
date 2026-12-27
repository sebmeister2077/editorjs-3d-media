import type { FileUrl, Viewer } from '.'

type FormatInfo = {
    /** Viewers able to render the format, preferred one first */
    viewers: Viewer[]
    /** Extensions of the separate files (textures, materials, buffers) a model of this format may reference */
    extraAssets: string[]
}

const textures = ['jpg', 'jpeg', 'png', 'webp']

const formats: Record<string, FormatInfo> = {
    glb: { viewers: ['modelviewer', 'threejs'], extraAssets: [] },
    gltf: { viewers: ['modelviewer', 'threejs'], extraAssets: ['bin', ...textures] },
    obj: { viewers: ['threejs'], extraAssets: ['mtl', ...textures] },
    fbx: { viewers: ['threejs'], extraAssets: textures },
    stl: { viewers: ['threejs'], extraAssets: [] },
    '3mf': { viewers: ['threejs'], extraAssets: [] },
    usdz: { viewers: ['threejs'], extraAssets: [] },
}

export const modelExtensions = Object.keys(formats)

export function getExtraAssets(extension: string): string[] {
    return formats[extension]?.extraAssets ?? []
}

/** Picks the preferred viewer when it can render the format, otherwise the first one that can */
export function resolveViewer(extension: string, preferred?: Viewer): Viewer {
    const viewers = formats[extension]?.viewers ?? ['modelviewer']
    return preferred && viewers.includes(preferred) ? preferred : viewers[0]
}

/** Lowercase extension without dot, ignoring query string and hash. Empty if there is none. */
export function getExtension(pathOrUrl: string): string {
    const fileName = toSegments(pathOrUrl).pop() ?? ''
    return fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : ''
}

export function isSafeUrl(url: string): boolean {
    try {
        return ['http:', 'https:', 'blob:', 'data:', 'file:'].includes(new URL(url, document.baseURI).protocol)
    } catch {
        return false
    }
}

/**
 * Maps an url requested by a loader (ex a texture referenced inside an .mtl) to the uploaded file it refers to.
 * Files are matched by their trailing path segments, so 'textures/wood.jpg' prefers 'model/textures/wood.jpg' over 'old/wood.jpg'.
 */
export function resolveAssetUrl(requestedUrl: string, files: FileUrl[]): string {
    if (requestedUrl.startsWith('data:') || files.some((file) => file.url === requestedUrl)) return requestedUrl

    const requested = toSegments(requestedUrl)
    let bestMatch: FileUrl | undefined
    let bestScore = 0
    for (const file of files) {
        const candidate = toSegments(file.name ?? file.url)
        let score = 0
        while (
            score < Math.min(candidate.length, requested.length) &&
            candidate[candidate.length - 1 - score] === requested[requested.length - 1 - score]
        ) {
            score++
        }
        if (score > bestScore) {
            bestMatch = file
            bestScore = score
        }
    }
    return bestMatch?.url ?? requestedUrl
}

function toSegments(pathOrUrl: string): string[] {
    let path = pathOrUrl.replace(/[?#].*$/, '')
    try {
        path = decodeURIComponent(path)
    } catch {
        // not percent-encoded, use as is
    }
    // Exporters running on Windows write paths with backslashes
    return path
        .replace(/\\/g, '/')
        .toLowerCase()
        .split('/')
        .filter((segment) => segment && segment !== '.')
}
