import type { BlockTool, PasteEvent, PasteConfig, ToolboxConfig, API, BlockAPI } from '@editorjs/editorjs'
import type { BlockToolConstructorOptions, FilePasteEventDetail, MenuConfig, PatternPasteEventDetail } from '@editorjs/editorjs/types/tools';
import { IconCross, IconGlobe, IconHidden, IconReplace } from '@codexteam/icons'
import './index.css';
import { DownloadIcon, UploadIcon, } from './icons';
import { getExtension, getExtraAssets, isSafeUrl, modelExtensions, resolveViewer } from './formats';
import { ThreejsRenderer } from './threejsRenderer';

export type Media3DData<Attributes extends Record<string, any> = {}, Type extends "threejs" | "modelviewer" | undefined = undefined> = {
    caption: string;
    /**
     * Additional attributes to add to the 3D viewer element. Use `false` to remove a default one (ex `{ 'auto-rotate': false }`)
     */
    attributes?: Attributes;
    secondaryFiles?: FileUrl[];
} & (Type extends undefined ? (ThreeJSData | ModelViewerData) :
    Type extends "modelviewer" ? ModelViewerData :
    Type extends "threejs" ? ThreeJSData : {})

type ModelViewerData = {
    file: FileUrl
} & { viewer: 'modelviewer' };

type ThreeJSData = {
    file: FileUrl;
} & { viewer: 'threejs' };

export type Viewer = 'threejs' | 'modelviewer';

export type ViewerStyle = Partial<CSSStyleDeclaration> & { [variable: `--${string}`]: string };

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
        otherAttributes?: Attributes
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
}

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
}

export default class Editorjs360MediaBlock implements BlockTool {
    private _data: Media3DData;
    private config: Media3DLocalConfig;
    private api: API;
    private wrapperElement: HTMLElement;
    private captionElement?: HTMLElement;
    private block: BlockAPI;
    private readOnly: boolean;
    private _isFirstRender: boolean = true;
    private _filePickerTimeoutId: NodeJS.Timeout | null = null;
    private _autoOpenPickerTimeoutMs = 200;
    private _modelViewerMissingTimeoutMs = 5000;
    private threejsRenderer: ThreejsRenderer | null = null;
    private isViewerHidden: boolean;
    /** The user is choosing another model. The current one stays saved until the new one is uploaded */
    private isReplacing = false;
    private isDestroyed = false;

    constructor({ data, config, api, readOnly, block }: BlockToolConstructorOptions<Media3DData, Media3DLocalConfig>) {
        const defaultConfig: Media3DLocalConfig = {
            formatsAllowed: ['glb'],
            enableCaption: true,
            autoOpenFilePicker: true,
            enableDownload: false,
            hideViewerInEditMode: false,
            prepareThreejsImport: true,
        }
        this.config = { ...defaultConfig, ...config };
        this.config.formatsAllowed = this.config.formatsAllowed.map(ext => ext.replace(/^\./, '').toLowerCase());
        // Copied, as the editor passes the object of the host app
        this._data = { ...data }
        if (this._data.file?.url && !(this._data as Partial<Media3DData>).viewer) {
            (this._data as Media3DData).viewer = resolveViewer(this.getFileExtension(data.file), this.config.viewer);
        }
        this.api = api;
        this.readOnly = readOnly;
        this.block = block;
        this.isViewerHidden = !readOnly && Boolean(this.config.hideViewerInEditMode);

        this.wrapperElement = document.createElement('div');
        this.wrapperElement.classList.add(this.api.styles.block, this.CSS.wrapper);
    }

    public static get isReadOnlySupported() {
        return true;
    }

    public get isInline() {
        return false;
    }


    public set data(data: Media3DData) {
        const hasAnythingChanged = JSON.stringify(this._data) !== JSON.stringify(data);
        this._data.file = data.file ?? null;
        this._data.caption = data.caption ?? "";
        this._data.viewer = data.viewer;
        this._data.attributes = data.attributes ?? {};
        this._data.secondaryFiles = data.secondaryFiles ?? [];

        if (!hasAnythingChanged) return;
        if (this.captionElement && this.captionElement.innerText !== this._data.caption)
            this.captionElement.innerText = this._data.caption;
        this.block.dispatchChange();
    }

    public get data(): Media3DData {
        return this._data;
    }

