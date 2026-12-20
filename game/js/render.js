// Scene renderer: hand-rolled 3D projection on Canvas 2D.
// Chase camera behind the seaplane; heightfield terrain mesh, sea,
// harbour town, lighthouse, runway, glowing mail rings and the aircraft
// itself drawn as layered vector shapes. Dawn palette: teal sea, cream
// light, coral accents, sage hills.
import { clamp, lerp, rgb, mixColor, cellHash, TAU } from "./util.js";
import { terrainHeight, fieldColor, RUNWAY, LIGHTHOUSE, TOWN } from "./world.js";

const SUN_DIR = { x: 0.72, y: 0.20, z: -0.66 }; // low in the north-east

export function makeCamera(plane, W, H) {
  const camPitch = plane.pitch * 0.55 - 0.045;
  const fx = Math.sin(plane.heading) * Math.cos(camPitch);
  const fz = -Math.cos(plane.heading) * Math.cos(camPitch);
  const fy = Math.sin(camPitch);
  const back = 25, up = 8.5;
  const cam = {
    x: plane.x - Math.sin(plane.heading) * back,
    z: plane.z + Math.cos(plane.heading) * back,
    y: plane.y + up,
    fx, fy, fz,
    f: H * 1.08, W, H, pitch: camPitch, roll: plane.roll * 0.72,
  };
  // Right / up basis, then rolled around the forward axis.
  let rx = -fz, rz = fx; // horizontal right (y=0) before pitch correction
  const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  // up = right x forward
  let ux = rz * fy - 0 * fz, uy = 0 * fx - rx * fy, uz = rx * fz - rz * fx;
  // Recompute properly: up = cross(right, forward) with right=(rx,0,rz)
  ux = 0 * fz - rz * fy; uy = rz * fx - rx * fz; uz = rx * fy - 0 * fx;
  const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
  const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  cam.rx = rx * cr + ux * sr; cam.ry = 0 * cr + uy * sr; cam.rz = rz * cr + uz * sr;
  cam.ux = ux * cr - rx * sr; cam.uy = uy * cr; cam.uz = uz * cr - rz * sr;
  return cam;
}

export function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const cz = dx * cam.fx + dy * cam.fy + dz * cam.fz;
  if (cz < 2) return null;
  const cx = dx * cam.rx + dy * cam.ry + dz * cam.rz;
  const cy = dx * cam.ux + dy * cam.uy + dz * cam.uz;
  return {
    x: cam.W / 2 + (cx / cz) * cam.f,
    y: cam.H / 2 - (cy / cz) * cam.f,
    z: cz, s: cam.f / cz,
  };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSky(ctx, W, H, cam, plane, time) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#7fb6c4");
  g.addColorStop(0.34, "#b8d9d2");
  g.addColorStop(0.52, "#f4dfba");
  g.addColorStop(0.62, "#f7cfa3");
  g.addColorStop(1, "#2e6f7a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Sun disc + glow, projected from its world direction.
  const sun = project(cam,
    cam.x + SUN_DIR.x * 6000, cam.y + SUN_DIR.y * 6000, cam.z + SUN_DIR.z * 6000);
  if (sun) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, H * 0.55);
    glow.addColorStop(0, "rgba(255,236,190,0.95)");
    glow.addColorStop(0.12, "rgba(255,214,150,0.55)");
    glow.addColorStop(1, "rgba(255,205,140,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(sun.x, sun.y, H * 0.045, 0, TAU);
    ctx.fillStyle = "#fff3d0"; ctx.fill();
  }

  // Distant sea sheet below the horizon (terrain mesh covers the near field).
  const horizonY = H / 2 - Math.tan(cam.pitch) * cam.f;
  ctx.save();
  ctx.translate(W / 2, horizonY);
  ctx.rotate(cam.roll);
  const sea = ctx.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, "#7fb3ac");
  sea.addColorStop(0.25, "#4d8f96");
  sea.addColorStop(1, "#25616e");
  ctx.fillStyle = sea;
  ctx.fillRect(-W, 0, W * 2, H * 1.6);
  // Sun glitter path on the water.
  if (sun) {
    const gx = clamp(sun.x - W / 2, -W / 2, W / 2);
    const glit = ctx.createLinearGradient(gx - 90, 0, gx + 90, 0);
    glit.addColorStop(0, "rgba(255,225,170,0)");
    glit.addColorStop(0.5, "rgba(255,225,170,0.35)");
    glit.addColorStop(1, "rgba(255,225,170,0)");
    ctx.fillStyle = glit;
    ctx.fillRect(gx - 90, 0, 180, H * 1.2);
  }
  ctx.restore();
  return horizonY;
}

