// HUD and menu screens, drawn on the same canvas as the scene:
// compass strip, airspeed/altitude dials, throttle & fuel, artificial
// horizon, minimap, target arrow, warnings, title / pause / results.
import { clamp, fmtTime, headingDeg, wrapAngle, TAU, DEG } from "./util.js";
import { knots, feet, headingText, STALL_SPEED } from "./plane.js";
import { ISLANDS, RUNWAY } from "./world.js";

const INK = "#fdf6e3";
const DIM = "rgba(253,246,227,0.72)";
const PANEL = "rgba(16,44,52,0.66)";
const CORAL = "#ff9a6b";
const GOLD = "#ffcf7d";

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = "rgba(253,246,227,0.22)"; ctx.lineWidth = 1; ctx.stroke();
}
function text(ctx, str, x, y, size, color = INK, align = "left", weight = 600, font = "system-ui, sans-serif") {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align; ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawHUD(ctx, W, H, st) {
  const p = st.plane;
  // --- Top-left: course, rings, score, clock
  panel(ctx, 16, 16, 252, 92);
  text(ctx, st.course.name.toUpperCase(), 32, 42, 15, GOLD, "left", 800);
  text(ctx, `Rings  ${Math.min(st.ringIndex, st.rings.length)} / ${st.rings.length}`, 32, 66, 16);
  // Ring pips
  for (let i = 0; i < st.rings.length; i++) {
    ctx.beginPath(); ctx.arc(150 + i * 17, 60, 6, 0, TAU);
    if (i < st.ringIndex) { ctx.fillStyle = GOLD; ctx.fill(); }
    else if (i === st.ringIndex) { ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4; ctx.stroke(); }
    else { ctx.strokeStyle = "rgba(253,246,227,0.4)"; ctx.lineWidth = 1.6; ctx.stroke(); }
  }
  text(ctx, `Score ${st.score}`, 32, 92, 16);
  text(ctx, `${fmtTime(st.elapsed)}  /  par ${fmtTime(st.course.par)}`, 252, 92, 14, DIM, "right");

  // --- Compass strip, top centre
  const cw = 340, cx = W / 2 - cw / 2;
  panel(ctx, cx, 16, cw, 46, 10);
  const hdg = headingDeg(p.heading);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx + 4, 20, cw - 8, 38, 8); ctx.clip();
  const pxPerDeg = 3.4;
  for (let d = -70 - (hdg % 5); d <= 70; d += 5) {
    let deg = ((hdg + d) % 360 + 360) % 360;
    const x = W / 2 + d * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? INK : "rgba(253,246,227,0.45)";
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x, 26); ctx.lineTo(x, major ? 38 : 33); ctx.stroke();
    if (major) {
      const label = { 0: "N", 90: "E", 180: "S", 270: "W" }[deg] ?? String(deg / 10).padStart(2, "0");
      text(ctx, label, x, 54, label.length === 1 ? 15 : 12,
        label.length === 1 ? GOLD : DIM, "center", 800);
    }
  }
  ctx.restore();
  ctx.fillStyle = CORAL;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, 16); ctx.lineTo(W / 2 + 7, 16); ctx.lineTo(W / 2, 27);
  ctx.closePath(); ctx.fill();
  text(ctx, headingText(p.heading), W / 2, 84, 15, INK, "center", 800);

  // --- Minimap, top right
  const mw = 178, mh = 178, mx = W - mw - 16, my = 16;
  panel(ctx, mx, my, mw, mh, 12);
  const scale = mw / 6400;
  const toMap = (x, z) => [mx + mw / 2 + x * scale, my + mh / 2 + z * scale];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(mx + 3, my + 3, mw - 6, mh - 6, 10); ctx.clip();
  ctx.fillStyle = "rgba(38,96,110,0.85)";
  ctx.fillRect(mx, my, mw, mh);
  for (const isl of ISLANDS) {
    const [ix, iy] = toMap(isl.x, isl.z);
    ctx.beginPath(); ctx.arc(ix, iy, isl.r * 0.62 * scale, 0, TAU);
    ctx.fillStyle = "#7fae7d"; ctx.fill();
    ctx.beginPath(); ctx.arc(ix, iy, isl.r * 0.34 * scale, 0, TAU);
    ctx.fillStyle = "#5d8f66"; ctx.fill();
  }
  const [rx, ry] = toMap(RUNWAY.x, RUNWAY.z);
  ctx.fillStyle = "#f3ead2"; ctx.fillRect(rx - 1.6, ry - 8, 3.2, 16);
  st.rings.forEach((r, i) => {
    const [px2, py2] = toMap(r.x, r.z);
    ctx.beginPath(); ctx.arc(px2, py2, i === st.ringIndex ? 5 : 3.4, 0, TAU);
    if (i < st.ringIndex) { ctx.fillStyle = GOLD; ctx.fill(); }
    else if (i === st.ringIndex) {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(px2, py2, 8 + Math.sin(st.time * 3) * 1.6, 0, TAU);
      ctx.strokeStyle = "rgba(255,207,125,0.5)"; ctx.lineWidth = 1.4; ctx.stroke();
    } else { ctx.strokeStyle = "rgba(220,240,235,0.75)"; ctx.lineWidth = 1.4; ctx.stroke(); }
  });
  // Plane arrow
  const [ax, ay] = toMap(p.x, p.z);
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(p.heading);
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6);
  ctx.closePath(); ctx.fillStyle = "#fff"; ctx.fill();
  ctx.strokeStyle = "#173f4a"; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, "ARCHIPELAGO", mx + mw / 2, my + mh + 18, 11, DIM, "center", 700);

  // --- Bottom-left flight dials
  const dial = (x, y, r, value, max, label, unit, danger) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = PANEL; ctx.fill();
    ctx.strokeStyle = "rgba(253,246,227,0.3)"; ctx.lineWidth = 1.4; ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = "rgba(253,246,227,0.55)"; ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * (r - 7), y + Math.sin(a) * (r - 7));
      ctx.lineTo(x + Math.cos(a) * (r - 2), y + Math.sin(a) * (r - 2));
      ctx.stroke();
    }
    const va = Math.PI * 0.75 + clamp(value / max, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = danger ? "#ff6b57" : GOLD; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(va) * (r - 10), y + Math.sin(va) * (r - 10)); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fillStyle = INK; ctx.fill();
    text(ctx, label, x, y + r + 17, 11, DIM, "center", 700);
    text(ctx, unit, x, y + r * 0.52, 15, INK, "center", 800);
  };
  dial(84, H - 92, 56, knots(p.speed), 170, "AIRSPEED KT", String(knots(p.speed)), p.speed < STALL_SPEED + 4);
  dial(212, H - 92, 56, feet(p.y), 1600, "ALTITUDE FT", String(feet(p.y)), false);

  // Artificial horizon
  const hx = 330, hy = H - 92, hr = 44;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(-p.roll);
  const pitchPx = clamp(p.pitch / DEG, -30, 30) * 1.5;
  ctx.fillStyle = "#7fb6c4"; ctx.fillRect(-hr * 1.6, -hr * 1.6 + pitchPx, hr * 3.2, hr * 1.6);
  ctx.fillStyle = "#7a6a4f"; ctx.fillRect(-hr * 1.6, pitchPx, hr * 3.2, hr * 1.6);
  ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-hr * 1.6, pitchPx); ctx.lineTo(hr * 1.6, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU);
  ctx.strokeStyle = "rgba(253,246,227,0.35)"; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - 24, hy); ctx.lineTo(hx - 8, hy); ctx.lineTo(hx, hy + 6);
  ctx.lineTo(hx + 8, hy); ctx.lineTo(hx + 24, hy); ctx.stroke();
  text(ctx, "HORIZON", hx, hy + hr + 17, 11, DIM, "center", 700);

  // --- Bottom-right: throttle, fuel, vertical speed
  const bw = 210, bx = W - bw - 20, by = H - 150;
  panel(ctx, bx, by, bw, 126);
  const bar = (label, frac, y, color, valueText) => {
    text(ctx, label, bx + 16, y + 4, 12, DIM, "left", 700);
    text(ctx, valueText, bx + bw - 16, y + 4, 13, INK, "right", 800);
    ctx.beginPath(); ctx.roundRect(bx + 16, y + 10, bw - 32, 10, 5);
    ctx.fillStyle = "rgba(253,246,227,0.16)"; ctx.fill();
    ctx.beginPath(); ctx.roundRect(bx + 16, y + 10, (bw - 32) * clamp(frac, 0, 1), 10, 5);
    ctx.fillStyle = color; ctx.fill();
  };
  bar("THROTTLE", p.throttle, by + 16, CORAL, Math.round(p.throttle * 100) + "%");
  bar("FUEL", p.fuel / 100, by + 56, p.fuel < 22 ? "#ff6b57" : "#8fd0b2", Math.round(p.fuel) + "%");
  const vsFpm = Math.round(p.vs * 196.85);
  text(ctx, "VERT SPEED", bx + 16, by + 112, 12, DIM, "left", 700);
  text(ctx, (vsFpm > 0 ? "+" : "") + vsFpm + " fpm", bx + bw - 16, by + 112, 14,
    p.vs < -4.2 ? "#ff6b57" : INK, "right", 800);

  // --- Target guidance: arrow around a centre reticle + distance
  const target = st.target;
  if (target) {
    const dx = target.x - p.x, dz = target.z - p.z;
    const dist = Math.hypot(dx, target.y - p.y, dz);
    const bearing = Math.atan2(dx, -dz);
    const rel = wrapAngle(bearing - p.heading);
    const cxp = W / 2, cyp = H * 0.40;
    ctx.strokeStyle = "rgba(253,246,227,0.5)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cxp, cyp, 26, 0, TAU); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cxp - 38, cyp); ctx.lineTo(cxp - 14, cyp);
    ctx.moveTo(cxp + 14, cyp); ctx.lineTo(cxp + 38, cyp);
    ctx.stroke();
    // Arrow on the reticle ring pointing toward the target bearing.
    const axp = cxp + Math.sin(rel) * 44, ayp = cyp - Math.cos(rel) * 44;
    ctx.save(); ctx.translate(axp, ayp); ctx.rotate(rel);
    ctx.beginPath();
    ctx.moveTo(0, -11); ctx.lineTo(7, 6); ctx.lineTo(0, 2); ctx.lineTo(-7, 6);
    ctx.closePath(); ctx.fillStyle = GOLD; ctx.fill();
    ctx.restore();
    const distText = dist >= 1000 ? (dist / 1000).toFixed(2) + " km" : Math.round(dist) + " m";
    text(ctx, `${target.label} · ${distText}`, cxp, cyp - 62, 16, GOLD, "center", 800);
    if (target.y !== undefined) {
      const dy = Math.round(target.y - p.y);
      if (Math.abs(dy) > 18) {
        text(ctx, dy > 0 ? `▲ climb ${dy} m` : `▼ descend ${-dy} m`, cxp, cyp + 66, 13, DIM, "center", 700);
      }
    }
  }

  // --- Warnings
  const warnings = [];
  if (p.stall) warnings.push(["STALL — nose down, add power", "#ff6b57"]);
  else if (p.speed < STALL_SPEED + 6 && !p.onGround) warnings.push(["SLOW — near stall", GOLD]);
  if (p.fuel < 18) warnings.push(["LOW FUEL", "#ff6b57"]);
  if (p.y < 55 && p.vs < -3 && !p.onGround) warnings.push(["SINK RATE", "#ff6b57"]);
  if (Math.hypot(p.x, p.z) > 4200) warnings.push(["TURN BACK — edge of the chart", GOLD]);
  warnings.forEach(([msg, color], i) => {
    const blink = Math.sin(st.time * 7) > -0.35;
    if (!blink && color === "#ff6b57") return;
    const w = ctx.measureText(msg).width;
    panel(ctx, W / 2 - 190, 104 + i * 40, 380, 34, 9);
    text(ctx, msg, W / 2, 127 + i * 40, 16, color, "center", 800);
    void w;
  });

  // --- Transient centre message (ring cleared, touchdown…)
  if (st.message && st.time < st.message.until) {
    const a = clamp((st.message.until - st.time) / 0.5, 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    text(ctx, st.message.text, W / 2, H * 0.185, 40, GOLD, "center", 800, "Georgia, serif");
    if (st.message.sub) text(ctx, st.message.sub, W / 2, H * 0.185 + 30, 17, INK, "center", 600);
    ctx.restore();
  }

  text(ctx, st.muted ? "M · sound off" : "M · sound on", W - 20, H - 14, 12, DIM, "right", 600);
  text(ctx, "H help · P pause · R restart", 20, 18 + 0, 0.1, "rgba(0,0,0,0)");
}

