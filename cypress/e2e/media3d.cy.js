const { Buffer } = Cypress

const quadObj = (header) => `${header}
v -1 -1 0
v 1 -1 0
v 1 1 0
v -1 1 0
vt 0 0
vt 1 0
vt 1 1
vt 0 1
usemtl red
f 1/1 2/2 3/3 4/4
`
const mtl = 'newmtl red\nKd 1 1 1\nmap_Kd textures\\red.png\n'
const stl = `solid t
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex 1 0 0
vertex 0 1 0
endloop
endfacet
endsolid t
`

const extensionOf = (name) => name.split('.').pop()
const textFile = (fileName, text) => ({ fileName, contents: Buffer.from(text) })

function setup({ config = {}, data = null, readOnly = false } = {}) {
    cy.visit('cypress/test-page.html')
    return cy.window().then(async (win) => {
        const editor = new win.EditorJS({
            holder: 'editor',
            readOnly,
            tools: { media3d: { class: win.Editorjs3DMedia, config: { autoOpenFilePicker: false, ...config } } },
            data: data ? { blocks: [{ type: 'media3d', data }] } : undefined,
        })
        await editor.isReady
        win.editor = editor
        return editor
    })
}

const save = () => cy.window().then((win) => win.editor.save())

/** Uploads to blob urls, which lose the original file names */
function uploadToBlobUrls(mainFile, secondaryFiles) {
    const toFileUrl = (file) => ({ url: URL.createObjectURL(file), extension: extensionOf(file.name), name: file.name })
    return Promise.resolve({ mainFile: toFileUrl(mainFile), secondaryFiles: secondaryFiles.map(toFileUrl) })
}

function selectFiles(files, button = 'Select 3D model file') {
    cy.contains('.cdx-3d-media-upload-button', button).click()
    cy.get('input[type=file]').selectFile(files, { force: true })
}

function openSettingsItem(name) {
    cy.get('.ce-block').trigger('mousemove')
    cy.get('.ce-toolbar__settings-btn').click({ force: true })
    cy.get(`[data-item-name="${name}"]`).click()
}

function paste(text) {
    cy.get('.ce-paragraph').then(([paragraph]) => {
        const event = new Event('paste', { bubbles: true, cancelable: true })
        event.clipboardData = { types: ['text/plain'], files: [], getData: (type) => (type === 'text/plain' ? text : '') }
        paragraph.dispatchEvent(event)
    })
}

/** Reads the center pixel right after a frame was drawn */
function centerPixel(canvas) {
    const win = canvas.ownerDocument.defaultView
    return new Cypress.Promise((resolve) => {
        win.requestAnimationFrame(() => {
            const copy = canvas.ownerDocument.createElement('canvas')
            copy.width = canvas.width
            copy.height = canvas.height
            const context = copy.getContext('2d')
            context.drawImage(canvas, 0, 0)
            resolve(Array.from(context.getImageData(copy.width / 2, copy.height / 2, 1, 1).data))
        })
    })
}

function expectRedCenter(attempts = 20) {
    cy.get('.cdx-3d-media-threejs canvas')
        .then(([canvas]) => centerPixel(canvas))
        .then(([r, g, b, a]) => {
            if (a === 255 && r > 100 && g < 60 && b < 60) return
            if (attempts === 0) throw new Error(`Expected a red model, got rgba(${r}, ${g}, ${b}, ${a})`)
            cy.wait(100)
            expectRedCenter(attempts - 1)
        })
}

function redPng() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    const context = canvas.getContext('2d')
    context.fillStyle = '#f00'
    context.fillRect(0, 0, 4, 4)
    return Buffer.from(canvas.toDataURL('image/png').split(',')[1], 'base64')
}

