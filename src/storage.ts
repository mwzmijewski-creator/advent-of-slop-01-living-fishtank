// Drawings live in localStorage. There is no server, and the tank is this browser's alone.

const storageKey = 'living-fishtank-fish-v1';
const maxFish = 18;

export type SavedFish = {
  id: string;
  src: string;
  x: number;
  y: number;
  speed: number;
  phase: number;
  amplitude: number;
  depth: number;
  direction: 1 | -1;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalize(value: unknown): SavedFish | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.src !== 'string' || !record.src.startsWith('data:image/')) return null;
  const direction = record.direction === 1 ? 1 : -1;
  const id = typeof record.id === 'string' && record.id.length > 0 ? record.id : crypto.randomUUID();
  return {
    id,
    src: record.src,
    x: clamp(num(record.x, 0.5), -0.2, 1.2),
    y: clamp(num(record.y, 0.5), 0, 1),
    speed: clamp(num(record.speed, 0.07), 0.02, 0.2),
    phase: num(record.phase, 0),
    amplitude: clamp(num(record.amplitude, 12), 0, 36),
    depth: clamp(num(record.depth, 0.8), 0.4, 1.2),
    direction,
  };
}

export function loadFish(): SavedFish[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalize).filter((fish): fish is SavedFish => fish !== null).slice(0, maxFish);
  } catch {
    return [];
  }
}

export function saveFish(fish: readonly SavedFish[]): void {
  const next = fish.slice(-maxFish);
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    // A full quota should not stop the fish already on screen.
  }
}

export function newFish(src: string): SavedFish {
  const depth = 0.58 + Math.random() * 0.47;
  return {
    id: crypto.randomUUID(),
    src,
    x: 1.08,
    y: 0.2 + Math.random() * 0.7,
    speed: (0.045 + Math.random() * 0.055) / depth,
    phase: Math.random() * Math.PI * 2,
    amplitude: 7 + Math.random() * 12,
    depth,
    direction: -1,
  };
}
