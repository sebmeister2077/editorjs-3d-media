# EditorJS 3D Media Block

An [EditorJS](https://editorjs.io/) block tool for displaying interactive 3D models in various formats (GLB, glTF, OBJ, FBX, STL, 3MF and USDZ). Perfect for e-commerce product displays, educational content, engineering documentation, and WebXR experiences.

[**📺 Live Demo**](https://sebmeister2077.github.io/editorjs-3d-media/)

## Features

- 📦 **Multiple 3D formats** - Support for GLB, glTF, OBJ, FBX, STL, 3MF and USDZ (experimental)
- 🎨 **Customizable viewers** - Choose between ModelViewer or ThreeJS renderers
- 🔄 **Interactive controls** - Built-in orbit, zoom, and rotation controls
- 📱 **iOS AR support** - Optional USDZ models for AR Quick Look
- 🖼️ **Poster images** - Fallback images for better loading experience
- ✍️ **Captions** - Optional editable captions below 3D models
- 🎯 **File validation** - Custom validation before upload
- 🔌 **Flexible upload** - Custom upload handlers for any backend
- 🎭 **Custom loaders** - Replace default loading UI with your own
- ⚙️ **Custom attributes** - Add any HTML attributes to the viewer element

## Installation

```bash
npm install editorjs-3d-media
```

GLB and glTF models are displayed with ModelViewer by default, so also include the ModelViewer library:

```bash
npm install @google/model-viewer
```

Or via CDN:

```html
<script type="module" src="https://ajax.googleapis.com/ajax/libs/model-viewer/3.0.0/model-viewer.min.js"></script>
```

All other formats are displayed with [three.js](https://threejs.org/) (0.179 or newer). It is an optional dependency, and is only downloaded when a model needs it:

```bash
npm install three
```

Or, without a bundler, via an import map:

```html
<script type="importmap">
  {
    "imports": {
      "three": "https://cdn.jsdelivr.net/npm/three@0.182.0/build/three.module.js",
      "three/examples/jsm/": "https://cdn.jsdelivr.net/npm/three@0.182.0/examples/jsm/"
    }
  }
</script>
```

If you only use GLB and glTF you don't need three.js. Some bundlers print a warning about it not being installed, which is safe to ignore.

## Usage

### Basic Setup

By default only `.glb` files are allowed, see [Formats](#formats) to enable the others.

```javascript
import EditorJS from '@editorjs/editorjs';
import Media3D from 'editorjs-3d-media';

const editor = new EditorJS({
  holder: 'editorjs',
  tools: {
    media3d: {
      class: Media3D,
      config: {
        uploadFiles: async (mainFile, secondaryFiles) => {
          // Upload the files to your server
          const formData = new FormData();
          formData.append('file', mainFile);

          const response = await fetch('/upload', {
            method: 'POST',
            body: formData
          });

          const data = await response.json();
          return {
            mainFile: { url: data.url, extension: 'glb' }, // Required
            otherAttributes: { // Optional: additional attributes for the viewer element
              poster: data.posterUrl,
              'ios-src': data.iosSrcUrl
            }
          };
        }
      }
    }
  }
});
```

### Advanced Configuration

```javascript
const editor = new EditorJS({
  tools: {
    media3d: {
      class: Media3D,
      config: {
        formatsAllowed: ['glb', 'gltf', 'obj', 'fbx', 'stl', '3mf'],
        enableCaption: true,
        autoOpenFilePicker: true,
        enableDownload: true,
        
        viewerStyle: {
          width: '100%',
          height: '500px',
          borderRadius: '12px',
          backgroundColor: '#f0f0f0'
        },
        
        uploadFiles: async (mainFile, secondaryFiles) => {
          // Keep the relative paths, models use them to reference their textures
          const formData = new FormData();
          for (const file of [mainFile, ...secondaryFiles]) {
            formData.append('files', file, file.webkitRelativePath || file.name);
          }
          const response = await fetch('/upload', { method: 'POST', body: formData });
          const { baseUrl } = await response.json();

          const toFileUrl = (file) => ({
            url: baseUrl + (file.webkitRelativePath || file.name),
            extension: file.name.split('.').pop().toLowerCase()
          });
          return {
            mainFile: toFileUrl(mainFile),
            secondaryFiles: secondaryFiles.map(toFileUrl)
          };
        },
        
        validateFile: (file) => {
          const maxSize = 50 * 1024 * 1024; // 50MB
          if (file.size > maxSize) {
            return 'File size must be less than 50MB';
          }
          return true;
        },
        
        customLoaderElement: (file) => {
          const loader = document.createElement('div');
          loader.innerHTML = `
            <div style="text-align: center; padding: 40px;">
              <div class="spinner"></div>
              <p>Uploading ${file.name}...</p>
            </div>
          `;
          return loader;
        }
      }
    }
  }
});
```

### Output Data Format

When you save the editor content, the 3D Media block will return data in this format:

```javascript
{
  type: "media3d",
  data: {
    viewer: "modelviewer",
    caption: "My 3D Model",
    file: {
      url: "https://example.com/model.glb",
      extension: "glb"
    },
    secondaryFiles: [],
    attributes: {
      poster: "https://example.com/poster.jpg",
      "ios-src": "https://example.com/model.usdz"
    }
  }
}
```

## Important Details

### Formats

| Format | Viewer | Separate files |
|--------|--------|----------------|
| `glb` | ModelViewer or ThreeJS | - |
| `gltf` | ModelViewer or ThreeJS | `.bin`, textures |
| `obj` | ThreeJS | `.mtl`, textures |
| `fbx` | ThreeJS | textures |
| `stl` | ThreeJS | - |
| `3mf` | ThreeJS | - |
| `usdz` | ThreeJS (experimental, not every file is supported by three.js) | - |

Textures can be `jpg`, `jpeg`, `png` or `webp`. If any format in `formatsAllowed` uses separate files, the user can select either a folder or multiple files. Draco, Meshopt and KTX2 compressed models only work with ModelViewer.

### Viewer Types

The viewer is chosen based on the format. Set `viewer` in the config, or return it from `uploadFiles`, to choose one yourself.

#### ModelViewer (Default)

- Uses Google's `<model-viewer>` web component
- Best for web compatibility and AR support
- Displays GLB and glTF. For AR Quick Look on iOS, pass a USDZ version as the `ios-src` attribute
- **Requires**: `@google/model-viewer` library to be loaded

#### ThreeJS

- Uses Three.js for rendering, and supports every format
- Follows the `auto-rotate`, `camera-controls` and `autoplay` attributes of ModelViewer. Other ModelViewer attributes have no effect
- **Requires**: `three` to be installed or mapped with an import map

### Attributes

The `otherAttributes` returned by `uploadFiles` are saved with the block and added to the viewer element:

- `auto-rotate` and `camera-controls` are enabled by default, use `false` to disable them
- Use `autoplay: true` to play the animation of a model
- For ModelViewer, other common attributes are `poster` (preview image) and `ios-src` (USDZ for AR Quick Look). See the [ModelViewer docs](https://modelviewer.dev/docs/)
- Event handler attributes (`onclick`, `onload`, ...) are ignored
- `class` and `style` are added to those of the viewer, `style` takes priority over `viewerStyle`

### Styling

The block uses the shared [Editor.js styles](https://editorjs.io/styles/), so if you customize `.cdx-block`, `.cdx-button` or `.cdx-input` for your editor, the block follows.

Two config options change the design of this block only:

- `viewerStyle`: inline styles for the viewer element, including CSS variables such as `'--poster-color'`. The default size is `100%` by `400px`
- `customLoaderElement`: replaces the upload loader

Everything else can be styled with CSS:

| Class | Element |
|-------|---------|
| `cdx-3d-media` | Block wrapper, also a `cdx-block` |
| `cdx-3d-media-upload-buttons` | Container of the upload buttons |
| `cdx-3d-media-upload-button` | Upload button, also a `cdx-button` |
| `cdx-3d-media-cancel-button` | Button to cancel replacing the model |
| `cdx-3d-media-loader` | Loader |
| `cdx-3d-media-modelviewer` | ModelViewer viewer |
| `cdx-3d-media-threejs` | ThreeJS viewer |
| `cdx-3d-media-caption` | Caption, also a `cdx-input` |
| `cdx-3d-media-download` | Download button, also a `cdx-button` |
| `cdx-3d-media-hidden-viewer` | Placeholder of a hidden viewer, also a `cdx-button` |
| `cdx-3d-media-error` | Error message |

The default styles are added to the page by the script, usually after your own. Start your selectors with `.codex-editor` so that they take priority:

```css
.codex-editor .cdx-3d-media-upload-button {
  background: #1f2937;
  color: #f9fafb;
}

/* Loader colors */
.codex-editor .cdx-3d-media-loader {
  --bg-color: #374151;
  --front-color: #60a5fa;
}

/* Size and ModelViewer variables, see https://modelviewer.dev/docs/ */
.codex-editor .cdx-3d-media-modelviewer {
  height: 500px;
  --poster-color: #1f2937;
}
```

### File Upload

The `uploadFiles(mainFile, secondaryFiles)` function must return a Promise that resolves to an object with:

- `mainFile` (required): `{ url, extension }` of the 3D model file
- `secondaryFiles` (optional): Array of `{ url, extension, name? }` for the textures, materials and buffers of the model
- `viewer` (optional): The viewer to use (`'modelviewer'` or `'threejs'`)
- `otherAttributes` (optional): Object containing additional HTML attributes to add to the viewer element

Models reference their other files by relative path, so the simplest solution is to keep the folder structure (`file.webkitRelativePath`) on your server.

If your server renames files, for example to random ids:

- **ThreeJS**: return the original path relative to the model as `name`, e.g. `{ url: 'https://cdn.example.com/8f3a', extension: 'png', name: 'textures/wood.png' }`
- **ModelViewer**: replace the paths inside the `.gltf` file before uploading it, as done in the [demo](./index.html)

### Pasting and Dropping

- Pasting the url of a 3D model displays it without uploading it. The server hosting it must allow cross-origin requests
- Pasting or dropping a 3D model file uploads it with `uploadFiles`
- Only `formatsAllowed` are accepted, and `.gltf` urls are also accepted if `glb` is allowed

### Downloading

With `enableDownload`, read-only mode displays a button to download the main file. Use `onDownload` to replace that action, for example to download a zip with the textures included:

```javascript
onDownload: (data) => {
  window.open(`/download-zip?model=${encodeURIComponent(data.file.url)}`);
}
```

### Replacing the Model

Use "Replace 3D model" in the block settings menu to upload another model. The caption is kept, and the current model stays saved until the new one is uploaded.

### Hiding the Viewer

Documents with many models can become slow to edit. Each viewer can be hidden from the block settings menu while editing, and `hideViewerInEditMode` hides all of them initially. The model data is kept, and read-only mode always displays the viewers.

### File Validation

The `validateFile` function should:

- Return `true` if the file is valid
- Return a string with an error message if invalid
- Receive the File object as parameter

### Caption Support

When `enableCaption` is `true`:

- Users can add/edit captions below the 3D viewer
- Captions are saved with the block data
- Captions respect read-only mode

### Auto-Open File Picker

When `autoOpenFilePicker` is `true` (default):

- File picker opens automatically when creating a new block
- Only triggers on first render
- Does not apply in read-only mode

### Read-Only Mode

The block fully supports EditorJS read-only mode:

- Captions become non-editable, and empty ones are not displayed
- Upload button is hidden
- Shows "No 3D model provided" message if no data exists

## Configuration Options

| Name | Description | Type | Default |
|------|-------------|------|---------|
| `viewer` | Preferred viewer, used for formats that both viewers can display | `'modelviewer' \| 'threejs'` | `'modelviewer'` |
| `formatsAllowed` | Array of allowed 3D file format extensions | `string[]` | `['glb']` |
| `enableCaption` | Enable caption input below the 3D viewer | `boolean` | `true` |
| `autoOpenFilePicker` | Automatically open file picker on first render when empty | `boolean` | `true` |
| `viewerStyle` | Inline styles for the 3D viewer element, see [Styling](#styling) | `ViewerStyle` (CSS properties and `--*` variables) | `undefined` |
| `uploadFiles` | Function to handle file upload to your server | `(mainFile: File, secondaryFiles: File[]) => Promise<{mainFile: FileUrl, viewer?: Viewer, secondaryFiles?: FileUrl[], otherAttributes?: Record<string, any>}>` | `undefined` |
| `validateFile` | Function to validate file before upload | `(file: File) => boolean \| string` | `undefined` |
| `customLoaderElement` | Custom HTML element to show during upload | `(file: File) => HTMLElement` | `undefined` |
| `enableDownload` | Show a download button in read-only mode | `boolean` | `false` |
| `onDownload` | Custom action for the download button | `(data: Media3DData) => void` | `undefined` |
| `hideViewerInEditMode` | Start with the viewers hidden while editing | `boolean` | `false` |
| `prepareThreejsImport` | Allow importing three.js when a model needs it. `false` disables the ThreeJS viewer | `boolean` | `true` |

## Browser Support

- Modern browsers with ES6+ support
- ModelViewer requires browsers that support Web Components
- iOS AR Quick Look requires iOS 12+ and Safari

## License

MIT

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request. Run `npm test` to build the bundle and run the Cypress tests.

## Credits

Built with:
- [EditorJS](https://editorjs.io/)
- [Google Model Viewer](https://modelviewer.dev/) (optional)
- [three.js](https://threejs.org/) (optional)
- [CodeX Icons](https://github.com/codex-team/icons)

