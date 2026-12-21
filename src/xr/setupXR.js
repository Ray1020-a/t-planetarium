import { VRButton } from 'three/examples/jsm/webxr/VRButton.js';

// WebXR entry. The player rig sits on the floor; in VR the headset supplies eye
// height (local-floor), on desktop the camera is lifted to eyeHeight inside the rig.
export function setupXR({ renderer, camera, eyeHeight }) {
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  const button = VRButton.createButton(renderer);
  button.id = 'vr-button';
  document.body.appendChild(button);

  renderer.xr.addEventListener('sessionstart', () => camera.position.set(0, 0, 0));
  renderer.xr.addEventListener('sessionend', () => camera.position.set(0, eyeHeight, 0));
  return button;
}
