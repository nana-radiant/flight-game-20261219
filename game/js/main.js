// Dawnpost — Archipelago Mail Run.
// Game state, input, scoring and the main loop. Rendering lives in
// render.js / hud.js, physics in plane.js, the world in world.js.
import { clamp, mulberry32 } from "./util.js";
import { COURSES, RUNWAY, buildDecor, terrainHeight } from "./world.js";
import { newPlane, stepPlane, ringPass, landingGrade } from "./plane.js";
import { drawScene } from "./render.js";
import { drawHUD, drawTitle, drawHelp, drawPause, drawEnd } from "./hud.js";
import { Sound } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") || 7) || 7;
const shot = params.get("shot");

const sound = new Sound();
const decor = buildDecor(seed);

function loadProgress() {
  try {
    const raw = localStorage.getItem("dawnpost-progress");
    if (raw) {
      const p = JSON.parse(raw);
      if (p && Array.isArray(p.unlocked) && p.best) return p;
    }
  } catch { /* private mode etc. */ }
  return { unlocked: [true, false, false], best: {} };
}
function saveProgress() {
  try { localStorage.setItem("dawnpost-progress", JSON.stringify(st.progress)); } catch { /* ignore */ }
}

const st = {
  mode: "title", // title | play | end
  paused: false, help: false,
  courses: COURSES, course: COURSES[0], courseIndex: 0,
  decor, plane: newPlane(COURSES[0].start),
  rings: [], ringIndex: 0, target: null,
  score: 0, ringScore: 0, elapsed: 0, time: 0,
  particles: [], buttons: [], message: null, result: null,
  muted: false, invert: false, progress: loadProgress(),
  titleAngle: 2.4, stallBeepAt: 0,
};

function buildRings(course) {
  let prev = { x: course.start.x, z: course.start.z };
  return course.rings.map(([x, z, y]) => {
    const dx = x - prev.x, dz = z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const ring = { x, y, z, dirX: dx / len, dirZ: dz / len };
    prev = ring;
    return ring;
  });
}

function refreshTarget() {
  if (st.ringIndex < st.rings.length) {
    const r = st.rings[st.ringIndex];
    st.target = { x: r.x, y: r.y, z: r.z, label: `Ring ${st.ringIndex + 1}` };
  } else {
    st.target = { x: RUNWAY.x, y: RUNWAY.elev + 8, z: RUNWAY.z, label: "Home strip — land gently" };
  }
}

function say(text, sub = "", secs = 2.6) {
  st.message = { text, sub, until: st.time + secs };
}

function burst(x, y, z, color, n = 42, speed = 15, size = 1.5, alpha = 0.95) {
  const rnd = Math.random;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, e = (rnd() - 0.5) * Math.PI;
    st.particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(e) * speed * (0.3 + rnd() * 0.7),
      vy: Math.sin(e) * speed * 0.7 + 3,
      vz: Math.sin(a) * Math.cos(e) * speed * (0.3 + rnd() * 0.7),
      life: 0, maxLife: 0.9 + rnd() * 0.9,
      size: size * (0.6 + rnd() * 0.9),
      color: color.replace("A", "A"), alpha,
    });
    st.particles[st.particles.length - 1].life = st.particles[st.particles.length - 1].maxLife;
  }
}

function startCourse(index) {
  st.courseIndex = index;
  st.course = COURSES[index];
  st.plane = newPlane(st.course.start);
  st.plane.fuel = st.course.fuel;
  st.rings = buildRings(st.course);
  st.ringIndex = 0;
  st.score = 0; st.ringScore = 0; st.elapsed = 0;
  st.particles = []; st.result = null;
  st.mode = "play"; st.paused = false; st.help = false;
  refreshTarget();
  say(st.course.name, "Thread the golden rings, then land on the home strip", 3.4);
  statusEl.textContent = `Flying ${st.course.name}. ${st.rings.length} rings, then land.`;
}