function drawTerrain(ctx, cam, plane, time) {
  const STEP = 125, N = 27; // 55x55 height samples, ~3.4 km half-extent
  const ox = Math.round(plane.x / STEP) * STEP;
  const oz = Math.round(plane.z / STEP) * STEP;
  const heights = new Float32Array((N * 2 + 1) * (N * 2 + 1));
  const W1 = N * 2 + 1;
  for (let iz = -N; iz <= N; iz++) {
    for (let ix = -N; ix <= N; ix++) {
      heights[(iz + N) * W1 + (ix + N)] = terrainHeight(ox + ix * STEP, oz + iz * STEP);
    }
  }
  const quads = [];
  for (let iz = -N; iz < N; iz++) {
    for (let ix = -N; ix < N; ix++) {
      const i00 = (iz + N) * W1 + (ix + N);
      const h00 = heights[i00], h10 = heights[i00 + 1];
      const h01 = heights[i00 + W1], h11 = heights[i00 + W1 + 1];
      const hAvg = (h00 + h10 + h01 + h11) / 4;
      const cxw = ox + (ix + 0.5) * STEP, czw = oz + (iz + 0.5) * STEP;
      const dx = cxw - cam.x, dz = czw - cam.z;
      const dist2 = dx * dx + dz * dz;
      if (dist2 > 3600 * 3600) continue;
      // Behind-camera cull via forward dot.
      const fwd = dx * cam.fx + dz * cam.fz;
      if (fwd < -STEP * 1.6) continue;
      quads.push({ ix, iz, h00, h10, h01, h11, hAvg, dist2, cxw, czw });
    }
  }
  quads.sort((a, b) => b.dist2 - a.dist2);
  const fog = [196, 216, 205];
  for (const q of quads) {
    const x0 = ox + q.ix * STEP, z0 = oz + q.iz * STEP;
    const y00 = Math.max(q.h00, 0), y10 = Math.max(q.h10, 0);
    const y01 = Math.max(q.h01, 0), y11 = Math.max(q.h11, 0);
    const p00 = project(cam, x0, y00, z0);
    const p10 = project(cam, x0 + STEP, y10, z0);
    const p11 = project(cam, x0 + STEP, y11, z0 + STEP);
    const p01 = project(cam, x0, y01, z0 + STEP);
    if (!p00 || !p10 || !p11 || !p01) continue;
    const slope = Math.max(
      Math.abs(q.h10 - q.h00), Math.abs(q.h01 - q.h00),
      Math.abs(q.h11 - q.h10), Math.abs(q.h11 - q.h01)) / STEP;
    let col = fieldColor(Math.round(q.cxw / STEP), Math.round(q.czw / STEP), q.hAvg, slope);
    // Sun shading from the east-facing slope + a little height light.
    const east = clamp((q.h00 + q.h01 - q.h10 - q.h11) / (2 * STEP), -0.5, 0.5);
    let shade = 0.92 + east * 0.55 + clamp(q.hAvg / 160, 0, 0.14);
    if (q.hAvg < 1.6) {
      // Water stays smooth: no slope shading, just faint dawn sparkle.
      shade = 1;
      const sp = cellHash(Math.round(q.cxw / STEP), Math.round(q.czw / STEP), 9);
      if (sp > 0.9) shade += 0.16 * (0.6 + 0.4 * Math.sin(time * 2 + sp * 40));
    }
    col = [clamp(col[0] * shade, 0, 255), clamp(col[1] * shade, 0, 255), clamp(col[2] * shade, 0, 255)];
    const fogT = clamp((Math.sqrt(q.dist2) - 1300) / 2300, 0, 0.82);
    if (fogT > 0) col = mixColor(col, fog, fogT);
    poly(ctx, [p00, p10, p11, p01], rgb(col));
  }
}

