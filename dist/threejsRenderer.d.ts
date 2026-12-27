import type { FileUrl } from '.';
type ThreejsRendererOptions = {
    file: FileUrl;
    secondaryFiles: FileUrl[];
    onError(error: unknown): void;
};
/**
 * Displays a model with three.js inside `element`.
 * Follows the <model-viewer> attributes `auto-rotate`, `camera-controls` and `autoplay` when they are present on `element`.
 */
export declare class ThreejsRenderer {
    readonly element: HTMLElement;
    private readonly options;
    private disposed;
    private cleanups;
    constructor(options: ThreejsRendererOptions);
    start(): Promise<void>;
    dispose(): void;
    private runCleanups;
    private display;
}
export {};
