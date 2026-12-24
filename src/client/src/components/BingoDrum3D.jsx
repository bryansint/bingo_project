import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { getBallPalette } from '../utils/bingoWords.js';

const CAGE_RADIUS = 1.0;
const BALL_RADIUS = 0.095;
const CAM_DIST = 4.15;
const CAM_YAW = 0.36;
const CAM_PITCH = 0.21;

const cosYaw = Math.cos(CAM_YAW);
const sinYaw = Math.sin(CAM_YAW);
const cosPitch = Math.cos(CAM_PITCH);
const sinPitch = Math.sin(CAM_PITCH);

class DrumEngine {
  constructor(canvas, wrapper, { onClack, onReveal }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.wrapper = wrapper;
    this.onClack = onClack;
    this.onReveal = onReveal;

    this.width = 600;
    this.height = 450;
    this.state = 'idle';
    this.cageAngle = 0;
    this.angularVel = 0;
    this.spinTimer = 0;
    this.pendingWinner = null;
    this.ejectProgress = 0;
    this.ejectPalette = null;
    this.clackAcc = 0;
    this.simBalls = [];
    this.remainingNumbers = [];

    this.cageSegments = this.buildCageGeometry();
    this.resize();
  }

  resize() {
    if (!this.wrapper || !this.canvas) return;
    const rect = this.wrapper.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(260, rect.width);
    this.height = Math.max(200, rect.height);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  buildCageGeometry() {
    const segs = [];
    const latAngles = [-0.95, -0.5, 0, 0.5, 0.95];
    const ringSteps = 26;
    for (const lat of latAngles) {
      const x = Math.sin(lat) * CAGE_RADIUS;
      const r = Math.cos(lat) * CAGE_RADIUS;
      for (let i = 0; i < ringSteps; i++) {
        const a0 = (i / ringSteps) * Math.PI * 2;
        const a1 = ((i + 1) / ringSteps) * Math.PI * 2;
        segs.push({
          x0: x, y0: Math.cos(a0) * r, z0: Math.sin(a0) * r,
          x1: x, y1: Math.cos(a1) * r, z1: Math.sin(a1) * r,
          width: lat === 0 ? 3.2 : 2.1,
          type: 'cage'
        });
      }
    }

    const meridians = 12;
    const merSteps = 18;
    for (let m = 0; m < meridians; m++) {
      const phi = (m / meridians) * Math.PI * 2;
      const cy = Math.cos(phi);
      const sz = Math.sin(phi);
      for (let i = 0; i < merSteps; i++) {
        const t0 = -Math.PI * 0.47 + (i / merSteps) * Math.PI * 0.94;
        const t1 = -Math.PI * 0.47 + ((i + 1) / merSteps) * Math.PI * 0.94;
        segs.push({
          x0: Math.sin(t0) * CAGE_RADIUS, y0: Math.cos(t0) * cy * CAGE_RADIUS, z0: Math.cos(t0) * sz * CAGE_RADIUS,
          x1: Math.sin(t1) * CAGE_RADIUS, y1: Math.cos(t1) * cy * CAGE_RADIUS, z1: Math.cos(t1) * sz * CAGE_RADIUS,
          width: 1.85,
          type: 'cage'
        });
      }
    }

    for (const side of [-1, 1]) {
      segs.push({ x0: -0.78, y0: side * 0.62, z0: 0, x1: 0.78, y1: side * 0.62, z1: 0, width: 3.0, type: 'paddle' });
      segs.push({ x0: -0.65, y0: 0, z0: side * 0.62, x1: 0.65, y1: 0, z1: side * 0.62, width: 2.6, type: 'paddle' });
    }
    return segs;
  }

  syncBalls(remaining) {
    this.remainingNumbers = remaining.slice();
    const remSet = new Set(remaining);
    const existing = new Map();
    for (const b of this.simBalls) {
      if (remSet.has(b.num)) existing.set(b.num, b);
    }
    this.simBalls = remaining.map((num, idx) => {
      if (existing.has(num)) return existing.get(num);
      const angle = idx * 2.39996;
      const rad = 0.25 + (idx / 90) * 0.55;
      return {
        num,
        x: Math.cos(angle) * rad * 0.78,
        y: -0.35 - Math.random() * 0.48,
        z: Math.sin(angle) * rad * 0.78,
        vx: 0,
        vy: 0,
        vz: 0,
        palette: getBallPalette(num)
      };
    });
  }

  startSpin(winnerNumber) {
    this.pendingWinner = winnerNumber;
    this.ejectPalette = getBallPalette(winnerNumber);
    this.state = 'spinning';
    this.spinTimer = 0;
    this.clackAcc = 0;
    this.angularVel = Math.max(this.angularVel, 3.2);
  }

  startRemoteSpin() {
    if (this.state !== 'idle') return;
    this.pendingWinner = null;
    this.state = 'remote_spinning';
    this.clackAcc = 0;
    this.angularVel = Math.max(this.angularVel, 3.2);
  }

  stopEarly() {
    if (this.state === 'spinning') {
      this.state = 'decelerating';
      this.angularVel = Math.min(this.angularVel, 4.5);
    } else if (this.state === 'decelerating') {
      this.angularVel = Math.min(this.angularVel, 1.5);
    }
  }

  resetIdle() {
    this.state = 'idle';
    this.angularVel = 0;
    this.pendingWinner = null;
  }

  transformPoint(x, y, z, applyCageAngle = true) {
    let x1 = x;
    let y1 = y;
    let z1 = z;
    if (applyCageAngle) {
      const ca = Math.cos(this.cageAngle);
      const sa = Math.sin(this.cageAngle);
      y1 = y * ca - z * sa;
      z1 = y * sa + z * ca;
    }
    const x2 = x1 * cosYaw + z1 * sinYaw;
    const z2 = -x1 * sinYaw + z1 * cosYaw;
    const y2 = y1;
    const y3 = y2 * cosPitch - z2 * sinPitch;
    const z3 = y2 * sinPitch + z2 * cosPitch;
    const x3 = x2;

    const scale = Math.min(this.width, this.height) * 0.31;
    const cx = this.width * 0.47;
    const cy = this.height * 0.42;
    const p = CAM_DIST / (CAM_DIST - z3);
    return { sx: cx + x3 * scale * p, sy: cy - y3 * scale * p, z: z3, p, scale };
  }

  step(dt) {
    if (this.state === 'remote_spinning') {
      this.angularVel += (13.5 - this.angularVel) * Math.min(1, dt * 5.5);
    } else if (this.state === 'spinning') {
      this.spinTimer += dt;
      this.angularVel += (14.5 - this.angularVel) * Math.min(1, dt * 6.5);
      if (this.spinTimer >= 1.35) this.state = 'decelerating';
    } else if (this.state === 'decelerating') {
      this.angularVel *= Math.pow(0.22, dt);
      if (this.angularVel < 0.22) {
        this.angularVel = 0;
        this.state = 'ejecting';
        this.ejectProgress = 0;
        this.syncBalls(this.remainingNumbers.filter(n => n !== this.pendingWinner));
      }
    } else if (this.state === 'ejecting') {
      this.ejectProgress += dt * 1.45;
      if (this.ejectProgress >= 1) {
        const winner = this.pendingWinner;
        this.pendingWinner = null;
        this.state = 'idle';
        this.onReveal?.(winner);
      }
    }

    this.cageAngle += this.angularVel * dt;

    if (this.angularVel > 0.65) {
      this.clackAcc += this.angularVel * dt;
      if (this.clackAcc >= 0.95) {
        this.clackAcc = 0;
        this.onClack?.(Math.min(1, this.angularVel / 12));
      }
    }

    const maxR = CAGE_RADIUS - BALL_RADIUS - 0.025;
    const n = this.simBalls.length;

    for (let i = 0; i < n; i++) {
      const b = this.simBalls[i];
      b.vy -= 4.2 * dt;

      if (this.angularVel > 0.15) {
        const distYZ = Math.hypot(b.y, b.z);
        if (distYZ > 0.28) {
          const tangY = -this.angularVel * b.z * 0.45;
          const tangZ = this.angularVel * b.y * 0.45;
          b.vy += (tangY - b.vy) * dt * 2.8;
          b.vz += (tangZ - b.vz) * dt * 2.8;
        }
        const chaos = this.angularVel * 1.35 * dt;
        b.vx += (Math.random() - 0.5) * chaos;
        b.vy += (Math.random() - 0.35) * chaos;
        b.vz += (Math.random() - 0.5) * chaos;
      }

      const damping = this.angularVel > 0.5 ? 0.992 : 0.94;
      b.vx *= damping;
      b.vy *= damping;
      b.vz *= damping;

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;

      const r = Math.hypot(b.x, b.y, b.z);
      if (r > maxR && r > 0.0001) {
        const nx = b.x / r;
        const ny = b.y / r;
        const nz = b.z / r;
        b.x = nx * maxR;
        b.y = ny * maxR;
        b.z = nz * maxR;
        const dot = b.vx * nx + b.vy * ny + b.vz * nz;
        if (dot > 0) {
          const bounce = this.angularVel > 1 ? 1.45 : 1.18;
          b.vx -= bounce * dot * nx;
          b.vy -= bounce * dot * ny;
          b.vz -= bounce * dot * nz;
        }
      }
    }

    const minDist = BALL_RADIUS * 1.92;
    const minDistSq = minDist * minDist;
    for (let i = 0; i < n; i++) {
      const a = this.simBalls[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.simBalls[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < minDistSq && dSq > 0.000001) {
          const d = Math.sqrt(dSq);
          const overlap = (minDist - d) * 0.45;
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
          b.z += nz * overlap;
        }
      }
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    const shadowCenter = this.transformPoint(0, -1.27, 0, false);
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(shadowCenter.sx, shadowCenter.sy + 6, shadowCenter.scale * 1.25, shadowCenter.scale * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this.drawStandAndChute('back');

    const drawList = [];
    for (const seg of this.cageSegments) {
      const p0 = this.transformPoint(seg.x0, seg.y0, seg.z0, true);
      const p1 = this.transformPoint(seg.x1, seg.y1, seg.z1, true);
      drawList.push({ kind: 'seg', z: (p0.z + p1.z) * 0.5, p0, p1, width: seg.width, segType: seg.type });
    }

    const axleSteps = 8;
    for (let i = 0; i < axleSteps; i++) {
      const x0 = -1.16 + (i / axleSteps) * 2.34;
      const x1 = -1.16 + ((i + 1) / axleSteps) * 2.34;
      const p0 = this.transformPoint(x0, 0, 0, false);
      const p1 = this.transformPoint(x1, 0, 0, false);
      drawList.push({ kind: 'seg', z: (p0.z + p1.z) * 0.5, p0, p1, width: 5.5, segType: 'axle' });
    }

    const crankStart = this.transformPoint(1.18, 0, 0, false);
    const crankElbow = this.transformPoint(1.18, 0.44, 0, true);
    const crankGrip = this.transformPoint(1.44, 0.44, 0, true);
    drawList.push({ kind: 'seg', z: (crankStart.z + crankElbow.z) * 0.5, p0: crankStart, p1: crankElbow, width: 5.2, segType: 'crank' });
    drawList.push({ kind: 'seg', z: (crankElbow.z + crankGrip.z) * 0.5, p0: crankElbow, p1: crankGrip, width: 7.5, segType: 'grip' });

    for (const b of this.simBalls) {
      const pt = this.transformPoint(b.x, b.y, b.z, false);
      drawList.push({ kind: 'ball', z: pt.z, pt, ball: b });
    }

    drawList.sort((a, b) => a.z - b.z);
    for (const item of drawList) {
      if (item.kind === 'seg') this.drawSegment(item);
      else this.drawBall3D(item.pt, item.ball);
    }

    this.drawStandAndChute('front');
    if (this.state === 'ejecting' && this.pendingWinner !== null) {
      this.drawEjectingBall();
    }
  }

  drawSegment(item) {
    const ctx = this.ctx;
    const { p0, p1, z, width, segType } = item;
    const depthNorm = Math.max(0, Math.min(1, (z + 1.1) / 2.2));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = width * ((p0.p + p1.p) * 0.5);

    if (segType === 'axle') ctx.strokeStyle = '#c89e3c';
    else if (segType === 'crank') ctx.strokeStyle = '#e5bd5c';
    else if (segType === 'grip') ctx.strokeStyle = '#8d2222';
    else if (segType === 'paddle') ctx.strokeStyle = `rgba(218, 174, 72, ${0.42 + depthNorm * 0.48})`;
    else {
      const r = Math.round(115 + depthNorm * 138);
      const g = Math.round(86 + depthNorm * 124);
      const b = Math.round(25 + depthNorm * 65);
      ctx.strokeStyle = `rgb(${r}, ${g}, ${b})`;
    }

    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(p1.sx, p1.sy);
    ctx.stroke();
    ctx.restore();
  }

  drawBall3D(pt, ball) {
    const ctx = this.ctx;
    const radius = BALL_RADIUS * pt.scale * pt.p;
    if (radius < 2) return;
    const { light, mid, dark } = ball.palette;
    const shade = Math.max(0.55, Math.min(1.05, 0.78 + pt.z * 0.28));

    ctx.save();
    const grad = ctx.createRadialGradient(pt.sx - radius * 0.32, pt.sy - radius * 0.34, radius * 0.1, pt.sx, pt.sy, radius);
    grad.addColorStop(0, light);
    grad.addColorStop(0.55, mid);
    grad.addColorStop(1, dark);

    ctx.globalAlpha = Math.min(1, shade);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pt.sx, pt.sy, radius, 0, Math.PI * 2);
    ctx.fill();

    if (radius > 6) {
      ctx.fillStyle = 'rgba(255, 252, 244, 0.88)';
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, radius * 0.48, 0, Math.PI * 2);
      ctx.fill();

      if (radius > 10) {
        ctx.fillStyle = '#1b1b1b';
        ctx.font = `800 ${Math.max(8, Math.round(radius * 0.58))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(ball.num), pt.sx, pt.sy + 0.5);
      }
    }
    ctx.restore();
  }

  drawStandAndChute(layer) {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const leftTop = this.transformPoint(-1.14, 0, 0, false);
    const leftFootA = this.transformPoint(-1.22, -1.25, -0.52, false);
    const leftFootB = this.transformPoint(-1.22, -1.25, 0.52, false);
    const rightTop = this.transformPoint(1.14, 0, 0, false);
    const rightFootA = this.transformPoint(1.22, -1.25, -0.52, false);
    const rightFootB = this.transformPoint(1.22, -1.25, 0.52, false);

    if (layer === 'back') {
      ctx.strokeStyle = '#8b651d';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(leftTop.sx, leftTop.sy);
      ctx.lineTo(leftFootA.sx, leftFootA.sy);
      ctx.moveTo(leftTop.sx, leftTop.sy);
      ctx.lineTo(leftFootB.sx, leftFootB.sy);
      ctx.moveTo(rightTop.sx, rightTop.sy);
      ctx.lineTo(rightFootA.sx, rightFootA.sy);
      ctx.stroke();

      ctx.strokeStyle = '#4e2715';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(leftFootA.sx, leftFootA.sy);
      ctx.lineTo(rightFootA.sx, rightFootA.sy);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#c89b37';
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(rightTop.sx, rightTop.sy);
      ctx.lineTo(rightFootB.sx, rightFootB.sy);
      ctx.stroke();

      ctx.strokeStyle = '#6d361d';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(leftFootB.sx, leftFootB.sy);
      ctx.lineTo(rightFootB.sx, rightFootB.sy);
      ctx.stroke();

      const chuteIn = this.transformPoint(0, -1.03, 0.18, false);
      const chuteMid = this.transformPoint(0.22, -1.16, 0.68, false);
      const chuteCup = this.transformPoint(0.32, -1.21, 1.05, false);

      ctx.strokeStyle = '#e5bd5c';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(chuteIn.sx, chuteIn.sy);
      ctx.quadraticCurveTo(chuteMid.sx, chuteMid.sy, chuteCup.sx, chuteCup.sy);
      ctx.stroke();

      ctx.strokeStyle = '#332207';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(chuteIn.sx, chuteIn.sy);
      ctx.quadraticCurveTo(chuteMid.sx, chuteMid.sy, chuteCup.sx, chuteCup.sy);
      ctx.stroke();

      ctx.fillStyle = '#d4a338';
      ctx.strokeStyle = '#fff0b3';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(chuteCup.sx, chuteCup.sy + 3, 18 * chuteCup.p, 9 * chuteCup.p, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  drawEjectingBall() {
    const ctx = this.ctx;
    const t = Math.min(1, this.ejectProgress);
    const ease = 1 - Math.pow(1 - t, 3);
    const x = 0.0 + ease * 0.32;
    const y = -0.96 - Math.sin(ease * Math.PI) * 0.12 - ease * 0.22;
    const z = 0.15 + ease * 0.95;

    const pt = this.transformPoint(x, y, z, false);
    const radius = BALL_RADIUS * pt.scale * pt.p * (1 + ease * 0.95);
    const { light, mid, dark } = this.ejectPalette;

    ctx.save();
    const grad = ctx.createRadialGradient(pt.sx - radius * 0.3, pt.sy - radius * 0.32, radius * 0.1, pt.sx, pt.sy, radius);
    grad.addColorStop(0, light);
    grad.addColorStop(0.55, mid);
    grad.addColorStop(1, dark);

    ctx.shadowColor = 'rgba(255, 225, 132, 0.75)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pt.sx, pt.sy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.arc(pt.sx, pt.sy, radius * 0.56, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#141414';
    ctx.font = `900 ${Math.max(12, Math.round(radius * 0.72))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(this.pendingWinner), pt.sx, pt.sy + 1);
    ctx.restore();
  }
}

export const BingoDrum3D = forwardRef(function BingoDrum3D(
  { remainingNumbers, onClick, onClack, onReveal, showHint },
  ref
) {
  const wrapperRef = useRef(null);
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const callbacksRef = useRef({ onClack, onReveal });
  callbacksRef.current = { onClack, onReveal };

  useEffect(() => {
    const engine = new DrumEngine(canvasRef.current, wrapperRef.current, {
      onClack: intensity => callbacksRef.current.onClack?.(intensity),
      onReveal: winner => callbacksRef.current.onReveal?.(winner)
    });
    engineRef.current = engine;

    const ro = 'ResizeObserver' in window ? new ResizeObserver(() => engine.resize()) : null;
    if (ro && wrapperRef.current) ro.observe(wrapperRef.current);

    let rafId = 0;
    let last = performance.now();
    const tick = now => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      engine.step(dt);
      engine.render();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (engineRef.current && engineRef.current.state === 'idle') {
      engineRef.current.syncBalls(remainingNumbers);
    }
  }, [remainingNumbers]);

  useImperativeHandle(ref, () => ({
    startSpin: num => engineRef.current?.startSpin(num),
    startRemoteSpin: () => engineRef.current?.startRemoteSpin(),
    stopEarly: () => engineRef.current?.stopEarly(),
    resetIdle: () => engineRef.current?.resetIdle()
  }));

  return (
    <div
      ref={wrapperRef}
      className="drum-wrapper"
      onClick={onClick}
      title="Haz clic para girar el bombo"
    >
      <canvas ref={canvasRef} className="drum-canvas" />
      {showHint && (
        <div className="drum-hint">Pulsa el bombo o la barra espaciadora para girar</div>
      )}
    </div>
  );
});
