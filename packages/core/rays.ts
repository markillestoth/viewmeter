import type { EnuPoint, Observation } from './types';
export interface RayObservation {
  imageId: string;
  bearingDeg: number;
  elevationDeg: number;
  sigmaDeg: number;
  sphere?: { yaw: number; pitch: number };
}
export type Quat = [number, number, number, number];
export interface CameraPose {
  enu: EnuPoint;
  rotation: Quat;
  poseSource: 'sfm' | 'gps-track' | 'exif' | 'user-registered';
  headingSigmaDeg: number;
  tiltSigmaDeg: number;
  positionSigmaM: number;
  sequenceId: string;
  capturedAt: string;
  cameraHeightM?: number;
  cluster?: string;
}
export function toRay(o: Observation): RayObservation {
  return { imageId: o.panoId, bearingDeg: o.heading, elevationDeg: o.pitch, sigmaDeg: o.sigmaDeg };
}
export function fromRay(r: RayObservation): Observation {
  return {
    panoId: r.imageId,
    heading: r.bearingDeg,
    pitch: r.elevationDeg,
    sigmaDeg: r.sigmaDeg,
    createdAt: 0,
  };
}