function finish(win, headline, landing = null) {
  const ringsTotal = st.rings.length;
  const timeBonus = win ? Math.max(0, Math.round((st.course.par - st.elapsed) * 4)) : 0;
  let landingBonus = 0, landingText = "—";
  if (landing) {
    landingBonus = landing.grade * 4 + (landing.kind === "runway" ? 150 : 60);
    landingText = landing.kind === "runway"
      ? `Runway · grade ${landing.grade}/100`
      : `Water alighting · grade ${landing.grade}/100`;
  }
  const score = st.ringScore + timeBonus + landingBonus;
  st.score = score;
  let stars = 0;
  if (win) {
    stars = 1;
    if (score >= ringsTotal * 185 + 320) stars = 2;
    if (score >= ringsTotal * 222 + 520) stars = 3;
    const prev = st.progress.best[st.course.id];
    if (!prev || score > prev.score) {
      st.progress.best[st.course.id] = { score, stars: Math.max(stars, prev?.stars || 0) };
    }
    if (st.courseIndex + 1 < COURSES.length) st.progress.unlocked[st.courseIndex + 1] = true;
    saveProgress();
    sound.fanfare();
  } else {
    sound.sad();
  }
  st.result = {
    win, headline, stars, score,
    rings: Math.min(st.ringIndex, ringsTotal), ringsTotal,
    ringScore: st.ringScore, elapsed: st.elapsed, par: st.course.par,
    timeBonus, landingBonus, landingText, fuel: st.plane.fuel,
  };
  st.mode = "end";
  statusEl.textContent = win ? `Post delivered. Score ${score}.` : `Run ended. ${headline}`;
}

// --- Input ---------------------------------------------------------------
const keys = new Set();
let mouseSteer = { active: false, pitch: 0, roll: 0, lastX: 0, lastY: 0, moved: 0 };

addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  sound.ensure();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === "KeyM") { st.muted = !st.muted; sound.setMuted(st.muted); }
  if (e.code === "KeyI") { st.invert = !st.invert; say(st.invert ? "Pitch inverted" : "Pitch normal", "", 1.4); }
  if (e.code === "KeyH" && st.mode === "play") st.help = !st.help;
  if ((e.code === "KeyP" || e.code === "Escape") && st.mode === "play") {
    if (st.help) st.help = false; else st.paused = !st.paused;
  }
  if (e.code === "KeyR" && st.mode !== "title") startCourse(st.courseIndex);
  if (st.mode === "title" && ["Digit1", "Digit2", "Digit3"].includes(e.code)) {
    const i = Number(e.code.slice(-1)) - 1;
    if (st.progress.unlocked[i]) startCourse(i);
  }
  if (e.code === "Enter" && st.mode === "title") startCourse(0);
});
addEventListener("keyup", (e) => keys.delete(e.code));

canvas.addEventListener("pointerdown", (e) => {
  sound.ensure();
  mouseSteer = { active: true, pitch: 0, roll: 0, lastX: e.clientX, lastY: e.clientY, moved: 0 };
});
canvas.addEventListener("pointermove", (e) => {
  if (!mouseSteer.active) return;
  const dx = e.clientX - mouseSteer.lastX, dy = e.clientY - mouseSteer.lastY;
  mouseSteer.lastX = e.clientX; mouseSteer.lastY = e.clientY;
  mouseSteer.moved += Math.abs(dx) + Math.abs(dy);
  mouseSteer.roll = clamp(mouseSteer.roll + dx * 0.012, -1, 1);
  mouseSteer.pitch = clamp(mouseSteer.pitch - dy * 0.012, -1, 1);
});
canvas.addEventListener("pointerup", (e) => {
  const wasDrag = mouseSteer.moved > 14;
  mouseSteer.active = false;
  mouseSteer.pitch = 0; mouseSteer.roll = 0;
  if (wasDrag) return;
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  const btn = st.buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  if (!btn) return;
  sound.click();
  if (btn.action === "course") startCourse(btn.data);
  else if (btn.action === "restart") startCourse(st.courseIndex);
  else if (btn.action === "resume") st.paused = false;
  else if (btn.action === "close-help") st.help = false;
  else if (btn.action === "title") { st.mode = "title"; st.paused = false; st.help = false; }
});

function readInput() {
  const pitchKeys = (keys.has("ArrowUp") ? 1 : 0) - (keys.has("ArrowDown") ? 1 : 0);
  const input = {
    pitch: clamp((st.invert ? -pitchKeys : pitchKeys) + mouseSteer.pitch, -1, 1),
    roll: clamp(
      (keys.has("ArrowRight") || keys.has("KeyD") ? 1 : 0) -
      (keys.has("ArrowLeft") || keys.has("KeyA") ? 1 : 0) + mouseSteer.roll, -1, 1),
    throttle: (keys.has("KeyW") || keys.has("ShiftLeft") || keys.has("ShiftRight") ? 1 : 0) -
              (keys.has("KeyS") || keys.has("ControlLeft") || keys.has("ControlRight") ? 1 : 0),
    rudder: (keys.has("KeyE") ? 1 : 0) - (keys.has("KeyQ") ? 1 : 0),
  };
  return input;
}

