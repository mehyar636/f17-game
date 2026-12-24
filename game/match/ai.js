import { BOX_H, BOX_W, CX, CY, GOAL_W, PITCH_H, PITCH_W, PLAYER_SPEED, PX, PY } from './config.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  const t = Phaser.Math.Clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
function openness(ctx, m) {
  let best = 400;
  for (const o of ctx.players) if (o.team !== m.team) best = Math.min(best, dist(o, m));
  return best;
}
function laneBlocked(ctx, from, to) {
  for (const o of ctx.players) {
    if (o.team === from.team) continue;
    if (segDist(o.x, o.y, from.x, from.y, to.x, to.y) < 34 && dist(o, from) > 20) return true;
  }
  return false;
}

/** Best pass option for p. prefX/prefY = preferred direction (unit) or undefined. */
export function bestPass(ctx, p, prefX, prefY, minScore = -Infinity, cone = 0.15) {
  const dir = ctx.attackDir(p.team);
  let best = null, bs = minScore;
  for (const m of ctx.players) {
    if (m.team !== p.team || m === p || m.isGK) continue;
    const d = dist(m, p);
    if (d < 60 || d > 900) continue;
    const ux = (m.x - p.x) / d, uy = (m.y - p.y) / d;
    let s = 0;
    if (prefX !== undefined && prefY !== undefined) {
      const dot = ux * prefX + uy * prefY;
      if (dot < cone) continue;
      s += dot * (cone > 0.5 ? 6 : 2.2);
    }
    s += (dir * (m.x - p.x)) / 500;
    s += Math.min(openness(ctx, m), 220) / 220;
    s -= d / 1100;
    if (laneBlocked(ctx, p, m)) s -= 1.4;
    // kids mode: AI teammates like giving the ball to the kid's player
    if (m === ctx.controlled && ctx.kids) s += ctx.kids.teammateBias;
    if (s > bs) { bs = s; best = m; }
  }
  return best;
}

/** Is there a clear shooting lane from p to the point (gx, gy)? The keeper does not count. */
function laneClear(ctx, p, gx, gy) {
  for (const o of ctx.players) if (o.team !== p.team && !o.isGK && segDist(o.x, o.y, p.x, p.y, gx, gy) < 30 && dist(o, p) > 14) return false;
  return true;
}

/**
 * Team play. Defending: one player presses goal-side of the ball and picks a moment to go in, a second covers behind,
 * the rest mark. Attacking: the shape moves up, wingers hold width and forwards make runs in behind.
 */
