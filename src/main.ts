import './style.css';
import { mountSketch } from './sketch';
import { loadFish, newFish, saveFish } from './storage';
import type { SavedFish } from './storage';
import { createTank } from './tank';

function required<T extends Element>(id: string, ctor: new () => T): T {
  const element = document.querySelector(`#${id}`);
  if (!(element instanceof ctor)) throw new Error(`Missing #${id}`);
  return element;
}

const empty = required('empty', HTMLParagraphElement);
const hint = required('hint', HTMLParagraphElement);
const roster = required('roster', HTMLUListElement);
const rosterTitle = required('roster-title', HTMLHeadingElement);

function describe(count: number): string {
  if (count === 0) return 'Draw on the paper, then release it into the water.';
  if (count === 1) return '1 fish is swimming. Tap it in the tank, or scoop it out below.';
  return `${count} fish are swimming. Tap one in the tank, or scoop it out below.`;
}

function show(records: readonly SavedFish[]): void {
  hint.textContent = describe(records.length);
  empty.hidden = records.length > 0;
  rosterTitle.hidden = records.length === 0;
  roster.hidden = records.length === 0;
  roster.replaceChildren();
  for (const [index, fish] of records.entries()) {
    const item = document.createElement('li');
    const image = document.createElement('img');
    image.src = fish.src;
    image.alt = '';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Scoop out';
    button.setAttribute('aria-label', `Scoop out fish ${index + 1}`);
    button.addEventListener('click', () => {
      tank.remove(fish.id);
    });
    item.append(image, button);
    roster.append(item);
  }
}

const tank = createTank(required('tank', HTMLCanvasElement), () => {
  const records = tank.snapshot();
  saveFish(records);
  show(records);
});

const stored = loadFish();
show(stored);
void tank.restore(stored);

mountSketch((png) => {
  tank.add(newFish(png));
});

const persist = (): void => {
  saveFish(tank.snapshot());
};

window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') persist();
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    tank.destroy();
  });
}