    public static get toolbox(): ToolboxConfig {
        return {
            icon: IconGlobe,
            title: "3D Media"
        }
    }
    public save(block: HTMLElement): Media3DData {
        return this.data
    }

    public render(): HTMLElement | Promise<HTMLElement> {
        const autoOpenPicker = this.config.autoOpenFilePicker && this._isFirstRender && !this.readOnly;
        this._isFirstRender = false;
        this.disposeThreejsRenderer();
        const data = this.data;
        if (!data || !data.file || !data.file.url) {
            if (this.readOnly) {
                const noData = document.createTextNode(this.api.i18n.t('No 3D model provided'));
                this.wrapperElement.replaceChildren(noData);
                return this.wrapperElement;
            }
            this.renderUploadButtons(autoOpenPicker);
            return this.wrapperElement;
        }
        if (this.isReplacing) {
            this.renderUploadButtons();
            return this.wrapperElement;
        }

        const children: HTMLElement[] = [this.isViewerHidden ? this.drawHiddenViewerPlaceholder() : this.drawViewer(data)];
        if (this.config.enableCaption && (!this.readOnly || data.caption)) {
            this.captionElement = this.drawCaptionElement();
            children.push(this.captionElement);
        }
        const downloadButton = this.drawDownloadButton();
        if (downloadButton) children.push(downloadButton);

        this.wrapperElement.replaceChildren(...children);
        return this.wrapperElement;
    }

    private get CSS() {
        return {
            wrapper: "cdx-3d-media",
            uploadButtons: "cdx-3d-media-upload-buttons",
            uploadButton: "cdx-3d-media-upload-button",
            cancelButton: "cdx-3d-media-cancel-button",
            loader: "cdx-3d-media-loader",
            modelViewer: "cdx-3d-media-modelviewer",
            caption: "cdx-3d-media-caption",
            download: "cdx-3d-media-download",
            hiddenViewer: "cdx-3d-media-hidden-viewer",
            error: "cdx-3d-media-error",
        }
    }

    renderSettings(): MenuConfig {
        if (!this.data.file?.url || this.isReplacing) return [];
        const replaceItem = {
            icon: IconReplace,
            title: this.api.i18n.t('Replace 3D model'),
            name: 'replace-3d-model',
            closeOnActivate: true,
            onActivate: () => this.setReplacing(true),
        };
        const toggleItem = {
            icon: IconHidden,
            title: this.api.i18n.t('Hide 3D viewer'),
            name: 'toggle-3d-viewer',
            toggle: true,
            isActive: this.isViewerHidden,
            closeOnActivate: true,
            onActivate: () => this.setViewerHidden(!this.isViewerHidden),
        };
        return this.config.uploadFiles ? [replaceItem, toggleItem] : [toggleItem];
    }

    validate(blockData: Media3DData): boolean {
        // Block is not saved if it returns false
        return Boolean(blockData?.file?.url && blockData.file.url.trim() !== '' && blockData.viewer);
    }

    // public get sanitize(): SanitizerConfig | undefined {
    //     return undefined;
    // }

    // public merge?(blockData: Media3DData): void {
    //     // throw new Error('Method not implemented.');
    // }
    public static get pasteConfig(): PasteConfig | undefined {
        return {
            files: {
                extensions: modelExtensions,
            },
            // pattern where url ends with known 3D model
            patterns: {
                'model-url': new RegExp(`https?://\\S+\\.(${modelExtensions.join('|')})([?#]\\S*)?`, 'i'),
            }
        }
    }

    // this block is rendered already before paste handling btw
    public onPaste?(event: PasteEvent): void {
        this.cancelAutoOpenPicker();
        switch (event.type) {
            case 'file': {
                const { file } = (event.detail as FilePasteEventDetail);
                this.handleFilesSelected([file])
                break;
            }
            case 'pattern': {
                const { data: url } = (event.detail as PatternPasteEventDetail);
                const extension = getExtension(url);
                // A .gltf url needs no upload, so it only requires glb support
                const isAllowed = this.config.formatsAllowed.includes(extension)
                    || (extension === 'gltf' && this.config.formatsAllowed.includes('glb'));
                if (!isAllowed) {
                    this.showError(`${this.api.i18n.t('This 3D model format is not allowed')}: ${extension}`);
                    this.api.blocks.delete(this.api.blocks.getBlockIndex(this.block.id));
                    return;
                }
                this.isViewerHidden = false;
                this.data = {
                    ...this.data,
                    file: { url, extension },
                    viewer: resolveViewer(extension, this.config.viewer),
                };
                this.render();
                break;
            }
        }
    }