export function updateAI(ctx, dt) {
  const { ball, players, diff } = ctx;
  const BASE = PLAYER_SPEED * diff.aiSpeed;
  const owner = ball.owner;
  const bpx = ball.x + ball.vx * 0.28, bpy = ball.y + ball.vy * 0.28;

  for (let team = 0; team < 2; team++) {
    const dir = ctx.attackDir(team), isUser = team === ctx.userTeam;
    const mates = players.filter(p => p.team === team);
    const own = ctx.ownGoal(team);
    const teamHasBall = !!owner && owner.team === team;
    const oppHasBall = !!owner && owner.team !== team;
    const locked = !!ctx.restartLock && ctx.restartLock.team !== team && ctx.restartLock.t > 0;
    const base = isUser ? PLAYER_SPEED * 0.94 : BASE;

    // where the first defender wants to be: between the ball and his own goal
    const gx0 = own.x - bpx, gy0 = own.y - bpy, gm = Math.hypot(gx0, gy0) || 1, ux = gx0 / gm, uy = gy0 / gm;
    const press = { x: bpx + ux * 60, y: bpy + uy * 60 };
    const free = mates.filter(p => !p.isGK && !p.controlled).sort((a, b) => dist(a, press) - dist(b, press));
    let first = free[0] || null, second = free[1] || null;
    if (ctx.receiver && ctx.receiver.team === team && !ctx.receiver.controlled) { first = ctx.receiver; second = null; }
    // the human is already on the ball carrier: the team-mate covers instead of crowding in
    const userOnIt = isUser && ctx.controlled && dist(ctx.controlled, ball) < 170;
    const keeperHas = !!owner && owner.isGK;

    for (const p of mates) {
      if (p.commitT > 0) p.commitT -= dt;
      if (p.commitCd > 0) p.commitCd -= dt;
      if (p.runT > 0) p.runT -= dt;
      if (p.controlled) continue;
      if (p.isGK) { goalkeeper(ctx, p, dt, base); continue; }
      if (owner === p) { possess(ctx, p, dt, base); continue; }

      let tx = p.homeX + (ball.x - CX) * 0.45;
      let ty = p.homeY + (ball.y - CY) * 0.3;
      let speed = base * 0.78, accel = 7;
      const d = dist(p, ball);

      if (teamHasBall) {
        tx += dir * (p.role === 'FWD' ? 230 : p.role === 'MID' ? 160 : 90);
        // runs in behind: a forward (or a midfielder now and then) bursts towards the box
        if (!(p.runT > 0) && p.role !== 'DEF' && Math.random() < dt * (p.role === 'FWD' ? 0.35 : 0.12)) p.runT = 1.6;
        if (p.runT > 0) { tx = Math.min(PITCH_W, Math.max(0, p.x - PX + dir * 260)) + PX; ty = p.y + (CY - p.y) * 0.35; speed = base * 1.16; }
        else {
          if (dist(owner, { x: tx, y: ty }) < 170) ty += (ty >= owner.y ? 1 : -1) * 170;
          speed = base * 0.92;
        }
      } else if (oppHasBall) tx -= dir * 110;

      if (!locked && !teamHasBall && !owner && (p === first || (p === second && dir * (ball.x - CX) < 0))) {
        // loose ball: meet it on its way
        const t = Phaser.Math.Clamp(d / 420, 0, 0.6);
        tx = ball.x + ball.vx * t; ty = ball.y + ball.vy * t; speed = base * 1.2;
      } else if (!locked && oppHasBall && !keeperHas && ((p === first && !userOnIt) || p.commitT > 0)) {
        // first defender: close down, then jockey goal-side, then step in for the ball
        const stand = isUser ? 58 : 40;
        if (p.commitT > 0) { tx = ball.x + ball.vx * 0.1; ty = ball.y + ball.vy * 0.1; speed = base * 1.3; accel = 11; }
        else {
          tx = owner.x + owner.vx * 0.32 + ux * stand; ty = owner.y + owner.vy * 0.32 + uy * stand;
          speed = base * (d > 150 ? 1.24 : 1.06);
          if (d < 84 && !(p.commitCd > 0) && Math.random() < dt * (isUser ? 0.9 : 1.5 + diff.tackle * 1.5)) { p.commitT = 0.38; p.commitCd = isUser ? 1.8 : Math.max(0.6, 1.7 - diff.tackle * 0.6); }
        }
      } else if (oppHasBall && !keeperHas && (p === second || (p === first && userOnIt)) && !(p.commitT > 0)) {
        // cover: block the way to goal behind the first defender
        const back = Math.min(150, gm * 0.45);
        tx = owner.x + ux * back; ty = owner.y + uy * back; speed = base * 1.14;
        // last line: near goal the covering player steps in as well
        if (!isUser && gm < 620 && d < 95 && !(p.commitCd > 0) && Math.random() < dt * 2.2 * diff.tackle) { p.commitT = 0.36; p.commitCd = 1.2; }
      } else if (oppHasBall) {
        let mk = null, md = 230;
        for (const o of players) {
          if (o.team === team || o.isGK || o === owner) continue;
          const dm = dist(o, { x: tx, y: ty });
          if (dm < md) { md = dm; mk = o; }
        }
        if (mk) { tx = mk.x - dir * 40; ty = mk.y + (own.y - mk.y) * 0.08; speed = base * 0.98; }
      }

      for (const m of mates) {
        if (m === p || m.isGK) continue;
        const dm = dist(m, p);
        if (dm < 95 && dm > 0.1) { tx += ((p.x - m.x) / dm) * (95 - dm) * 1.4; ty += ((p.y - m.y) / dm) * (95 - dm) * 1.4; }
      }
      tx = Phaser.Math.Clamp(tx, PX + 25, PX + PITCH_W - 25);
      ty = Phaser.Math.Clamp(ty, PY + 25, PY + PITCH_H - 25);
      p.steer(tx, ty, speed, dt, accel);
    }
  }
}