function button(ctx, st, x, y, w, h, label, action, data, primary = false) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 11);
  ctx.fillStyle = primary ? "#d96a4a" : "rgba(253,246,227,0.12)";
  ctx.fill();
  ctx.strokeStyle = primary ? "#f0a183" : "rgba(253,246,227,0.4)";
  ctx.lineWidth = 1.4; ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 6, 16, INK, "center", 800);
  st.buttons.push({ x, y, w, h, action, data });
}

function stars(ctx, x, y, n, size = 17) {
  for (let i = 0; i < 3; i++) {
    const cxp = x + i * (size * 2 + 5);
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const r = k % 2 ? size * 0.45 : size;
      const px2 = cxp + Math.cos(a) * r, py2 = y + Math.sin(a) * r;
      k === 0 ? ctx.moveTo(px2, py2) : ctx.lineTo(px2, py2);
    }
    ctx.closePath();
    if (i < n) { ctx.fillStyle = GOLD; ctx.fill(); }
    else { ctx.strokeStyle = "rgba(253,246,227,0.45)"; ctx.lineWidth = 1.6; ctx.stroke(); }
  }
}

export function drawTitle(ctx, W, H, st) {
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, "rgba(13,43,51,0.88)");
  grad.addColorStop(0.52, "rgba(13,43,51,0.62)");
  grad.addColorStop(1, "rgba(13,43,51,0.05)");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

  text(ctx, "✉  THE MORNING POST, BY AIR", 56, 84, 14, GOLD, "left", 800);
  text(ctx, "Dawnpost", 52, 168, 92, INK, "left", 700, "Georgia, serif");
  text(ctx, "Archipelago Mail Run", 56, 208, 27, CORAL, "left", 600, "Georgia, serif");
  text(ctx, "Thread the golden rings over a waking island chain,", 56, 244, 17, DIM);
  text(ctx, "then grease the landing on the home strip.", 56, 268, 17, DIM);

  st.courses.forEach((course, i) => {
    const y = 302 + i * 104;
    const locked = i > 0 && !st.progress.unlocked[i];
    panel(ctx, 52, y, 470, 90, 14);
    if (!locked) {
      ctx.strokeStyle = i === 0 ? "rgba(255,207,125,0.75)" : "rgba(253,246,227,0.3)";
      ctx.lineWidth = i === 0 ? 2.2 : 1.2;
      ctx.beginPath(); ctx.roundRect(52, y, 470, 90, 14); ctx.stroke();
    }
    text(ctx, `${i + 1}.  ${course.name}`, 76, y + 36, 21, locked ? DIM : INK, "left", 800);
    text(ctx, locked ? "Finish the previous run to unlock" :
      `${course.sub} · ${course.rings.length} rings · par ${fmtTime(course.par)}`,
      76, y + 63, 14.5, DIM);
    const best = st.progress.best[course.id];
    if (best) {
      stars(ctx, 402, y + 30, best.stars, 11);
      text(ctx, "best " + best.score, 492, y + 66, 13, GOLD, "right", 700);
    }
    if (!locked) st.buttons.push({ x: 52, y, w: 470, h: 90, action: "course", data: i });
  });

  text(ctx, "↑ ↓ pitch      ← → bank & turn      W / S throttle      Q / E rudder", 56, H - 66, 15.5, INK, "left", 700);
  text(ctx, "Mouse steers too — hold and drag.  P pause · H help · M mute · R restart", 56, H - 38, 14, DIM);
  text(ctx, "Click a course to fly.  Mind the stall, watch the fuel.", W - 40, H - 38, 14, GOLD, "right", 700);
}