    public destroy(): void {
        this.isDestroyed = true;
        this.cancelAutoOpenPicker();
        this.disposeThreejsRenderer();
    }

    private cancelAutoOpenPicker() {
        if (this._filePickerTimeoutId)
            clearTimeout(this._filePickerTimeoutId);
        this._filePickerTimeoutId = null;
    }

    private disposeThreejsRenderer() {
        this.threejsRenderer?.dispose();
        this.threejsRenderer = null;
    }

    private setViewerHidden(isHidden: boolean) {
        this.isViewerHidden = isHidden;
        this.render();
    }

    private setReplacing(isReplacing: boolean) {
        this.isReplacing = isReplacing;
        this.render();
    }

    private getFileExtension(file: FileUrl): string {
        return (file.extension || getExtension(file.url)).replace(/^\./, '').toLowerCase();
    }

    private showError(message: string) {
        this.api.notifier.show({ message, style: 'error' });
    }

    private async handleFilesSelected(files: File[]) {
        if (!this.config.uploadFiles) {
            console.error("No uploadFiles function provided in config.");
            this.showError(this.api.i18n.t('Uploading 3D models is not configured'));
            return;
        }

        const validatedFiles = files.filter(file => {
            if (this.config.validateFile) {
                const validationResult = this.config.validateFile(file);
                if (validationResult !== true) {
                    const errorMessage = typeof validationResult === 'string' ? validationResult : this.api.i18n.t('Invalid file');
                    this.showError(errorMessage);
                    return false;
                }
            }
            return true;
        });
        const mainFile = validatedFiles.find(file => {
            return this.config.formatsAllowed.includes(getExtension(file.name));
        });
        if (!mainFile) {
            this.showError(this.api.i18n.t('No valid main 3D model file found'));
            return;
        }
        this.renderLoadingElement(mainFile);

        try {
            const { viewer, mainFile: mainFileUrl, secondaryFiles, otherAttributes } = await this.config.uploadFiles(mainFile, validatedFiles.filter(file => file !== mainFile));
            if (this.isDestroyed) return;

            const extension = mainFileUrl.extension || getExtension(mainFile.name);
            this.isViewerHidden = false;
            this.isReplacing = false;
            this.data = {
                ...this.data,
                file: {
                    url: mainFileUrl.url,
                    extension,
                },
                secondaryFiles: secondaryFiles,
                caption: this.data.caption || "",
                viewer: viewer ?? resolveViewer(extension.toLowerCase(), this.config.viewer),
                attributes: otherAttributes || {},
            };
        }
        catch (err) {
            this.showError(this.api.i18n.t('Error uploading 3D model'));
            console.error("Error uploading 3D model:", err);
        }
        finally {
            if (!this.isDestroyed) this.render();
        }
    }

    //#region Drawing elements

    private renderUploadButtons(autoOpenPicker: boolean = false) {
        // Models with separate textures or buffers are easiest to select as a whole folder
        const needsFolder = this.config.formatsAllowed.some(ext => getExtraAssets(ext).length > 0);
        const buttons = needsFolder
            ? [this.drawUploadButton('Select 3D model folder', 'folder'), this.drawUploadButton('Select 3D model files', 'files')]
            : [this.drawUploadButton('Select 3D model file', 'file')];
        if (autoOpenPicker) {
            this._filePickerTimeoutId = setTimeout(() => {
                // The editor calls onPaste in an idle callback, which is late on a busy page.
                // Idle callbacks run in order, so by now queueing one guarantees that onPaste could cancel this.
                window.requestIdleCallback(() => {
                    if (this._filePickerTimeoutId === null) return;
                    this._filePickerTimeoutId = null;
                    buttons[0].click();
                });
            }, this._autoOpenPickerTimeoutMs);
        }

        const container = document.createElement('div');
        container.classList.add(this.CSS.uploadButtons);
        container.append(...buttons);
        if (this.isReplacing) container.appendChild(this.drawCancelReplaceButton());
        this.wrapperElement.replaceChildren(container);
    }