function drawRunway(ctx, cam, time) {
  const hw = RUNWAY.wid / 2, hl = RUNWAY.len / 2, y = RUNWAY.elev + 0.4;
  const corners = [
    project(cam, RUNWAY.x - hw, y, RUNWAY.z - hl),
    project(cam, RUNWAY.x + hw, y, RUNWAY.z - hl),
    project(cam, RUNWAY.x + hw, y, RUNWAY.z + hl),
    project(cam, RUNWAY.x - hw, y, RUNWAY.z + hl),
  ];
  if (corners.some((c) => !c)) return;
  // Apron shoulder, then asphalt.
  const sh = 7;
  const shoulder = [
    project(cam, RUNWAY.x - hw - sh, y - 0.2, RUNWAY.z - hl - sh),
    project(cam, RUNWAY.x + hw + sh, y - 0.2, RUNWAY.z - hl - sh),
    project(cam, RUNWAY.x + hw + sh, y - 0.2, RUNWAY.z + hl + sh),
    project(cam, RUNWAY.x - hw - sh, y - 0.2, RUNWAY.z + hl + sh),
  ];
  if (shoulder.every(Boolean)) poly(ctx, shoulder, "#9a8f74");
  poly(ctx, corners, "#3d454c");
  // Threshold piano keys at both ends.
  ctx.fillStyle = "#f3ead2";
  for (const endZ of [RUNWAY.z - hl + 16, RUNWAY.z + hl - 16]) {
    for (let i = -3; i <= 3; i++) {
      const a = project(cam, RUNWAY.x + i * 6 - 1.6, y + 0.1, endZ - 9);
      const b = project(cam, RUNWAY.x + i * 6 + 1.6, y + 0.1, endZ + 9);
      if (a && b) ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y),
        Math.max(1.5, Math.abs(b.x - a.x)), Math.max(1.5, Math.abs(b.y - a.y)));
    }
  }
  // Centreline dashes.
  ctx.strokeStyle = "rgba(246,238,214,0.9)";
  for (let z = RUNWAY.z - hl + 44; z < RUNWAY.z + hl - 40; z += 46) {
    const a = project(cam, RUNWAY.x, y + 0.1, z);
    const b = project(cam, RUNWAY.x, y + 0.1, z + 22);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1, a.s * 1.1);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // Edge lights, warm dots down both sides.
  const blink = 0.65 + 0.35 * Math.sin(time * 2.4);
  for (let z = RUNWAY.z - hl; z <= RUNWAY.z + hl; z += 56) {
    for (const sx of [-hw - 2.5, hw + 2.5]) {
      const p = project(cam, RUNWAY.x + sx, y + 1, z);
      if (!p) continue;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.2, p.s * 0.55), 0, TAU);
      ctx.fillStyle = `rgba(255,214,140,${blink})`; ctx.fill();
    }
  }
  // Little hangar + windsock beside the strip.
  const hangar = project(cam, RUNWAY.x + 78, RUNWAY.elev, RUNWAY.z + 120);
  if (hangar) {
    const w = 54 * hangar.s, h = 20 * hangar.s;
    ctx.fillStyle = "#7d8b84";
    ctx.beginPath();
    ctx.moveTo(hangar.x - w / 2, hangar.y);
    ctx.quadraticCurveTo(hangar.x, hangar.y - h * 1.7, hangar.x + w / 2, hangar.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#5d6d66";
    ctx.fillRect(hangar.x - w * 0.32, hangar.y - h * 0.85, w * 0.64, h * 0.85);
  }
}

