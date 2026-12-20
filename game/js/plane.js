// Flight model: throttle, pitch, banked turns, stall, wind, touchdown.
// Deliberately forgiving arcade physics with real cause and effect:
// climb bleeds speed, banking turns you, slow flight stalls.
import { clamp, wrapAngle, DEG } from "./util.js";
import { terrainHeight, onRunway, RUNWAY } from "./world.js";

export const STALL_SPEED = 24;      // m/s, below this the wing gives up
export const MAX_SPEED = 86;

export function newPlane(start) {
  return {
    x: start.x, z: start.z, y: start.y,
    heading: start.heading, pitch: 0.02, roll: 0,
    speed: start.speed, throttle: 0.72, vs: 0,
    fuel: 100, onGround: false, groundKind: null,
    stall: false, propAngle: 0, shake: 0,
  };
}

// input: {pitch:-1..1 (1=climb), roll:-1..1, throttle:-1..1, rudder:-1..1}
export function stepPlane(p, input, dt, opts = {}) {
  const wind = opts.wind ?? 0.3;
  const time = opts.time ?? 0;
  p.throttle = clamp(p.throttle + input.throttle * dt * 0.55, 0, 1);

  // Attitude. Roll eases back to level when hands off; pitch holds.
  const rollTarget = input.roll * 1.05;
  p.roll += (rollTarget - p.roll) * Math.min(1, dt * (input.roll ? 3.2 : 1.6));
  const pitchRate = input.pitch * 0.55 * clamp(p.speed / 45, 0.35, 1.15);
  p.pitch = clamp(p.pitch + pitchRate * dt, -0.62, 0.58);

  // Stall: nose drops, controls go mushy, the plane sinks.
  p.stall = p.speed < STALL_SPEED && !p.onGround;
  if (p.stall) {
    p.pitch = clamp(p.pitch - dt * 0.7, -0.62, 0.58);
    p.shake = Math.min(1, p.shake + dt * 3);
  } else {
    p.shake = Math.max(0, p.shake - dt * 2);
  }

  // Speed: engine thrust vs drag vs gravity along the flight path.
  const thrust = p.throttle * 15.5;
  const drag = 0.0026 * p.speed * p.speed + (p.onGround ? 2.2 : 0);
  const gravity = 9.81 * Math.sin(p.pitch);
  p.speed = clamp(p.speed + (thrust - drag - gravity) * dt, 0, MAX_SPEED);

  // Banked turn + a touch of rudder.
  if (!p.onGround) {
    const turnRate = Math.tan(clamp(p.roll, -1.1, 1.1)) * 9.81 / Math.max(p.speed, 18);
    p.heading = wrapAngle(p.heading + (turnRate + input.rudder * 0.16) * dt);
  } else {
    p.heading = wrapAngle(p.heading + input.rudder * 0.35 * dt * clamp(p.speed / 20, 0, 1));
  }

  // Gentle dawn breeze with slow gusts, stronger on later courses.
  const gust = Math.sin(time * 0.23) * 0.6 + Math.sin(time * 0.71 + 1.7) * 0.4;
  const windX = wind * (2.2 + gust * 1.6), windZ = wind * gust * 1.1;

  const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
  const horiz = p.speed * Math.cos(p.pitch);
  p.x += (fx * horiz + windX) * dt;
  p.z += (fz * horiz + windZ) * dt;

  // Vertical: flight-path climb, minus stall sink, minus bank sink.
  let vs = p.speed * Math.sin(p.pitch);
  if (p.stall) vs -= (STALL_SPEED - p.speed) * 0.55 + 2.5;
  vs -= Math.abs(Math.sin(p.roll)) * 2.4;
  p.vs = vs;
  p.y += vs * dt;
  p.propAngle += dt * (6 + p.throttle * 46);

  p.fuel = Math.max(0, p.fuel - dt * (0.07 + p.throttle * 0.22));
  if (p.fuel <= 0) p.throttle = Math.max(0, p.throttle - dt * 0.4);

  // Ground contact.
  const ground = Math.max(terrainHeight(p.x, p.z), 0);
  const gearY = ground + 2.2;
  let event = null;
  if (p.y <= gearY) {
    const water = terrainHeight(p.x, p.z) < 0.5;
    const strip = onRunway(p.x, p.z);
    const gentle = p.vs > -4.2 && Math.abs(p.roll) < 0.32 && p.pitch > -0.16;
    if (!p.onGround) {
      if (gentle && (strip || water)) {
        event = { type: "touchdown", kind: strip ? "runway" : "water",
                  vs: p.vs, speed: p.speed, x: p.x, z: p.z };
        p.onGround = true; p.groundKind = strip ? "runway" : "water";
      } else if (gentle && p.speed < 34) {
        event = { type: "rough-landing", vs: p.vs, speed: p.speed };
        p.onGround = true; p.groundKind = "field";
      } else {
        event = { type: "crash", vs: p.vs, speed: p.speed, water };
      }
    }
    if (p.onGround) {
      p.y = gearY; p.vs = 0;
      p.pitch += (0.01 - p.pitch) * Math.min(1, dt * 4);
      p.roll += (0 - p.roll) * Math.min(1, dt * 4);
      // Rolling friction; full throttle + climb input lifts off again.
      if (p.throttle < 0.55) p.speed = Math.max(0, p.speed - dt * 7);
      if (p.speed > 33 && input.pitch > 0.25) {
        p.onGround = false; p.groundKind = null; p.y = gearY + 0.6;
        event = { type: "liftoff" };
      }
    }
  } else if (p.y > gearY + 3) {
    p.onGround = false; p.groundKind = null;
  }
  return event;
}

export function ringPass(plane, ring, radius) {
  const dx = plane.x - ring.x, dy = plane.y - ring.y, dz = plane.z - ring.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist > radius) return null;
  // Accuracy: how close to dead centre, 0..1.
  return { dist, accuracy: clamp(1 - dist / radius, 0, 1) };
}

export function landingGrade(vs, speed, centreOffset) {
  // 0..100. Butter is slow, soft and on the centreline.
  const soft = clamp(1 - Math.abs(vs) / 4.2, 0, 1);
  const slow = clamp(1 - Math.max(0, speed - 30) / 34, 0, 1);
  const centred = clamp(1 - Math.abs(centreOffset) / (RUNWAY.wid / 2), 0, 1);
  return Math.round(100 * (soft * 0.5 + slow * 0.25 + centred * 0.25));
}

export const knots = (ms) => Math.round(ms * 1.944);
export const feet = (m) => Math.round(m * 3.281);
export const headingText = (h) => String(Math.round(((h / DEG) % 360 + 360) % 360)).padStart(3, "0") + "°";