// --- Simulation ----------------------------------------------------------
function stepPlay(dt) {
  st.elapsed += dt;
  const input = readInput();
  const event = stepPlane(st.plane, input, dt, { wind: st.course.wind, time: st.time });
  const p = st.plane;

  // Ring threading.
  if (st.ringIndex < st.rings.length) {
    const ring = st.rings[st.ringIndex];
    const pass = ringPass(p, ring, st.course.ringR);
    if (pass) {
      const gained = 100 + Math.round(pass.accuracy * 150);
      st.ringScore += gained;
      st.score = st.ringScore;
      burst(ring.x, ring.y, ring.z, "rgba(255,207,125,A)", 46, 17, 1.6);
      sound.ring(pass.accuracy);
      st.ringIndex++;
      refreshTarget();
      if (st.ringIndex >= st.rings.length) {
        say("All rings threaded!", "Now bring her home — land gently on the strip", 3.2);
      } else {
        say(pass.accuracy > 0.72 ? "Dead centre!" : "Ring threaded",
          `+${gained} · ${st.rings.length - st.ringIndex} to go`, 1.9);
      }
    }
  }

  if (event?.type === "touchdown") {
    const grade = landingGrade(event.vs, event.speed,
      event.kind === "runway" ? p.x - RUNWAY.x : 0);
    burst(p.x, p.y - 1, p.z,
      event.kind === "water" ? "rgba(220,245,245,A)" : "rgba(232,214,180,A)",
      36, 11, 1.7, 0.8);
    if (st.ringIndex >= st.rings.length) {
      sound.thud(false);
      finish(true,
        grade >= 85 ? "A greaser — the harbourmaster applauds."
          : grade >= 60 ? "Down safe, mail dry, dignity intact."
          : "She's down. The mail survived, mostly.",
        { grade, kind: event.kind });
    } else {
      sound.thud(false);
      if (event.kind === "water") sound.splash();
      say(event.kind === "water" ? "Alighted on the water" : "Touchdown",
        "Rings remain — full throttle, climb away to take off again", 3.2);
    }
  } else if (event?.type === "rough-landing") {
    sound.thud(true);
    burst(p.x, p.y, p.z, "rgba(200,180,150,A)", 30, 9, 1.8, 0.85);
    say("Rough arrival in a field", "Throttle up and climb to get airborne again", 3.2);
  } else if (event?.type === "crash") {
    sound.thud(true);
    burst(p.x, Math.max(p.y, 2), p.z, "rgba(255,160,110,A)", 60, 16, 2.1);
    finish(false, event.water
      ? "She hit the water too hard. The mail is soggy."
      : "A hard arrival on the hillside. The mail is scattered.");
  } else if (event?.type === "liftoff") {
    say("Airborne again", "", 1.4);
  }

  if (p.onGround && p.speed < 1.5 && p.fuel <= 0 && st.mode === "play") {
    finish(false, "Out of fuel on the ground, short of the post office.");
  }
  if (p.stall && st.time > st.stallBeepAt) {
    sound.warn();
    st.stallBeepAt = st.time + 0.9;
  }

  // Exhaust wisps and water spray when skimming low.
  if (p.throttle > 0.55 && Math.random() < 0.5) {
    st.particles.push({
      x: p.x - Math.sin(p.heading) * 7, y: p.y - 1, z: p.z + Math.cos(p.heading) * 7,
      vx: -Math.sin(p.heading) * 6, vy: 1.2, vz: Math.cos(p.heading) * 6,
      life: 0.7, maxLife: 0.7, size: 1.1, color: "rgba(245,240,228,A)", alpha: 0.35,
    });
  }
  const ground = Math.max(terrainHeight(p.x, p.z), 0);
  if (!p.onGround && p.y - ground < 9 && ground === 0 && p.speed > 34 && Math.random() < 0.8) {
    burst(p.x, 1, p.z, "rgba(225,248,248,A)", 3, 7, 1.3, 0.75);
  }
}

