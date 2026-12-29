import * as THREE from "three";
import { canvasTexture } from "./kit";

/* Headset view. Point and pull the trigger: a label takes you there, the floor
   moves you. The thumbstick turns in steps, which is easier on the stomach. */
export function createVR(renderer, camera, { floorHit, onMove, onEnd }) {
  const rig = new THREE.Group(), labels = new THREE.Group();
  const ray = new THREE.Raycaster(), m = new THREE.Matrix4(), to = new THREE.Vector3();
  let session = null, turned = false, fov = 0, base = 0, extra = 0, targets = [];
  const line = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -6)]);
  const hands = [0, 1].map((i) => {
    const c = renderer.xr.getController(i);
    c.add(new THREE.Line(line, new THREE.LineBasicMaterial({ color: "#ffb84d", toneMapped: false })));
    c.addEventListener("select", () => {
      rig.updateMatrixWorld(true);
      m.identity().extractRotation(c.matrixWorld);
      ray.ray.origin.setFromMatrixPosition(c.matrixWorld);
      ray.ray.direction.set(0, 0, -1).applyMatrix4(m);
      let best = null, angle = 0.14;
      labels.children.forEach((l) => { const a = to.copy(l.position).sub(ray.ray.origin).normalize().angleTo(ray.ray.direction); if (l.visible && a < angle) { angle = a; best = l; } });
      if (best) return best.userData.act();
      const at = floorHit(ray.ray);
      if (at) onMove(at);
    });
    rig.add(c);
    return c;
  });
  const sprite = (text) => {
    const map = canvasTexture(512, 128, (g) => {
      g.fillStyle = "rgba(23,27,34,.92)"; g.beginPath(); g.roundRect(6, 14, 500, 100, 50); g.fill();
      g.fillStyle = "#ffb84d"; g.font = "600 52px 'Archivo Variable', Arial"; g.textAlign = "center"; g.fillText(text, 256, 83, 440);
    });
    return new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, toneMapped: false, fog: false }));
  };
  const wipe = () => { labels.children.slice().forEach((l) => { l.material.map.dispose(); l.material.dispose(); l.removeFromParent(); }); };
  function fill() {
    wipe();
    if (session) targets.forEach((t) => { if (!t.act) return; const l = sprite(t.label ?? t.title); l.position.set(...t.pos); l.userData = t; labels.add(l); });
  }
  function ended() { // three.js reports this once the headset has let go of the canvas
    session = null; renderer.xr.enabled = false; wipe();
    rig.removeFromParent(); labels.removeFromParent(); rig.remove(camera);
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.updateMatrixWorld(true);
    camera.scale.set(1, 1, 1); camera.fov = fov; camera.updateProjectionMatrix();
    onEnd();
  }
  renderer.xr.addEventListener("sessionend", ended);
  return {
    get on() { return !!session; },
    async supported() { try { return !!(await navigator.xr?.isSessionSupported("immersive-vr")); } catch { return false; } },
    async start() {
      if (session) return;
      const s = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor"] });
      fov = camera.fov;
      rig.add(camera); camera.position.set(0, 0, 0); camera.quaternion.identity();
      renderer.xr.enabled = true;
      await renderer.xr.setSession(s);
      session = s; extra = 0; fill();
    },
    stop() { return session?.end(); },
    setTargets(list) { targets = list; fill(); },
    face(yaw) { base = yaw; extra = 0; },
    render(scene, floor, visible) {
      const stick = [...session.inputSources].map((i) => i.gamepad?.axes?.[2] ?? 0).find((v) => Math.abs(v) > 0.6) ?? 0;
      if (stick && !turned) extra -= Math.sign(stick) * (Math.PI / 6);
      turned = !!stick;
      if (rig.parent !== scene) scene.add(rig, labels);
      rig.position.copy(floor); rig.rotation.y = base + Math.PI + extra;
      rig.updateMatrixWorld(true);
      labels.children.forEach((l) => { const d = to.setFromMatrixPosition(camera.matrixWorld).distanceTo(l.position); l.visible = visible(l.userData) && d > 0.7; const k = Math.max(0.3, d * 0.21); l.scale.set(k, k / 4, 1); });
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
    dispose() { renderer.xr.removeEventListener("sessionend", ended); session?.end().catch(() => {}); wipe(); hands.forEach((h) => { h.children.forEach((l) => l.material?.dispose()); }); line.dispose(); },
  };
}
