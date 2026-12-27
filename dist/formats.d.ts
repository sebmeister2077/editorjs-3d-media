import type { FileUrl, Viewer } from '.';
export declare const modelExtensions: string[];
export declare function getExtraAssets(extension: string): string[];
/** Picks the preferred viewer when it can render the format, otherwise the first one that can */
export declare function resolveViewer(extension: string, preferred?: Viewer): Viewer;
/** Lowercase extension without dot, ignoring query string and hash. Empty if there is none. */
export declare function getExtension(pathOrUrl: string): string;
export declare function isSafeUrl(url: string): boolean;
/**
 * Maps an url requested by a loader (ex a texture referenced inside an .mtl) to the uploaded file it refers to.
 * Files are matched by their trailing path segments, so 'textures/wood.jpg' prefers 'model/textures/wood.jpg' over 'old/wood.jpg'.
 */
export declare function resolveAssetUrl(requestedUrl: string, files: FileUrl[]): string;
