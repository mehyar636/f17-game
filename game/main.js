// F17 Pro Academy — Phaser 3 Game Entry Point (ES module)
// state.js and BootScene are classic global scripts; everything else is an ES module.
import { MatchScene } from './match/match-scene.js';
import { UIScene } from './match/ui-scene.js';
import { TrainingScene } from './training/training-scene.js';
import { ShootDrill } from './training/shoot-drill.js';
import { DribbleDrill } from './training/dribble-drill.js';
import { PassDrill } from './training/pass-drill.js';
import { MenuScene } from './ui/menu-scene.js';
import { CareerScene } from './ui/career-scene.js';

// The game is laid out on a 1280×720 board. On sharp screens draw that board at up to 2× so text and buttons stay crisp.
const HUD_K = Math.max(1, Math.min(2, (window.devicePixelRatio || 1) * Math.min(window.innerWidth / 1280, window.innerHeight / 720)));
const TEXT_K = Math.max(1.5, HUD_K);
const addText = Phaser.GameObjects.GameObjectFactory.prototype.text;
Phaser.GameObjects.GameObjectFactory.prototype.text = function (x, y, str, style) { return addText.call(this, x, y, str, { resolution: TEXT_K, ...style }); };
function sharpen(game) {
  const r = game.renderer, gl = r && r.gl; if (!gl || HUD_K <= 1.05) return;
  const main = () => gl.getParameter(gl.FRAMEBUFFER_BINDING) === null;
  const vp = gl.viewport.bind(gl), sci = gl.scissor.bind(gl);
  gl.viewport = (x, y, w, h) => (main() ? vp(x * HUD_K, y * HUD_K, w * HUD_K, h * HUD_K) : vp(x, y, w, h));
  gl.scissor = (x, y, w, h) => (main() ? sci(x * HUD_K, y * HUD_K, w * HUD_K, h * HUD_K) : sci(x, y, w, h));
  game.canvas.width = Math.round(1280 * HUD_K); game.canvas.height = Math.round(720 * HUD_K);
  gl.viewport(0, 0, 1280, 720); gl.scissor(0, 0, 1280, 720);
}

// During 3D play the HUD is redrawn every second frame: the browser keeps showing the last one, and the match gets the time.
function halfRateHud(game) {
  const r = game.renderer; if (!r || !r.gl) return;
  let odd = false, skip = false;
  const pre = r.preRender, post = r.postRender, scenes = game.scene, draw = scenes.render;
  r.preRender = function () {
    const m = scenes.getScenes(true).find((s) => s.view3d && s.view3d.crowd);
    odd = !odd; skip = !!m && odd && (m.state === 'play' || m.phase === 'play');
    if (!skip) pre.call(this);
  };
  scenes.render = function (x) { if (!skip) draw.call(this, x); };
  r.postRender = function () { if (!skip) post.call(this); };
}

const config = {
  type: Phaser.AUTO,
  width: 1280,
  height: 720,
  parent: 'game-container',
  transparent: true,          // the 3D match canvas (#view3d) shows through during matches
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 0 }, debug: false },
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: { activePointers: 4 },
  render: { antialias: true, roundPixels: false },
  // ?timer=1 forces a setTimeout loop (for embedded previews that throttle rAF)
  fps: { target: 60, forceSetTimeOut: new URLSearchParams(location.search).has('timer') },
  callbacks: { postBoot: (game) => { sharpen(game); halfRateHud(game); } },
  scene: [BootScene, MenuScene, CareerScene, MatchScene, UIScene, TrainingScene, ShootDrill, DribbleDrill, PassDrill],
};

window.gameInstance = new Phaser.Game(config);
