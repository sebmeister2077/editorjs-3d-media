import type { AnimationClip, Object3D } from 'three';
import type { FileUrl } from '.';
export type LoadedModel = {
    object: Object3D;
    animations: AnimationClip[];
};
export declare function loadThreeCore(): Promise<{
    THREE: typeof import("three");
    OrbitControls: typeof import("three/examples/jsm/controls/OrbitControls.js").OrbitControls;
    RoomEnvironment: typeof import("three/examples/jsm/environments/RoomEnvironment.js").RoomEnvironment;
}>;
export type ThreeCore = Awaited<ReturnType<typeof loadThreeCore>>;
export declare function loadModel({ THREE }: ThreeCore, file: FileUrl, secondaryFiles: FileUrl[]): Promise<LoadedModel>;