function drawRing(ctx, cam, ring, radius, active, done, time) {
  if (done) return;
  const dx = ring.dirX, dz = ring.dirZ;      // travel direction through ring
  const px = -dz, pz = dx;                    // horizontal perpendicular
  const pts = [];
  for (let i = 0; i <= 44; i++) {
    const a = (i / 44) * TAU;
    const ox = px * Math.cos(a) * radius, oz = pz * Math.cos(a) * radius;
    const oy = Math.sin(a) * radius;
    pts.push(project(cam, ring.x + ox, ring.y + oy, ring.z + oz));
  }
  if (pts.some((p) => !p)) {
    // Still draw a beacon pillar if centre is visible.
    const c = project(cam, ring.x, ring.y, ring.z);
    if (!c || !active) return;
  }
  const centre = project(cam, ring.x, ring.y, ring.z);
  if (!centre) return;
  // Light pillar to the ground so the next ring reads from far away.
  if (active) {
    const ground = project(cam, ring.x, Math.max(terrainHeight(ring.x, ring.z), 0), ring.z);
    if (ground) {
      const grad = ctx.createLinearGradient(0, centre.y, 0, ground.y);
      grad.addColorStop(0, "rgba(255,205,110,0.34)");
      grad.addColorStop(1, "rgba(255,205,110,0.02)");
      ctx.fillStyle = grad;
      const w = Math.max(3, centre.s * 5);
      ctx.fillRect(centre.x - w / 2, centre.y, w, ground.y - centre.y);
    }
  }
  const pulse = active ? 1 + Math.sin(time * 3.2) * 0.05 : 1;
  ctx.save();
  ctx.translate(centre.x, centre.y);
  ctx.scale(pulse, pulse);
  ctx.translate(-centre.x, -centre.y);
  const trace = () => {
    ctx.beginPath();
    pts.forEach((p, i) => { if (p) i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y); });
  };
  if (active) {
    ctx.shadowColor = "rgba(255,190,90,0.9)";
    ctx.shadowBlur = 26;
    trace(); ctx.strokeStyle = "#ffcf7d"; ctx.lineWidth = Math.max(3, centre.s * 2.6); ctx.stroke();
    ctx.shadowBlur = 0;
    trace(); ctx.strokeStyle = "#fff3d6"; ctx.lineWidth = Math.max(1.4, centre.s * 1.1); ctx.stroke();
    // Rotating chevrons around the rim.
    ctx.fillStyle = "#ffe9bb";
    for (let i = 0; i < 6; i++) {
      const idx = Math.floor(((i / 6 + time * 0.06) % 1) * 44);
      const p = pts[idx];
      if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, centre.s * 1.15), 0, TAU); ctx.fill(); }
    }
  } else {
    trace();
    ctx.strokeStyle = "rgba(190,230,220,0.5)";
    ctx.lineWidth = Math.max(1.2, centre.s * 1.4);
    ctx.stroke();
  }
  ctx.restore();
}

