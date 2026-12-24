import { button } from '../ui/widgets.js';
import { EV, FONT, FONT_R, TEAM } from './config.js';
import { sfx } from './sfx.js';
import { BTN_POS, actionButton } from '../ui/buttons.js';

const dk = (c) => (((c >> 16 & 255) * 0.42) << 16) | (((c >> 8 & 255) * 0.42) << 8) | ((c & 255) * 0.42 | 0);
const lum = (c) => (0.299 * (c >> 16 & 255) + 0.587 * (c >> 8 & 255) + 0.114 * (c & 255)) / 255;
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][n % 10 > 3 || (n % 100 > 10 && n % 100 < 14) ? 0 : n % 10]);

/** HUD + touch controls + full-time card. Lives above the match; never scrolls. */
export class UIScene extends Phaser.Scene {
  constructor() { super('UI'); }

  create() {
    this.isTouch = this.sys.game.device.input.touch;
    this.input.addPointer(3);
    this.radarW = 132; this.radarH = 86;
    this.lastScore = [0, 0];
    this.radarDots = []; this.btns = []; this.joyId = -1;

    // Cinematic vignette (behind all HUD)
    this.vignette = this.add.image(0, 0, 'm_vignette').setOrigin(0).setAlpha(0.4).setVisible(!!this.scene.get('Match').use2d);   // 2D view only: it would stop at the board edge on wide phones

    // Scoreboard
    this.scoreBg = this.add.graphics();
    this.crestH = this.add.text(0, 0, 'F', { fontFamily: FONT, fontSize: '13px', color: '#0b3d1f' }).setOrigin(0.5);
    this.crestA = this.add.text(0, 0, 'R', { fontFamily: FONT, fontSize: '13px', color: '#5a0a0a' }).setOrigin(0.5);
    this.homeT = this.add.text(0, 0, TEAM[0].short, { fontFamily: FONT, fontSize: '15px', color: '#ffffff' }).setOrigin(0.5);
    this.awayT = this.add.text(0, 0, TEAM[1].short, { fontFamily: FONT, fontSize: '15px', color: '#ffffff' }).setOrigin(0.5);
    this.scoreT = this.add.text(0, 0, '0 - 0', { fontFamily: FONT, fontSize: '30px', color: '#ffffff' }).setOrigin(0.5);
    this.clockT = this.add.text(0, 0, '00:00', { fontFamily: FONT, fontSize: '15px', color: '#f1c40f' }).setOrigin(0.5);
    this.halfT = this.add.text(0, 0, '1ST HALF', { fontFamily: FONT_R, fontSize: '10px', color: 'rgba(255,255,255,0.55)', letterSpacing: 2 }).setOrigin(0.5);
    this.liveDot = this.add.circle(0, 0, 4, 0x22c55e);
    this.tweens.add({ targets: this.liveDot, alpha: 0.25, duration: 700, yoyo: true, repeat: -1 });

    // Stamina + controlled player
    this.stamBg = this.add.graphics();
    this.stamFill = this.add.rectangle(0, 0, 120, 8, 0x22c55e).setOrigin(0, 0.5);
    this.stamLbl = this.add.text(0, 0, 'STAMINA', { fontFamily: FONT_R, fontSize: '10px', color: 'rgba(255,255,255,0.6)', letterSpacing: 2 }).setOrigin(0, 1);
    this.ctrlT = this.add.text(0, 0, '#10  MID', { fontFamily: FONT, fontSize: '16px', color: '#f1c40f' }).setOrigin(0, 1);
    // stars + active power-up chip (kids layer)
    this.starIcon = this.add.image(0, 0, 'm_star').setScale(0.28).setTint(0xfacc15);
    this.starT = this.add.text(0, 0, '0', { fontFamily: FONT, fontSize: '20px', color: '#fde047' }).setOrigin(0, 0.5);
    this.puBg = this.add.graphics().setVisible(false);
    this.puT = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '14px', color: '#ffffff' }).setOrigin(0, 0.5).setVisible(false);
    // objectives panel
    this.objBg = this.add.graphics();
    this.objTitle = this.add.text(0, 0, 'OBJECTIVES', { fontFamily: FONT_R, fontSize: '10px', color: 'rgba(255,255,255,0.55)', letterSpacing: 3 });
    this.objRows = [0, 1, 2].map(() => ({
      box: this.add.text(0, 0, '○', { fontFamily: FONT, fontSize: '15px', color: 'rgba(255,255,255,0.6)' }).setOrigin(0, 0.5),
      txt: this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '15px', color: '#ffffff' }).setOrigin(0, 0.5),
      prog: this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '14px', color: '#f1c40f' }).setOrigin(1, 0.5),
    }));
    // praise pop (separate from the big centre pop so they can overlap)
    this.praiseT = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '42px', color: '#fde047', stroke: '#1a1200', strokeThickness: 7 }).setOrigin(0.5).setAlpha(0);
    this.praiseSub = this.add.text(0, 0, '', { fontFamily: FONT_R, fontSize: '13px', color: '#ffffff', letterSpacing: 3, stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setAlpha(0);

    // Shot power
    this.powBg = this.add.graphics().setVisible(false);
    this.powFill = this.add.rectangle(0, 0, 1, 12, 0xf1c40f).setOrigin(0, 0.5).setVisible(false);
    this.powLbl = this.add.text(0, 0, 'POWER', { fontFamily: FONT, fontSize: '11px', color: '#ffffff', letterSpacing: 3 }).setOrigin(0.5, 1).setVisible(false);

    // Radar (dots in the rival's own colour, brightened so it reads on the dark green)
    const aj = TEAM[1].jersey; this.awayDot = lum(aj) < 0.28 ? (lum(TEAM[1].jerseyLight || aj) < 0.3 ? 0xf87171 : TEAM[1].jerseyLight) : aj;
    { const d = this.awayDot, rr = (d >> 16) & 255, gg = (d >> 8) & 255, bb = d & 255; if (gg > rr + 20 && bb < gg + 60) this.awayDot = 0xfb7185; }   // green and teal clubs would look like us
    this.radarBg = this.add.graphics();
    for (let i = 0; i < 22; i++) this.radarDots.push(this.add.circle(0, 0, 3, 0xffffff));
    this.radarBall = this.add.circle(0, 0, 2.5, 0xffffff).setStrokeStyle(1, 0x000000, 0.8);

    // Centre pop
    this.popBand = this.add.rectangle(0, 0, 10, 100, 0x000000, 0.55).setAlpha(0);
    this.popT = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '64px', color: '#ffffff', stroke: '#000000', strokeThickness: 8 }).setOrigin(0.5).setAlpha(0);
    this.popSub = this.add.text(0, 0, '', { fontFamily: FONT_R, fontSize: '14px', color: '#f1c40f', letterSpacing: 4 }).setOrigin(0.5).setAlpha(0);

    // Hints / sound
    this.hintT = this.add.text(0, 0, 'WASD / ARROWS  move     SHIFT  sprint     SPACE (hold)  shoot / tackle     X  pass     Q  switch     ESC  pause', {
      fontFamily: FONT_R, fontSize: '11px', color: 'rgba(255,255,255,0.42)', letterSpacing: 1,
    }).setOrigin(0.5, 1).setVisible(!this.isTouch);
    // pause button (top right)
    const pg = this.add.graphics(); pg.fillStyle(0x070b14, 0.7); pg.fillCircle(0, 0, 25); pg.lineStyle(2, 0xffffff, 0.35); pg.strokeCircle(0, 0, 25); pg.fillStyle(0xffffff); pg.fillRoundedRect(-9, -10, 6, 20, 2); pg.fillRoundedRect(3, -10, 6, 20, 2);
    this.pauseBtn = this.add.container(0, 0, [pg]).setSize(50, 50).setInteractive(new Phaser.Geom.Circle(25, 25, 36), Phaser.Geom.Circle.Contains).on('pointerdown', () => this.setPaused(true));

    // replay badge
    const rg = this.add.graphics(); rg.fillStyle(0xdc2626); rg.fillRoundedRect(-74, -21, 148, 42, 8);
    this.replayTag = this.add.container(0, 0, [rg, this.add.text(0, 0, 'REPLAY', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#ffffff', letterSpacing: 4 }).setOrigin(0.5)]).setVisible(false).setDepth(80);
    this.skipT = this.add.text(0, 0, 'TAP TO SKIP', { fontFamily: FONT, fontSize: '20px', color: '#ffffff', stroke: '#000', strokeThickness: 4, letterSpacing: 2 }).setOrigin(0.5).setVisible(false).setDepth(80);
    this.buildPause();
    this.buildFullTime();
    this.buildIntro();
    if (this.isTouch) this.buildTouch();
    this.layout();
    this.scale.on('resize', this.layout, this);

    // Events from the match
    const ev = this.game.events;
    const h = {
      [EV.SCORE]: (hs, as, awayName) => {
        this.scoreT.setText(`${hs} - ${as}`);
        this.awayT.setText(TEAM[1].short).setColor(lum(TEAM[1].jersey) > 0.62 ? '#111827' : '#ffffff'); this.crestA.setText(TEAM[1].short[0]); void awayName;
        if (hs !== this.lastScore[0] || as !== this.lastScore[1]) this.tweens.add({ targets: this.scoreT, scale: 1.5, duration: 160, yoyo: true, ease: 'Back.out' });
        this.lastScore = [hs, as];
      },
      [EV.CLOCK]: (sec, half, state) => {
        const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
        this.clockT.setText(`${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`);
        this.halfT.setText(state === 'fulltime' ? 'FULL TIME' : state === 'halftime' ? 'HALF TIME' : half === 1 ? '1ST HALF' : '2ND HALF');
        this.liveDot.setVisible(state === 'play');
      },
      [EV.STAMINA]: (v) => { this.stamFill.setSize(Math.max(1, 212 * v), 6); this.stamFill.setFillStyle(v > 0.5 ? 0x22c55e : v > 0.25 ? 0xf59e0b : 0xef4444); },
      [EV.POWER]: (v) => {
        const on = v > 0;
        this.powBg.setVisible(on); this.powFill.setVisible(on); this.powLbl.setVisible(on);
        this.powFill.setSize(Math.max(1, 180 * v), 12);
        this.powFill.setFillStyle(v < 0.6 ? 0x22c55e : v < 0.85 ? 0xf1c40f : 0xef4444);
      },
      [EV.POP]: (p) => this.showPop(p),
      [EV.RADAR]: (dots, ball) => {
        const { x0, y0 } = this.radarOrigin();
        dots.forEach((d, i) => {
          const c = this.radarDots[i];
          c.setPosition(x0 + d.x * this.radarW, y0 + d.y * this.radarH);
          c.setFillStyle(d.ctrl ? 0xffffff : d.team === 0 ? 0x4ade80 : this.awayDot);
          c.setRadius(d.ctrl ? 4 : 3);
        });
        this.radarBall.setPosition(x0 + ball.x * this.radarW, y0 + ball.y * this.radarH);
      },
      [EV.CONTROLLED]: (num, name) => this.ctrlT.setText(`#${num}  ${name}`).setColor(name === 'F17' ? '#fde047' : '#ffffff'),
      [EV.FULLTIME]: (r) => this.showFullTime(r),
      [EV.INTRO]: (d) => this.showIntro(d),
      [EV.PRAISE]: (p) => this.showPraise(p),
      [EV.STARS]: (total, gained) => {
        this.starT.setText(String(total));
        if (gained > 0) {
          this.tweens.killTweensOf([this.starT, this.starIcon]);
          this.tweens.add({ targets: [this.starT, this.starIcon], scale: { from: 1.6, to: 1 }, duration: 320, ease: 'Back.out' });
          this.starIcon.setScale(0.28); this.tweens.add({ targets: this.starIcon, scale: 0.28, angle: { from: -25, to: 0 }, duration: 320 });
        }
      },
      [EV.POWERUP]: (s) => {
        const on = !!s;
        this.puBg.setVisible(on); this.puT.setVisible(on);
        if (s) this.puT.setText(`${s.emoji} ${s.label}${s.t > 0 ? '  ' + Math.ceil(s.t) + 's' : ''}`).setColor(s.type === 'fire' ? '#fdba74' : '#fde047');
      },
      [EV.OBJ]: (list) => {
        const sig = list.map(o => o.progress + (o.done ? 'd' : '')).join(); if (sig !== this.objSig) { this.objSig = sig; this.peekObjectives(list.some(o => o.progress) ? 3200 : 9000); }
        list.forEach((o, i) => {
          const r = this.objRows[i]; if (!r) return;
          r.box.setText(o.done ? '✓' : '○').setColor(o.done ? '#22c55e' : 'rgba(255,255,255,0.6)');
          r.txt.setText(o.text.toUpperCase()).setColor(o.done ? '#86efac' : '#ffffff');
          r.prog.setText(o.done ? `+${o.coins}` : `${o.progress}/${o.target}`).setColor(o.done ? '#fde047' : '#f1c40f');
          if (o.done && !r.flashed) { r.flashed = true; this.tweens.add({ targets: [r.txt, r.box], scale: { from: 1.25, to: 1 }, duration: 350, ease: 'Back.out' }); }
          if (!o.done) r.flashed = false;
        });
      },
    };
    this.objAll = [this.objBg, this.objTitle, ...this.objRows.flatMap(r => [r.box, r.txt, r.prog])];
    this.peekObjectives = (ms) => {
      this.tweens.killTweensOf(this.objAll); this.objAll.forEach(o => o.setAlpha(1));
      this.tweens.add({ targets: this.objAll, alpha: 0, delay: ms, duration: 500 });
    };
    Object.entries(h).forEach(([k, fn]) => ev.on(k, fn));
    const mt = this.scene.get('Match'); if (mt && mt.controlled) h[EV.CONTROLLED](mt.controlled.num, mt.controlled.name || mt.controlled.role);
    const reset = () => { this.ftPanel.setVisible(false); this.sideDim(false); this.objSig = ''; this.lastScore = [0, 0]; this.scoreT.setText('0 - 0'); };
    this.events.on('reset', reset);
    this.events.once('shutdown', () => { Object.entries(h).forEach(([k, fn]) => ev.off(k, fn)); this.scale.off('resize', this.layout, this); this.events.off('reset', reset); this.sideDim(false, true); });
    if (this.input.keyboard) this.input.keyboard.on('keydown-ENTER', () => { if (this.ftPanel.visible) this.toMenu('Career'); });
  }

  restart() { sfx.click(); this.sideDim(false); this.ftPanel.setVisible(false); this.lastScore = [0, 0]; this.game.events.emit(EV.RESTART); }
  toMenu(key) { sfx.click(); this.sideDim(false, true); this.ftPanel.setVisible(false); this.game.events.emit(EV.MENU, key); }

  radarOrigin() {
    const { width: w, height: h } = this.scale;
    return { x0: w / 2 - this.radarW / 2, y0: h - (this.isTouch ? 14 : 34) - this.radarH };
  }

  layout() {
    const { width: w, height: h } = this.scale;
    const compact = w < 700;
    this.vignette.setPosition(0, 0).setDisplaySize(w, h);

    // Broadcast scoreboard: [crest|F17] [ score ] [RIVALS|crest] + clock tab below
    const sw = compact ? 300 : 400, sh = 50, sx = w / 2 - sw / 2, sy = 10, tab = compact ? 80 : 120, mid = sw - tab * 2;
    const g = this.scoreBg; g.clear();
    g.fillStyle(0x000000, 0.55); g.fillRoundedRect(sx - 3, sy - 3, sw + 6, sh + 6, 8);
    g.fillStyle(dk(TEAM[0].jersey)); g.fillRoundedRect(sx, sy, tab, sh, { tl: 6, bl: 6, tr: 0, br: 0 });
    g.fillStyle(TEAM[0].jersey); g.fillRect(sx, sy, tab - 6, sh);
    g.fillStyle(0xffffff, 0.08); g.fillRect(sx, sy, tab - 6, sh / 2);
    g.fillStyle(dk(TEAM[1].jersey)); g.fillRoundedRect(sx + sw - tab, sy, tab, sh, { tl: 0, bl: 0, tr: 6, br: 6 });
    g.fillStyle(TEAM[1].jersey); g.fillRect(sx + sw - tab + 6, sy, tab - 6, sh);
    g.fillStyle(0xffffff, 0.08); g.fillRect(sx + sw - tab + 6, sy, tab - 6, sh / 2);
    g.fillStyle(0x070b14, 0.97); g.fillRect(sx + tab, sy, mid, sh);
    g.fillStyle(0xf1c40f); g.fillRect(sx + tab, sy + sh - 3, mid, 3);
    g.fillStyle(0xffffff, 0.06); g.fillRect(sx + tab, sy, mid, 1);
    // crests
    g.fillStyle(0xf1c40f); g.fillCircle(sx + 22, sy + sh / 2, 13); g.fillStyle(0xffffff, 0.25); g.fillCircle(sx + 19, sy + sh / 2 - 3, 6);
    g.fillStyle(0xffffff); g.fillCircle(sx + sw - 22, sy + sh / 2, 13); g.fillStyle(0xffffff, 0.35); g.fillCircle(sx + sw - 25, sy + sh / 2 - 3, 6);
    // clock tab
    const cw = 168, ch = 24, cy = sy + sh + 3;
    g.fillStyle(0x070b14, 0.95); g.fillRoundedRect(w / 2 - cw / 2, cy, cw, ch, { tl: 0, tr: 0, bl: 8, br: 8 });
    g.fillStyle(0xf1c40f, 0.6); g.fillRect(w / 2 - cw / 2, cy, cw, 1);
    this.crestH.setPosition(sx + 22, sy + sh / 2 + 1);
    this.crestA.setPosition(sx + sw - 22, sy + sh / 2 + 1);
    this.homeT.setPosition(sx + 42 + (tab - 48) / 2, sy + sh / 2).setFontSize(compact ? 18 : 22);
    this.awayT.setPosition(sx + sw - tab + 6 + (tab - 48) / 2, sy + sh / 2).setFontSize(compact ? 18 : 22);
    this.scoreT.setPosition(w / 2, sy + sh / 2 - 1).setFontSize(compact ? 30 : 36);
    this.clockT.setPosition(w / 2 - 34, cy + ch / 2).setFontSize(17);
    this.halfT.setPosition(w / 2 + 36, cy + ch / 2);
    this.liveDot.setPosition(w / 2 - 72, cy + ch / 2);

    // player strip sits on top of the radar, bottom centre: name, energy, stars
    const cw2 = 236, bx = w / 2 - cw2 / 2 + 12, by = this.radarOrigin().y0 - 22;
    this.stamBg.clear();
    this.stamBg.fillStyle(0x070b14, 0.72); this.stamBg.fillRoundedRect(w / 2 - cw2 / 2, by - 30, cw2, 42, 10);
    this.stamBg.fillStyle(0xffffff, 0.16); this.stamBg.fillRoundedRect(bx, by, cw2 - 24, 6, 3);
    this.stamFill.setPosition(bx, by + 3); this.stamLbl.setVisible(false); this.ctrlT.setPosition(bx, by - 3).setFontSize(20);
    this.starIcon.setPosition(w / 2 + cw2 / 2 - 48, by - 15); this.starT.setPosition(w / 2 + cw2 / 2 - 36, by - 15);
    // active power-up, above the strip
    this.puBg.clear(); this.puBg.fillStyle(0x070b14, 0.78); this.puBg.fillRoundedRect(w / 2 - 110, by - 72, 220, 34, 10); this.puBg.lineStyle(2, 0xf1c40f, 0.9); this.puBg.strokeRoundedRect(w / 2 - 110, by - 72, 220, 34, 10);
    this.puT.setPosition(w / 2, by - 55).setOrigin(0.5).setFontSize(20);
    // objectives (top-left)
    const ox = 14, oy = 14, ow = 290;
    this.objBg.clear(); this.objBg.fillStyle(0x070b14, 0.74); this.objBg.fillRoundedRect(ox, oy, ow, 120, 12);
    this.objBg.fillStyle(0xf1c40f, 0.9); this.objBg.fillRect(ox, oy + 12, 4, 88);
    this.objTitle.setPosition(ox + 14, oy + 8).setFontSize(13);
    this.objRows.forEach((r, i) => { const ry = oy + 40 + i * 26; r.box.setPosition(ox + 12, ry); r.txt.setPosition(ox + 30, ry).setFontSize(20); r.prog.setPosition(ox + ow - 10, ry); });
    // praise pop, above the big pop
    this.praiseT.setPosition(w / 2, h * 0.18);
    this.praiseSub.setPosition(w / 2, h * 0.18 + 34);

    const pw = 180, px = w / 2 - pw / 2, py = by - 104;
    this.powBg.clear();
    this.powBg.fillStyle(0x000000, 0.6); this.powBg.fillRoundedRect(px - 8, py - 26, pw + 16, 46, 8);
    this.powBg.fillStyle(0xffffff, 0.12); this.powBg.fillRoundedRect(px, py - 6, pw, 12, 6);
    this.powFill.setPosition(px, py); this.powLbl.setPosition(w / 2, py - 10);

    const { x0, y0 } = this.radarOrigin();
    const r = this.radarBg; r.clear();
    r.fillStyle(0x000000, 0.6); r.fillRoundedRect(x0 - 8, y0 - 8, this.radarW + 16, this.radarH + 16, 8);
    r.fillStyle(0x14532d, 0.7); r.fillRect(x0, y0, this.radarW, this.radarH);
    r.lineStyle(1, 0xffffff, 0.55); r.strokeRect(x0, y0, this.radarW, this.radarH);
    r.lineBetween(x0 + this.radarW / 2, y0, x0 + this.radarW / 2, y0 + this.radarH);
    r.strokeCircle(x0 + this.radarW / 2, y0 + this.radarH / 2, 11);
    r.strokeRect(x0, y0 + this.radarH * 0.21, this.radarW * 0.165, this.radarH * 0.58);
    r.strokeRect(x0 + this.radarW * 0.835, y0 + this.radarH * 0.21, this.radarW * 0.165, this.radarH * 0.58);

    this.popBand.setPosition(w / 2, h * 0.36).setSize(w, 100);
    this.popT.setPosition(w / 2, h * 0.36);
    this.popSub.setPosition(w / 2, h * 0.36 + 48);
    this.hintT.setPosition(w / 2, h - 8);
    this.pauseBtn.setPosition(w - 42, 40); this.replayTag.setPosition(110, 130); this.skipT.setPosition(w / 2, h - 40); this.pausePanel.setPosition(w / 2, h / 2);
    this.ftPanel.setPosition(w / 2, h / 2);
    this.layoutTouch();
  }

  showPop(p) {
    const size = p.size || 'sm';
    this.tweens.killTweensOf([this.popT, this.popSub, this.popBand]);
    this.popT.setText(p.text).setFontSize(size === 'lg' ? 84 : size === 'md' ? 52 : 34)
      .setColor(p.text === 'GOAL!' ? '#f1c40f' : p.text === 'CONCEDED' ? '#ef4444' : '#ffffff').setScale(0.6).setAlpha(1);
    this.popSub.setText(p.sub || '').setAlpha(p.sub ? 1 : 0);
    this.popBand.setAlpha(size === 'sm' ? 0 : 1).setScale(1, 0.2);
    const hold = size === 'lg' ? 1900 : size === 'md' ? 1100 : 700;
    this.tweens.add({ targets: this.popT, scale: 1, duration: 260, ease: 'Back.out' });
    this.tweens.add({ targets: this.popBand, scaleY: 1, duration: 220, ease: 'Cubic.out' });
    this.tweens.add({ targets: [this.popT, this.popSub, this.popBand], alpha: 0, delay: hold, duration: 350 });
    if (p.text === 'GOAL!') this.tweens.add({ targets: this.popT, angle: { from: -3, to: 3 }, duration: 90, yoyo: true, repeat: 6 });
    else this.popT.setAngle(0);
  }

  /** Quick, bouncy praise ("NICE PASS!", "COMBO x3!") — separate from the big centre pop. */
  showPraise(p) {
    this.tweens.killTweensOf([this.praiseT, this.praiseSub]);
    this.praiseT.setText(p.text).setAlpha(1).setScale(0.5).setAngle(Phaser.Math.Between(-4, 4));
    this.praiseSub.setText(p.sub || '').setAlpha(p.sub ? 1 : 0);
    this.tweens.add({ targets: this.praiseT, scale: 1, duration: 260, ease: 'Back.out' });
    this.tweens.add({ targets: this.praiseT, y: this.praiseT.y - 10, duration: 900, ease: 'Sine.out', yoyo: false });
    this.tweens.add({ targets: [this.praiseT, this.praiseSub], alpha: 0, delay: 1000, duration: 300, onComplete: () => this.praiseT.setY(this.scale.height * 0.18) });
  }

  // ─── Match intro: team blocks slide in, VS badge, week / difficulty ───────
  buildIntro() {
    this.inBand = this.add.rectangle(0, 0, 4000, 150, 0x000000, 0.72);
    this.inHomeG = this.add.graphics(); this.inAwayG = this.add.graphics();
    this.inHome = this.add.container(0, 0, [this.inHomeG,
      this.add.text(0, -14, 'F17', { fontFamily: FONT, fontSize: '60px', color: '#ffffff', stroke: '#06240f', strokeThickness: 6 }).setOrigin(0.5),
      this.add.text(0, 32, 'PRO ACADEMY', { fontFamily: FONT_R, fontSize: '12px', color: 'rgba(255,255,255,0.75)', letterSpacing: 5 }).setOrigin(0.5)]);
    this.inAwayT = this.add.text(0, -14, 'RIVALS', { fontFamily: FONT, fontSize: '46px', color: '#ffffff', stroke: '#3a0606', strokeThickness: 6 }).setOrigin(0.5);
    this.inAway = this.add.container(0, 0, [this.inAwayG, this.inAwayT,
      this.add.text(0, 32, 'AWAY', { fontFamily: FONT_R, fontSize: '12px', color: 'rgba(255,255,255,0.75)', letterSpacing: 5 }).setOrigin(0.5)]);
    const vsG = this.add.graphics(); vsG.fillStyle(0x0b1220); vsG.fillCircle(0, 0, 34); vsG.lineStyle(3, 0xf1c40f); vsG.strokeCircle(0, 0, 34);
    this.inVs = this.add.container(0, 0, [vsG, this.add.text(0, 0, 'VS', { fontFamily: FONT, fontSize: '28px', color: '#f1c40f' }).setOrigin(0.5)]);
    this.inSub = this.add.text(0, 0, '', { fontFamily: FONT_R, fontSize: '13px', color: '#f1c40f', letterSpacing: 6 }).setOrigin(0.5);
    this.intro = this.add.container(0, 0, [this.inBand, this.inHome, this.inAway, this.inVs, this.inSub]).setVisible(false).setDepth(90);
    [this.inHomeG, this.inAwayG].forEach((g, i) => {
      const col = i === 0 ? TEAM[0].jersey : TEAM[1].jersey, dark = i === 0 ? 0x0b3d1f : dk(TEAM[1].jersey);
      g.fillStyle(dark); g.fillRect(-170, -55, 340, 110);
      g.fillStyle(col); g.fillRect(-164, -49, 328, 98);
      g.fillStyle(0xffffff, 0.08); g.fillRect(-164, -49, 328, 40);
      g.fillStyle(0xf1c40f); g.fillRect(i === 0 ? 150 : -164, -49, 14, 98);
    });
  }

  showIntro(d) {
    const { width: w, height: h } = this.scale;
    this.inAwayT.setText((d.away || 'RIVALS').toUpperCase()).setFontSize(d.away && d.away.length > 9 ? 36 : 46);
    this.inSub.setText(d.sub || '');
    this.intro.setVisible(true).setAlpha(1);
    this.inBand.setPosition(w / 2, h / 2);
    this.inHome.setPosition(-300, h / 2); this.inAway.setPosition(w + 300, h / 2);
    this.inVs.setPosition(w / 2, h / 2).setScale(0);
    this.inSub.setPosition(w / 2, h / 2 + 96).setAlpha(0);
    this.tweens.add({ targets: this.inHome, x: w / 2 - 230, duration: 520, ease: 'Cubic.out' });
    this.tweens.add({ targets: this.inAway, x: w / 2 + 230, duration: 520, ease: 'Cubic.out' });
    this.tweens.add({ targets: this.inVs, scale: 1, duration: 420, delay: 380, ease: 'Back.out' });
    this.tweens.add({ targets: this.inSub, alpha: 1, duration: 300, delay: 600 });
    this.tweens.add({ targets: this.intro, alpha: 0, duration: 400, delay: 2500, onComplete: () => this.intro.setVisible(false) });
    sfx.ensure();
  }

  buildPause() {
    const dim = this.add.rectangle(0, 0, 4000, 4000, 0x030712, 0.72).setInteractive();
    const card = this.add.graphics(); card.fillStyle(0x0b1220, 0.98); card.fillRoundedRect(-190, -210, 380, 420, 22); card.lineStyle(2, 0xf1c40f, 0.8); card.strokeRoundedRect(-190, -210, 380, 420, 22);
    const title = this.add.text(0, -160, 'PAUSED', { fontFamily: FONT, fontSize: '46px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
    const mk = (y, label, color, tc, cb) => {
      const g = this.add.graphics(); g.fillStyle(color); g.fillRoundedRect(-150, -31, 300, 62, 16);
      const t = this.add.text(0, 0, label, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: tc }).setOrigin(0.5);
      const c = this.add.container(0, y, [g, t]).setSize(300, 62).setInteractive({ useHandCursor: true }).on('pointerdown', () => { sfx.ensure(); sfx.click(); c.setScale(0.95); }).on('pointerout', () => c.setScale(1)).on('pointerup', () => { c.setScale(1); cb(t); });
      return c;
    };
    this.pausePanel = this.add.container(0, 0, [dim, card, title,
      mk(-80, 'PLAY ON', 0x22c55e, '#04170a', () => this.setPaused(false)),
      mk(-6, 'START AGAIN', 0x1f2937, '#ffffff', () => { this.setPaused(false); this.restart(); }),
      mk(68, sfx.muted ? 'SOUND: OFF' : 'SOUND: ON', 0x1f2937, '#ffffff', (t) => { sfx.setMuted(!sfx.muted); t.setText(sfx.muted ? 'SOUND: OFF' : 'SOUND: ON'); }),
      mk(142, 'LEAVE MATCH', 0x7f1d1d, '#ffffff', () => { this.setPaused(false); this.toMenu('Menu'); }),
    ]).setVisible(false).setDepth(110);
    const away = () => { if (document.hidden) this.setPaused(true); };           // phone locked or app switched: stop the match
    document.addEventListener('visibilitychange', away);
    this.events.once('shutdown', () => document.removeEventListener('visibilitychange', away));
    const kb = this.input.keyboard; if (kb) ['ESC', 'P'].forEach((k) => kb.on('keydown-' + k, () => this.setPaused(!this.pausePanel.visible)));
  }

  setPaused(on) {
    if (this.ftPanel.visible || on === this.pausePanel.visible) return;
    this.pausePanel.setVisible(on); this.sideDim(on, !on);
    if (on) this.scene.pause('Match'); else this.scene.resume('Match');
  }

  /** Buttons say what they will do right now: with the ball SHOOT / PASS, without it TACKLE / SWITCH. */
  update() {
    const m = this.scene.get('Match'); if (!m || !m.ball || !this.scene.isActive('Match')) return;
    const own = m.ball.owner, def = !!own && own.team !== m.userTeam;
    for (const b of this.btns) { if (b.name === 'shoot') def ? b.set('TACKLE', 'tackle') : b.set('SHOOT', 'shoot'); else if (b.name === 'pass') def ? b.set('SWITCH', 'switch') : b.set('PASS', 'pass'); }
    const rep = m.state === 'replay', show = !(rep || m.state === 'goal' || m.state === 'fulltime');
    if (show !== this.wasShow) {
      this.wasShow = show;
      [...this.btns.map(b => b.c), this.joyBase, this.joyKnob, this.radarBg, ...this.radarDots, this.radarBall, this.stamBg, this.stamFill, this.ctrlT, this.starIcon, this.starT, this.aimT].forEach(o => o && o.setVisible(show));
    }
    if (rep !== this.wasReplay) {
      this.wasReplay = rep; this.replayTag.setVisible(rep); this.skipT.setVisible(rep);
      if (rep) { this.tweens.add({ targets: this.replayTag, alpha: { from: 0.35, to: 1 }, duration: 500, yoyo: true, repeat: -1 }); this.input.once('pointerdown', () => m.skipReplay()); }
      else { this.tweens.killTweensOf(this.replayTag); }
    }
  }

  buildFullTime() {
    const bg = this.add.rectangle(0, 0, 4000, 4000, 0x000000, 0.78).setInteractive();
    this.ftCard = this.add.graphics();
    const T = (y, size, color, o = {}) => this.add.text(o.x || 0, y, '', { fontFamily: o.r ? FONT_R : FONT, fontSize: size + 'px', color, ...(o.s ? { stroke: '#000', strokeThickness: o.s } : {}), ...(o.l ? { letterSpacing: o.l } : {}) }).setOrigin(o.ox ?? 0.5, 0.5);
    this.ftTitle = T(-250, 15, 'rgba(255,255,255,0.75)', { r: 1, l: 5 }).setText('FULL TIME');
    this.ftStars = [0, 1, 2].map(i => this.add.image(-88 + i * 88, i === 1 ? -200 : -192, 'm_star').setScale(1.25).setTint(0x334155));
    this.ftRes = T(-124, 60, '#f1c40f', { s: 6 });
    this.ftScore = T(-44, 72, '#ffffff');
    this.ftHome = T(-44, 20, '#ffffff', { x: -112, ox: 1 }); this.ftAway = T(-44, 20, '#ffffff', { x: 112, ox: 0 });
    // three tiles: goals, XP, coins
    this.ftTiles = ['YOUR GOALS', 'XP', 'COINS'].map((l, i) => { const x = -212 + i * 212; return { v: T(34, 30, i === 2 ? '#fde047' : '#ffffff', { x }), l: T(60, 12, 'rgba(255,255,255,0.7)', { x, r: 1, l: 2 }).setText(l) }; });
    this.ftRating = T(98, 19, '#fde047');
    this.ftObjs = [0, 1, 2].map(i => ({ t: T(144 + i * 25, 16, '#ffffff', { x: -290, ox: 0 }), c: T(144 + i * 25, 16, '#fde047', { x: 290, ox: 1 }) }));
    const b1 = button(this, -150, 248, 280, 60, 'CONTINUE', { size: 26, onClick: () => this.toMenu('Career') });
    const b2 = button(this, 150, 248, 280, 60, 'MAIN MENU', { size: 24, color: 0x334155, text: '#ffffff', onClick: () => this.toMenu('Menu') });
    this.ftPanel = this.add.container(0, 0, [bg, this.ftCard, this.ftTitle, this.ftRes, this.ftScore, this.ftHome, this.ftAway, this.ftRating,
      ...this.ftTiles.flatMap(t => [t.v, t.l]), ...this.ftStars, ...this.ftObjs.flatMap(o => [o.t, o.c]), b1, b2]).setVisible(false).setDepth(100);
  }

  showFullTime(r) {
    const col = r.won ? 0x22c55e : r.drew ? 0xf1c40f : 0xef4444;
    const c = this.ftCard; c.clear();
    c.fillStyle(0x000000, 0.45); c.fillRoundedRect(-336, -272, 680, 566, 26);
    c.fillStyle(0x0b1220, 0.98); c.fillRoundedRect(-340, -280, 680, 566, 26);
    c.fillStyle(col, 0.16); c.fillRoundedRect(-340, -280, 680, 192, { tl: 26, tr: 26, bl: 0, br: 0 });
    c.lineStyle(2.5, col, 0.9); c.strokeRoundedRect(-340, -280, 680, 566, 26);
    c.fillStyle(0xffffff, 0.06); [-1, 0, 1].forEach(k => c.fillRoundedRect(k * 212 - 100, 10, 200, 64, 12));
    c.fillStyle(0xffffff, 0.1); c.fillRoundedRect(-310, 114, 620, 8, 4);
    c.fillStyle(0xfacc15); c.fillRoundedRect(-310, 114, Math.max(8, Math.round(620 * (r.xpFrac || 0))), 8, 4);
    this.ftHome.setText(TEAM[0].name); this.ftAway.setText(r.awayName || 'RIVALS');
    [this.ftHome, this.ftAway].forEach(t => t.setScale(Math.min(1, 200 / t.width)));
    this.ftRes.setText(r.won ? 'VICTORY!' : r.drew ? 'DRAW' : 'GOOD TRY!').setColor(r.won ? '#4ade80' : r.drew ? '#fde047' : '#fca5a5');
    this.ftScore.setText(`${r.home} - ${r.away}`);
    this.ftTiles[0].v.setText(String(r.userGoals)); this.ftTiles[1].v.setText(`+${r.xp}`); this.ftTiles[2].v.setText(`+${r.coins || 0}`);
    this.ftRating.setText(r.league ? `${r.league.name}   ·   ${ord(r.league.position).toUpperCase()} PLACE   ·   ${r.league.points} PTS${r.league.seasonOver ? '   ·   SEASON OVER' : ''}` : `FRIENDLY   ·   RATING ${r.rating}`);
    const objs = r.objectives || [];
    this.ftObjs.forEach((o, i) => { const q = objs[i]; o.t.setText(q ? `${q.done ? '✓' : '○'}   ${q.text.toUpperCase()}` : '').setColor(q && q.done ? '#86efac' : 'rgba(255,255,255,0.6)'); o.c.setText(q && q.done ? `+${q.coins}` : ''); });
    // stars light up one by one
    const n = r.starRating || 1;
    this.ftStars.forEach((s, i) => {
      s.setTint(0x334155).setScale(1.25);
      if (i < n) this.time.delayedCall(1500 + i * 350, () => {
        s.setTint(0xfacc15);
        this.tweens.add({ targets: s, scale: { from: 2.2, to: 1.4 }, angle: { from: -30, to: 0 }, duration: 380, ease: 'Back.out' });
        sfx.star();
      });
    });
    this.ftPanel.setVisible(true).setAlpha(0);
    this.tweens.add({ targets: this.ftPanel, alpha: 1, duration: 500, delay: 1200 });
    this.time.delayedCall(1200, () => { if (this.ftPanel.visible) this.sideDim(true); });
    this.time.delayedCall(1200, () => sfx.result(!!r.won));
  }

  /**
   * The 3D pitch fills the whole window but the HUD canvas is 16:9, so on wide phones the
   * full-time dim would stop short of the screen edges. Two DOM strips cover the gap.
   */
  sideDim(on, remove = false) {
    const r = this.game.canvas.getBoundingClientRect(), W = window.innerWidth;
    this.dims = this.dims || ['left', 'right'].map(() => { const d = document.createElement('div'); d.className = 'side-dim'; document.body.appendChild(d); return d; });
    this.dims[0].style.left = '0'; this.dims[0].style.width = `${Math.max(0, r.left)}px`;
    this.dims[1].style.right = '0'; this.dims[1].style.width = `${Math.max(0, W - r.right)}px`;
    this.dims.forEach(d => { d.style.opacity = on ? '1' : '0'; });
    if (remove) { this.dims.forEach(d => d.remove()); this.dims = null; }
  }

  buildTouch() {
    // the stick is always on screen at its home spot (bottom-left) so kids can see where to steer;
    // it jumps under the thumb wherever the left half is touched and goes home on release
    this.joyBase = this.add.circle(0, 0, 62, 0x070b14, 0.38).setStrokeStyle(3, 0xffffff, 0.5);
    this.joyKnob = this.add.circle(0, 0, 29, 0xffffff, 0.8).setStrokeStyle(4, 0x000000, 0.15);
    this.joyHome = () => { const hx = 126, hy = this.scale.height - 104; this.joyBase.setPosition(hx, hy).setAlpha(0.85); this.joyKnob.setPosition(hx, hy).setAlpha(0.85); };
    ['shoot', 'pass', 'sprint'].forEach((n) => this.btns.push(actionButton(this, n)));

    this.input.on('pointerdown', (p) => {
      if (p.x > this.scale.width * 0.5 || this.joyId !== -1 || this.ftPanel.visible || this.pausePanel.visible) return;
      sfx.ensure(); this.joyId = p.id;
      this.joyBase.setPosition(p.x, p.y).setAlpha(1); this.joyKnob.setPosition(p.x, p.y).setAlpha(1);
    });
    this.input.on('pointermove', (p) => {
      if (p.id !== this.joyId) return;
      let dx = p.x - this.joyBase.x, dy = p.y - this.joyBase.y;
      const m = Math.hypot(dx, dy), R = 58;
      if (m > R) { dx = dx / m * R; dy = dy / m * R; }
      this.joyKnob.setPosition(this.joyBase.x + dx, this.joyBase.y + dy);
      // radial dead zone, then full speed from 60% of the throw so small thumbs still sprint in a straight line
      const mag = Math.min(1, m / R), out = mag < 0.14 ? 0 : Math.min(1, (mag - 0.14) / 0.46);
      this.game.events.emit(EV.TOUCH, { type: 'axis', x: (dx / (mag * R || 1)) * out, y: (dy / (mag * R || 1)) * out });
    });
    const end = (p) => {
      if (p.id !== this.joyId) return;
      this.joyId = -1; this.joyHome();
      this.game.events.emit(EV.TOUCH, { type: 'axis', x: 0, y: 0 });
    };
    this.input.on('pointerup', end); this.input.on('pointerupoutside', end);
  }

  layoutTouch() {
    if (!this.isTouch) return;
    const { width: w, height: h } = this.scale;
    this.btns.forEach(b => b.c.setPosition(w - BTN_POS[b.name][0], h - BTN_POS[b.name][1]));
    if (this.joyId === -1) this.joyHome();
  }
}
