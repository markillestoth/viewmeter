import { Cache, Viewer, EquirectangularAdapter, type Position } from '@photo-sphere-viewer/core';
import { MarkersPlugin, type MarkerConfig } from '@photo-sphere-viewer/markers-plugin';
import { GyroscopePlugin } from '@photo-sphere-viewer/gyroscope-plugin';
import { EquirectangularTilesAdapter } from '@photo-sphere-viewer/equirectangular-tiles-adapter';
import '@photo-sphere-viewer/core/index.css';
import '@photo-sphere-viewer/markers-plugin/index.css';
import {
  bearing,
  corrected,
  poseToSphereCorrection,
  type Camera,
  type Survey,
  type solve,
} from '@viewmeter/core/survey';
import { distance2D, DEG_TO_RAD as rad } from '@viewmeter/core/geo';
import type { Photo } from '@viewmeter/providers/imagery';
import type { EnuPoint } from '@viewmeter/core/types';
import type { RayObservation } from '@viewmeter/core/rays';
import { GUIDE_DEPTHS } from '@viewmeter/core/epipolar';

Cache.enabled = false;
export const touch = matchMedia('(pointer: coarse)').matches;
export class Street {
  viewer: Viewer;
  ready = false;
  closed = false;
  constructor(
    public photo: Photo,
    public camera: Camera,
    onClick: (p: Position) => void,
    onMove: () => void,
  ) {
    const tiles = photo.tiles;
    this.viewer = new Viewer({
      container: 'viewer',
      navbar: false,
      adapter: tiles
        ? EquirectangularTilesAdapter
        : [EquirectangularAdapter, { useXmpData: false }],
      plugins: [MarkersPlugin, GyroscopePlugin],
      rendererParameters: { preserveDrawingBuffer: true },
      sphereCorrection: poseToSphereCorrection(camera.rotation),
      defaultYaw: camera.heading * rad,
      minFov: 12,
      maxFov: 100,
      defaultZoomLvl: 30,
    });
    this.viewer.addEventListener('click', (e) => {
      if (!touch && this.ready) onClick(e.data);
    });
    this.viewer.addEventListener('position-updated', () => {
      if (this.ready) onMove();
    });
    this.viewer.addEventListener('zoom-updated', () => {
      if (this.ready) onMove();
    });
    this.viewer.addEventListener('render', () => {
      if (touch && this.ready) this.loupe();
    });
  }
  async start(preloaded?: string) {
    const { tiles, preview, full } = this.photo;
    await this.viewer.setPanorama(
      tiles ? { ...tiles, baseUrl: preloaded ?? preview } : (preloaded ?? preview),
      {
        transition: false,
      },
    );
    if (this.closed) return;
    this.ready = true;
    if (
      !tiles &&
      full !== preview &&
      !touch &&
      ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) >= 4
    )
      void this.viewer.setPanorama(full, { transition: false, showLoader: false }).catch(() => {});
  }
  close() {
    this.closed = true;
    this.ready = false;
    this.viewer.destroy();
  }
  correct(c: Camera) {
    this.camera = c;
    this.viewer.setOption('sphereCorrection', poseToSphereCorrection(c.rotation));
  }
  get canvas() {
    return document.querySelector<HTMLCanvasElement>('#viewer canvas')!;
  }
  loupe() {
    const out = document.querySelector<HTMLCanvasElement>('#loupe'),
      src = this.canvas;
    if (!out || !src) return;
    const side = (out.clientWidth * src.width) / src.clientWidth / 3;
    out
      .getContext('2d')!
      .drawImage(
        src,
        (src.width - side) / 2,
        (src.height - side) / 2,
        side,
        side,
        0,
        0,
        out.width,
        out.height,
      );
  }
  ray(p: Position): RayObservation {
    return {
      imageId: this.photo.id,
      bearingDeg: p.yaw / rad,
      elevationDeg: p.pitch / rad,
      sigmaDeg: Math.max(
        0.025,
        (this.viewer.state.vFov / this.viewer.getSize().height) * (touch ? 1.5 : 1),
      ),
      sphere: { yaw: p.yaw - this.camera.heading * rad, pitch: p.pitch },
    };
  }
  markers(s: Survey, solved: ReturnType<typeof solve>, focus?: number, base?: number) {
    if (!this.ready) return;
    const at = this.camera.enu;
    const project = (b: EnuPoint) => ({
      yaw: bearing(at, b) * rad,
      pitch: Math.atan2(b.z - at.z, distance2D(at, b)),
    });
    const list: MarkerConfig[] = [];
    s.points.forEach((p, i) => {
      const seen = p.rays.find((r) => r.imageId === this.photo.id);
      const ray = seen && corrected(seen, this.camera);
      const world = solved.points[i].enu;
      const pos = ray
        ? { yaw: ray.bearingDeg * rad, pitch: ray.elevationDeg * rad }
        : world
          ? project(world)
          : null;
      if (pos)
        list.push({
          id: String(i),
          position: pos,
          html: '<span class="pin ' + (seen ? '' : 'ghost') + '">' + (i + 1) + '</span>',
          anchor: 'center center',
        });
      if (i === base && ray)
        list.push({
          id: 'vertical',
          polyline: [
            { yaw: ray.bearingDeg * rad, pitch: ray.elevationDeg * rad },
            { yaw: ray.bearingDeg * rad, pitch: 89 * rad },
          ],
          svgStyle: { stroke: '#bbff80', strokeWidth: '2px', strokeDasharray: '5 4' },
        });
      if (i === focus && !seen) {
        const c = s.cameras[p.rays[0].imageId],
          r = corrected(p.rays[0], c);
        const h = r.bearingDeg * rad,
          v = r.elevationDeg * rad;
        list.push({
          id: 'guide',
          polyline: GUIDE_DEPTHS.map((d) =>
            project({
              e: c.enu.e + d * Math.cos(v) * Math.sin(h),
              n: c.enu.n + d * Math.cos(v) * Math.cos(h),
              z: c.enu.z + d * Math.sin(v),
            }),
          ),
          svgStyle: { stroke: '#bbff80', strokeWidth: '3px' },
        });
      }
    });
    this.viewer.getPlugin<MarkersPlugin>(MarkersPlugin).setMarkers(list);
  }
  async gyro() {
    await this.viewer.getPlugin<GyroscopePlugin>(GyroscopePlugin).toggle();
  }
}