function drawObjects(ctx, cam, plane, state) {
  const { decor, time } = state;
  const items = [];
  const push = (kind, o, maxD) => {
    const dx = o.x - plane.x, dz = o.z - plane.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < maxD * maxD) items.push({ kind, o, d2 });
  };
  decor.trees.forEach((o) => push("tree", o, 2500));
  decor.houses.forEach((o) => push("house", o, 2400));
  decor.boats.forEach((o) => push("boat", o, 2600));
  decor.rocks.forEach((o) => push("rock", o, 2000));
  items.sort((a, b) => b.d2 - a.d2);

  for (const { kind, o } of items) {
    const base = project(cam, o.x, o.y ?? 0, o.z);
    if (!base || base.x < -160 || base.x > cam.W + 160 || base.y < -200 || base.y > cam.H + 120) continue;
    const s = base.s;
    if (kind === "tree") {
      const h = 17 * o.s * s, w = 6.5 * o.s * s;
      if (h < 2.5) continue;
      ctx.fillStyle = "#5d4630";
      ctx.fillRect(base.x - w * 0.07, base.y - h * 0.22, w * 0.14, h * 0.22);
      const greens = ["#3e6b4a", "#4a7a52", "#35604a", "#57855a"];
      ctx.fillStyle = greens[Math.floor(o.hue * 4) % 4];
      for (let tier = 0; tier < 3; tier++) {
        const ty = base.y - h * (0.18 + tier * 0.27);
        const tw = w * (1 - tier * 0.26);
        ctx.beginPath();
        ctx.moveTo(base.x - tw / 2, ty);
        ctx.lineTo(base.x, ty - h * 0.42);
        ctx.lineTo(base.x + tw / 2, ty);
        ctx.closePath(); ctx.fill();
      }
    } else if (kind === "house") {
      const w = o.w * s, h = o.h * s;
      if (w < 2) continue;
      ctx.fillStyle = "rgba(60,50,40,0.25)";
      ctx.beginPath(); ctx.ellipse(base.x, base.y, w * 0.62, w * 0.16, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = o.wall;
      ctx.fillRect(base.x - w / 2, base.y - h, w, h);
      ctx.fillStyle = o.roof;
      ctx.beginPath();
      ctx.moveTo(base.x - w * 0.62, base.y - h);
      ctx.lineTo(base.x, base.y - h - w * (o.tower ? 0.9 : 0.42));
      ctx.lineTo(base.x + w * 0.62, base.y - h);
      ctx.closePath(); ctx.fill();
      if (o.lit && w > 7) {
        ctx.fillStyle = "rgba(255,205,120,0.95)";
        const cols = Math.max(1, Math.floor(w / 11));
        for (let i = 0; i < cols; i++) {
          ctx.fillRect(base.x - w / 2 + 3 + i * 11, base.y - h * 0.62, 3.4, 4.6);
        }
      }
    } else if (kind === "boat") {
      const w = 15 * o.s * s;
      if (w < 2) continue;
      ctx.fillStyle = "#e8ddc4";
      ctx.beginPath();
      ctx.moveTo(base.x - w / 2, base.y); ctx.lineTo(base.x + w / 2, base.y);
      ctx.lineTo(base.x + w * 0.32, base.y + w * 0.2); ctx.lineTo(base.x - w * 0.32, base.y + w * 0.2);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#6b543a"; ctx.lineWidth = Math.max(1, s * 0.35);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - w * 1.05); ctx.stroke();
      ctx.fillStyle = "rgba(250,244,226,0.95)";
      ctx.beginPath();
      ctx.moveTo(base.x, base.y - w * 1.02); ctx.lineTo(base.x + w * 0.55, base.y - w * 0.08);
      ctx.lineTo(base.x, base.y - w * 0.08); ctx.closePath(); ctx.fill();
    } else if (kind === "rock") {
      const w = o.s * s;
      if (w < 1.6) continue;
      ctx.fillStyle = "#7c7a72";
      ctx.beginPath();
      ctx.moveTo(base.x - w, base.y);
      ctx.lineTo(base.x - w * 0.3, base.y - w * 0.75);
      ctx.lineTo(base.x + w * 0.45, base.y - w * 0.5);
      ctx.lineTo(base.x + w, base.y);
      ctx.closePath(); ctx.fill();
    }
  }

  // Lighthouse on the point, with a slow rotating beam.
  const lhBaseY = Math.max(terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z), 2);
  const lh = project(cam, LIGHTHOUSE.x, lhBaseY, LIGHTHOUSE.z);
  if (lh && lh.s > 0.02) {
    const h = 46 * lh.s, w = 8.5 * lh.s;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? "#f2e7d0" : "#c65b3f";
      const y0 = lh.y - (h / 4) * i, y1 = lh.y - (h / 4) * (i + 1);
      const w0 = w * (1 - i * 0.09), w1 = w * (1 - (i + 1) * 0.09);
      ctx.beginPath();
      ctx.moveTo(lh.x - w0 / 2, y0); ctx.lineTo(lh.x + w0 / 2, y0);
      ctx.lineTo(lh.x + w1 / 2, y1); ctx.lineTo(lh.x - w1 / 2, y1);
      ctx.closePath(); ctx.fill();
    }
    const lampY = lh.y - h - 3 * lh.s;
    ctx.fillStyle = "#33413f";
    ctx.fillRect(lh.x - w * 0.34, lampY - 5 * lh.s, w * 0.68, 6 * lh.s);
    const beamA = time * 0.45;
    const beamLen = 320 * lh.s;
    const grad = ctx.createRadialGradient(lh.x, lampY, 1, lh.x, lampY, Math.max(10, beamLen));
    grad.addColorStop(0, "rgba(255,240,190,0.5)");
    grad.addColorStop(1, "rgba(255,240,190,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(lh.x, lampY);
    ctx.lineTo(lh.x + Math.cos(beamA) * beamLen, lampY + Math.sin(beamA) * beamLen * 0.32 - 14 * lh.s);
    ctx.lineTo(lh.x + Math.cos(beamA) * beamLen, lampY + Math.sin(beamA) * beamLen * 0.32 + 14 * lh.s);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(lh.x, lampY, Math.max(1.6, 2.4 * lh.s), 0, TAU);
    ctx.fillStyle = "#ffedb8"; ctx.fill();
  }
}

