// Round action buttons with drawn icons, shared by the match and the drills.
import { EV, FONT } from '../match/config.js';
import { sfx } from '../match/sfx.js';

export const BTN = {
  shoot: { r: 54, color: 0xdc2626, label: 'SHOOT' }, pass: { r: 43, color: 0x2563eb, label: 'PASS' },
  sprint: { r: 37, color: 0xd97706, label: 'SPRINT' }, switch: { r: 30, color: 0x475569, label: 'SWITCH' },
};
/** Button centres measured from the bottom-right corner of the screen. */
export const BTN_POS = { shoot: [78, 88], pass: [186, 62], sprint: [170, 158], switch: [64, 194] };

const shade = (c, k) => (Math.min(255, (c >> 16 & 255) * k) << 16) | (Math.min(255, (c >> 8 & 255) * k) << 8) | Math.min(255, (c & 255) * k);

function icon(g, name, s) {
  g.lineStyle(s * 0.13, 0xffffff, 1); g.fillStyle(0xffffff, 1);
  const line = (...p) => { g.beginPath(); g.moveTo(p[0] * s, p[1] * s); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * s, p[i + 1] * s); g.strokePath(); };
  if (name === 'shoot') {                                             // ball flying with speed lines
    g.fillCircle(s * 0.22, -s * 0.12, s * 0.34); line(-0.75, -0.3, -0.28, -0.3); line(-0.6, -0.02, -0.26, -0.02); line(-0.75, 0.26, -0.18, 0.26);
    g.fillStyle(0x7f1d1d, 1); const p = []; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 0.4; p.push({ x: s * 0.22 + Math.cos(a) * s * 0.15, y: -s * 0.12 + Math.sin(a) * s * 0.15 }); } g.fillPoints(p, true);
  } else if (name === 'pass') {                                       // ball → team-mate
    g.fillCircle(-s * 0.5, -s * 0.08, s * 0.19); line(-0.18, -0.08, 0.42, -0.08); g.fillTriangle(s * 0.32, -s * 0.36, s * 0.72, -s * 0.08, s * 0.32, s * 0.2);
  } else if (name === 'sprint') { line(-0.5, -0.42, -0.12, -0.08, -0.5, 0.26); line(-0.06, -0.42, 0.32, -0.08, -0.06, 0.26); }
  else if (name === 'tackle') {                                       // sliding boot
    line(-0.62, -0.5, -0.2, -0.02, 0.5, 0.1); g.fillCircle(s * 0.6, -s * 0.18, s * 0.19); line(-0.62, 0.3, 0.55, 0.3);
  } else {                                                            // switch: two arrows
    line(-0.46, -0.24, 0.3, -0.24); g.fillTriangle(s * 0.24, -s * 0.46, s * 0.56, -s * 0.24, s * 0.24, -s * 0.02);
    line(0.46, 0.16, -0.3, 0.16); g.fillTriangle(-s * 0.24, -s * 0.06, -s * 0.56, s * 0.16, -s * 0.24, s * 0.38);
  }
}

/** Creates one button; emits EV.TOUCH. Returns { c, name, set(label, iconName), up }. */
export function actionButton(scene, name, k = 1) {
  const { r, color, label } = BTN[name], bg = scene.add.graphics(), ic = scene.add.graphics();
  const face = (down) => {
    bg.clear(); bg.fillStyle(0x000000, 0.28); bg.fillCircle(0, 4, r + 1);
    bg.fillStyle(shade(color, 0.62), 0.92); bg.fillCircle(0, 0, r);
    bg.fillStyle(shade(color, down ? 1.25 : 1), 0.95); bg.fillCircle(0, down ? 1 : -2, r - 4);
    bg.fillStyle(0xffffff, 0.13); bg.fillEllipse(0, -r * 0.46, r * 1.25, r * 0.72);
    bg.lineStyle(2, 0xffffff, down ? 0.95 : 0.45); bg.strokeCircle(0, 0, r);
  };
  const t = scene.add.text(0, r * 0.56, label, { fontFamily: FONT, fontSize: `${Math.max(13, Math.round(r * 0.32))}px`, fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
  const c = scene.add.container(0, 0, [bg, ic, t]).setSize(r * 2, r * 2).setInteractive(new Phaser.Geom.Circle(r, r, r + 14), Phaser.Geom.Circle.Contains).setScale(k);
  face(false); ic.y = -r * 0.1; icon(ic, name, r * 0.62);
  let by = -1, cur = name;
  const send = (down) => { sfx.ensure(); face(down); c.setScale((down ? 0.92 : 1) * k); scene.game.events.emit(EV.TOUCH, { type: 'btn', name, down }); };
  const up = (p) => { if (by === p.id) { by = -1; send(false); } };
  c.on('pointerdown', (p) => { by = p.id; send(true); if (navigator.vibrate) navigator.vibrate(8); });
  c.on('pointerup', up); c.on('pointerout', up); scene.input.on('pointerup', up); scene.input.on('pointerupoutside', up);
  return { c, name, up, set(text, ico) { if (cur === ico) return; cur = ico; t.setText(text); ic.clear(); icon(ic, ico, r * 0.62); } };
}
