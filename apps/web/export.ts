import type { Map } from 'maplibre-gl';
import type { Street } from './street';
import { aerialSource } from './map';
export async function exportPng(map: Map, street: Street | undefined, satellite: boolean) {
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d')!;
  const bounds = document.querySelector('main')!.getBoundingClientRect();
  const credits = [
    'Measured with ViewMeter  ·  viewmeter.org',
    'OpenFreeMap / © OpenStreetMap contributors (ODbL)' +
      (satellite
        ? aerialSource(map) === 'us'
          ? ' · USDA / USGS NAIP'
          : ' · PDOK Luchtfoto'
        : '') +
      (map.getLayoutProperty &&
      map.getLayer('mly') &&
      map.getLayoutProperty('mly', 'visibility') === 'visible'
        ? ' · Mapillary'
        : ''),
  ];
  if (street)
    credits.push(
      street.photo.credit + ' · ' + street.photo.camera.capturedAt.slice(0, 10),
      street.photo.license + ' · ' + street.photo.licenseUrl,
      street.photo.link,
    );
  const lines: string[] = [];
  ctx.font = '12px sans-serif';
  for (let text of credits) {
    while (text.length) {
      let k = text.length;
      while (k > 1 && ctx.measureText(text.slice(0, k)).width > bounds.width - 24) k--;
      lines.push(text.slice(0, k));
      text = text.slice(k);
    }
  }
  canvas.width = bounds.width * 2;
  canvas.height = (bounds.height + lines.length * 18 + 16) * 2;
  ctx.scale(2, 2);
  const draw = (c: HTMLCanvasElement) => {
    const r = c.getBoundingClientRect();
    if (r.width) ctx.drawImage(c, r.left - bounds.left, r.top - bounds.top, r.width, r.height);
  };
  draw(map.getCanvas());
  const overlay = document.querySelector<SVGSVGElement>('#overlay')!;
  const box = overlay.getBoundingClientRect();
  if (box.width) {
    const copy = overlay.cloneNode(true) as SVGSVGElement;
    copy.setAttribute('width', String(box.width));
    copy.setAttribute('height', String(box.height));
    copy.setAttribute('style', 'font: bold 12px sans-serif');
    const img = new Image();
    img.src =
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(new XMLSerializer().serializeToString(copy));
    await img.decode();
    ctx.drawImage(img, 0, 0, box.width, box.height);
  }
  if (street) {
    draw(street.canvas);
    for (const pin of document.querySelectorAll('.pin')) {
      const r = pin.getBoundingClientRect(),
        v = street.canvas.getBoundingClientRect();
      if (!r.width || r.x < v.x || r.y < v.y || r.right > v.right || r.bottom > v.bottom) continue;
      const x = r.x - bounds.x + r.width / 2,
        y = r.y - bounds.y + r.height / 2;
      ctx.fillStyle = '#006c62';
      ctx.beginPath();
      ctx.arc(x, y, 12, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = 'white';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(pin.textContent ?? '', x, y + 4);
    }
  }
  ctx.fillStyle = '#103739';
  ctx.fillRect(0, bounds.height, bounds.width, lines.length * 18 + 16);
  ctx.fillStyle = 'white';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'left';
  lines.forEach((t, i) => ctx.fillText(t, 12, bounds.height + 20 + i * 18));
  const a = document.createElement('a');
  a.href = canvas.toDataURL();
  a.download = 'ViewMeter.png';
  a.click();
}
