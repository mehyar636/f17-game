import { EV } from './config.js';
import { sfx } from './sfx.js';
import { BTN_POS, actionButton } from '../ui/buttons.js';

/**
 * Virtual joystick (left half) + action buttons (right) that emit EV.TOUCH, consumed by Controls.
 * Works in any scene; objects are fixed to the camera (scrollFactor 0).
 */
export class TouchPad {
  /**
   * opts.map(sx, sy) → position for a scrollFactor-0 object so it appears at screen (sx, sy) under a zoomed camera;
   * opts.scale = 1 / zoom. Omit both when the scene's camera is at zoom 1.
   */
  constructor(scene, buttons = ['shoot', 'pass', 'sprint'], depth = 20000, opts = {}) {
    this.scene = scene; this.joyId = -1; this.btns = [];
    this.map = opts.map || ((x, y) => ({ x, y })); this.k = opts.scale || 1;
    this.joyBase = scene.add.circle(0, 0, 62, 0x070b14, 0.38).setStrokeStyle(3, 0xffffff, 0.5).setScrollFactor(0).setDepth(depth).setScale(this.k);
    this.joyKnob = scene.add.circle(0, 0, 29, 0xffffff, 0.8).setStrokeStyle(4, 0x000000, 0.15).setScrollFactor(0).setDepth(depth).setScale(this.k);
    this.ups = [];
    buttons.forEach(name => {
      const b = actionButton(scene, name, this.k); b.c.setScrollFactor(0).setDepth(depth);
      this.ups.push(b.up); this.btns.push(b);
    });
    this.onDown = (p) => {
      if (p.x > scene.scale.width * 0.5 || this.joyId !== -1 || this.locked) return;
      sfx.ensure(); this.joyId = p.id; this.joyOrigin = { x: p.x, y: p.y };
      const q = this.map(p.x, p.y);
      this.joyBase.setPosition(q.x, q.y).setAlpha(1); this.joyKnob.setPosition(q.x, q.y).setAlpha(1);
    };
    this.onMove = (p) => {
      if (p.id !== this.joyId) return;
      let dx = p.x - this.joyOrigin.x, dy = p.y - this.joyOrigin.y;
      const m = Math.hypot(dx, dy), R = 58;
      if (m > R) { dx = dx / m * R; dy = dy / m * R; }
      this.joyKnob.setPosition(this.joyBase.x + dx * this.k, this.joyBase.y + dy * this.k);
      const mag = Math.min(1, m / R), out = mag < 0.14 ? 0 : Math.min(1, (mag - 0.14) / 0.46);
      scene.game.events.emit(EV.TOUCH, { type: 'axis', x: (dx / (mag * R || 1)) * out, y: (dy / (mag * R || 1)) * out });
    };
    this.onUp = (p) => {
      if (p.id !== this.joyId) return;
      this.joyId = -1; this.home();
      scene.game.events.emit(EV.TOUCH, { type: 'axis', x: 0, y: 0 });
    };
    scene.input.on('pointerdown', this.onDown); scene.input.on('pointermove', this.onMove);
    scene.input.on('pointerup', this.onUp); scene.input.on('pointerupoutside', this.onUp);
    scene.events.once('shutdown', () => this.destroy());
    this.layout();
  }

  /** Disable the joystick (e.g. while a result card is open). */
  setLocked(v) { this.locked = v; this.joyBase.setVisible(!v); this.joyKnob.setVisible(!v); }

  /** Park the stick at its always-visible home spot, bottom-left. */
  home() {
    const q = this.map(126, this.scene.scale.height - 104);
    this.joyBase.setPosition(q.x, q.y).setAlpha(0.85); this.joyKnob.setPosition(q.x, q.y).setAlpha(0.85);
  }

  layout() {
    const { width: w, height: h } = this.scene.scale;
    this.btns.forEach(b => { const q = this.map(w - BTN_POS[b.name][0], h - BTN_POS[b.name][1]); b.c.setPosition(q.x, q.y); });
    if (this.joyId === -1) this.home();
  }

  destroy() {
    const i = this.scene.input;
    i.off('pointerdown', this.onDown); i.off('pointermove', this.onMove); i.off('pointerup', this.onUp); i.off('pointerupoutside', this.onUp);
    (this.ups || []).forEach((u) => { i.off('pointerup', u); i.off('pointerupoutside', u); });
    this.scene.game.events.emit(EV.TOUCH, { type: 'axis', x: 0, y: 0 });
  }
}
