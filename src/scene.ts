import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { $, lite } from './dom.js';

export const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); // wygładza composer, więc samo płótno nie musi
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
/** Jasność obrazu; 1 = zwykła. */
export const setLight = (k: number) => (renderer.toneMappingExposure = 1.25 * k);
setLight(1);
export const scene = new THREE.Scene();
export const background = new THREE.Color(0x0b0d13);
export const fog = new THREE.Fog(0x0b0d13, 18, 46);
scene.background = background;
scene.fog = fog;
export const camera = new THREE.PerspectiveCamera(42, 1, 0.04, 120);
export const composer = new EffectComposer(
  renderer,
  new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: lite || devicePixelRatio > 1.25 ? 2 : 4 }),
);
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.28, 0.5, 1.6);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(bloom);
bloom.enabled = !lite;
composer.addPass(new OutputPass());
const hemi = new THREE.HemisphereLight(0xb8c8f0, 0x30281f, 1.15);
const sun = new THREE.DirectionalLight(0xcfd9ff, 0.75);
sun.position.set(-6, 14, 5);
scene.add(hemi, sun);
export const torch = new THREE.PointLight(0xffb066, 9, 13, 1.3);
torch.castShadow = true;
torch.shadow.mapSize.set(lite ? 256 : 512, lite ? 256 : 512);
renderer.shadowMap.autoUpdate = false;
torch.shadow.bias = -0.004;
torch.shadow.normalBias = 0.03;
scene.add(torch);
export const glowers = Array.from({ length: lite ? 3 : 5 }, () => {
  const l = new THREE.PointLight(0xffffff, 0, 6, 1.8);
  scene.add(l);
  return l;
});
function resize() {
  const w = innerWidth,
    h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
export const world = new THREE.Group();
scene.add(world);
// pomocnicze, żeby nie tworzyć nowych obiektów w każdej klatce
export const O = new THREE.Object3D();
export const C = new THREE.Color();
export const flash = new THREE.PointLight(0xffffff, 0, 9, 1.6);
scene.add(flash);
/** Oszczędzanie baterii: bez cieni, poświaty i dodatkowej rozdzielczości. */
export let eco = false;
export function setEco(on: boolean) {
  eco = on;
  level = on ? 3 : 0;
  slow = 0;
  renderer.setPixelRatio(on ? 1 : Math.min(devicePixelRatio, 1.5));
  bloom.enabled = !on && !lite;
  torch.castShadow = !on;
  resize();
}
/* dopasowanie jakości do karty graficznej */
let slow = 0;
let level = 0;
let frames = 0;
let since = 0;
/** Mierzy płynność i w razie potrzeby obniża jakość; 0 = przerwa w pomiarze. */
export function tune(now: number) {
  frames++;
  if (!now || !since || document.hidden) {
    since = now;
    frames = 0;
    return;
  }
  if (now - since < 2000) return;
  const fps = (frames * 1000) / (now - since);
  since = now;
  frames = 0;
  slow = fps < 26 ? slow + 1 : 0;
  if (slow < 2 || level > 2) return;
  slow = 0;
  level++;
  if (level === 1) {
    renderer.setPixelRatio(1);
    resize();
  } else if (level === 2) {
    torch.shadow.mapSize.set(256, 256);
    torch.shadow.map?.dispose();
    (torch.shadow as { map: unknown }).map = null; // trójka utworzy nową w nowym rozmiarze
    bloom.enabled = false;
  } else torch.castShadow = false;
}