describe('upload', () => {
    it('displays an .obj with the materials and textures uploaded next to it', () => {
        setup({ config: { formatsAllowed: ['obj'], uploadFiles: uploadToBlobUrls }, data: {} })
        selectFiles([
            textFile('quad.mtl', mtl),
            textFile('quad.obj', quadObj('mtllib quad.mtl')),
            { fileName: 'red.png', contents: redPng() },
        ])
        expectRedCenter()
        save().then(({ blocks }) => {
            expect(blocks[0].data.viewer).to.equal('threejs')
            expect(blocks[0].data.secondaryFiles).to.have.length(2)
        })
    })

    it('only accepts main files in formatsAllowed and lets the user try again', () => {
        const uploadFiles = cy.stub().callsFake(uploadToBlobUrls)
        setup({ config: { formatsAllowed: ['.STL'], uploadFiles, validateFile: (file) => file.name !== 'big.stl' || 'Too big' }, data: {} })
        selectFiles([textFile('quad.obj', quadObj(''))])
        cy.contains('No valid 3D model files selected')
        selectFiles([textFile('big.stl', stl)])
        cy.contains('Too big').then(() => expect(uploadFiles).not.to.be.called)
        selectFiles([textFile('ok.stl', stl)])
        cy.get('.cdx-3d-media-threejs canvas')
    })

    it('can select files or a folder when a format has separate assets', () => {
        setup({ config: { formatsAllowed: ['glb', 'gltf'], uploadFiles: uploadToBlobUrls }, data: {} })
        cy.contains('.cdx-3d-media-upload-button', 'folder').click()
        cy.get('input[type=file]').should('have.prop', 'webkitdirectory', true).invoke('remove')
        cy.contains('.cdx-3d-media-upload-button', 'files').click()
        cy.get('input[type=file]').should('have.prop', 'webkitdirectory', false).selectFile(textFile('a.glb', ''), { force: true })
        cy.get('model-viewer')
    })

    it('shows the upload button again when the upload fails', () => {
        setup({ config: { uploadFiles: () => Promise.reject(new Error('offline')) }, data: {} })
        selectFiles([textFile('a.glb', '')])
        cy.contains('Error uploading 3D model')
        cy.get('.cdx-3d-media-upload-button')
    })
})

describe('replace', () => {
    const data = { file: { url: 'https://example.com/old.glb', extension: 'glb' }, viewer: 'modelviewer', caption: 'My model' }

    it('keeps the current model until another one is uploaded', () => {
        const uploadFiles = cy.stub().onFirstCall().rejects(new Error('offline')).callsFake(uploadToBlobUrls)
        setup({ config: { formatsAllowed: ['glb', 'stl'], uploadFiles }, data })
        openSettingsItem('replace-3d-model')
        selectFiles([textFile('new.stl', stl)])
        cy.contains('Error uploading 3D model')
        save().then(({ blocks }) => expect(blocks[0].data.file).to.deep.equal(data.file))
        selectFiles([textFile('new.stl', stl)])
        cy.get('.cdx-3d-media-threejs canvas')
        save().then(({ blocks }) => {
            expect(blocks[0].data.file.extension).to.equal('stl')
            expect(blocks[0].data.caption).to.equal(data.caption)
        })
    })

    it('can be cancelled', () => {
        setup({ config: { uploadFiles: uploadToBlobUrls }, data })
        openSettingsItem('replace-3d-model')
        cy.get('model-viewer').should('not.exist')
        cy.get('.cdx-3d-media-cancel-button').click()
        cy.get('model-viewer').should('have.attr', 'src', data.file.url)
    })
})

describe('paste', () => {
    it('displays signed glb urls with modelviewer', () => {
        setup()
        paste('https://example.com/a.glb?token=1.2')
        cy.get('model-viewer').should('have.attr', 'src', 'https://example.com/a.glb?token=1.2')
        save().then(({ blocks }) => expect(blocks[0].data.file.extension).to.equal('glb'))
    })

    it('displays other formats with threejs, once allowed', () => {
        cy.intercept('https://example.com/a.stl', { body: stl, headers: { 'access-control-allow-origin': '*' } })
        setup({ config: { formatsAllowed: ['stl'] } })
        paste('https://example.com/a.stl')
        cy.get('.cdx-3d-media-threejs canvas')
    })

    it('does not open the file picker for pasted urls when the page is busy', () => {
        setup({ config: { autoOpenFilePicker: true } })
        cy.window().then((win) => {
            cy.spy(win.HTMLInputElement.prototype, 'click').as('openPicker')
            // The editor passes the pasted url to the block once the browser is idle
            win.requestIdleCallback = (callback) => win.setTimeout(callback, 600)
        })
        paste('https://example.com/a.glb')
        cy.get('model-viewer')
        cy.wait(1000)
        cy.get('@openPicker').should('not.have.been.called')
        cy.window().then((win) => win.editor.blocks.insert('media3d'))
        cy.get('@openPicker').should('have.been.calledOnce')
    })
    it('rejects formats which are not allowed', () => {
        setup()
        paste('https://example.com/a.stl')
        cy.contains('This 3D model format is not allowed: stl')
        cy.get('.cdx-3d-media').should('not.exist')
    })
})

