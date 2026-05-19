(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  if (!canvas || !ctx) {
    throw new Error("Game canvas #game not found — check index.html");
  }

  if (!ctx.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      const rad = typeof r === "number" ? r : 0;
      this.moveTo(x + rad, y);
      this.lineTo(x + w - rad, y);
      this.quadraticCurveTo(x + w, y, x + w, y + rad);
      this.lineTo(x + w, y + h - rad);
      this.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
      this.lineTo(x + rad, y + h);
      this.quadraticCurveTo(x, y + h, x, y + h - rad);
      this.lineTo(x, y + rad);
      this.quadraticCurveTo(x, y, x + rad, y);
      this.closePath();
    };
  }
  const overlay = document.getElementById("overlay");
  const startBtn = document.getElementById("start-btn");
  const hudLives = document.getElementById("hud-lives");
  const hudScore = document.getElementById("hud-score");
  const hudZone = document.getElementById("hud-zone");
  const hudLevel = document.getElementById("hud-level");
  const overlayTitle = document.getElementById("overlay-title");
  const overlaySub = document.getElementById("overlay-sub");
  const overlayBody = document.getElementById("overlay-body");

  const W = canvas.width;
  const H = canvas.height;
  const GRAVITY = 0.55;
  const JUMP = -11.5;
  const MOVE_SPEED = 4.2;
  const MAX_FALL = 14;
  const PLAYER_W = 24;
  const PLAYER_H = 36;

  const C = {
    black: "#1a1028",
    outline: "#2a1840",
    skyHi: "#6b3fd4",
    skyMid: "#4a2898",
    skyLo: "#2a1458",
    neonCyan: "#00f0e8",
    neonPink: "#ff4d8a",
    neonOrange: "#ff9a2e",
    platRed: "#e03030",
    platRedHi: "#ff7070",
    platRedLo: "#b01818",
    platRedSide: "#881010",
    platRedEdge: "#ff9850",
    lava: "#ff5520",
    lavaHi: "#ffc860",
    tramp: "#00e8d8",
    trampHi: "#b8fff8",
    lloydGreen: "#2ecc40",
    lloydGreenHi: "#7dff88",
    lloydGreenLo: "#18a028",
    lloydGreenDark: "#0d7020",
    lloydMask: "#1a1028",
    lloydBelt: "#ffd020",
    lloydHair: "#2d8040",
    skin: "#f0b888",
    eyeWhite: "#ffffff",
    enemy: "#ff3060",
    enemyHi: "#ff90a8",
    enemyLo: "#c01040",
    enemyVisor: "#00f0e8",
    gold: "#ffd830",
    goldLo: "#d0a010",
    chest: "#ff8830",
    chestLo: "#c05018",
    chestHi: "#ffe090",
    lootGlow: "#fff060",
    spike: "#e8e0ff",
    bomb: "#ff3868",
    fuse: "#ffe040",
    spinjitzu: "#60ff80",
  };

  const keys = {};
  let audioCtx = null;

  function beep(freq, dur, type = "square", vol = 0.08) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.value = vol;
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start();
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      o.stop(audioCtx.currentTime + dur);
    } catch (_) {}
  }

  class Player {
    constructor() {
      this.reset();
    }

    reset(x = 80, y = 300) {
      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.onGround = false;
      this.jumps = 0;
      this.maxJumps = 2;
      this.facing = 1;
      this.hasAirjitzu = false;
      this.airjitzuFuel = 0;
      this.airjitzuActive = false;
      this.dropThrough = 0;
    }

    get rect() {
      return { x: this.x, y: this.y, w: PLAYER_W, h: PLAYER_H };
    }
  }

  const OBJECT_GAP = 16;

  function rectOverlap(a, b, gap = 0) {
    return (
      a.x < b.x + b.w + gap &&
      a.x + a.w + gap > b.x &&
      a.y < b.y + b.h + gap &&
      a.y + a.h + gap > b.y
    );
  }

  function getBounds(obj) {
    if (obj.type === "mallet") {
      return {
        x: obj.x - 38,
        y: 50,
        w: 76,
        h: obj.y + obj.arm + 50,
      };
    }
    if (obj.type === "wall") {
      return { x: obj.x - OBJECT_GAP, y: obj.y, w: obj.w + OBJECT_GAP * 2, h: obj.h };
    }
    if (obj.type === "brick" && !obj.active) {
      return { x: obj.x, y: -200, w: obj.w, h: 1 };
    }
    if (obj.type === "spike") {
      return { x: obj.x, y: obj.y - 8, w: obj.w, h: obj.h + 16 };
    }
    if (obj.type === "bomb") {
      return { x: obj.x - 22, y: obj.y - 22, w: 44, h: 44 };
    }
    if (obj.w !== undefined && obj.h !== undefined) {
      return { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
    }
    return null;
  }

  function resolveLevelCollisions(level) {
    const entries = [];

    level.platforms.forEach((p, i) => {
      if (p.type === "ground") return;
      entries.push({ kind: "platform", i, bounds: getBounds(p), weight: 2 });
    });
    level.hazards.forEach((h, i) => {
      const b = getBounds(h);
      if (b && b.h > 2) entries.push({ kind: "hazard", i, bounds: b, weight: 1 });
    });
    level.enemies.forEach((e, i) => {
      if (e.y < 9000) entries.push({ kind: "enemy", i, bounds: getBounds(e), weight: 1 });
    });
    level.pickups.forEach((p, i) => {
      if (!p.taken) entries.push({ kind: "pickup", i, bounds: getBounds(p), weight: 0 });
    });

    for (let pass = 0; pass < 25; pass++) {
      let fixed = false;
      for (let a = 0; a < entries.length; a++) {
        for (let b = a + 1; b < entries.length; b++) {
          const A = entries[a].bounds;
          const B = entries[b].bounds;
          const pa = entries[a].kind === "platform" ? level.platforms[entries[a].i] : null;
          const pb = entries[b].kind === "platform" ? level.platforms[entries[b].i] : null;
          if (pa?.type === "ground" && pb?.type === "ground" && pa.y === pb.y) {
            if (pa.x + pa.w <= pb.x + 2 || pb.x + pb.w <= pa.x + 2) continue;
          }
          if (!rectOverlap(A, B, OBJECT_GAP)) continue;

          const move =
            entries[b].weight < entries[a].weight
              ? entries[b]
              : entries[a].weight < entries[b].weight
                ? entries[a]
                : entries[b];
          const stay = move === entries[a] ? entries[b] : entries[a];
          const m = move.bounds;
          const s = stay.bounds;

          let dx = 0;
          let dy = 0;
          const overlapX = Math.min(m.x + m.w - s.x, s.x + s.w - m.x) + OBJECT_GAP;
          const overlapY = Math.min(m.y + m.h - s.y, s.y + s.h - m.y) + OBJECT_GAP;

          if (overlapX < overlapY) {
            dx = m.x + m.w / 2 < s.x + s.w / 2 ? -overlapX : overlapX;
          } else {
            dy = m.y + m.h / 2 < s.y + s.h / 2 ? -overlapY : overlapY;
          }

          if (dx === 0 && dy === 0) dx = OBJECT_GAP;

          move.bounds.x += dx;
          move.bounds.y += dy;
          fixed = true;

          if (move.kind === "platform") {
            const p = level.platforms[move.i];
            p.x += dx;
            p.y += dy;
          } else if (move.kind === "hazard") {
            const h = level.hazards[move.i];
            h.x += dx;
            if (h.y !== undefined && h.type !== "bomb") h.y += dy;
          } else if (move.kind === "enemy") {
            level.enemies[move.i].x += dx;
            level.enemies[move.i].minX += dx;
            level.enemies[move.i].maxX += dx;
          } else if (move.kind === "pickup") {
            level.pickups[move.i].x += dx;
            level.pickups[move.i].y += dy;
          }
        }
      }
      if (!fixed) break;
    }
  }

  function makeLevelHelpers(groundY = 420) {
    let x = 0;
    const platforms = [];
    const hazards = [];
    const enemies = [];
    const pickups = [];
    const triggers = [];
    const occupied = [];

    const blocks = (a, b, gap = OBJECT_GAP) => {
      if (a.ground && b.ground && a.y === b.y) {
        if (a.x + a.w <= b.x + 2 || b.x + b.w <= a.x + 2) return false;
      }
      return rectOverlap(a, b, gap);
    };

    const canPlace = (rect, opts = {}) => {
      const r = { ...rect, ground: opts.ground || false };
      for (const o of occupied) {
        if (blocks(r, o)) return false;
      }
      return true;
    };

    const register = (rect, opts = {}) => {
      occupied.push({ ...rect, ground: opts.ground || false });
    };

    const nudgeFree = (rect, maxTries = 24) => {
      if (canPlace(rect)) return rect;
      for (let t = 1; t <= maxTries; t++) {
        const tries = [
          { x: rect.x + t * 18, y: rect.y },
          { x: rect.x - t * 18, y: rect.y },
          { x: rect.x, y: rect.y - t * 12 },
          { x: rect.x, y: rect.y + t * 12 },
          { x: rect.x + t * 14, y: rect.y - t * 10 },
        ];
        for (const tr of tries) {
          const r = { ...rect, x: tr.x, y: tr.y };
          if (canPlace(r)) return r;
        }
      }
      return null;
    };

    return {
      get x() {
        return x;
      },
      set x(v) {
        x = v;
      },
      platforms,
      hazards,
      enemies,
      pickups,
      triggers,
      groundY,
      addGround(len, y = groundY, opts = {}) {
        const plat = {
          x,
          y,
          w: len,
          h: 24,
          type: opts.type || "ground",
          burn: opts.burn || 0,
          drop: !!opts.drop,
        };
        platforms.push(plat);
        register(getBounds(plat), { ground: true });
        x += len;
      },
      addPlat(px, py, w, type = "plat") {
        const h = 16;
        const free = nudgeFree({ x: px, y: py, w, h }, 28);
        if (!free) return false;
        const plat = { x: free.x, y: free.y, w, h, type, burn: type === "burn" ? 1 : 0 };
        platforms.push(plat);
        register(getBounds(plat));
        return true;
      },
      addMallets(startX, count, spacing = 200, opts = {}) {
        const armBase = opts.armBase ?? 70;
        const speed = opts.speed ?? 0.032;
        let placed = 0;
        for (let i = 0; i < count; i++) {
          const mallet = {
            type: "mallet",
            x: startX + i * spacing,
            y: 170 + (i % 3) * 30,
            arm: armBase + (i % 3) * 12,
            phase: i * 1.3,
            speed,
          };
          const b = getBounds(mallet);
          const free = nudgeFree(b);
          if (!free) continue;
          mallet.x = free.x + 38;
          mallet.y = Math.max(120, free.y);
          hazards.push(mallet);
          register(getBounds(mallet));
          placed++;
        }
        return placed;
      },
      addEnemy(ex, minX, maxX, slow = false) {
        const rect = { x: ex, y: groundY - 32, w: 28, h: 32 };
        const free = nudgeFree(rect);
        if (!free) return false;
        const dx = free.x - ex;
        enemies.push({
          x: free.x,
          y: free.y,
          w: 28,
          h: 32,
          vx: slow ? -0.7 : -0.88,
          minX: minX + dx,
          maxX: maxX + dx,
        });
        register(free);
        return true;
      },
      addWall(wx, wy, ww, wh) {
        const wall = { type: "wall", x: wx, y: wy, w: ww, h: wh, push: 2.2 };
        const free = nudgeFree({ x: wx, y: wy, w: ww, h: wh });
        if (!free) return false;
        wall.x = free.x;
        wall.y = free.y;
        hazards.push(wall);
        register(getBounds(wall));
        return true;
      },
      addMazePlatform(px, py, w, type = "plat", burn = 0) {
        const h = type === "goal" ? 24 : 16;
        const free = nudgeFree({ x: px, y: py, w, h });
        if (!free) return null;
        const plat = { x: free.x, y: free.y, w, h, type, burn };
        platforms.push(plat);
        register(getBounds(plat));
        return plat;
      },
      addHazard(hazard) {
        const b = getBounds(hazard);
        if (!b || b.h <= 2) return false;
        const free = nudgeFree(b);
        if (!free) return false;
        if (hazard.x !== undefined) hazard.x = free.x + (b.w - free.w) / 2;
        if (hazard.y !== undefined && hazard.type !== "bomb") hazard.y = free.y;
        hazards.push(hazard);
        register(getBounds(hazard));
        return true;
      },
      addPickup(pk) {
        const free = nudgeFree(getBounds(pk));
        if (!free) return false;
        pk.x = free.x;
        pk.y = free.y;
        pickups.push(pk);
        register(free);
        return true;
      },
      addTramp(tx, ty, w = 72) {
        const h = 14;
        const free = nudgeFree({ x: tx, y: ty, w, h }, 32);
        if (!free) return null;
        const tramp = { x: free.x, y: free.y, w, h: 14, type: "tramp" };
        platforms.push(tramp);
        register(getBounds(tramp));
        return tramp;
      },
      sprinkleGround(startX, len, tier = 1) {
        if (len < (tier === 0 ? 280 : 160)) return;
        const spacing = tier === 0 ? 200 : tier === 3 ? 100 : tier === 2 ? 118 : 132;
        let slot = 0;
        for (let sx = startX + 40; sx < startX + len - 45; sx += spacing) {
          if (tier === 0 && slot % 2 === 1) {
            slot++;
            continue;
          }
          if (slot % 3 === 0) {
            this.addMallets(sx, 1, 0, {
              armBase: tier === 0 ? 52 : 54 + tier * 7,
              speed: tier === 0 ? 0.024 : 0.028 + tier * 0.004,
            });
          } else if (slot % 3 === 1) {
            this.addEnemy(sx, sx - 42, sx + 42, tier <= 1);
          } else if (tier >= 2) {
            triggers.push({ type: "falling", x: sx, fired: false });
            this.addHazard({
              type: "brick",
              x: sx,
              y: -40,
              vy: 0,
              active: false,
              w: 32,
              h: 32,
            });
          }
          slot++;
        }
      },
      finish(meta) {
        const level = {
          platforms,
          hazards,
          enemies,
          pickups,
          triggers,
          ...meta,
        };
        resolveLevelCollisions(level);
        return level;
      },
    };
  }

  function placeMazeHazards(L, plat, i, { isSafe, bombEvery = 8, easy = false }) {
    if (isSafe || !plat) return;

    if (easy) {
      if (i % 5 === 2) {
        L.addHazard({
          type: "spike",
          x: plat.x + plat.w / 2 - 16,
          y: plat.y - 28,
          w: 32,
          h: 10,
          out: 0,
          cycle: 4.2,
        });
      }
      return;
    }

    if (i % 2 === 1 || i % 5 === 3) {
      L.addHazard({
        type: "spike",
        x: plat.x + plat.w / 2 - (i % 3 === 0 ? 20 : 16),
        y: plat.y - 30,
        w: i % 3 === 0 ? 40 : 34,
        h: 12,
        out: 0,
        cycle: 3.3 + i * 0.06,
      });
    }
    if (i % 4 === 0 && i > 0) {
      L.addHazard({
        type: "spike",
        x: plat.x + (i % 8 === 0 ? plat.w - 36 : 6),
        y: plat.y - 28,
        w: 30,
        h: 10,
        out: 0,
        cycle: 3.9 + i * 0.05,
      });
    }
    if (bombEvery > 0 && i > 2 && i % bombEvery === Math.floor(bombEvery * 0.55)) {
      L.addHazard({
        type: "bomb",
        x: plat.x + plat.w + 24,
        y: plat.y - 128,
        active: true,
        timer: 135 + i * 20,
      });
    }
  }

  function buildLevel1() {
    const L = makeLevelHelpers();
    const { addGround, addPlat, addMallets, addEnemy, addWall, addTramp, platforms, hazards, pickups, triggers } = L;
    let x = L.x;
    const groundY = L.groundY;

  // ═══ ACT 1 — scroll (harder gaps; maze unchanged below) ═══
    let g = L.x;
    addGround(480);
    L.sprinkleGround(g, 480, 1);
    addPlat(300, 355, 100);
    addMallets(620, 1, 0, { armBase: 60, speed: 0.028 });
    addPlat(520, 288, 95);
    addEnemy(780, 740, 860, true);
    addPlat(720, 352, 90);

    L.x += 80;
    addPlat(L.x, 368, 72);
    addPlat(L.x + 175, 302, 72);
    addPlat(L.x + 345, 368, 88);
    L.x += 500;
    x = L.x;
    g = L.x;
    addGround(260);
    L.sprinkleGround(g, 260, 1);
    addEnemy(x + 80, x + 30, x + 160, true);
    g = L.x;
    addGround(200);
    L.sprinkleGround(g, 200, 1);

  // ═══ ACT 2 ═══
    addMallets(x + 120, 1, 0, { armBase: 58, speed: 0.026 });
    addPlat(x + 200, 318, 105);
    addEnemy(x + 380, x + 320, x + 460, true);
    g = L.x;
    addGround(640);
    L.sprinkleGround(g, 640, 1);

  // ═══ ACT 3 ═══
    g = L.x;
    addGround(180);
    L.sprinkleGround(g, 180, 1);
    addEnemy(x + 120, x + 60, x + 200, true);
    addPlat(x + 200, 325, 110);
    g = L.x;
    addGround(280);
    L.sprinkleGround(g, 280, 1);

    triggers.push({ type: "falling", x: x + 220, fired: false });
    L.addHazard({ type: "brick", x: x + 220, y: -40, vy: 0, active: false, w: 32, h: 32 });

    addGround(260);
    addPlat(x + 80, 315, 120);
    g = L.x;
    addGround(240);
    L.sprinkleGround(g, 240, 1);

  // ═══ ACT 4 — Wall jump ═══
    addPlat(x + 60, groundY - 178, 150);
    addWall(x + 300, groundY - 115, 20, 115);
    addPlat(x + 380, groundY - 170, 155);
    g = L.x;
    addGround(420);
    L.sprinkleGround(g, 420, 1);

    addMallets(x + 200, 1, 0, { armBase: 58, speed: 0.026 });
    g = L.x;
    addGround(440);
    L.sprinkleGround(g, 440, 1);

  // ═══ ACT 5 — extended run ═══
    addGround(200);
    addPlat(x + 100, 345, 100);
    addPlat(x + 320, 278, 95);
    addPlat(x + 540, 345, 110);
    g = L.x;
    addGround(560);
    L.sprinkleGround(g, 560, 1);

    addEnemy(x + 200, x + 140, x + 300, true);
    addPlat(x + 280, 310, 105);
    g = L.x;
    addGround(380);
    L.sprinkleGround(g, 380, 1);

    addMallets(x + 500, 1, 0, { armBase: 58, speed: 0.026 });
    g = L.x;
    addGround(420);
    L.sprinkleGround(g, 420, 1);

    addPlat(x + 120, 300, 95);
    addPlat(x + 340, 355, 105);
    g = L.x;
    addGround(480);
    L.sprinkleGround(g, 480, 1);

    triggers.push({ type: "falling", x: x + 200, fired: false });
    L.addHazard({ type: "brick", x: x + 200, y: -40, vy: 0, active: false, w: 32, h: 32 });
    g = L.x;
    addGround(400);
    L.sprinkleGround(g, 400, 1);

    addPlat(x + 150, 290, 115);
    addPlat(x + 380, 348, 100);

  // ═══ ACT 6 — approach to maze ═══
    addGround(200);
    addMallets(x + 220, 1, 0, { armBase: 56, speed: 0.024 });
    addGround(280);

    x = L.x;
    addGround(140);
    addPlat(x + 30, groundY - 95, 85);
    addTramp(x + 110, groundY - 16, 72);
    addGround(160);
    const horizEnd = L.x;

  // ═══ INFINITY MAZE — ladder to the right; open sky above tramp ═══
    const mazeStartX = horizEnd + 140;
    const rowH = 112;
    const mazeRows = 24;
    const lootRow = 8;
    let my = groundY - 70;
    let lootPlat = null;

    for (let i = 0; i < mazeRows; i++) {
      const isLootRow = i === lootRow;
      const isSafe = Math.abs(i - lootRow) <= 4;
      const isHardZone = i > lootRow + 7;
      const w = isLootRow ? 230 : isSafe ? 175 : 150;
      const py = my - i * rowH;
      const px = mazeStartX - w / 2 + (i % 2 === 0 ? -20 : 20);
      const burnRow = isHardZone && i % 12 === 7 && !isSafe;
      const pType = isLootRow ? "lootPlat" : burnRow ? "burn" : "plat";

      const plat = L.addMazePlatform(px, py, w, pType, burnRow ? 1 : 0);
      if (!plat) continue;

      if (isLootRow) lootPlat = plat;

      placeMazeHazards(L, plat, i, { isSafe, bombEvery: 0, easy: true });
    }

    if (lootPlat) {
      L.addPickup({
        type: "loot",
        x: lootPlat.x + lootPlat.w / 2 - 26,
        y: lootPlat.y - 44,
        w: 52,
        h: 38,
        taken: false,
      });
    }

    const mazeTop = my - (mazeRows - 1) * rowH - 80;
    L.addMazePlatform(mazeStartX - 120, mazeTop, 240, "goal");

    return L.finish({
      levelNum: 1,
      zoneName: "TERRA DOMINA",
      horizEnd,
      mazeTop,
      mazeStartY: my,
      lootRow,
      length: horizEnd + 800,
    });
  }

  function buildLevel2() {
    const L = makeLevelHelpers();
    const { addGround, addPlat, addMallets, addEnemy, addWall, addTramp, platforms, hazards, pickups, triggers } = L;
    let x = L.x;
    const groundY = L.groundY;

  // ═══ LEVEL 2 — first half (more obstacles) ═══
    let g = L.x;
    addGround(380);
    L.sprinkleGround(g, 380, 2);
    addPlat(260, 348, 105);
    addMallets(480, 1, 0, { armBase: 64 });
    addPlat(480, 278, 98);
    addEnemy(650, 600, 720, true);
    addPlat(700, 345, 92);

    L.x += 90;
    addPlat(L.x, 362, 74);
    addMallets(L.x + 100, 1, 0, { armBase: 66 });
    addPlat(L.x + 195, 292, 78);
    addEnemy(L.x + 320, L.x + 260, L.x + 400, true);
    addPlat(L.x + 390, 362, 88);
    L.x += 540;
    x = L.x;
    g = L.x;
    addGround(280);
    L.sprinkleGround(g, 280, 2);
    addMallets(x + 100, 2, 200, { armBase: 68 });
    g = L.x;
    addGround(480);
    L.sprinkleGround(g, 480, 2);

    addPlat(x + 120, 320, 115);
    triggers.push({ type: "falling", x: x + 350, fired: false });
    L.addHazard({ type: "brick", x: x + 350, y: -40, vy: 0, active: false, w: 32, h: 32 });
    triggers.push({ type: "falling", x: x + 520, fired: false });
    L.addHazard({ type: "brick", x: x + 520, y: -40, vy: 0, active: false, w: 32, h: 32 });
    g = L.x;
    addGround(400);
    L.sprinkleGround(g, 400, 2);

    addPlat(x + 80, groundY - 180, 145);
    addWall(x + 320, groundY - 110, 20, 110);
    addPlat(x + 400, groundY - 172, 150);
    addGround(380);

    addEnemy(x + 150, x + 90, x + 260);
    addMallets(x + 400, 2, 250);
    g = L.x;
    addGround(450);
    L.sprinkleGround(g, 450, 2);

    L.x += 70;
    addPlat(L.x, 298, 98);
    addPlat(L.x + 215, 352, 102);
    addMallets(L.x + 430, 1, 0);
    addPlat(L.x + 430, 282, 94);
    L.x += 560;
    g = L.x;
    addGround(320);
    L.sprinkleGround(g, 320, 2);

    x = L.x;
    addGround(180);
    addPlat(x + 30, groundY - 95, 85);
    addTramp(x + 110, groundY - 16, 74);
    addGround(160);
    const horizEnd = L.x;
    const mazeStartX = horizEnd + 135;
    const rowH = 112;
    const mazeRows = 22;
    const lootRow = 7;
    let my = groundY - 72;
    let lootPlat = null;

    for (let i = 0; i < mazeRows; i++) {
      const isLootRow = i === lootRow;
      const isSafe = Math.abs(i - lootRow) <= 3;
      const isHardZone = i > lootRow + 4;
      const w = isLootRow ? 220 : isSafe ? 165 : 145;
      const py = my - i * rowH;
      const px = mazeStartX - w / 2 + (i % 2 === 0 ? -22 : 22);
      const burnRow = isHardZone && i % 8 === 5 && !isSafe;
      const pType = isLootRow ? "lootPlat" : burnRow ? "burn" : "plat";

      const plat = L.addMazePlatform(px, py, w, pType, burnRow ? 1 : 0);
      if (!plat) continue;

      if (isLootRow) lootPlat = plat;

      placeMazeHazards(L, plat, i, { isSafe, bombEvery: 9 });
    }

    if (lootPlat) {
      L.addPickup({
        type: "loot",
        x: lootPlat.x + lootPlat.w / 2 - 26,
        y: lootPlat.y - 44,
        w: 52,
        h: 38,
        taken: false,
      });
    }

    const mazeTop = my - (mazeRows - 1) * rowH - 90;
    L.addMazePlatform(mazeStartX - 120, mazeTop, 240, "goal");

    return L.finish({
      levelNum: 2,
      zoneName: "TEMPLE OF MADNESS",
      horizEnd,
      mazeTop,
      mazeStartY: my,
      lootRow,
      length: horizEnd + 700,
    });
  }

  function buildLevel3() {
    const L = makeLevelHelpers();
    const { addGround, addPlat, addMallets, addEnemy, addWall, addTramp, hazards, pickups, triggers } = L;
    let x = L.x;
    const groundY = L.groundY;

  // ═══ LEVEL 3 — Game Master's Throne (hardest) ═══
    let g = L.x;
    addGround(360);
    L.sprinkleGround(g, 360, 3);
    addPlat(240, 352, 95);
    addMallets(400, 2, 180, { armBase: 72, speed: 0.038 });
    addPlat(420, 275, 90, "burn");
    addEnemy(580, 540, 660);
    addPlat(680, 348, 88);

    L.x += 70;
    addMallets(L.x + 60, 2, 190, { armBase: 74, speed: 0.04 });
    addPlat(L.x + 160, 295, 75);
    addPlat(L.x + 310, 365, 80, "burn");
    addEnemy(L.x + 400, L.x + 340, L.x + 480);
    addPlat(L.x + 480, 288, 85);
    L.x += 480;
    x = L.x;
    addGround(240);
    addEnemy(x + 60, x + 10, x + 140);
    addMallets(x + 180, 3, 170, { armBase: 76, speed: 0.042 });
    g = L.x;
    addGround(320);
    L.sprinkleGround(g, 320, 3);

    addPlat(x + 90, 312, 100);
    triggers.push({ type: "falling", x: x + 280, fired: false });
    L.addHazard({ type: "brick", x: x + 280, y: -40, vy: 0, active: false, w: 32, h: 32 });
    triggers.push({ type: "falling", x: x + 420, fired: false });
    L.addHazard({ type: "brick", x: x + 420, y: -40, vy: 0, active: false, w: 32, h: 32 });
    triggers.push({ type: "falling", x: x + 560, fired: false });
    L.addHazard({ type: "brick", x: x + 560, y: -40, vy: 0, active: false, w: 32, h: 32 });
    addPlat(x + 500, 355, 95, "burn");
    g = L.x;
    addGround(360);
    L.sprinkleGround(g, 360, 3);

    addPlat(x + 70, groundY - 185, 130);
    addWall(x + 280, groundY - 118, 22, 118);
    addPlat(x + 360, groundY - 175, 140);
    addEnemy(x + 420, x + 360, x + 520);
    addMallets(x + 480, 2, 220, { armBase: 78, speed: 0.044 });
    g = L.x;
    addGround(400);
    L.sprinkleGround(g, 400, 3);

    addPlat(x + 100, 305, 95);
    addPlat(x + 280, 358, 100, "burn");
    addEnemy(x + 400, x + 340, x + 500);
    addMallets(x + 520, 2, 200, { armBase: 80, speed: 0.045 });
    addPlat(x + 640, 290, 90);
    g = L.x;
    addGround(480);
    L.sprinkleGround(g, 480, 3);

    addPlat(x + 130, 298, 88);
    addMallets(x + 300, 2, 210, { armBase: 82, speed: 0.046 });
    addPlat(x + 480, 350, 92, "burn");
    addEnemy(x + 580, x + 520, x + 680);
    g = L.x;
    addGround(420);
    L.sprinkleGround(g, 420, 3);

    g = L.x;
    addGround(180);
    L.sprinkleGround(g, 180, 3);
    addMallets(x + 200, 2, 0, { armBase: 84, speed: 0.048 });
    g = L.x;
    addGround(260);
    L.sprinkleGround(g, 260, 3);

    x = L.x;
    addGround(120);
    addPlat(x + 20, groundY - 98, 78);
    addTramp(x + 100, groundY - 16, 70);
    addGround(140);
    const horizEnd = L.x;
    const mazeStartX = horizEnd + 150;
    const rowH = 108;
    const mazeRows = 26;
    const lootRow = 9;
    let my = groundY - 74;
    let lootPlat = null;

    for (let i = 0; i < mazeRows; i++) {
      const isLootRow = i === lootRow;
      const isSafe = Math.abs(i - lootRow) <= 2;
      const isHardZone = i > lootRow + 2;
      const w = isLootRow ? 210 : isSafe ? 150 : 130;
      const py = my - i * rowH;
      const px = mazeStartX - w / 2 + (i % 2 === 0 ? -28 : 28);
      const burnRow = (isHardZone && i % 4 === 1) || (i > lootRow + 6 && i % 3 === 0);
      const pType = isLootRow ? "lootPlat" : burnRow && !isSafe ? "burn" : "plat";

      const plat = L.addMazePlatform(px, py, w, pType, burnRow && !isSafe ? 1 : 0);
      if (!plat) continue;

      if (isLootRow) lootPlat = plat;

      placeMazeHazards(L, plat, i, { isSafe, bombEvery: 12 });
    }

    if (lootPlat) {
      L.addPickup({
        type: "loot",
        x: lootPlat.x + lootPlat.w / 2 - 26,
        y: lootPlat.y - 44,
        w: 52,
        h: 38,
        taken: false,
      });
    }

    const mazeTop = my - (mazeRows - 1) * rowH - 95;
    L.addMazePlatform(mazeStartX - 140, mazeTop, 300, "goal");

    return L.finish({
      levelNum: 3,
      zoneName: "GAME MASTER'S THRONE",
      horizEnd,
      mazeTop,
      mazeStartY: my,
      lootRow,
      length: horizEnd + 850,
    });
  }

  function buildLevelFor(num) {
    if (num === 3) return buildLevel3();
    if (num === 2) return buildLevel2();
    return buildLevel1();
  }

  const MAX_LEVEL = 3;
  const MAX_LIVES = 4;

  const state = {
    phase: "menu",
    player: new Player(),
    level: null,
    camera: { x: 0, y: 0 },
    scrollSpeed: 1.8,
    mode: "horizontal",
    lives: 3,
    score: 0,
    distance: 0,
    message: "",
    messageTimer: 0,
    invuln: 0,
    anim: 0,
    speedMult: 1,
    currentLevel: 1,
  };

  function updateHud() {
    hudLives.textContent = "♥".repeat(state.lives) + "♡".repeat(Math.max(0, MAX_LIVES - state.lives));
    hudScore.textContent = String(state.score).padStart(6, "0");
    if (hudZone && state.level) hudZone.textContent = state.level.zoneName || "PRIME EMPIRE";
    if (hudLevel) hudLevel.textContent = `LV ${state.currentLevel}/${MAX_LEVEL}`;
  }

  function loadLevel(num, keepProgress = false) {
    state.currentLevel = num;
    state.level = buildLevelFor(num);
    state.player.reset();
    state.player.maxJumps = 2;
    state.player.hasAirjitzu = false;
    state.player.airjitzuFuel = 0;
    state.camera = { x: 0, y: 0 };
    state.mode = "horizontal";
    state.scrollSpeed = num === 3 ? 2.05 : num === 2 ? 1.9 : 1.8;
    state.speedMult = 1;
    state.distance = 0;
    state.invuln = keepProgress ? 90 : 0;
    if (!keepProgress) {
      state.lives = MAX_LIVES;
      state.score = 0;
    }
    updateHud();
  }

  function showOverlay(title, sub, body, btnText) {
    overlay.classList.remove("hidden");
    overlayTitle.textContent = title;
    overlaySub.textContent = sub;
    overlayBody.innerHTML = body;
    startBtn.textContent = btnText;
  }

  function hideOverlay() {
    overlay.classList.add("hidden");
  }

  function respawn() {
    state.lives--;
    updateHud();
    if (state.lives <= 0) {
      state.phase = "gameover";
      showOverlay(
        "GAME OVER",
        "Cubed!",
        "If one ninja falls, the team starts over.<br />Unagami wins this round.",
        "TRY AGAIN"
      );
      return;
    }
    state.player.reset(80, 300);
    state.player.maxJumps = 2;
    state.player.hasAirjitzu = false;
    state.player.airjitzuFuel = 0;
    state.player.airjitzuActive = false;
    state.camera.x = 0;
    state.camera.y = 0;
    state.mode = "horizontal";
    state.scrollSpeed = state.currentLevel === 3 ? 2.05 : state.currentLevel === 2 ? 1.9 : 1.8;
    state.speedMult = 1;
    state.distance = 0;
    state.invuln = 110;
    state.message = "START OVER!";
    state.messageTimer = 120;
    state.level = buildLevelFor(state.currentLevel);
    beep(180, 0.2, "sawtooth");
  }

  function startGame() {
    try {
      loadLevel(1, false);
    } catch (err) {
      console.error("Level build failed:", err);
      showOverlay("ERROR", "Level failed to load", String(err.message), "RETRY");
      return;
    }
    state.phase = "playing";
    state.message = "LEVEL 1 — SIDE-SCROLL TOWARD CHAOS!";
    state.messageTimer = 150;
    hideOverlay();
    canvas.focus();
    beep(523, 0.1);
    beep(659, 0.1);
    beep(784, 0.15);
  }

  function startNextLevel() {
    const next = state.currentLevel + 1;
    try {
      loadLevel(next, true);
    } catch (err) {
      console.error(`Level ${next} build failed:`, err);
      showOverlay("ERROR", "Level failed to load", String(err.message), "RETRY");
      return;
    }
    state.phase = "playing";
    const zone = state.level.zoneName || "PRIME EMPIRE";
    state.message = `LEVEL ${next} — ${zone}!`;
    state.messageTimer = 200;
    hideOverlay();
    canvas.focus();
    beep(440, 0.1);
    beep(554, 0.1);
    beep(659 + next * 40, 0.15);
  }

  function killPlayer() {
    if (state.invuln > 0) return;
    beep(120, 0.25, "sawtooth", 0.12);
    respawn();
  }

  function winGame() {
    if (state.currentLevel < MAX_LEVEL) {
      state.phase = "levelclear";
      state.score += 4000 + state.currentLevel * 1500;
      updateHud();
      if (state.currentLevel === 1) {
        showOverlay(
          "LEVEL 1 CLEAR!",
          "Orange Key-Tana",
          "You beat Terra Domina!<br />Jay and Nya push on to the Temple of Madness…",
          "START LEVEL 2 →"
        );
      } else {
        showOverlay(
          "LEVEL 2 CLEAR!",
          "Temple conquered",
          "The Temple of Madness is behind you.<br />On to the Game Master's Throne!",
          "START LEVEL 3 →"
        );
      }
      beep(880, 0.12);
      beep(1100, 0.12);
      return;
    }
    state.phase = "win";
    state.score += 15000;
    updateHud();
    showOverlay(
      "PRIME EMPIRE CLEARED!",
      "You Win!",
      "All three levels conquered!<br />Lloyd made it through the Prime Empire.",
      "PLAY AGAIN"
    );
    beep(880, 0.12);
    beep(1100, 0.12);
    beep(1320, 0.2);
  }

  function resolvePlatforms(p) {
    p.onGround = false;
    let px = p.x;
    let py = p.y;

    p.vy = Math.min(p.vy + GRAVITY, MAX_FALL);

    if (keys.ArrowLeft || keys.KeyA) {
      p.vx = -MOVE_SPEED;
      p.facing = -1;
    } else if (keys.ArrowRight || keys.KeyD) {
      p.vx = MOVE_SPEED;
      p.facing = 1;
    } else {
      p.vx *= 0.72;
    }

    if ((keys.ArrowUp || keys.Space || keys.KeyW) && p.jumps < p.maxJumps) {
      if (!keys._jumpHeld) {
        p.vy = JUMP - p.jumps * 1.2;
        p.jumps++;
        keys._jumpHeld = true;
        beep(300 + p.jumps * 80, 0.06);
      }
    } else {
      keys._jumpHeld = false;
    }

    if (keys.ArrowDown || keys.KeyS) p.dropThrough = 8;

    const holdUp = keys.ArrowUp || keys.Space || keys.KeyW;
    const canFly = p.hasAirjitzu && p.airjitzuFuel > 0 && !p.onGround;

    if (canFly && holdUp) {
      p.airjitzuActive = true;
      p.airjitzuFuel -= 1.2;
      p.vy -= 1.45;
      if (p.vy < -10) p.vy = -10;
      p.vx *= 1.04;
      if (Math.abs(p.vx) < 3) p.vx += p.facing * 0.4;
    } else {
      p.airjitzuActive = false;
    }

    if (p.onGround) p.airjitzuActive = false;

    px += p.vx;
    py += p.vy;

    for (const plat of state.level.platforms) {
      if (plat.type === "goal") continue;
      const pr = { x: px, y: py, w: PLAYER_W, h: PLAYER_H };
      const pb = { x: plat.x, y: plat.y, w: plat.w, h: plat.h };
      if (!rectOverlap(pr, pb)) continue;
      if (p.dropThrough > 0 && plat.drop) continue;

      const overlapX = Math.min(pr.x + pr.w - pb.x, pb.x + pb.w - pr.x);
      const overlapY = Math.min(pr.y + pr.h - pb.y, pb.y + pb.h - pr.y);

      if (overlapX < overlapY) {
        if (pr.x + pr.w / 2 < pb.x + pb.w / 2) px = pb.x - PLAYER_W;
        else px = pb.x + pb.w;
      } else if (pr.y + pr.h / 2 < pb.y + pb.h / 2) {
        py = pb.y - PLAYER_H;
        p.vy = 0;
        p.onGround = true;
        p.jumps = 0;
        if (plat.type === "tramp") {
          p.vy = -16;
          state.mode = "vertical";
          state.camera.x = state.level.horizEnd - 180;
          state.camera.y = p.y - 200;
          state.message = `LV${state.currentLevel} MAZE — NO AUTO-SCROLL!`;
          state.messageTimer = 180;
          beep(440, 0.08);
        }
        if (plat.burn) killPlayer();
      } else {
        py = pb.y + pb.h;
        p.vy = 0;
      }
    }

    p.x = px;
    p.y = py;
    if (p.dropThrough > 0) p.dropThrough--;
    if (p.y > H + 120) killPlayer();
  }

  function updateHazards() {
    const p = state.player;
    const pr = p.rect;
    state.anim += 1;

    for (const h of state.level.hazards) {
      if (h.type === "mallet") {
        h.phase += (h.speed || 0.034) * state.speedMult;
        const my = h.y + Math.sin(h.phase) * h.arm;
        if (rectOverlap(pr, { x: h.x - 14, y: my - 14, w: 28, h: 28 })) killPlayer();
      }
      if (h.type === "wall" && rectOverlap(pr, h)) {
        p.x -= h.push;
        if (p.x < state.camera.x + 20) killPlayer();
      }
      if (h.type === "brick" && h.active) {
        h.vy += GRAVITY * 0.8;
        h.y += h.vy;
        if (rectOverlap(pr, { x: h.x, y: h.y, w: h.w, h: h.h })) killPlayer();
        if (h.y > H + 200) h.active = false;
      }
      if (h.type === "spike") {
        h.out = (Math.sin(state.anim * h.cycle) + 1) * 0.5;
        if (h.out > 0.62 && rectOverlap(pr, { x: h.x, y: h.y, w: h.w, h: h.h })) killPlayer();
      }
      if (h.type === "bomb" && h.active) {
        h.timer = (h.timer || 0) - 1;
        if (h.timer <= 0) {
          h.y += 2.5 * state.speedMult;
          if (rectOverlap(pr, { x: h.x - 18, y: h.y - 8, w: 36, h: 36 })) killPlayer();
          if (h.y > p.y + 300) {
            h.y = -80;
            h.x = p.x + (Math.random() - 0.5) * 80;
            h.timer = 90 + Math.random() * 50;
          }
        }
      }
    }

    for (const t of state.level.triggers) {
      if (t.type === "falling" && !t.fired && p.x > t.x - 70) {
        t.fired = true;
        const brick = state.level.hazards.find((b) => b.type === "brick" && Math.abs(b.x - t.x) < 5);
        if (brick) {
          brick.active = true;
          brick.vy = 2;
        }
      }
    }

    for (const e of state.level.enemies) {
      if (e.y > H + 50) continue;
      e.x += e.vx * state.speedMult;
      if (e.x < e.minX || e.x > e.maxX) e.vx *= -1;
      const er = { x: e.x, y: e.y, w: e.w, h: e.h };
      if (rectOverlap(pr, er)) {
        if (p.vy > 2 && pr.y + pr.h < e.y + e.h * 0.45) {
          e.y = H + 200;
          p.vy = JUMP * 0.7;
          state.score += 200;
          beep(520, 0.08);
        } else {
          killPlayer();
        }
      }
    }

    for (const pk of state.level.pickups) {
      if (pk.taken) continue;
      const box = { x: pk.x - 12, y: pk.y - 20, w: pk.w + 24, h: pk.h + 28 };
      if (rectOverlap(pr, box)) {
        pk.taken = true;
        p.hasAirjitzu = true;
        p.airjitzuFuel = 480;
        p.maxJumps = 3;
        state.message = "AIRJITZU! HOLD ↑ IN AIR TO FLY";
        state.messageTimer = 200;
        state.score += 1000;
        beep(660, 0.08);
        beep(990, 0.12);
        beep(1320, 0.1);
      }
    }

    const goal = state.level.platforms.find((pl) => pl.type === "goal");
    if (goal && rectOverlap(pr, goal)) winGame();
  }

  function updateCamera() {
    const p = state.player;

    if (state.mode === "horizontal") {
      state.distance = Math.max(state.distance, p.x);
      const isL1 = state.currentLevel === 1;
      const early = state.distance < (isL1 ? 1600 : 1200);
      const late = state.distance > (isL1 ? 5200 : 4500);
      const lvlBoost = state.currentLevel === 3 ? 0.14 : state.currentLevel === 2 ? 0.08 : 0;
      const rampCap = isL1 ? 0.05 : early ? 0.07 : late ? 0.09 : 0.11;
      state.speedMult = 1 + Math.min(state.distance / (isL1 ? 12000 : 8000), rampCap) + lvlBoost;
      const baseSpd =
        state.currentLevel === 3
          ? 1.65
          : state.currentLevel === 2
            ? 1.5
            : isL1
              ? early
                ? 1.15
                : 1.28
              : early
                ? 1.4
                : late
                  ? 1.5
                  : 1.55;
      state.scrollSpeed = baseSpd * state.speedMult;

      const minCam = p.x - (isL1 ? 250 : early ? 220 : 190);
      state.camera.x = Math.max(state.camera.x, minCam);
      state.camera.x += state.scrollSpeed * (isL1 ? 0.2 : early ? 0.26 : 0.3);

      if (p.x < state.camera.x - (isL1 ? 55 : early ? 40 : 28)) killPlayer();
    } else {
      // Infinity maze: fixed frame — camera follows player, no forced scroll
      state.camera.x = state.level.horizEnd - 180;

      const targetY = p.y - H * 0.42;
      state.camera.y += (targetY - state.camera.y) * 0.14;

      const floorY = (state.level.mazeStartY || 350) - 120;
      if (state.camera.y > floorY) state.camera.y = floorY;
      if (state.camera.y < state.level.mazeTop - 80) {
        state.camera.y = state.level.mazeTop - 80;
      }
    }
  }

  function update() {
    if (state.phase !== "playing") return;
    if (state.messageTimer > 0) state.messageTimer--;
    if (state.invuln > 0) state.invuln--;

    resolvePlatforms(state.player);
    updateHazards();
    updateCamera();
    state.score += Math.floor(state.scrollSpeed);
    updateHud();
  }

  // ─── Cartoony Ninjago / Prime Empire graphics ───

  function camX() {
    return state.camera.x;
  }
  function camY() {
    return state.camera.y;
  }

  function fillRect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function roundBox(x, y, w, h, r, fill, stroke, lw = 3) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }

  function drawBlob(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBackground() {
    const cx = camX();
    const cy = camY();

    const isThrone = state.currentLevel === 3;
    const isTemple = state.currentLevel === 2;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    if (isThrone) {
      grad.addColorStop(0, "#4a1068");
      grad.addColorStop(0.4, "#2a0848");
      grad.addColorStop(1, "#120420");
    } else if (isTemple) {
      grad.addColorStop(0, "#8b4020");
      grad.addColorStop(0.45, "#5a2810");
      grad.addColorStop(1, "#2a1008");
    } else {
      grad.addColorStop(0, C.skyHi);
      grad.addColorStop(0.45, C.skyMid);
      grad.addColorStop(1, C.skyLo);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Floating temple silhouettes
    ctx.save();
    const templeOff = -(cx * 0.12) % 400;
    for (let i = 0; i < 5; i++) {
      const tx = templeOff + i * 380;
      const ty = 120 + (i % 2) * 40;
      ctx.fillStyle = isThrone
        ? "rgba(80, 20, 120, 0.65)"
        : isTemple
          ? "rgba(60, 20, 10, 0.6)"
          : "rgba(42, 20, 88, 0.55)";
      ctx.beginPath();
      ctx.moveTo(tx, ty + 100);
      ctx.lineTo(tx + 50, ty);
      ctx.lineTo(tx + 100, ty + 100);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(90, 60, 160, 0.35)";
      ctx.fillRect(tx + 30, ty + 40, 40, 60);
    }
    ctx.restore();

    // Soft cartoon clouds
    const cloudOff = -(cx * 0.06) % 400;
    for (let i = 0; i < 5; i++) {
      const bx = cloudOff + i * 180;
      const by = 40 + (i % 3) * 50;
      drawBlob(bx, by, 22, "rgba(255,255,255,0.2)");
      drawBlob(bx + 28, by - 6, 18, "rgba(255,255,255,0.18)");
      drawBlob(bx + 50, by + 4, 14, "rgba(255,255,255,0.15)");
    }

    // Neon grid (digital world floor vibe)
    ctx.strokeStyle = "rgba(0, 240, 232, 0.12)";
    ctx.lineWidth = 1;
    const gridOff = -(cx * 0.4 + cy * 0.15) % 48;
    for (let gx = gridOff; gx < W; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx - 30, H);
      ctx.stroke();
    }

    // Unagami-style hex glitches
    const hexOff = -(cx * 0.2) % 90;
    for (let i = 0; i < 8; i++) {
      const hx = hexOff + i * 120;
      const hy = 200 + (i % 3) * 80;
      ctx.strokeStyle = `rgba(255, 77, 138, ${0.08 + (i % 3) * 0.04})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let v = 0; v < 6; v++) {
        const a = (v / 6) * Math.PI * 2 - Math.PI / 2;
        const px = hx + Math.cos(a) * 20;
        const py = hy + Math.sin(a) * 20;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  function drawCartoonPlatformChunk(tx, ty, w, h, style) {
    if (style === "red") {
      roundBox(tx + 2, ty + 5, w - 4, h - 2, 5, C.platRedSide, null);
      roundBox(tx, ty, w, h - 3, 7, C.platRed, C.black, 2.5);
      ctx.fillStyle = C.platRedHi;
      ctx.beginPath();
      ctx.ellipse(tx + w * 0.28, ty + 5, w * 0.14, 4, 0, 0, Math.PI * 2);
      ctx.ellipse(tx + w * 0.62, ty + 4, w * 0.12, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = C.platRedEdge;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx + 8, ty + h - 3);
      ctx.lineTo(tx + w - 8, ty + h - 3);
      ctx.stroke();
    } else if (style === "burn") {
      roundBox(tx, ty, w, h, 6, C.lava, C.black, 2);
      ctx.fillStyle = C.lavaHi;
      ctx.beginPath();
      ctx.ellipse(tx + w / 2, ty + 6, w * 0.35, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === "tramp") {
      roundBox(tx, ty, w, h, 8, C.tramp, C.black, 2);
      ctx.fillStyle = C.trampHi;
      for (let s = 4; s < w - 4; s += 8) {
        ctx.fillRect(tx + s, ty + 3, 4, h - 6);
      }
    } else {
      drawCartoonPlatformChunk(tx, ty, w, h, "red");
    }
  }

  function drawPlatform(plat) {
    const sx = plat.x - camX();
    const sy = plat.y - camY();
    if (sx + plat.w < -40 || sx > W + 40 || sy > H + 60) return;

    if (plat.type === "goal") {
      drawCartoonPlatformChunk(sx, sy, plat.w, plat.h, "red");
      const gx = sx + plat.w / 2;
      roundBox(gx - 32, sy - 50, 64, 48, 12, C.gold, C.black, 3);
      ctx.fillStyle = C.goldLo;
      ctx.font = "bold 14px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("EXIT", gx, sy - 26);
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 2;
      ctx.strokeText("EXIT", gx, sy - 26);
      return;
    }

    const isTramp = plat.type === "tramp";
    const isBurn = plat.burn || plat.type === "burn";
    const style = isBurn ? "burn" : isTramp ? "tramp" : "red";

    drawCartoonPlatformChunk(sx, sy, plat.w, plat.h, style);

    if (plat.type === "lootPlat") {
      ctx.font = "bold 11px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 3;
      ctx.strokeText("▼ LOOT ▼", sx + plat.w / 2, sy - 6);
      ctx.fillStyle = C.gold;
      ctx.fillText("▼ LOOT ▼", sx + plat.w / 2, sy - 6);
    }

    if (isTramp) {
      ctx.fillStyle = C.black;
      ctx.font = "bold 12px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("BOING!", sx + plat.w / 2, sy - 6);
    }
  }

  function drawMallet(h) {
    const mx = h.x - camX();
    const pivotY = h.y - camY();
    const headY = h.y + Math.sin(h.phase) * h.arm - camY();

    ctx.strokeStyle = C.platRedLo;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(mx, pivotY);
    ctx.lineTo(mx, headY);
    ctx.stroke();

    roundBox(mx - 5, pivotY - 10, 10, 12, 4, C.platRed, C.black, 2);
    drawBlob(mx, headY, 16, C.neonPink);
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(mx, headY, 16, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + h.phase;
      drawBlob(mx + Math.cos(a) * 12, headY + Math.sin(a) * 12, 3, C.black);
    }
  }

  function drawBrick(h) {
    if (!h.active) return;
    const sx = h.x - camX();
    const sy = h.y - camY();
    roundBox(sx, sy, h.w, h.h, 6, C.chest, C.black, 3);
    ctx.fillStyle = C.chestLo;
    ctx.fillRect(sx + 5, sy + 8, h.w - 10, 4);
    ctx.fillRect(sx + 5, sy + 18, h.w - 10, 4);
  }

  function drawWall(h) {
    const sx = h.x - camX();
    const sy = h.y - camY();
    roundBox(sx, sy, h.w, h.h, 4, C.platRedSide, C.black, 3);
    roundBox(sx + 3, sy + 3, h.w - 6, h.h - 6, 3, C.neonPink, C.black, 2);
    ctx.fillStyle = C.black;
    ctx.font = "bold 16px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", sx + h.w / 2, sy + h.h / 2);
  }

  function drawSpike(h) {
    if (h.out < 0.3) return;
    const sx = h.x - camX();
    const sy = h.y - camY();
    ctx.globalAlpha = 0.35 + h.out * 0.65;
    for (let i = 0; i < h.w; i += 14) {
      ctx.fillStyle = C.spike;
      ctx.beginPath();
      ctx.moveTo(sx + i, sy + h.h);
      ctx.quadraticCurveTo(sx + i + 7, sy - 4, sx + i + 14, sy + h.h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawBomb(h) {
    const bx = h.x - camX();
    const by = h.y - camY();
    if (by < -60 || by > H + 60) return;

    drawBlob(bx, by, 14, C.bomb);
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(bx, by, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = C.black;
    ctx.beginPath();
    ctx.ellipse(bx - 4, by - 4, 5, 7, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C.fuse;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx, by - 14);
    ctx.quadraticCurveTo(bx + 6, by - 24, bx + 2, by - 30);
    ctx.stroke();
    if (Math.floor(state.anim / 5) % 2) {
      drawBlob(bx + 4, by - 32, 6, C.fuse);
      drawBlob(bx + 8, by - 28, 4, C.neonOrange);
    }
  }

  function drawEnemy(e) {
    if (e.y > H + 100) return;
    const sx = e.x - camX();
    const sy = e.y - camY();
    const bob = Math.sin(state.anim * 0.2 + e.x * 0.01) * 3;
    const cy = sy + bob;

    drawBlob(sx + e.w / 2, cy + 14, 16, C.enemyLo);
    drawBlob(sx + e.w / 2, cy + 12, 15, C.enemy);
    roundBox(sx + 5, cy + 10, e.w - 10, 8, 4, C.enemyVisor, C.black, 2);
    ctx.fillStyle = C.black;
    ctx.beginPath();
    ctx.ellipse(sx + 9, cy + 14, 3, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(sx + e.w - 9, cy + 14, 3, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx + e.w / 2, cy + 14, 16, Math.PI, 0);
    ctx.stroke();
  }

  function drawLootChest(pk) {
    const bounce = Math.sin(state.anim * 0.12) * 6;
    const sx = pk.x - camX();
    const sy = pk.y - camY() + bounce;
    const w = pk.w;
    const h = pk.h;
    const pulse = 0.5 + Math.sin(state.anim * 0.18) * 0.5;

    ctx.save();
    ctx.globalAlpha = 0.2 + pulse * 0.3;
    drawBlob(sx + w / 2, sy + h / 2, 42 + pulse * 12, C.lootGlow);
    ctx.restore();

    for (let i = 0; i < 5; i++) {
      const a = state.anim * 0.1 + (i * Math.PI * 2) / 5;
      drawBlob(
        sx + w / 2 + Math.cos(a) * 32,
        sy + h / 2 + Math.sin(a) * 24,
        5,
        i % 2 ? C.neonCyan : C.neonOrange
      );
    }

    roundBox(sx - 2, sy + 12, w + 4, h - 10, 8, C.chest, C.black, 3);
    roundBox(sx - 4, sy - 2, w + 8, 18, 10, C.chestHi, C.black, 3);
    roundBox(sx + w / 2 - 8, sy + 14, 16, 14, 6, C.gold, C.black, 2);

    ctx.font = "bold 11px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 3;
    ctx.strokeText("LOOT", sx + w / 2, sy - 8);
    ctx.fillStyle = C.gold;
    ctx.fillText("LOOT", sx + w / 2, sy - 8);

    if (state.mode === "vertical" && Math.abs(state.player.x - pk.x) < 200) {
      ctx.font = "bold 10px Arial, sans-serif";
      ctx.fillStyle = C.neonCyan;
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 2;
      ctx.strokeText("↓ GET IT!", sx + w / 2, sy - 24);
      ctx.fillText("↓ GET IT!", sx + w / 2, sy - 24);
    }
  }

  function drawAirjitzuTornado(sx, sy) {
    const cx = sx + PLAYER_W / 2;
    const cy = sy + PLAYER_H / 2;
    const spin = state.anim * 0.25;

    ctx.save();
    for (let ring = 0; ring < 4; ring++) {
      const r = 18 + ring * 12;
      ctx.globalAlpha = 0.45 - ring * 0.08;
      ctx.strokeStyle = [C.spinjitzu, C.lloydGreenHi, C.neonCyan, C.lootGlow][ring];
      ctx.lineWidth = 5 - ring;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = 0; i <= 10; i++) {
        const a = spin * (1 + ring * 0.2) + (i / 10) * Math.PI * 2;
        const wobble = Math.sin(a * 3 + state.anim * 0.1) * 6;
        const px = cx + Math.cos(a) * (r + wobble);
        const py = cy + Math.sin(a) * (r * 0.75 + wobble);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 0.2;
    drawBlob(cx, cy, 30, C.spinjitzu);
    ctx.restore();
  }

  function getLloydPose(p) {
    if (p.airjitzuActive) return "airjitzu";
    if (!p.onGround) {
      if (p.vy < -1.5) return "jump";
      if (p.vy > 2) return "fall";
      return "air";
    }
    if (Math.abs(p.vx) > 0.5) return "run";
    return "idle";
  }

  function drawLloyd(p) {
    const sx = p.x - camX();
    const sy = p.y - camY();

    if (state.invuln > 0 && Math.floor(state.invuln / 4) % 2 === 0) return;

    const pose = getLloydPose(p);
    const runFrame = Math.floor(state.anim / 6) % 4;
    const dir = p.facing;

    if (pose === "airjitzu") drawAirjitzuTornado(sx, sy);

    const bob = pose === "run" ? Math.sin(state.anim * 0.35) * 1.5 : 0;

    ctx.save();
    if (dir < 0) {
      ctx.translate(sx + PLAYER_W, sy + bob);
      ctx.scale(-1, 1);
      drawLloydBody(0, 0, pose, runFrame);
    } else {
      drawLloydBody(sx, sy + bob, pose, runFrame);
    }
    ctx.restore();
  }

  function drawLloydBody(ox, oy, pose, runFrame) {
    const cx = ox + PLAYER_W / 2;
    const isRun = pose === "run";
    const isJump = pose === "jump" || pose === "air";
    const isFall = pose === "fall";
    const isAirjitzu = pose === "airjitzu";

    const legL = { x: ox + 4, y: oy + 26, w: 7, h: 9 };
    const legR = { x: ox + 14, y: oy + 26, w: 7, h: 9 };
    const armL = { x: ox - 1, y: oy + 15, w: 5, h: 10 };
    const armR = { x: ox + 20, y: oy + 15, w: 5, h: 10 };

    if (isRun) {
      const stride = [0, 3, 0, -3][runFrame];
      legL.y += stride;
      legR.y -= stride;
      legL.h = 8 + (runFrame % 2);
      legR.h = 8 + ((runFrame + 1) % 2);
      armL.y += runFrame % 2 ? -2 : 2;
      armR.y += runFrame % 2 ? 2 : -2;
    } else if (isJump) {
      legL.y = oy + 28;
      legR.y = oy + 28;
      legL.h = 6;
      legR.h = 6;
      armL.y = oy + 8;
      armR.y = oy + 8;
      armL.h = 12;
      armR.h = 12;
    } else if (isFall || isAirjitzu) {
      legL.y = oy + 27;
      legR.y = oy + 27;
      legL.h = 7;
      legR.h = 7;
      armL.y = oy + 12;
      armR.y = oy + 12;
      armL.h = 11;
      armR.h = 11;
    }

    const bodyY = isJump ? oy + 12 : oy + 14;
    const headY = isJump ? oy + 1 : oy + 3;

    roundBox(legL.x, legL.y, legL.w, legL.h, 4, C.lloydGreenLo, C.black, 2);
    roundBox(legR.x, legR.y, legR.w, legR.h, 4, C.lloydGreenLo, C.black, 2);
    roundBox(ox + 3, oy + 30, 18, 6, 3, C.lloydGreenDark, C.black, 2);

    roundBox(ox + 3, bodyY, 18, 14, 6, C.lloydGreen, C.black, 3);
    ctx.fillStyle = C.lloydGreenHi;
    ctx.beginPath();
    ctx.ellipse(cx, bodyY + 6, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    roundBox(ox + 3, bodyY + 10, 18, 4, 2, C.lloydBelt, C.black, 2);

    ctx.fillStyle = C.lloydGreen;
    ctx.beginPath();
    ctx.ellipse(armL.x + 2, armL.y + 4, 5, armL.h * 0.55, -0.4, 0, Math.PI * 2);
    ctx.ellipse(armR.x + 2, armR.y + 4, 5, armR.h * 0.55, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 2;
    ctx.stroke();

    drawBlob(cx, headY + 7, 11, C.skin);
    roundBox(ox + 5, headY + 11, 14, 6, 3, C.lloydMask, C.black, 2);

    drawBlob(ox + 9, headY + 6, 4, C.eyeWhite);
    drawBlob(ox + 16, headY + 6, 4, C.eyeWhite);
    drawBlob(ox + 10, headY + 7, 2, C.black);
    drawBlob(ox + 17, headY + 7, 2, C.black);

    ctx.fillStyle = C.lloydHair;
    ctx.beginPath();
    ctx.moveTo(ox + 8, headY + 2);
    ctx.lineTo(ox + 11, headY - 4);
    ctx.lineTo(ox + 14, headY + 1);
    ctx.lineTo(ox + 17, headY - 3);
    ctx.lineTo(ox + 19, headY + 3);
    ctx.lineTo(ox + 8, headY + 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawHud() {
    const p = state.player;
    const hudH = p.hasAirjitzu ? 58 : 44;

    roundBox(6, 6, 228, hudH, 10, "rgba(42, 20, 88, 0.88)", C.neonCyan, 2);

    ctx.font = "bold 11px Arial, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = C.neonCyan;
    ctx.fillText(`Speed ×${state.speedMult.toFixed(1)}`, 16, 24);
    ctx.fillStyle = C.neonPink;
    ctx.fillText(`L${state.currentLevel} · ${state.mode === "vertical" ? "Maze" : "Scroll"}`, 16, 40);

    if (p.hasAirjitzu) {
      const fuelPct = Math.max(0, p.airjitzuFuel / 480);
      roundBox(14, 46, 84, 12, 6, C.lloydGreenDark, C.black, 2);
      roundBox(14, 46, 84 * fuelPct, 12, 6, p.airjitzuActive ? C.spinjitzu : C.lloydGreen, null);
      ctx.fillStyle = p.airjitzuActive ? C.spinjitzu : C.lloydGreenHi;
      ctx.font = "bold 9px Arial, sans-serif";
      ctx.fillText(p.airjitzuFuel > 0 ? "Airjitzu — hold ↑" : "Airjitzu empty", 104, 55);
    }

    if (state.messageTimer > 0) {
      ctx.textAlign = "center";
      ctx.font = "bold 12px Arial, sans-serif";
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 4;
      ctx.strokeText(state.message, W / 2, 56);
      ctx.fillStyle = C.gold;
      ctx.fillText(state.message, W / 2, 56);
    }

    const pk = state.level.pickups.find((pu) => !pu.taken);
    if (pk && state.mode === "vertical") {
      const sy = pk.y - camY();
      ctx.textAlign = "center";
      ctx.font = "bold 11px Arial, sans-serif";
      if (sy < 0) {
        ctx.fillStyle = C.neonCyan;
        ctx.fillText("▲ Loot box above!", W / 2, H - 20);
      } else if (sy > H - 60) {
        ctx.fillStyle = C.neonOrange;
        ctx.fillText("▼ Loot box below!", W / 2, H - 20);
      }
    }
  }

  function draw() {
    drawBackground();

    for (const plat of state.level.platforms) drawPlatform(plat);
    for (const h of state.level.hazards) {
      if (h.type === "mallet") drawMallet(h);
      else if (h.type === "brick") drawBrick(h);
      else if (h.type === "wall") drawWall(h);
      else if (h.type === "spike") drawSpike(h);
      else if (h.type === "bomb") drawBomb(h);
    }
    for (const e of state.level.enemies) drawEnemy(e);
    for (const pk of state.level.pickups) {
      if (!pk.taken) drawLootChest(pk);
    }

    if (state.phase === "playing") {
      drawLloyd(state.player);
      drawHud();
    }
  }

  function loop() {
    try {
      update();
      if (state.phase === "playing" && state.level) draw();
    } catch (err) {
      console.error("Game loop error:", err);
      state.phase = "menu";
      showOverlay("ERROR", "Game paused", String(err.message), "RETRY");
    }
    requestAnimationFrame(loop);
  }

  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  startBtn.addEventListener("click", () => {
    if (state.phase === "levelclear") startNextLevel();
    else if (state.phase === "menu" || state.phase === "gameover" || state.phase === "win") startGame();
  });

  showOverlay(
    "PRIME EMPIRE",
    "Stop, Drop & Side Scroll",
    "Lloyd, Jay & Nya must beat the side-scroller<br />before Unagami cubes them all.",
    "INSERT COIN"
  );
  state.phase = "menu";
  loop();
})();
