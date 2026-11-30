import type { SavedFish } from './storage';

type Swimmer = SavedFish & {
  image: HTMLImageElement;
  leaving: number;
};

type Bubble = {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
};

type Splash = { x: number; y: number; age: number };

type Pose = {
  cx: number;
  cy: number;
  fit: number;
  rotation: number;
};

export type Tank = {
  add: (record: SavedFish) => void;
  remove: (id: string) => void;
  restore: (records: readonly SavedFish[]) => Promise<void>;
  snapshot: () => SavedFish[];
  destroy: () => void;
};

const kelp = [
  { x: 0.05, height: 0.4, width: 0.018, phase: 0.4, color: '#0d4634', front: false },
  { x: 0.16, height: 0.5, width: 0.02, phase: 1.3, color: '#146048', front: false },
  { x: 0.34, height: 0.33, width: 0.016, phase: 2.1, color: '#0f513c', front: false },
  { x: 0.57, height: 0.46, width: 0.02, phase: 0.8, color: '#124e3b', front: false },
  { x: 0.86, height: 0.38, width: 0.018, phase: 2.6, color: '#0d4634', front: false },
  { x: 0.12, height: 0.28, width: 0.022, phase: 1.7, color: '#1f7a49', front: true },
  { x: 0.48, height: 0.24, width: 0.02, phase: 0.2, color: '#24915a', front: true },
  { x: 0.73, height: 0.3, width: 0.024, phase: 2.4, color: '#1b6e42', front: true },
];

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pebbles = Array.from({ length: 18 }, (_, index) => {
  const random = mulberry32(index + 11);
  return {
    x: random(),
    y: random(),
    size: 3 + random() * 8,
    shade: random(),
  };
});

function loadSwimmer(record: SavedFish): Promise<Swimmer | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ ...record, image, leaving: 0 });
    image.onerror = () => resolve(null);
    image.src = record.src;
  });
}