const HEADINGS = [0, 0.45, -0.45, 0.95, -0.95, 1.5, -1.5];
function possess(ctx, p, dt, base) {
  const dir = ctx.attackDir(p.team);
  const goal = ctx.oppGoal(p.team);
  const bold = p.team !== ctx.userTeam ? ctx.diff.aiShoot : 1;
  if (p.decisionT <= 0) {
    p.decisionT = 0.2 + Math.random() * 0.18;
    const dg = dist(p, goal);
    let nd = 1e9, front = 1e9;
    for (const o of ctx.players) if (o.team !== p.team && !o.isGK) {
      const d = dist(o, p); if (d < nd) nd = d;
      if (dir * (o.x - p.x) > -12 && d < front) front = d;
    }
    // shoot when the angle is good and nobody is in the way
    const angleOk = Math.abs(p.y - CY) < 90 + Math.abs(goal.x - p.x) * 0.85;
    if (dg < 500 && angleOk) {
      const open = laneClear(ctx, p, goal.x, goal.y);
      const want = (dg < 230 ? 0.95 : dg < 340 ? 0.5 : 0.16) * bold * (open ? 1 : 0.3) * (front < 90 ? 1.35 : 1);
      if (Math.random() < want) { ctx.shoot(p, Phaser.Math.Clamp(dg / 560, 0.4, 0.95)); return; }
    }
    // pass out of trouble, or when a team-mate is in a clearly better place
    const trouble = front < 100;
    const mate = bestPass(ctx, p, undefined, undefined, trouble ? 0.1 : 1.15);
    if (mate && Math.random() < (trouble ? 0.6 : 0.2)) { ctx.passTo(p, mate); return; }

    // carry the ball: try a few headings and take the one with the most open grass towards goal
    const toGoal = Math.atan2(goal.y + (p.y - CY) * 0.35 - p.y, goal.x - p.x);
    let best = toGoal, bs = -1e9;
    for (const h of HEADINGS) {
      const a = toGoal + h, ex = p.x + Math.cos(a) * 130, ey = p.y + Math.sin(a) * 130;
      let clear = 170;
      for (const o of ctx.players) if (o.team !== p.team && !o.isGK) clear = Math.min(clear, segDist(o.x + o.vx * 0.2, o.y + o.vy * 0.2, p.x, p.y, ex, ey));
      let s = Math.cos(h) * 95 + Math.min(clear, 120) - (Math.sign(h) !== (p.sideBias || 1) ? 6 : 0);
      if (ey < PY + 45 || ey > PY + PITCH_H - 45) s -= 120;
      if (s > bs) { bs = s; best = a; }
    }
    if (Math.random() < 0.15) p.sideBias = Math.random() < 0.5 ? 1 : -1;
    p.targetX = Phaser.Math.Clamp(p.x + Math.cos(best) * 220, PX + 30, PX + PITCH_W - 30);
    p.targetY = Phaser.Math.Clamp(p.y + Math.sin(best) * 220, PY + 40, PY + PITCH_H - 40);
    p.wantSpeed = base * (nd < 120 ? 1.12 : 1.02);
  }
  p.steer(p.targetX, p.targetY, p.wantSpeed, dt, 8);
}

function goalkeeper(ctx, p, dt, base) {
  const { ball } = ctx;
  const dir = ctx.attackDir(p.team);
  const goal = ctx.ownGoal(p.team);
  const lineX = goal.x + dir * 36;
  const owner = ball.owner;

  if (owner === p) {
    p.brake(dt);
    if (p.holdT <= 0) {
      const mate = bestPass(ctx, p, dir, 0, 0.6);
      if (mate && Math.random() < 0.55) ctx.passTo(p, mate);
      else ctx.kick(p, dir, (Math.random() - 0.5) * 0.9, 820, 480);
    }
    return;
  }
  const inBox = Math.abs(ball.x - goal.x) < BOX_W * 0.85 && Math.abs(ball.y - CY) < BOX_H / 2;
  const coming = !owner && ball.vx * dir < -180;
  let tx = lineX, ty = CY + Phaser.Math.Clamp((ball.y - CY) * 0.75, -GOAL_W / 2 - 15, GOAL_W / 2 + 15);
  let speed = base * 0.9;
  const threat = !!owner && owner.team !== p.team && dist(owner, goal) < 560;
  if (coming && Math.abs(ball.x - goal.x) < 520) {
    const t = Phaser.Math.Clamp((lineX - ball.x) / (ball.vx || 1), 0, 1.2);
    ty = Phaser.Math.Clamp(ball.y + ball.vy * t, CY - GOAL_W / 2 - 20, CY + GOAL_W / 2 + 20);
    tx = lineX + dir * 10;
    // reaction time: a hard shot from close range can beat him
    if (!(p.reactT > 0) && !p.reacting) { p.reacting = true; p.reactT = 0.1 + Math.random() * 0.12; }
    if (p.reactT > 0) { p.reactT -= dt; ty = p.y; }
    speed = p.team === ctx.userTeam ? 400 + (1.75 - ctx.diff.aiAcc) * 40 : ctx.diff.gkDive;
    // full-stretch dive when the shot is about to arrive away from the body
    if (p.diveT > 0) p.diveT -= dt;
    if (!(p.diveT > 0) && t < 0.4 && Math.abs(ty - p.y) > 34 && ball.speed > 500) { p.play('dive', Math.sign(ty - p.y)); p.diveT = 1.3; }
  } else if (threat) {
    // one-on-one: come out along the line to the ball to make the goal look smaller
    const dx = ball.x - goal.x, dy = ball.y - CY, m = Math.hypot(dx, dy) || 1, out = Phaser.Math.Clamp((560 - m) * 0.42, 36, 135);
    tx = goal.x + (dx / m) * out; ty = CY + (dy / m) * out; speed = base * 1.05;
    if (m < 150) { tx = ball.x; ty = ball.y; speed = base * 1.2; }
  } else if (inBox && (!owner || owner.team !== p.team) && dist(p, ball) < 240 && ball.speed < 320) {
    tx = ball.x; ty = ball.y; speed = base * 1.15;
  }
  if (!coming) { p.reacting = false; p.reactT = 0; }
  if (p.diveT > 0 && !coming) p.diveT -= dt;
  p.steer(tx, ty, speed, dt, 10);
  p.lockFacing = true;
  p.facing = dir > 0 ? 0 : Math.PI;
}
