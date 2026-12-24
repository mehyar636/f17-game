// A living crowd. Eight fans are photographed from the real 3D player model in four poses (watching, clapping, two cheers),
// then drawn thousands of times as cheap upright cards that clap, jump and wave when something happens.
import { Figure, THREE, specFor } from './figure.js';

const LOOKS = 8, POSES = 4, CELL_W = 128, CELL_H = 256;
let cache = null;

/** Photograph the fans into one texture (kept until a different pair of clubs plays). */
function atlas(renderer, lib, home, away) {
  const key = [home.jersey, home.trim, away.jersey].join();
  if (cache && cache.key === key) return cache.rt.texture;
  if (cache) cache.rt.dispose();
  const rt = new THREE.WebGLRenderTarget(CELL_W * LOOKS, CELL_H * POSES, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
  rt.texture.anisotropy = 4;
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1.15, 1.15, 4.6, 0, 0.1, 30);
  cam.position.set(0, 0.6, 12); cam.lookAt(0, 0, 0); cam.position.y = 0.6;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.9));
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.9); sun.position.set(-3, 6, 7); scene.add(sun);
  const wear = [[home.jersey, home.trim], [home.trim, home.jersey], [home.jersey, 0xffffff], [0xf1f5f9, home.jersey], [0x334155, 0x94a3b8], [away.jersey, away.trim], [home.jersey, home.trim], [0x7c2d12, 0xfbbf24]];
  const old = renderer.getRenderTarget(), auto = renderer.autoClear, sc = new THREE.Color(), al = renderer.getClearAlpha(); renderer.getClearColor(sc);
  const shadows = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
  renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.autoClear = false;
  wear.forEach(([jersey, trim], i) => {
    const f = new Figure(lib, { ...specFor({ jersey, jerseyLight: jersey, trim, shorts: 0x1f2937, socks: 0x1f2937, pattern: 'plain', short: '' }, i * 5 + 3, {}), num: '', sponsor: ' ', texSize: 256, shadow: false });
    scene.add(f.root);
    ['idle', 'clap', 'cheer3', 'cheer4'].forEach((pose, j) => {
      for (const n in f.act) f.act[n].setEffectiveWeight(n === pose ? 1 : 0);
      const a = f.act[pose]; if (a) a.time = a.getClip().duration * [0.2, 0.35, 0.45, 0.55][j];
      f.mixer.update(0); f.root.rotation.y = (i % 3 - 1) * 0.3; f.root.updateMatrixWorld(true);
      rt.viewport.set(i * CELL_W, j * CELL_H, CELL_W, CELL_H); rt.scissor.copy(rt.viewport); rt.scissorTest = true;
      renderer.setRenderTarget(rt); renderer.render(scene, cam);
    });
    scene.remove(f.root); f.dispose();
  });
  rt.viewport.set(0, 0, rt.width, rt.height); rt.scissorTest = false;
  renderer.setRenderTarget(old); renderer.autoClear = auto; renderer.setClearColor(sc, al); renderer.shadowMap.enabled = shadows;
  cache = { key, rt };
  return rt.texture;
}

/**
 * seats: [{ x, y, z, yaw, shade }] in world units. Returns { mesh, update(dt, excitement 0-1), dispose() }.
 */
export function buildCrowd(renderer, lib, home, away, seats, night) {
  const tex = atlas(renderer, lib, home, away);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const n = seats.length, pos = new Float32Array(n * 4), dat = new Float32Array(n * 4);
  seats.forEach((s, i) => {
    pos.set([s.x, s.y, s.z, s.yaw], i * 4);
    dat.set([Math.floor(Math.random() * LOOKS), Math.random(), s.shade ?? 1, 0.9 + Math.random() * 0.18], i * 4);
  });
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(pos, 4)); g.setAttribute('fan', new THREE.InstancedBufferAttribute(dat, 4));
  g.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, t: { value: 0 }, ex: { value: 0 }, tint: { value: new THREE.Color(night ? 0x8d9cc4 : 0xffffff) } },
    side: THREE.DoubleSide,
    vertexShader: `attribute vec4 seat; attribute vec4 fan; uniform float t, ex; varying vec2 vUv; varying float vS;
      void main() {
        float up = step(fan.y, ex);                                  // is this fan on their feet?
        float beat = floor(t * (2.0 + fan.y * 1.6) + fan.y * 17.0);
        float pose = mix(step(0.78, fract(beat * 0.37 + fan.y * 5.0)), 2.0 + mod(beat, 2.0), up);
        vUv = vec2((fan.x + uv.x) / ${LOOKS}.0, (pose + uv.y) / ${POSES}.0);
        vS = fan.z * (0.86 + 0.28 * fract(fan.y * 31.0));
        float hop = up * abs(sin(t * (5.0 + fan.y * 2.0) + fan.y * 40.0)) * 0.55;
        vec3 p = vec3(position.x * 2.15 * fan.w, position.y * 4.3 * fan.w + hop, 0.0);
        float c = cos(seat.w), s = sin(seat.w);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(seat.xyz + vec3(p.x * c, p.y, -p.x * s), 1.0);
      }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 tint; varying vec2 vUv; varying float vS;
      void main() { vec4 c = texture2D(map, vUv); if (c.a < 0.45) discard; gl_FragColor = vec4(c.rgb / c.a * tint * vS, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false;
  let level = 0;
  return {
    mesh,
    update(dt, want) { level += (want - level) * Math.min(1, dt * (want > level ? 5 : 0.9)); mat.uniforms.ex.value = level; mat.uniforms.t.value += dt; },
    dispose() { g.dispose(); mat.dispose(); },
  };
}
