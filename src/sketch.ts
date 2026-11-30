import { trimCanvas } from './trim';

type Point = { x: number; y: number };

function required<T extends Element>(id: string, ctor: new () => T): T {
  const element = document.querySelector(`#${id}`);
  if (!(element instanceof ctor)) throw new Error(`Missing #${id}`);
  return element;
}

export function mountSketch(onRelease: (png: string) => void): void {
  const canvas = required('sketch', HTMLCanvasElement);
  const release = required('release', HTMLButtonElement);
  const eraser = required('eraser', HTMLButtonElement);
  const undo = required('undo', HTMLButtonElement);
  const clear = required('clear', HTMLButtonElement);
  const brush = required('brush', HTMLInputElement);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) throw new Error('Sketch canvas is unavailable');

  const swatches = [...document.querySelectorAll<HTMLButtonElement>('.swatch')];
  const history: ImageData[] = [];
  let color = '#1b1714';
  let erasing = false;
  let drawing = false;
  let pointerId = -1;
  let last: Point | null = null;

  const remember = (): void => {
    history.push(context.getImageData(0, 0, canvas.width, canvas.height));
    if (history.length > 8) history.shift();
  };

  const hasInk = (): boolean => {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let index = 3; index < pixels.length; index += 32) {
      if ((pixels[index] ?? 0) > 16) return true;
    }
    return false;
  };

  const refreshRelease = (): void => {
    release.disabled = !hasInk();
  };

  const pointerPoint = (event: PointerEvent): Point => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const strokeTo = (point: Point): void => {
    if (last === null) return;
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const bounds = canvas.getBoundingClientRect();
    const scale = bounds.width > 0 ? canvas.width / bounds.width : 1;
    context.lineWidth = Number(brush.value) * scale;
    if (erasing) {
      context.globalCompositeOperation = 'destination-out';
      context.strokeStyle = 'black';
    } else {
      context.strokeStyle = color;
    }
    context.beginPath();
    context.moveTo(last.x, last.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    context.restore();
    last = point;
  };

  const selectColor = (next: string): void => {
    color = next;
    erasing = false;
    eraser.setAttribute('aria-pressed', 'false');
    canvas.style.cursor = 'crosshair';
    for (const swatch of swatches) {
      swatch.setAttribute('aria-pressed', swatch.dataset.color === next ? 'true' : 'false');
    }
  };

  for (const swatch of swatches) {
    swatch.addEventListener('click', () => {
      const next = swatch.dataset.color;
      if (next !== undefined) selectColor(next);
    });
  }

  eraser.addEventListener('click', () => {
    if (eraser.getAttribute('aria-pressed') === 'true') {
      selectColor(color);
      return;
    }
    erasing = true;
    eraser.setAttribute('aria-pressed', 'true');
    canvas.style.cursor = 'cell';
    for (const swatch of swatches) swatch.setAttribute('aria-pressed', 'false');
  });

  undo.addEventListener('click', () => {
    drawing = false;
    last = null;
    const previous = history.pop();
    if (previous === undefined) {
      context.clearRect(0, 0, canvas.width, canvas.height);
    } else {
      context.putImageData(previous, 0, 0);
    }
    refreshRelease();
  });

  clear.addEventListener('click', () => {
    remember();
    context.clearRect(0, 0, canvas.width, canvas.height);
    refreshRelease();
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    remember();
    drawing = true;
    pointerId = event.pointerId;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Untrusted pointers still deliver the following events directly.
    }
    last = pointerPoint(event);
    strokeTo({ x: last.x + 0.01, y: last.y + 0.01 });
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!drawing || event.pointerId !== pointerId) return;
    strokeTo(pointerPoint(event));
  });

  const finishStroke = (event: PointerEvent): void => {
    if (!drawing || event.pointerId !== pointerId) return;
    strokeTo(pointerPoint(event));
    drawing = false;
    last = null;
    refreshRelease();
  };

  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);

  release.addEventListener('click', () => {
    const trimmed = trimCanvas(canvas);
    if (trimmed === null) {
      refreshRelease();
      return;
    }
    const png = trimmed.toDataURL('image/png');
    history.length = 0;
    context.clearRect(0, 0, canvas.width, canvas.height);
    release.disabled = true;
    onRelease(png);
  });
}