export function drawHelp(ctx, W, H, st) {
  ctx.fillStyle = "rgba(10,34,42,0.72)"; ctx.fillRect(0, 0, W, H);
  const w = 640, h = 520, x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 18);
  text(ctx, "Pilot's Handbook", W / 2, y + 58, 34, GOLD, "center", 700, "Georgia, serif");
  const rows = [
    ["↑ / ↓", "Climb / dive  (I inverts, for sim pilots)"],
    ["← / →  or  A / D", "Bank left / right — banking is how you turn"],
    ["W / S  or  Shift / Ctrl", "Throttle up / down"],
    ["Q / E", "Rudder (fine heading trim, ground steering)"],
    ["Mouse drag", "Steer: drag up/down to pitch, left/right to bank"],
    ["P / Esc", "Pause        H  this handbook        M  mute"],
    ["R", "Restart the run"],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, x + 56, y + 112 + i * 36, 16.5, GOLD, "left", 800);
    text(ctx, v, x + 268, y + 112 + i * 36, 16, INK);
  });
  const notes = [
    "Fly through each golden ring in order — dead centre scores most.",
    "Too slow and the wing stalls: nose down, power on, let speed build.",
    "Finish by landing on the home strip (or alighting on the water).",
    "Touch down gently, wings level, slow — hard arrivals end the run.",
    "Fuel burns faster at full throttle. The dawn breeze pushes you east.",
  ];
  notes.forEach((n, i) => text(ctx, "·  " + n, x + 56, y + 382 + i * 26, 14.5, DIM));
  button(ctx, st, W / 2 - 90, y + h - 62, 180, 44, "Back to flying", "close-help", null, true);
}

