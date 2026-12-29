import * as THREE from "three";
import { photoUrl } from "../real";

/* Shows a real panorama all around the viewer, in its own little scene so no
   lighting or colour grading touches the photo. */
export function createPhotoView(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#14181f");
  const mat = new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.BackSide });
  const ball = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  scene.add(ball);
  let shot = null;
  async function load(s) {
    const img = await createImageBitmap(await (await fetch(photoUrl(s))).blob());
    const max = Math.min(renderer.capabilities.maxTextureSize, 8192), k = Math.min(1, max / img.width);
    const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); img.close();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }
  function show(s, tex) {
    shot = s;
    mat.map?.dispose(); mat.map = tex; mat.needsUpdate = true;
    const w = THREE.MathUtils.degToRad(s.wide), h = THREE.MathUtils.degToRad(s.tall);
    ball.geometry.dispose();
    ball.geometry = new THREE.SphereGeometry(20, 96, 64, Math.PI - w / 2, w, (Math.PI - h) / 2, h).scale(-1, 1, 1);
    // Turned inside out, so the outside faces are the ones we see
    mat.side = THREE.DoubleSide;
  }
  return {
    scene, load, show,
    get shot() { return shot; },
    turn(s) { shot = s; },
    /* yaw is in the place's own terms; sg is -1 for rooms facing the rear */
    place(camera, sg) { ball.position.setFromMatrixPosition(camera.matrixWorld); ball.rotation.y = shot.yaw + (sg < 0 ? Math.PI : 0) + Math.PI / 2; },
    /* Keep a partial photo filling the view instead of showing its edges */
    limit(look, camera) {
      const v = THREE.MathUtils.degToRad(camera.fov) / 2, u = Math.atan(Math.tan(v) * camera.aspect);
      const p = Math.max(0, THREE.MathUtils.degToRad(shot.tall) / 2 - v);
      if (shot.tall < 180) look.pitch = THREE.MathUtils.clamp(look.pitch, -p, p);
      if (shot.wide < 360) {
        const y = Math.max(0, THREE.MathUtils.degToRad(shot.wide) / 2 - u), d = Math.atan2(Math.sin(look.yaw - shot.yaw), Math.cos(look.yaw - shot.yaw));
        look.yaw = shot.yaw + THREE.MathUtils.clamp(d, -y, y);
      }
    },
    clear() { shot = null; mat.map?.dispose(); mat.map = null; },
    dispose() { mat.map?.dispose(); mat.dispose(); ball.geometry.dispose(); },
  };
}