function drawClouds(ctx, cam, decor, plane, time) {
  const list = decor.clouds
    .map((c) => ({ c, d2: (c.x - plane.x) ** 2 + (c.z - plane.z) ** 2 }))
    .sort((a, b) => b.d2 - a.d2);
  for (const { c } of list) {
    const drift = (time * 4) % 9000;
    const x = ((c.x + drift + 4500) % 9000) - 4500 + Math.round(plane.x / 9000) * 9000;
    const p = project(cam, x, c.y, c.z + Math.round(plane.z / 9000) * 9000);
    if (!p || p.x < -500 || p.x > cam.W + 500 || p.y < -300 || p.y > cam.H) continue;
    const s = c.s * p.s;
    if (s < 6) continue;
    for (let i = 0; i < c.puffs; i++) {
      const t = i / Math.max(1, c.puffs - 1) - 0.5;
      const px = p.x + t * s * 1.7;
      const py = p.y + Math.sin(c.seed + i * 2.1) * s * 0.14;
      const r = s * (0.42 - Math.abs(t) * 0.22);
      const g = ctx.createRadialGradient(px, py - r * 0.3, r * 0.1, px, py, r);
      g.addColorStop(0, "rgba(255,248,232,0.92)");
      g.addColorStop(0.7, "rgba(250,232,214,0.55)");
      g.addColorStop(1, "rgba(250,232,214,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
    }
  }
}

export function drawPlane(ctx, cam, plane, time) {
  const p = project(cam, plane.x, plane.y, plane.z);
  if (!p) return;
  // Ground shadow first (in world space).
  const groundY = Math.max(terrainHeight(plane.x, plane.z), 0);
  const shadow = project(cam, plane.x + 14, groundY + 0.5, plane.z + 6);
  if (shadow) {
    const alt = plane.y - groundY;
    const a = clamp(0.42 - alt / 700, 0.05, 0.42);
    const w = clamp(16 * shadow.s, 4, 190);
    ctx.fillStyle = `rgba(20,40,44,${a})`;
    ctx.beginPath(); ctx.ellipse(shadow.x, shadow.y, w, w * 0.22, 0, 0, TAU); ctx.fill();
  }

  const W = cam.W;
  const size = W * 0.155; // half wingspan in px
  const shakeX = plane.shake ? (Math.random() - 0.5) * plane.shake * 5 : 0;
  const shakeY = plane.shake ? (Math.random() - 0.5) * plane.shake * 4 : 0;
  ctx.save();
  ctx.translate(p.x + shakeX, p.y + size * 0.02 + shakeY);
  ctx.rotate(plane.roll * 0.92);
  const u = size / 100; // unit
  const flex = clamp(Math.abs(Math.sin(plane.roll)) * 6 + plane.shake * 3, 0, 9) * u;

  // Propeller blur disc at the nose (seen past the fuselage).
  ctx.save();
  ctx.translate(0, -34 * u);
  ctx.beginPath(); ctx.ellipse(0, 0, 46 * u, 40 * u, 0, 0, TAU);
  ctx.fillStyle = "rgba(240,238,228,0.10)"; ctx.fill();
  ctx.strokeStyle = "rgba(90,80,70,0.18)"; ctx.lineWidth = 2.4 * u; ctx.stroke();
  for (let i = 0; i < 2; i++) {
    const a = plane.propAngle + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 44 * u, Math.sin(a) * 38 * u);
    ctx.strokeStyle = "rgba(70,58,48,0.55)"; ctx.lineWidth = 4.5 * u; ctx.stroke();
  }
  ctx.restore();

  // Main wing (high wing, cream over teal) with coral tips.
  const wing = (sign) => {
    ctx.beginPath();
    ctx.moveTo(sign * 6 * u, -30 * u);
    ctx.quadraticCurveTo(sign * 58 * u, -38 * u - flex, sign * 100 * u, -26 * u - flex);
    ctx.lineTo(sign * 100 * u, -15 * u - flex);
    ctx.quadraticCurveTo(sign * 55 * u, -20 * u, sign * 6 * u, -16 * u);
    ctx.closePath();
  };
  for (const sign of [-1, 1]) {
    wing(sign);
    const g = ctx.createLinearGradient(0, -40 * u, 0, -12 * u);
    g.addColorStop(0, "#f6ead2"); g.addColorStop(1, "#d9c9a4");
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = "rgba(90,70,50,0.35)"; ctx.lineWidth = 1.4 * u; ctx.stroke();
    // Coral tip + teal stripe.
    ctx.save(); wing(sign); ctx.clip();
    ctx.fillStyle = "#d96a4a";
    ctx.fillRect(sign > 0 ? 82 * u : -100 * u, -44 * u, 18 * u, 34 * u);
    ctx.fillStyle = "#2e7d86";
    ctx.fillRect(sign > 0 ? 74 * u : -82 * u, -44 * u, 8 * u, 34 * u);
    ctx.restore();
    // Struts down to the floats.
    ctx.strokeStyle = "#4a5a58"; ctx.lineWidth = 3 * u;
    ctx.beginPath();
    ctx.moveTo(sign * 34 * u, -18 * u);
    ctx.lineTo(sign * 30 * u, 34 * u);
    ctx.moveTo(sign * 12 * u, -16 * u);
    ctx.lineTo(sign * 30 * u, 34 * u);
    ctx.stroke();
  }

  // Twin floats.
  for (const sign of [-1, 1]) {
    const fx = sign * 30 * u;
    ctx.beginPath();
    ctx.moveTo(fx - 9 * u, 34 * u);
    ctx.quadraticCurveTo(fx - 10 * u, 52 * u, fx, 56 * u);
    ctx.quadraticCurveTo(fx + 10 * u, 52 * u, fx + 9 * u, 34 * u);
    ctx.quadraticCurveTo(fx, 28 * u, fx - 9 * u, 34 * u);
    ctx.closePath();
    const g = ctx.createLinearGradient(fx - 10 * u, 0, fx + 10 * u, 0);
    g.addColorStop(0, "#b84f36"); g.addColorStop(0.5, "#e07a55"); g.addColorStop(1, "#a8482f");
    ctx.fillStyle = g; ctx.fill();
    ctx.fillStyle = "#f6ead2";
    ctx.fillRect(fx - 9 * u, 40 * u, 18 * u, 4 * u);
  }

  // Fuselage: tapered body from tail (near camera) to nose.
  ctx.beginPath();
  ctx.moveTo(-13 * u, 30 * u);
  ctx.quadraticCurveTo(-17 * u, -8 * u, -11 * u, -34 * u);
  ctx.quadraticCurveTo(0, -46 * u, 11 * u, -34 * u);
  ctx.quadraticCurveTo(17 * u, -8 * u, 13 * u, 30 * u);
  ctx.quadraticCurveTo(0, 40 * u, -13 * u, 30 * u);
  ctx.closePath();
  const body = ctx.createLinearGradient(-17 * u, 0, 17 * u, 0);
  body.addColorStop(0, "#d8c49c"); body.addColorStop(0.35, "#f8eed6");
  body.addColorStop(0.65, "#f2e2c2"); body.addColorStop(1, "#cbb287");
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = "rgba(90,70,50,0.4)"; ctx.lineWidth = 1.4 * u; ctx.stroke();
  // Teal cheatline + mail roundel.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-13 * u, 30 * u);
  ctx.quadraticCurveTo(-17 * u, -8 * u, -11 * u, -34 * u);
  ctx.quadraticCurveTo(0, -46 * u, 11 * u, -34 * u);
  ctx.quadraticCurveTo(17 * u, -8 * u, 13 * u, 30 * u);
  ctx.quadraticCurveTo(0, 40 * u, -13 * u, 30 * u);
  ctx.closePath(); ctx.clip();
  ctx.fillStyle = "#2e7d86";
  ctx.fillRect(-18 * u, 2 * u, 36 * u, 7 * u);
  ctx.fillStyle = "#d96a4a";
  ctx.fillRect(-18 * u, 9 * u, 36 * u, 3.4 * u);
  ctx.restore();

  // Canopy glass with dawn reflection.
  ctx.beginPath();
  ctx.moveTo(-9.5 * u, -14 * u);
  ctx.quadraticCurveTo(-10 * u, -36 * u, 0, -40 * u);
  ctx.quadraticCurveTo(10 * u, -36 * u, 9.5 * u, -14 * u);
  ctx.quadraticCurveTo(0, -8 * u, -9.5 * u, -14 * u);
  ctx.closePath();
  const glass = ctx.createLinearGradient(-10 * u, -40 * u, 10 * u, -8 * u);
  glass.addColorStop(0, "#bfe0e2"); glass.addColorStop(0.45, "#5d97a3");
  glass.addColorStop(1, "#2c5a66");
  ctx.fillStyle = glass; ctx.fill();
  ctx.fillStyle = "rgba(255,240,205,0.75)";
  ctx.beginPath();
  ctx.moveTo(-6 * u, -36 * u); ctx.lineTo(-1 * u, -38 * u);
  ctx.lineTo(-4 * u, -16 * u); ctx.lineTo(-7.5 * u, -16 * u);
  ctx.closePath(); ctx.fill();

  // Tail: fin + stabiliser, closest to camera so drawn last and large.
  ctx.beginPath(); // stabiliser
  ctx.moveTo(-44 * u, 34 * u);
  ctx.quadraticCurveTo(0, 24 * u, 44 * u, 34 * u);
  ctx.lineTo(40 * u, 44 * u);
  ctx.quadraticCurveTo(0, 36 * u, -40 * u, 44 * u);
  ctx.closePath();
  ctx.fillStyle = "#e9d9b8"; ctx.fill();
  ctx.strokeStyle = "rgba(90,70,50,0.35)"; ctx.lineWidth = 1.3 * u; ctx.stroke();
  ctx.fillStyle = "#d96a4a";
  ctx.fillRect(-44 * u, 32 * u, 10 * u, 11 * u);
  ctx.fillRect(34 * u, 32 * u, 10 * u, 11 * u);
  ctx.beginPath(); // fin
  ctx.moveTo(-3.4 * u, 38 * u);
  ctx.quadraticCurveTo(-4 * u, 2 * u, 0, -8 * u);
  ctx.quadraticCurveTo(4.5 * u, 4 * u, 3.4 * u, 38 * u);
  ctx.closePath();
  const fin = ctx.createLinearGradient(-4 * u, 0, 4 * u, 0);
  fin.addColorStop(0, "#b84f36"); fin.addColorStop(0.5, "#e07a55"); fin.addColorStop(1, "#a8482f");
  ctx.fillStyle = fin; ctx.fill();
  ctx.fillStyle = "#fdf6e3";
  ctx.font = `700 ${8.5 * u}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.fillText("✉", 0, 22 * u);

  // Navigation lights: port red, starboard green, strobe blink.
  const blink = (time % 1.1) < 0.09;
  ctx.beginPath(); ctx.arc(-100 * u, -20 * u - flex, 3.2 * u, 0, TAU);
  ctx.fillStyle = blink ? "#ff5a4a" : "#c23a30"; ctx.fill();
  ctx.beginPath(); ctx.arc(100 * u, -20 * u - flex, 3.2 * u, 0, TAU);
  ctx.fillStyle = blink ? "#5aff8a" : "#2e9e5b"; ctx.fill();
  if (blink) {
    ctx.beginPath(); ctx.arc(0, 40 * u, 3 * u, 0, TAU);
    ctx.fillStyle = "#ffffff"; ctx.fill();
  }
  ctx.restore();
}

function drawParticles(ctx, cam, particles) {
  for (const pt of particles) {
    const p = project(cam, pt.x, pt.y, pt.z);
    if (!p) continue;
    const a = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.8, pt.size * p.s * (2 - a)), 0, TAU);
    ctx.fillStyle = pt.color.replace("A", String(a * (pt.alpha ?? 0.9)));
    ctx.fill();
  }
}

function drawBirds(ctx, cam, plane, time) {
  ctx.strokeStyle = "rgba(40,60,66,0.75)";
  ctx.lineWidth = 1.8;
  for (let flock = 0; flock < 3; flock++) {
    const bx = plane.x + Math.sin(time * 0.05 + flock * 2.4) * 700;
    const bz = plane.z - 500 - flock * 260 + Math.cos(time * 0.04 + flock) * 200;
    const by = plane.y + 55 + flock * 26;
    for (let i = 0; i < 5; i++) {
      const p = project(cam, bx + (i - 2) * 22, by + Math.abs(i - 2) * 4, bz + Math.abs(i - 2) * 16);
      if (!p) continue;
      const w = clamp(4.2 * p.s, 4, 17);
      const flap = Math.sin(time * 7 + i * 1.3 + flock) * w * 0.45;
      ctx.beginPath();
      ctx.moveTo(p.x - w, p.y - flap);
      ctx.quadraticCurveTo(p.x, p.y + w * 0.25, p.x + w, p.y - flap);
      ctx.stroke();
    }
  }
}

export function drawScene(ctx, W, H, state) {
  const { plane, time } = state;
  const cam = makeCamera(plane, W, H);
  drawSky(ctx, W, H, cam, plane, time);
  drawClouds(ctx, cam, state.decor, plane, time);
  drawTerrain(ctx, cam, plane, time);
  drawRunway(ctx, cam, time);
  drawObjects(ctx, cam, plane, state);
  // Rings far-to-near so the active one pops last.
  const rings = state.rings || [];
  const order = rings.map((r, i) => i)
    .sort((a, b) => Math.hypot(rings[b].x - plane.x, rings[b].z - plane.z) -
                    Math.hypot(rings[a].x - plane.x, rings[a].z - plane.z));
  for (const i of order) {
    drawRing(ctx, cam, rings[i], state.course.ringR, i === state.ringIndex, i < state.ringIndex, time);
  }
  drawBirds(ctx, cam, plane, time);
  drawParticles(ctx, cam, state.particles || []);
  drawPlane(ctx, cam, plane, time);
  // Warm vignette grade.
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.98);
  vg.addColorStop(0, "rgba(30,50,55,0)");
  vg.addColorStop(1, "rgba(24,44,50,0.34)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  return cam;
}