function stepTitle(dt) {
  // Scenic autopilot: a slow banked circuit of Home Isle behind the menu.
  st.titleAngle += dt * 0.055;
  const a = st.titleAngle;
  const p = st.plane;
  p.x = Math.cos(a) * 1150; p.z = 350 + Math.sin(a) * 1150;
  p.y = 238 + Math.sin(st.time * 0.24) * 16;
  p.heading = Math.atan2(-Math.sin(a), -Math.cos(a)) + Math.PI;
  p.roll = 0.34; p.pitch = 0.02; p.speed = 54; p.throttle = 0.7;
  p.propAngle += dt * 38;
}

function stepParticles(dt) {
  for (const pt of st.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= 5.5 * dt;
    pt.vx *= 0.985; pt.vz *= 0.985;
  }
  st.particles = st.particles.filter((pt) => pt.life > 0);
}

// --- Deterministic screenshot scenes (?shot=…&seed=7) --------------------
function setupShot(name) {
  st.time = 12.35;
  const setPlane = (x, y, z, heading, pitch, roll, speed, throttle) => {
    Object.assign(st.plane, { x, y, z, heading, pitch, roll, speed, throttle,
      fuel: 78, vs: speed * Math.sin(pitch), stall: false, onGround: false, propAngle: 0.7 });
  };
  if (name === "title") {
    st.course = COURSES[0]; st.rings = buildRings(st.course); st.ringIndex = 0;
    st.mode = "title";
    setPlane(-880, 232, 1010, 0.78, 0.03, 0.30, 54, 0.7);
    refreshTarget();
  } else if (name === "play") {
    st.course = COURSES[0]; st.rings = buildRings(st.course);
    st.ringIndex = 1; st.score = 212; st.ringScore = 212; st.elapsed = 34;
    st.mode = "play";
    setPlane(-148, 220, 578, -0.36, 0.035, -0.17, 57, 0.78);
    refreshTarget();
    const ring = st.rings[1];
    const rnd = mulberry32(seed);
    for (let i = 0; i < 26; i++) {
      st.particles.push({
        x: ring.x + (rnd() - 0.5) * 60, y: ring.y + (rnd() - 0.5) * 55,
        z: ring.z + (rnd() - 0.5) * 60, vx: 0, vy: 0, vz: 0,
        life: 0.6 + rnd() * 0.4, maxLife: 1, size: 1.5,
        color: "rgba(255,207,125,A)", alpha: 0.9,
      });
    }
  } else if (name === "ring") {
    st.course = COURSES[0]; st.rings = buildRings(st.course);
    st.ringIndex = 6; st.score = 1280; st.ringScore = 1280; st.elapsed = 121;
    st.mode = "play";
    setPlane(257, 190, -402, 2.71, 0.01, 0.18, 55, 0.74);
    refreshTarget();
    say("Ring threaded", "+212 · 1 to go", 99);
  } else if (name === "landing") {
    st.course = COURSES[0]; st.rings = buildRings(st.course);
    st.ringIndex = st.rings.length; st.score = 1490; st.ringScore = 1490; st.elapsed = 138;
    st.mode = "play";
    setPlane(-58, 96, 1285, 0.015, -0.055, 0.03, 39, 0.34);
    refreshTarget();
    say("Final approach", "Wings level, ease her down onto the strip", 99);
  }
}

// --- Loop ----------------------------------------------------------------
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener("resize", resize);
resize();

if (shot) {
  setupShot(shot);
} else {
  st.rings = buildRings(st.course);
  refreshTarget();
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  const W = innerWidth, H = innerHeight;
  if (!shot) {
    st.time += dt;
    if (st.mode === "title") stepTitle(dt);
    else if (st.mode === "play" && !st.paused && !st.help) stepPlay(dt);
    stepParticles(dt);
    sound.update(st.plane.throttle, st.plane.speed, st.mode === "play" && !st.paused);
  }
  st.buttons = [];
  drawScene(ctx, W, H, st);
  if (st.mode === "title") {
    drawTitle(ctx, W, H, st);
  } else {
    drawHUD(ctx, W, H, st);
    if (st.help) drawHelp(ctx, W, H, st);
    else if (st.paused) drawPause(ctx, W, H, st);
    else if (st.mode === "end") drawEnd(ctx, W, H, st);
  }
}
requestAnimationFrame(frame);