describe('viewer', () => {
    const glb = { file: { url: 'https://example.com/a.glb', extension: 'glb' }, viewer: 'modelviewer', caption: '' }

    it('applies viewerStyle and attributes, without allowing scripts', () => {
        const attributes = { 'auto-rotate': false, poster: 'p.jpg', onclick: 'window.hacked = true', class: 'mine', style: 'opacity: 0.5' }
        const file = { url: 'https://example.com/a.glb?"><img src=x>', extension: 'glb' }
        setup({ config: { viewerStyle: { height: '123px', '--poster-color': 'red' } }, data: { ...glb, file, attributes } })
        cy.get('model-viewer').should(([viewer]) => {
            expect(viewer.style.height).to.equal('123px')
            expect(viewer.style.getPropertyValue('--poster-color')).to.equal('red')
            expect(viewer.style.opacity).to.equal('0.5')
            expect([...viewer.classList]).to.include.members(['mine', 'cdx-3d-media-modelviewer'])
            expect(viewer.getAttribute('poster')).to.equal('p.jpg')
            expect(viewer.getAttribute('src')).to.equal(file.url)
            expect(viewer.hasAttribute('auto-rotate')).to.equal(false)
            expect(viewer.hasAttribute('onclick')).to.equal(false)
        })
    })

    it('only shows an empty caption while editing', () => {
        setup({ data: glb })
        cy.get('.cdx-3d-media-caption')
        setup({ data: glb, readOnly: true })
        cy.get('model-viewer')
        cy.get('.cdx-3d-media-caption').should('not.exist')
        setup({ data: { ...glb, caption: 'My model' }, readOnly: true })
        cy.contains('.cdx-3d-media-caption', 'My model')
    })

    it('keeps blocks saved without a viewer', () => {
        setup({ data: { file: glb.file, caption: '' } })
        cy.get('model-viewer')
        save().then(({ blocks }) => expect(blocks[0].data.viewer).to.equal('modelviewer'))
    })

    it('tells when the model-viewer library is missing, until it loads', () => {
        const message = 'The model-viewer library is not loaded'
        setup({ data: glb })
        cy.contains(message, { timeout: 8000 })
        cy.window().then((win) => win.customElements.define('model-viewer', class extends win.HTMLElement {}))
        cy.contains(message).should('not.exist')
        cy.get('model-viewer')
    })

    it('shows an error when the model cannot be loaded', () => {
        setup({ data: { file: { url: '/missing.fbx', extension: 'fbx' }, viewer: 'threejs', caption: '' } })
        cy.get('.cdx-3d-media-error').should('contain', 'Error rendering 3D model')
    })

    it('does not use threejs when prepareThreejsImport is false', () => {
        setup({
            config: { prepareThreejsImport: false },
            data: { file: { url: '/a.stl', extension: 'stl' }, viewer: 'threejs', caption: '' },
        })
        cy.get('.cdx-3d-media-error').should('contain', 'disabled')
    })

    it('can be hidden and shown while editing without losing data', () => {
        setup({ config: { hideViewerInEditMode: true }, data: glb })
        cy.get('model-viewer').should('not.exist')
        cy.get('.cdx-3d-media-hidden-viewer').click()
        cy.get('model-viewer')
        openSettingsItem('toggle-3d-viewer')
        cy.get('model-viewer').should('not.exist')
        save().then(({ blocks }) => expect(blocks[0].data.file).to.deep.equal(glb.file))
    })

    it('runs onDownload instead of the default download', () => {
        const onDownload = cy.stub()
        setup({ config: { enableDownload: true, onDownload }, data: glb, readOnly: true })
        cy.get('.cdx-3d-media-download')
            .click()
            .then(() => {
                expect(onDownload).to.be.calledOnce
                expect(onDownload.firstCall.args[0].file).to.deep.equal(glb.file)
            })
    })
})

describe('editor styles', () => {
    it('follows the theme of the editor, whichever styles load first', () => {
        const addTheme = (position) =>
            cy.window().then((win) => {
                const style = win.document.createElement('style')
                style.textContent = '.codex-editor .cdx-button { background: rgb(1, 2, 3); color: rgb(4, 5, 6) }'
                win.document.head[position](style)
            })
        const expectThemed = () =>
            cy.get('.cdx-3d-media-upload-button').should(([button]) => {
                const styleOf = (element) => button.ownerDocument.defaultView.getComputedStyle(element)
                expect(styleOf(button).backgroundColor).to.equal('rgb(1, 2, 3)')
                expect(styleOf(button.querySelector('path')).fill).to.equal('rgb(4, 5, 6)')
                expect(styleOf(button.querySelector('path')).stroke).to.equal('none')
                expect(styleOf(button.querySelector('svg')).margin).to.equal('0px')
            })
        setup({ data: {} })
        addTheme('prepend')
        expectThemed()
        // Move the styles of the tool before those of the editor
        cy.document().then(({ head }) => {
            const toolStyle = [...head.querySelectorAll('style')].find((style) => style.textContent.includes('.cdx-3d-media-upload-button'))
            head.prepend(toolStyle)
        })
        expectThemed()
    })
})
