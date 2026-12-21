// How big a picture gets before upload. Pure arithmetic, so it is unit-tested.

/** Photos are scaled so the shorter side is at most this... */
const MAX_SHORT_SIDE = 1280;
/** ...and the whole picture at most this many pixels (a long screenshot stays readable). */
const MAX_PIXELS = 6_000_000;
/** Phones can't draw a taller canvas reliably. */
const MAX_SIDE = 8192;

/** The size a picture of width x height is shrunk to (never enlarged). */
export function targetSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_SHORT_SIDE / Math.min(width, height), Math.sqrt(MAX_PIXELS / (width * height)), MAX_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}