function drawKelp(
  context: CanvasRenderingContext2D,
  x: number,
  base: number,
  height: number,
  width: number,
  time: number,
  phase: number,
  color: string,
): void {
  const left: Array<{ x: number; y: number }> = [];
  const right: Array<{ x: number; y: number }> = [];
  const segments = 10;
  for (let index = 0; index <= segments; index += 1) {
    const t = index / segments;
    const y = base - height * t;
    const sway = Math.sin(time * 1.15 + phase + t * 2.7) * (3 + t * t * 30);
    const half = (width * (1 - t * 0.75)) / 2;
    left.push({ x: x + sway - half, y });
    right.push({ x: x + sway + half, y });
  }
  const start = left[0];
  if (start === undefined) return;
  context.beginPath();
  context.moveTo(start.x, start.y);
  for (const point of left) context.lineTo(point.x, point.y);
  for (let index = right.length - 1; index >= 0; index -= 1) {
    const point = right[index];
    if (point !== undefined) context.lineTo(point.x, point.y);
  }
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function drawStar(context: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  context.beginPath();
  for (let point = 0; point < 5; point += 1) {
    const outer = -Math.PI / 2 + (point * Math.PI * 2) / 5;
    const inner = outer + Math.PI / 5;
    const command = point === 0 ? context.moveTo.bind(context) : context.lineTo.bind(context);
    command(x + Math.cos(outer) * radius, y + Math.sin(outer) * radius);
    context.lineTo(x + Math.cos(inner) * radius * 0.42, y + Math.sin(inner) * radius * 0.42);
  }
  context.closePath();
  context.fill();
}

export function createTank(canvas: HTMLCanvasElement, onChange: () => void): Tank {
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Tank canvas is unavailable');

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const abort = new AbortController();
  const bubbles: Bubble[] = Array.from({ length: 22 }, () => ({
    x: Math.random(),
    y: Math.random() * 0.85,
    r: 1.4 + Math.random() * 4.2,
    speed: 0.035 + Math.random() * 0.07,
    phase: Math.random() * Math.PI * 2,
  }));
  const splashes: Splash[] = [];
  const queued: SavedFish[] = [];
  const cancelled = new Set<string>();
  const view = { width: 1, height: 1, dpr: 1 };

  let swimmers: Swimmer[] = [];
  let ready = false;
  let destroyed = false;
  let reduced = motionQuery.matches;
  let time = 0;
  let last = performance.now();
  let raf = 0;

  const resize = (): boolean => {
    const rect = (canvas.parentElement ?? canvas).getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bufferWidth = Math.round(width * dpr);
    const bufferHeight = Math.round(height * dpr);
    if (bufferWidth === canvas.width && bufferHeight === canvas.height && width === view.width && height === view.height) {
      return false;
    }
    view.width = width;
    view.height = height;
    view.dpr = dpr;
    canvas.width = bufferWidth;
    canvas.height = bufferHeight;
    return true;
  };

  const fitOf = (fish: Swimmer): number => {
    const leaving = fish.leaving > 0 ? Math.max(0, 1 - fish.leaving / 0.65) : 1;
    const base = Math.min((view.width * 0.26) / fish.image.width, (view.height * 0.32) / fish.image.height);
    return base * fish.depth * leaving;
  };

  const poseOf = (fish: Swimmer, clock: number): Pose => {
    const sandTop = view.height * 0.8;
    const waterTop = view.height * 0.09;
    const fit = fitOf(fish);
    const halfH = (fish.image.height * fit) / 2;
    const minCy = waterTop + halfH;
    const maxCy = Math.max(minCy, sandTop - halfH - 6);
    const bob = Math.sin(clock * 1.35 + fish.phase) * fish.amplitude;
    let cy = minCy + fish.y * (maxCy - minCy) + bob;
    if (fish.leaving > 0) cy -= fish.leaving * view.height * 0.28;
    cy = Math.min(sandTop, Math.max(waterTop, cy));
    const tilt = Math.cos(clock * 1.35 + fish.phase) * 0.18;
    return {
      cx: fish.x * view.width,
      cy,
      fit,
      rotation: fish.direction === 1 ? tilt : -tilt,
    };
  };

  const snapshot = (): SavedFish[] =>
    swimmers
      .filter((fish) => fish.leaving === 0)
      .map((fish) => ({
        id: fish.id,
        src: fish.src,
        x: fish.x,
        y: fish.y,
        speed: fish.speed,
        phase: fish.phase,
        amplitude: fish.amplitude,
        depth: fish.depth,
        direction: fish.direction,
      }));

  const drawWater = (clock: number): void => {
    const { width, height } = view;
    const water = context.createLinearGradient(0, 0, 0, height);
    water.addColorStop(0, '#b7e4dc');
    water.addColorStop(0.16, '#3aa0ae');
    water.addColorStop(0.48, '#146684');
    water.addColorStop(1, '#082838');
    context.fillStyle = water;
    context.fillRect(0, 0, width, height);

    context.beginPath();
    context.moveTo(0, 0);
    const surface = height * 0.07;
    for (let x = 0; x <= width; x += 10) {
      const wave = Math.sin(x * 0.03 + clock * 1.6) * 4 + Math.sin(x * 0.011 - clock * 0.8) * 2;
      context.lineTo(x, surface + wave);
    }
    context.lineTo(width, 0);
    context.closePath();
    context.fillStyle = 'rgba(214, 246, 238, 0.55)';
    context.fill();

    context.save();
    for (let index = 0; index < 4; index += 1) {
      const drift = Math.sin(clock * 0.28 + index) * 26;
      const x = width * (0.12 + index * 0.22) + drift;
      context.globalAlpha = 0.07 + Math.sin(clock * 0.7 + index) * 0.025;
      context.fillStyle = '#f3fffb';
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x + 28, 0);
      context.lineTo(x + 80, height * 0.7);
      context.lineTo(x + 8, height * 0.7);
      context.closePath();
      context.fill();
    }
    context.restore();

    for (let index = 0; index < 5; index += 1) {
      const x = width * (0.12 + index * 0.18) + Math.sin(clock * 0.45 + index) * 22;
      context.fillStyle = `rgba(255,255,255,${0.035 + Math.sin(clock + index) * 0.015})`;
      context.beginPath();
      context.ellipse(x, height * (0.18 + index * 0.03), width * 0.06, 14, -0.5, 0, Math.PI * 2);
      context.fill();
    }
  };

  const drawSand = (): void => {
    const { width, height } = view;
    const sandTop = height * 0.8;
    context.beginPath();
    context.moveTo(0, height);
    context.lineTo(0, sandTop);
    for (let x = 0; x <= width; x += 14) {
      context.lineTo(x, sandTop + Math.sin(x * 0.02) * 5 + Math.sin(x * 0.008) * 3);
    }
    context.lineTo(width, height);
    context.closePath();
    const sand = context.createLinearGradient(0, sandTop, 0, height);
    sand.addColorStop(0, '#f0d4a4');
    sand.addColorStop(0.45, '#e2bc78');
    sand.addColorStop(1, '#c49655');
    context.fillStyle = sand;
    context.fill();

    for (const pebble of pebbles) {
      const x = pebble.x * width;
      const y = sandTop + 10 + pebble.y * (height - sandTop - 16);
      context.fillStyle = pebble.shade > 0.55 ? '#b8895c' : '#8d6a48';
      context.beginPath();
      context.ellipse(x, y, pebble.size, pebble.size * 0.72, 0, 0, Math.PI * 2);
      context.fill();
    }

    context.fillStyle = '#d8663e';
    drawStar(context, width * 0.2, sandTop + height * 0.045, Math.min(14, width * 0.018));

    context.fillStyle = '#3e6c76';
    context.beginPath();
    context.ellipse(width * 0.8, sandTop + 6, width * 0.07, height * 0.055, 0, Math.PI, 0);
    context.fill();
    context.fillStyle = '#325860';
    context.beginPath();
    context.ellipse(width * 0.9, sandTop + 8, width * 0.055, height * 0.045, 0, Math.PI, 0);
    context.fill();
    context.fillStyle = '#e7d2ad';
    context.beginPath();
    context.ellipse(width * 0.62, sandTop + height * 0.05, 11, 7, 0.4, 0, Math.PI * 2);
    context.fill();
  };

  const drawSnail = (clock: number): void => {
    const { width, height } = view;
    const cycle = 42;
    const progress = (clock % (cycle * 2)) / cycle;
    const goingRight = progress < 1;
    const ping = goingRight ? progress : 2 - progress;
    const scale = Math.min(width, height) / 640;
    context.save();
    context.translate(width * 0.08 + ping * width * 0.48, height * 0.8 - 2);
    context.scale(goingRight ? scale : -scale, scale);
    context.fillStyle = '#e0c078';
    context.beginPath();
    context.ellipse(8, 0, 20, 8, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#d07a45';
    context.beginPath();
    context.arc(-4, -7, 12, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#a85b30';
    context.beginPath();
    context.arc(-2, -8, 5.5, 0, Math.PI * 2);
    context.fill();
    const wiggle = Math.sin(clock * 3) * 2;
    context.strokeStyle = '#e0c078';
    context.lineWidth = 2;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(20, -2);
    context.lineTo(28, -12 + wiggle);
    context.moveTo(22, -1);
    context.lineTo(32, -8 - wiggle);
    context.stroke();
    context.fillStyle = '#1b1714';
    context.beginPath();
    context.arc(28, -12 + wiggle, 1.7, 0, Math.PI * 2);
    context.arc(32, -8 - wiggle, 1.7, 0, Math.PI * 2);
    context.fill();
    context.restore();
  };

  const drawFish = (fish: Swimmer, clock: number): void => {
    const pose = poseOf(fish, clock);
    if (pose.fit <= 0.001) return;
    const wobble = 1 + Math.sin(clock * 6 + fish.phase) * (reduced ? 0 : 0.03);
    context.save();
    context.globalAlpha = fish.leaving > 0 ? Math.max(0, 1 - fish.leaving / 0.65) : 1;
    context.translate(pose.cx, pose.cy + fish.image.height * pose.fit * 0.42);
    context.scale(1, 0.25);
    context.fillStyle = 'rgba(3, 20, 30, 0.16)';
    context.beginPath();
    context.ellipse(0, 0, fish.image.width * pose.fit * 0.4, fish.image.height * pose.fit * 0.4, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();

    context.save();
    context.globalAlpha = fish.leaving > 0 ? Math.max(0, 1 - fish.leaving / 0.65) : 1;
    context.translate(pose.cx, pose.cy);
    context.rotate(pose.rotation);
    context.scale(fish.direction * pose.fit * wobble, pose.fit / wobble);
    context.drawImage(fish.image, -fish.image.width / 2, -fish.image.height / 2);
    context.restore();
  };

  const drawFrame = (): void => {
    const clock = reduced ? 0 : time;
    context.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    drawWater(clock);
    const depth = context.createLinearGradient(0, view.height * 0.4, 0, view.height);
    depth.addColorStop(0, 'rgba(0, 0, 0, 0)');
    depth.addColorStop(1, 'rgba(0, 18, 28, 0.28)');
    context.fillStyle = depth;
    context.fillRect(0, view.height * 0.4, view.width, view.height * 0.6);

    const sandTop = view.height * 0.8;
    for (const blade of kelp) {
      if (blade.front) continue;
      drawKelp(
        context,
        blade.x * view.width,
        sandTop + 8,
        blade.height * view.height,
        blade.width * view.width,
        clock,
        blade.phase,
        blade.color,
      );
    }

    const ordered = [...swimmers].sort((a, b) => a.depth - b.depth);
    for (const fish of ordered) drawFish(fish, clock);

    drawSand();
    drawSnail(clock);
    for (const blade of kelp) {
      if (!blade.front) continue;
      drawKelp(
        context,
        blade.x * view.width,
        sandTop + 4,
        blade.height * view.height,
        blade.width * view.width,
        clock,
        blade.phase,
        blade.color,
      );
    }

    for (const bubble of bubbles) {
      const x = bubble.x * view.width + Math.sin(clock * 2 + bubble.phase) * 8;
      const y = bubble.y * view.height;
      context.beginPath();
      context.arc(x, y, bubble.r, 0, Math.PI * 2);
      context.strokeStyle = 'rgba(255,255,255,0.55)';
      context.lineWidth = 1;
      context.stroke();
      context.beginPath();
      context.arc(x - bubble.r * 0.3, y - bubble.r * 0.3, Math.max(0.6, bubble.r * 0.22), 0, Math.PI * 2);
      context.fillStyle = 'rgba(255,255,255,0.75)';
      context.fill();
    }

    for (const splash of splashes) {
      context.beginPath();
      context.arc(splash.x, splash.y, 8 + splash.age * 70, 0, Math.PI * 2);
      context.strokeStyle = `rgba(255,255,255,${Math.max(0, 0.6 - splash.age)})`;
      context.lineWidth = 2;
      context.stroke();
    }
  };

  const update = (dt: number): void => {
    if (!reduced) {
      for (const fish of swimmers) {
        if (fish.leaving > 0) {
          fish.leaving += dt;
          continue;
        }
        const margin = (fish.image.width * fitOf(fish)) / 2 / view.width + 0.012;
        fish.x += fish.direction * fish.speed * dt;
        if (fish.x < margin) {
          fish.x = margin;
          fish.direction = 1;
        } else if (fish.x > 1 - margin) {
          fish.x = 1 - margin;
          fish.direction = -1;
        }
      }
      for (const bubble of bubbles) {
        bubble.y -= bubble.speed * dt;
        if (bubble.y < 0.05) {
          bubble.y = 0.82 + Math.random() * 0.12;
          bubble.x = Math.random();
        }
      }
      for (const splash of splashes) splash.age += dt;
    }
    swimmers = swimmers.filter((fish) => fish.leaving <= 0.65);
    for (let index = splashes.length - 1; index >= 0; index -= 1) {
      const splash = splashes[index];
      if (splash !== undefined && splash.age > 0.8) splashes.splice(index, 1);
    }
  };

  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!reduced) time += dt;
    update(dt);
    drawFrame();
    raf = requestAnimationFrame(frame);
  };

  const start = (): void => {
    if (reduced || destroyed || raf !== 0) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const stop = (): void => {
    if (raf !== 0) cancelAnimationFrame(raf);
    raf = 0;
  };

  const paint = (): void => {
    const changed = resize();
    if (reduced || changed) drawFrame();
  };

  const spawn = async (record: SavedFish): Promise<void> => {
    const swimmer = await loadSwimmer(record);
    if (destroyed || swimmer === null || cancelled.has(swimmer.id)) return;
    if (swimmers.some((fish) => fish.id === swimmer.id)) return;
    swimmers.push(swimmer);
    splashes.push({ x: Math.min(view.width - 20, swimmer.x * view.width), y: view.height * 0.42, age: 0 });
    onChange();
    if (reduced) drawFrame();
  };

  const pointFrom = (event: MouseEvent): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * view.width,
      y: ((event.clientY - rect.top) / rect.height) * view.height,
    };
  };

  const fishAt = (x: number, y: number): Swimmer | undefined => {
    const clock = reduced ? 0 : time;
    const frontFirst = [...swimmers].sort((a, b) => b.depth - a.depth);
    return frontFirst.find((fish) => {
      if (fish.leaving > 0) return false;
      const pose = poseOf(fish, clock);
      const dx = x - pose.cx;
      const dy = y - pose.cy;
      const cos = Math.cos(-pose.rotation);
      const sin = Math.sin(-pose.rotation);
      const localX = dx * cos - dy * sin;
      const localY = dx * sin + dy * cos;
      return Math.abs(localX) <= (fish.image.width * pose.fit) / 2 && Math.abs(localY) <= (fish.image.height * pose.fit) / 2;
    });
  };

  canvas.addEventListener(
    'click',
    (event) => {
      const point = pointFrom(event);
      const fish = fishAt(point.x, point.y);
      if (fish === undefined) return;
      tank.remove(fish.id);
    },
    { signal: abort.signal },
  );

  canvas.addEventListener(
    'pointermove',
    (event) => {
      const point = pointFrom(event);
      canvas.style.cursor = fishAt(point.x, point.y) === undefined ? 'default' : 'pointer';
    },
    { signal: abort.signal },
  );

  motionQuery.addEventListener(
    'change',
    () => {
      reduced = motionQuery.matches;
      if (reduced) {
        stop();
        drawFrame();
      } else {
        start();
      }
    },
    { signal: abort.signal },
  );

  let resizeQueued = false;
  const observer = new ResizeObserver(() => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      paint();
    });
  });
  observer.observe(canvas.parentElement ?? canvas);
  paint();
  start();

  const tank: Tank = {
    add(record) {
      if (!ready) {
        queued.push(record);
        return;
      }
      void spawn(record);
    },
    remove(id) {
      const fish = swimmers.find((swimmer) => swimmer.id === id);
      if (fish === undefined) {
        cancelled.add(id);
        const nextQueue = queued.filter((record) => record.id !== id);
        queued.length = 0;
        queued.push(...nextQueue);
        return;
      }
      if (fish.leaving > 0) return;
      if (reduced) {
        swimmers = swimmers.filter((swimmer) => swimmer.id !== id);
        onChange();
        drawFrame();
        return;
      }
      fish.leaving = 0.001;
      onChange();
    },
    async restore(records) {
      const loaded = await Promise.all(records.map(loadSwimmer));
      if (destroyed) return;
      for (const swimmer of loaded) {
        if (swimmer === null || cancelled.has(swimmer.id)) continue;
        if (swimmers.some((fish) => fish.id === swimmer.id)) continue;
        swimmers.push(swimmer);
      }
      ready = true;
      const pending = queued.splice(0);
      for (const record of pending) void spawn(record);
      onChange();
      if (reduced) drawFrame();
    },
    snapshot,
    destroy() {
      destroyed = true;
      stop();
      abort.abort();
      observer.disconnect();
    },
  };

  return tank;
}