    private drawCancelReplaceButton(): HTMLElement {
        const cancelButton = document.createElement('div');
        cancelButton.classList.add(this.CSS.cancelButton);
        cancelButton.title = this.api.i18n.t('Keep current 3D model');
        cancelButton.insertAdjacentHTML('beforeend', IconCross);
        cancelButton.addEventListener('click', () => this.setReplacing(false));
        return cancelButton;
    }

    private drawUploadButton(message: string, selection: 'file' | 'files' | 'folder'): HTMLElement {
        const uploadButton = document.createElement('div');
        uploadButton.classList.add(this.api.styles.button, this.CSS.uploadButton);
        uploadButton.insertAdjacentHTML('beforeend', /*html*/ UploadIcon);
        uploadButton.appendChild(document.createTextNode(this.api.i18n.t(message)));

        uploadButton.addEventListener('click', async () => {
            const fileInput = document.createElement('input');
            fileInput.type = 'file';
            fileInput.hidden = true;
            fileInput.webkitdirectory = selection === 'folder';
            fileInput.multiple = selection !== 'file';

            // This contains all extensions including extra assets for each extension
            const totalExtensionSet = new Set(this.config.formatsAllowed.flatMap(ext => [ext, ...getExtraAssets(ext)]));

            // Accept will be ignored if webkitdirectory is set to true btw
            fileInput.accept = Array.from(totalExtensionSet, ext => '.' + ext).join(',');

            fileInput.addEventListener('change', async (e) => {
                e.stopPropagation();
                fileInput.remove();
                const files = fileInput.files
                if (!files || files.length === 0) return;
                const filteredFiles = Array.from(files).filter(file => {
                    return totalExtensionSet.has(getExtension(file.name));
                });
                if (filteredFiles.length === 0) {
                    this.showError(this.api.i18n.t('No valid 3D model files selected'));
                    return;
                }
                this.handleFilesSelected(filteredFiles);
            });
            fileInput.addEventListener('cancel', () => fileInput.remove());

            document.body.appendChild(fileInput);
            fileInput.click();

        });
        return uploadButton;
    }

    private renderLoadingElement(file: File): HTMLElement {
        if (this.config.customLoaderElement) {
            const customLoader = this.config.customLoaderElement(file);
            this.wrapperElement.replaceChildren(customLoader);
            return customLoader;
        }

        const loadingElement = document.createElement('div');
        loadingElement.classList.add(this.CSS.loader);

        this.wrapperElement.replaceChildren(loadingElement);

        return loadingElement;
    }

    private drawViewer(data: Media3DData): HTMLElement {
        if (!isSafeUrl(data.file.url)) {
            return this.drawErrorElement(this.api.i18n.t('Invalid 3D model url'));
        }
        if (data.viewer === 'modelviewer') return this.drawModelViewer(data);
        if (data.viewer === 'threejs') {
            if (!this.config.prepareThreejsImport) {
                return this.drawErrorElement(this.api.i18n.t('The threejs viewer is disabled'));
            }
            return this.drawThreejsViewer(data);
        }
        return this.drawErrorElement(this.api.i18n.t('Unknown 3D viewer'));
    }

    private drawModelViewer(data: Media3DData): HTMLElement {
        const viewerElement = document.createElement('model-viewer');
        viewerElement.classList.add(this.CSS.modelViewer);
        this.applyViewerStyle(viewerElement);
        this.applyAttributes(viewerElement, { src: data.file.url, alt: this.api.i18n.t('A 3D model') }, data.attributes);
        viewerElement.addEventListener("error", (e) => this.handleViewerError(viewerElement, e));
        this.warnIfModelViewerIsMissing(viewerElement);
        return viewerElement;
    }

    /** Without the library <model-viewer> is an unknown element, which displays nothing */
    private warnIfModelViewerIsMissing(viewerElement: HTMLElement) {
        if (customElements.get('model-viewer')) return;
        const isDefined = customElements.whenDefined('model-viewer');
        const timeoutId = setTimeout(() => {
            if (!viewerElement.isConnected) return;
            console.warn("<model-viewer> is not defined. Load '@google/model-viewer' to display .glb and .gltf models, or set the 'viewer' config to 'threejs'.");
            const message = this.drawErrorElement(this.api.i18n.t('The model-viewer library is not loaded'));
            // Not a content change, keep it from triggering the editor's onChange
            message.dataset.mutationFree = 'true';
            viewerElement.appendChild(message);
            isDefined.then(() => message.remove());
        }, this._modelViewerMissingTimeoutMs);
        isDefined.then(() => clearTimeout(timeoutId));
    }

