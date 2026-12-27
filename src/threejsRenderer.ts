import type { Object3D } from 'three'
import type { FileUrl } from '.'
import { loadModel, loadThreeCore, type LoadedModel, type ThreeCore } from './threeJsLoader'

type ThreejsRendererOptions = {
    file: FileUrl
    secondaryFiles: FileUrl[]
    onError(error: unknown): void
}

/**
 * Displays a model with three.js inside `element`.
 * Follows the <model-viewer> attributes `auto-rotate`, `camera-controls` and `autoplay` when they are present on `element`.
 */
export class ThreejsRenderer {
    public readonly element: HTMLElement
    private readonly options: ThreejsRendererOptions
    private disposed = false
    private cleanups: (() => void)[] = []

    constructor(options: ThreejsRendererOptions) {
        this.options = options
        this.element = document.createElement('div')
        this.element.classList.add('cdx-3d-media-threejs')
        this.element.setAttribute('role', 'img')
        // Canvas updates are not content changes, keep them from triggering the editor's onChange
        this.element.dataset.mutationFree = 'true'

        const loader = document.createElement('div')
        loader.classList.add('cdx-3d-media-loader')
        this.element.appendChild(loader)
    }

    public async start(): Promise<void> {
        try {
            const core = await loadThreeCore()
            if (this.disposed) return
            const model = await loadModel(core, this.options.file, this.options.secondaryFiles)
            this.cleanups.push(() => disposeObject(core, model.object))
            if (this.disposed) {
                this.runCleanups()
                return
            }
            this.display(core, model)
        } catch (error) {
            if (this.disposed) return
            this.dispose()
            this.options.onError(error)
        }
    }

    public dispose() {
        this.disposed = true
        this.runCleanups()
    }

    private runCleanups() {
        this.cleanups
            .splice(0)
            .reverse()
            .forEach((cleanup) => cleanup())
    }

    private display({ THREE, OrbitControls, RoomEnvironment }: ThreeCore, { object, animations }: LoadedModel) {
        const bounds = new THREE.Box3().setFromObject(object)
        if (bounds.isEmpty()) throw new Error('The 3D model has no geometry')
        const { center, radius } = bounds.getBoundingSphere(new THREE.Sphere())
        const size = radius || 1
        object.position.sub(center)

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
        this.cleanups.push(() => {
            renderer.dispose()
            // Browsers only allow a handful of live WebGL contexts, so don't wait for garbage collection
            renderer.forceContextLoss()
        })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
        renderer.toneMapping = THREE.NeutralToneMapping

        const scene = new THREE.Scene()
        scene.add(object)

        // The environment lights PBR materials, the lights are for the older material types used by .obj and .fbx
        const pmrem = new THREE.PMREMGenerator(renderer)
        const environment = pmrem.fromScene(new RoomEnvironment(), 0.04)
        pmrem.dispose()
        this.cleanups.push(() => environment.dispose())
        scene.environment = environment.texture
        scene.environmentIntensity = 0.5
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8d8d8d, 2.2))

        const camera = new THREE.PerspectiveCamera(45, 1, size / 100, size * 100)
        const sun = new THREE.DirectionalLight(0xffffff, 2.2)
        sun.position.set(1, 2, 1)
        camera.add(sun)
        scene.add(camera)

        const width = Math.max(this.element.clientWidth, 1)
        const height = Math.max(this.element.clientHeight, 1)
        const verticalFov = THREE.MathUtils.degToRad(camera.fov)
        const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * (width / height))
        const distance = size / Math.sin(Math.min(verticalFov, horizontalFov) / 2)
        camera.position.set(0.5, 0.4, 1).setLength(distance)

        const controls = new OrbitControls(camera, renderer.domElement)
        this.cleanups.push(() => controls.dispose())
        controls.enableDamping = true
        controls.minDistance = size / 10
        controls.maxDistance = distance * 5
        controls.autoRotate = this.element.hasAttribute('auto-rotate')
        controls.enabled = this.element.hasAttribute('camera-controls')
        if (!controls.enabled) renderer.domElement.style.touchAction = 'auto'

        const mixer = new THREE.AnimationMixer(object)
        if (animations.length && this.element.hasAttribute('autoplay')) mixer.clipAction(animations[0]).play()

        this.element.replaceChildren(renderer.domElement)
        this.cleanups.push(() => renderer.domElement.remove())

        const clock = new THREE.Clock()
        const renderFrame = () => {
            const delta = clock.getDelta()
            mixer.update(delta)
            controls.update(delta)
            renderer.render(scene, camera)
        }

        const resize = () => {
            const { clientWidth, clientHeight } = this.element
            if (!clientWidth || !clientHeight) return
            camera.aspect = clientWidth / clientHeight
            camera.updateProjectionMatrix()
            renderer.setSize(clientWidth, clientHeight, false)
            renderFrame()
        }
        const resizeObserver = new ResizeObserver(resize)
        resizeObserver.observe(this.element)
        this.cleanups.push(() => resizeObserver.disconnect())

        // Only spend GPU time while the viewer is on screen
        const visibilityObserver = new IntersectionObserver((entries) => {
            const isVisible = entries[entries.length - 1].isIntersecting
            clock.getDelta()
            renderer.setAnimationLoop(isVisible ? renderFrame : null)
        })
        visibilityObserver.observe(this.element)
        this.cleanups.push(() => {
            visibilityObserver.disconnect()
            renderer.setAnimationLoop(null)
        })
    }
}

function disposeObject({ THREE }: ThreeCore, object: Object3D) {
    object.traverse((child) => {
        const { geometry, material } = child as Partial<InstanceType<ThreeCore['THREE']['Mesh']>>
        geometry?.dispose()
        const materials = material ? (Array.isArray(material) ? material : [material]) : []
        for (const item of materials) {
            Object.values(item).forEach((value) => {
                if (value instanceof THREE.Texture) value.dispose()
            })
            item.dispose()
        }
    })
}