export function drawPause(ctx, W, H, st) {
  ctx.fillStyle = "rgba(10,34,42,0.55)"; ctx.fillRect(0, 0, W, H);
  text(ctx, "Paused", W / 2, H / 2 - 90, 52, INK, "center", 700, "Georgia, serif");
  text(ctx, "The post waits for no one — well, just this once.", W / 2, H / 2 - 52, 16, DIM, "center");
  button(ctx, st, W / 2 - 110, H / 2 - 16, 220, 48, "Resume  (P)", "resume", null, true);
  button(ctx, st, W / 2 - 110, H / 2 + 46, 220, 48, "Restart run  (R)", "restart");
  button(ctx, st, W / 2 - 110, H / 2 + 108, 220, 48, "Change course", "title");
}

export function drawEnd(ctx, W, H, st) {
  const r = st.result;
  ctx.fillStyle = r.win ? "rgba(13,50,44,0.45)" : "rgba(52,26,22,0.5)";
  ctx.fillRect(0, 0, W, H);
  const w = 560, h = 470, x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 20);
  text(ctx, r.win ? "Post Delivered!" : "Run Ended", W / 2, y + 72, 44,
    r.win ? GOLD : "#ff9a86", "center", 700, "Georgia, serif");
  text(ctx, r.headline, W / 2, y + 106, 16.5, DIM, "center");
  if (r.win) stars(ctx, W / 2 - 62, y + 146, r.stars, 19);
  const rows = [
    ["Rings threaded", `${r.rings} / ${r.ringsTotal}`],
    ["Ring score", String(r.ringScore)],
    ["Time", `${fmtTime(r.elapsed)}  (par ${fmtTime(r.par)})`],
    ["Time bonus", "+" + r.timeBonus],
    ["Landing", r.landingText],
    ["Landing bonus", "+" + r.landingBonus],
    ["Fuel remaining", Math.round(r.fuel) + "%"],
  ];
  rows.forEach(([k, v], i) => {
    const yy = y + 196 + i * 30;
    text(ctx, k, x + 64, yy, 16, DIM);
    text(ctx, v, x + w - 64, yy, 16, INK, "right", 700);
  });
  ctx.strokeStyle = "rgba(253,246,227,0.3)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x + 56, y + 196 + rows.length * 30 - 16);
  ctx.lineTo(x + w - 56, y + 196 + rows.length * 30 - 16); ctx.stroke();
  text(ctx, "TOTAL", x + 64, y + 196 + rows.length * 30 + 16, 17, GOLD, "left", 800);
  text(ctx, String(r.score), x + w - 64, y + 196 + rows.length * 30 + 16, 24, GOLD, "right", 800);
  button(ctx, st, W / 2 - 232, y + h - 66, 216, 46, "Fly again  (R)", "restart", null, true);
  button(ctx, st, W / 2 + 16, y + h - 66, 216, 46, "Change course", "title");
}