    private drawThreejsViewer(data: Media3DData): HTMLElement {
        const renderer = new ThreejsRenderer({
            file: { ...data.file, extension: this.getFileExtension(data.file) },
            secondaryFiles: data.secondaryFiles ?? [],
            onError: (error) => this.handleViewerError(renderer.element, error),
        });
        this.threejsRenderer = renderer;
        this.applyViewerStyle(renderer.element);
        this.applyAttributes(renderer.element, { 'aria-label': this.api.i18n.t('A 3D model') }, data.attributes);
        renderer.start();
        return renderer.element;
    }

    private applyViewerStyle(element: HTMLElement) {
        Object.entries(this.config.viewerStyle ?? {}).forEach(([name, value]) => {
            // CSS variables cannot be assigned as properties
            if (name.startsWith('--')) element.style.setProperty(name, String(value));
            else Object.assign(element.style, { [name]: value });
        });
    }

    private applyAttributes(element: HTMLElement, defaults: Record<string, string>, attributes: Record<string, any> = {}) {
        const allAttributes = { 'auto-rotate': true, 'camera-controls': true, ...defaults, ...attributes };
        Object.entries(allAttributes).forEach(([name, value]) => {
            // Attributes come from saved data, which must not be able to run scripts
            if (/^on/i.test(name) || value === false || value === null || value === undefined) return;
            // These extend the styles of the viewer instead of replacing them
            if (/^class$/i.test(name)) element.classList.add(...String(value).split(/\s+/).filter(Boolean));
            else if (/^style$/i.test(name)) element.style.cssText += `;${value}`;
            else element.setAttribute(name, value === true ? '' : String(value));
        });
    }

    private handleViewerError(viewerElement: HTMLElement, error: unknown) {
        console.error("Error rendering 3D model:", error);
        const message = this.api.i18n.t('Error rendering 3D model');
        this.showError(message);
        viewerElement.replaceWith(this.drawErrorElement(message));
    }

    private drawErrorElement(message: string): HTMLElement {
        const errorElement = document.createElement('div');
        errorElement.classList.add(this.CSS.error);
        errorElement.textContent = message;
        return errorElement;
    }

    private drawHiddenViewerPlaceholder(): HTMLElement {
        const placeholder = document.createElement('div');
        placeholder.classList.add(this.api.styles.button, this.CSS.hiddenViewer);
        placeholder.insertAdjacentHTML('beforeend', IconHidden);
        placeholder.appendChild(document.createTextNode(this.api.i18n.t('3D viewer is hidden. Click to show')));
        placeholder.addEventListener('click', () => this.setViewerHidden(false));
        return placeholder;
    }

    private drawCaptionElement() {
        const captionElement = document.createElement('div');
        captionElement.classList.add(this.api.styles.input, this.CSS.caption);
        captionElement.contentEditable = String(!this.readOnly);
        captionElement.innerText = this.data.caption || "";
        captionElement.addEventListener('input', (e) => {
            e.stopPropagation();
            this.data = {
                ...this.data,
                caption: captionElement.innerText,
            };
        });
        if (!this.readOnly) captionElement.dataset.placeholder = this.api.i18n.t("Caption");


        return captionElement;
    }

    private drawDownloadButton() {
        if (!this.config.enableDownload || !this.readOnly || !isSafeUrl(this.data.file.url))
            return null;

        const downloadButton = document.createElement('a');
        downloadButton.href = this.data.file.url;
        downloadButton.classList.add(this.api.styles.button, this.CSS.download);
        downloadButton.title = this.api.i18n.t('Download 3D model');
        downloadButton.setAttribute('download', '');
        downloadButton.insertAdjacentHTML('beforeend', DownloadIcon);
        downloadButton.addEventListener('click', (e) => {
            if (!this.config.onDownload) return;
            e.preventDefault();
            this.config.onDownload(this.data);
        });

        return downloadButton;
    }

}
