import type { AnimationClip, LoadingManager, Object3D } from 'three'
import type { FileUrl } from '.'
import { getExtension, resolveAssetUrl } from './formats'

export type LoadedModel = {
    object: Object3D
    animations: AnimationClip[]
}

/*
 * three is an optional dependency. `webpackIgnore` leaves the native import() calls in the published bundle, so that
 * the host app's bundler (or an import map) resolves them, and only when a model actually needs three.
 * The calls must stay inside try blocks: bundlers then report a missing three as a warning instead of failing the build.
 */

export async function loadThreeCore() {
    try {
        const [THREE, { OrbitControls }, { RoomEnvironment }] = await Promise.all([
            import(/* webpackIgnore: true */ 'three'),
            import(/* webpackIgnore: true */ 'three/examples/jsm/controls/OrbitControls.js'),
            import(/* webpackIgnore: true */ 'three/examples/jsm/environments/RoomEnvironment.js'),
        ])
        return { THREE, OrbitControls, RoomEnvironment }
    } catch (error) {
        console.error(error)
        throw new Error("Could not import 'three'. Install it, or map it with an import map, to display this 3D format.")
    }
}

export type ThreeCore = Awaited<ReturnType<typeof loadThreeCore>>

export async function loadModel({ THREE }: ThreeCore, file: FileUrl, secondaryFiles: FileUrl[]): Promise<LoadedModel> {
    const { url } = file
    const manager = new THREE.LoadingManager()
    manager.setURLModifier((requestedUrl) => (requestedUrl === url ? url : resolveAssetUrl(requestedUrl, secondaryFiles)))

    const extension = file.extension.toLowerCase()
    try {
        switch (extension) {
            case 'glb':
            case 'gltf': {
                const { GLTFLoader } = await import(/* webpackIgnore: true */ 'three/examples/jsm/loaders/GLTFLoader.js')
                const { scene, animations } = await new GLTFLoader(manager).loadAsync(url)
                return { object: scene, animations }
            }
            case 'fbx': {
                const { FBXLoader } = await import(/* webpackIgnore: true */ 'three/examples/jsm/loaders/FBXLoader.js')
                const object = await new FBXLoader(manager).loadAsync(url)
                return { object, animations: object.animations }
            }
            case 'obj': {
                const { OBJLoader } = await import(/* webpackIgnore: true */ 'three/examples/jsm/loaders/OBJLoader.js')
                const source = (await new THREE.FileLoader(manager).loadAsync(url)) as string
                const loader = new OBJLoader(manager)
                const materials = await loadObjMaterials(source, url, secondaryFiles, manager)
                if (materials) loader.setMaterials(materials)
                const object = loader.parse(source)
                // Face winding is often inconsistent in .obj files, which would leave holes in the model
                object.traverse((child) => {
                    if (!(child instanceof THREE.Mesh)) return
                    const meshMaterials = Array.isArray(child.material) ? child.material : [child.material]
                    meshMaterials.forEach((material) => (material.side = THREE.DoubleSide))
                })
                return { object, animations: [] }
            }
            case 'stl': {
                const { STLLoader } = await import(/* webpackIgnore: true */ 'three/examples/jsm/loaders/STLLoader.js')
                const geometry = await new STLLoader(manager).loadAsync(url)
                const vertexColors = geometry.hasAttribute('color')
                const material = new THREE.MeshStandardMaterial({ color: vertexColors ? 0xffffff : 0x7f858f, roughness: 0.6, vertexColors })
                return { object: zUpToYUp(new THREE.Mesh(geometry, material)), animations: [] }
            }
            case '3mf': {
                const { ThreeMFLoader } = await import(/* webpackIgnore: true */ 'three/examples/jsm/loaders/3MFLoader.js')
                return { object: zUpToYUp(await new ThreeMFLoader(manager).loadAsync(url)), animations: [] }
            }
            case 'usdz': {
                const { USDLoader } = await import(/* webpackIgnore: true */ 'three/examples/jsm/loaders/USDLoader.js')
                return { object: await new USDLoader(manager).loadAsync(url), animations: [] }
            }
        }
    } catch (error) {
        console.error(error)
        throw new Error(`Could not load the .${extension} model from ${url}`)
    }
    throw new Error(`The threejs viewer does not support the '${file.extension}' format`)
}

async function loadObjMaterials(source: string, objUrl: string, secondaryFiles: FileUrl[], manager: LoadingManager) {
    const libraryName = /^mtllib\s+(.+)$/m.exec(source)?.[1].trim()
    const uploadedLibraries = secondaryFiles.filter((file) => getExtension(file.name ?? '') === 'mtl' || file.extension.toLowerCase() === 'mtl')

    let mtlUrl = uploadedLibraries[0]?.url
    if (libraryName && uploadedLibraries.length > 1) {
        const match = resolveAssetUrl(libraryName, uploadedLibraries)
        if (match !== libraryName) mtlUrl = match
    }
    if (!mtlUrl && libraryName && !/^(blob|data):/.test(objUrl)) {
        // Not uploaded alongside the model, but it may be hosted next to it
        mtlUrl = new URL(libraryName.replace(/\\/g, '/'), new URL(objUrl, document.baseURI)).href
    }
    if (!mtlUrl) return null

    try {
        const { MTLLoader } = await import(/* webpackIgnore: true */ 'three/examples/jsm/loaders/MTLLoader.js')
        const materials = await new MTLLoader(manager).loadAsync(mtlUrl)
        materials.preload()
        return materials
    } catch (error) {
        console.warn('Could not load the materials of the .obj model, displaying it without them.', error)
        return null
    }
}

/** STL and 3MF files use Z as the up axis, three uses Y */
function zUpToYUp<T extends Object3D>(object: T): T {
    object.rotation.x = -Math.PI / 2
    return object
}
