import type { BlockTool, PasteEvent, PasteConfig, ToolboxConfig } from '@editorjs/editorjs';
import type { BlockToolConstructorOptions, MenuConfig } from '@editorjs/editorjs/types/tools';
import './index.css';
export type Media3DData<Attributes extends Record<string, any> = {}, Type extends "threejs" | "modelviewer" | undefined = undefined> = {
    caption: string;
    /**
     * Additional attributes to add to the 3D viewer element. Use `false` to remove a default one (ex `{ 'auto-rotate': false }`)
     */
    attributes?: Attributes;
    secondaryFiles?: FileUrl[];
} & (Type extends undefined ? (ThreeJSData | ModelViewerData) : Type extends "modelviewer" ? ModelViewerData : Type extends "threejs" ? ThreeJSData : {});
type ModelViewerData = {
    file: FileUrl;
} & {
    viewer: 'modelviewer';
};
type ThreeJSData = {
    file: FileUrl;
} & {
    viewer: 'threejs';
};
export type Viewer = 'threejs' | 'modelviewer';
export type ViewerStyle = Partial<CSSStyleDeclaration> & {
    [variable: `--${string}`]: string;
};
export type Media3DConfig = Partial<Media3DLocalConfig>;
export type Media3DLocalConfig<Attributes = {}> = {
    /** Custom styles for 3D viewer element, including CSS variables
     * @example { width: '100%', height: '400px', borderRadius: '8px', '--poster-color': '#eee' }
     */
    viewerStyle?: ViewerStyle;
    /**
     * Allowed 3d model extensions, without dot. Their respective extra asset extensions will be automatically detected and allowed.
     * Supported: glb, gltf, obj, fbx, stl, 3mf and usdz (experimental). All except glb and gltf are displayed with threejs.
     * @example ['glb','gltf','obj','fbx','stl','3mf']
     * @default ['glb']
     */
    formatsAllowed: string[];
    /**
     * Preferred viewer, used for pasted urls and when `uploadFiles` does not return one.
     * Formats which the preferred viewer cannot display use the other viewer.
     * @default 'modelviewer'
     */
    viewer?: Viewer;
    /**
     * Function to upload files to server. Must return the url of the main file.
     * Optionally can return the viewer type and other attributes to add to the 3D viewer element.
     */
    uploadFiles?(mainFile: File, secondaryFiles: File[]): Promise<{
        mainFile: FileUrl;
        /**
         * Viewer to display the model with. Chosen based on the file format if omitted.
         */
        viewer?: Viewer;
        /**
         * Secondary files required for the 3D model (like .mtl for .obj, .jpgs). This is usually textures and material files.
         * The threejs viewer finds them by `name`, or by the file name in the url if there is no name.
         * The modelviewer viewer ignores them: keep the relative paths between files on your server, or adjust the paths in the .gltf file.
         */
        secondaryFiles?: FileUrl[];
        /**
         * Other attributes to add to the 3D viewer element
         * modelviewer docs: https://modelviewer.dev/docs/
         * @example for modelviewer { poster: 'path/to/poster.jpg', 'ios-src': 'path/to/model.usdz' }
        */
        otherAttributes?: Attributes;
    }>;
    /**
     * Validate file before upload
     * @return true if valid, false or string with error message if not valid
    */
    validateFile?(file: File): boolean | string;
    /**
     * Enable caption below 3D viewer
      * @default true
    */
    enableCaption: boolean;
    /**
     * Custom loader element while uploading
     * @param mainFile {File}
    */
    customLoaderElement?(mainFile: File): HTMLElement;
    /**
      * Automatically open file picker on first render when there is no data
      * @default true
      */
    autoOpenFilePicker?: boolean;
    /**
     * Enable download button for 3D models. The button is only displayed in read-only mode.
     * @default false
    */
    enableDownload: boolean;
    /**
     * Custom action for the download button, replaces the default download of the main file.
     */
    onDownload?(data: Media3DData): void;
    /**
     * Start with the 3D viewers hidden while editing, to keep documents with many models fast.
     * Each viewer can be shown or hidden from the block settings menu.
     * @default false
     */
    hideViewerInEditMode?: boolean;
    /**
     * Allow importing threejs, which only happens when a model needs it.
     * Set to false in case you dont want to use threejs at all.
     * @example
     * prepareThreejsImport: true will dynamically import threejs when needed.
     * prepareThreejsImport: false will disable threejs viewer.
     * @default true
     */
    prepareThreejsImport?: boolean;
};
export type FileUrl = {
    url: string;
    /**
     * File extension without dot
     * e.g. 'glb', 'gltf', 'usdz' , 'jpg', 'png'
     */
    extension: string;
    /**
     * Name or relative path the 3D model uses to reference this file, e.g. 'textures/wood.png'.
     * Only needed for secondary files when the url does not end with the original file name.
     */
    name?: string;
};
export default class Editorjs360MediaBlock implements BlockTool {
    private _data;
    private config;
    private api;
    private wrapperElement;
    private captionElement?;
    private block;
    private readOnly;
    private _isFirstRender;
    private _filePickerTimeoutId;
    private _autoOpenPickerTimeoutMs;
    private _modelViewerMissingTimeoutMs;
    private threejsRenderer;
    private isViewerHidden;
    /** The user is choosing another model. The current one stays saved until the new one is uploaded */
    private isReplacing;
    private isDestroyed;
    constructor({ data, config, api, readOnly, block }: BlockToolConstructorOptions<Media3DData, Media3DLocalConfig>);
    static get isReadOnlySupported(): boolean;
    get isInline(): boolean;
    set data(data: Media3DData);
    get data(): Media3DData;
    static get toolbox(): ToolboxConfig;
    save(block: HTMLElement): Media3DData;
    render(): HTMLElement | Promise<HTMLElement>;
    private get CSS();
    renderSettings(): MenuConfig;
    validate(blockData: Media3DData): boolean;
    static get pasteConfig(): PasteConfig | undefined;
    onPaste?(event: PasteEvent): void;
    destroy(): void;
    private cancelAutoOpenPicker;
    private disposeThreejsRenderer;
    private setViewerHidden;
    private setReplacing;
    private getFileExtension;
    private showError;
    private handleFilesSelected;
    private renderUploadButtons;
    private drawCancelReplaceButton;
    private drawUploadButton;
    private renderLoadingElement;
    private drawViewer;
    private drawModelViewer;
    /** Without the library <model-viewer> is an unknown element, which displays nothing */
    private warnIfModelViewerIsMissing;
    private drawThreejsViewer;
    private applyViewerStyle;
    private applyAttributes;
    private handleViewerError;
    private drawErrorElement;
    private drawHiddenViewerPlaceholder;
    private drawCaptionElement;
    private drawDownloadButton;
}
export {};
