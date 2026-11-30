export function trimCanvas(source: HTMLCanvasElement): HTMLCanvasElement | null {
  const context = source.getContext('2d', { willReadFrequently: true });
  if (context === null) return null;
  const { width, height } = source;
  const pixels = context.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = pixels[(y * width + x) * 4 + 3] ?? 0;
      if (alpha < 20) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < 0) return null;
  const pad = 12;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const cutWidth = maxX - minX + 1;
  const cutHeight = maxY - minY + 1;
  const cut = document.createElement('canvas');
  cut.width = cutWidth;
  cut.height = cutHeight;
  const cutContext = cut.getContext('2d');
  if (cutContext === null) return null;
  cutContext.drawImage(source, minX, minY, cutWidth, cutHeight, 0, 0, cutWidth, cutHeight);
  return cut;
}
