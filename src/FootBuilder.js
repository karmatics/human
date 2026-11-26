/**
 * FootBuilder
 * Sculpted single-surface foot from Heel-Back (s = 0) to Big/2nd-Toe Apex (s = 1):
 * - Flat ground sole with subtle medial plantar arch
 * - Ankle tarsus dome rising smoothly around the ankle pivot
 * - Asymmetric toe box where big toe & 2nd toe lead and the little toe sweeps back
 */
class FootBuilder {

  static get DEFAULT_FOOT_OPTIONS() {
              return {
                toeAsymmetry: 0.32,
                soleFlatness: 0.60,
                archHeight: 0.016,
                instepHeight: 1.0,
                toeWidth: 1.0,
                heelWidth: 0.88,
                toeSpring: 0.005,
                toeThickness: 1.08,
              };
            }
  static _domeCap(s, capLen) {
    const t = Math.max(0, Math.min(1, s / Math.max(1e-4, capLen)));
    return Math.sqrt(Math.max(0, 2 * t - t * t));
  }

  static buildFootMesh(THREE, human, xSign = 1) {
              const p = human.proportions;
              const L = Math.max(0.12, p.footLength || 0.23);
              const H = Math.max(0.05, p.footHeight || 0.074);
              const fOpts = { ...FootBuilder.DEFAULT_FOOT_OPTIONS, ...(human.footOptions || {}) };
              const ss = SquircleSurface.smoothstep;

              const soleY = -H * 0.90;
              const asym = Math.max(0, Math.min(0.6, fOpts.toeAsymmetry));
              const topSq = 0.06 + 0.18 * (human.shapeOptions.squareness || 0);

              // Nearly flat spine along the sole midline keeps the parallel-transport normal vertical (flat sole)
              const apexX = -L * (0.028 + 0.068 * asym);
              const yc = H * 0.36;
              const P0 = { x: 0,            y: soleY + yc,        z: -L * 0.25 };
              const P1 = { x: apexX * 0.16, y: soleY + yc,        z: L * 0.06 };
              const P2 = { x: apexX * 0.60, y: soleY + yc * 0.94, z: L * 0.48 };
              const P3 = { x: apexX,        y: soleY + yc * 0.82 + fOpts.toeSpring, z: L * 0.75 };

              const spineFn = (s) => ({
                x: SquircleSurface.cubicBezier(P0.x, P1.x, P2.x, P3.x, s),
                y: SquircleSurface.cubicBezier(P0.y, P1.y, P2.y, P3.y, s),
                z: SquircleSurface.cubicBezier(P0.z, P1.z, P2.z, P3.z, s),
              });

              const zHeel = P0.z;
              const zSpan = Math.max(1e-4, P3.z - P0.z);

              const hw = fOpts.heelWidth;
              const tw = fOpts.toeWidth;
              const midScale = 0.5 * (hw + tw);
              const heelHalf = L * 0.136 * hw;

              const medKeys = [
                [0.08, heelHalf * 0.96],
                [0.42, L * 0.100 * midScale],
                [0.72, L * 0.170 * tw],
                [1.00, L * 0.150 * tw],
              ];
              const latKeys = [
                [0.08, heelHalf * 1.02],
                [0.42, L * 0.148 * midScale],
                [0.70, L * 0.205 * tw],
                [1.00, L * 0.178 * tw],
              ];
              const medToeStart = 0.82 - 0.04 * asym;
              const latToeStart = Math.max(0.62, 0.78 - 0.20 * asym);

              // Sculpted dorsal height: full heel, tall ankle/instep dome, substantial midfoot and rounded toe box
              const topKeys = [
                [0.00, 0.68],
                [0.08, 1.04],
                [0.24, 1.24],
                [0.38, 1.10],
                [0.52, 0.88],
                [0.66, 0.72],
                [0.80, 0.60],
                [0.91, 0.53],
                [1.00, 0.46],
              ];

              const profileFn = (s, theta, cosT, sinT, isPole) => {
                const center = spineFn(s);
                const f = Math.max(0, Math.min(1, (center.z - zHeel) / zSpan));

                const heelCap = SquircleSurface.domeCap(f, 0.12);
                const toeVertCap = FootBuilder._capEnd(f, 0.87, 2.3);
                const vCap = Math.min(heelCap, toeVertCap);

                const toeBlend = ss(0.60, 0.92, f);
                const thick = fOpts.instepHeight * (1 + (fOpts.toeThickness - 1) * toeBlend);

                // Natural anatomical dorsal bevel: taller on the medial/big-toe ridge, sloping down toward the outer edge
                let dorsalBias = 1;
                if (!isPole && cosT > 0) {
                  const archSlopeBand = ss(0.24, 0.42, f) * (1 - ss(0.84, 0.98, f));
                  dorsalBias = 1 + 0.14 * archSlopeBand * cosT * (-sinT);
                }

                const topAbove = H * FootBuilder._spline(topKeys, f) * thick * dorsalBias;
                const spineAbove = center.y - soleY;
                const rPosN = Math.max(0.004, topAbove - spineAbove) * vCap;

                // Flat plantar sole with sculpted medial arch hollow
                let archLift = 0;
                if (!isPole && sinT < 0) {
                  const archMask = ss(0.18, 0.34, f) * (1 - ss(0.48, 0.68, f));
                  archLift = fOpts.archHeight * archMask * ss(0, 1, -sinT);
                }
                const rNegN = Math.max(0.003, spineAbove - archLift) * vCap;

                const wMed = FootBuilder._spline(medKeys, f) * heelCap * FootBuilder._capEnd(f, medToeStart, 2.1);
                const wLat = FootBuilder._spline(latKeys, f) * heelCap * FootBuilder._capEnd(f, latToeStart, 2.0);

                const soleW = ss(0.22, -0.40, cosT);
                const roundFade = 1 - ss(0.68, 0.96, f);
                const flatSq = fOpts.soleFlatness * (0.55 + 0.45 * roundFade);
                const squareness = topSq + (flatSq - topSq) * soleW;

                return {
                  rPosN,
                  rNegN,
                  rPosB: wLat,
                  rNegB: wMed,
                  squareness,
                  offsetT: 0,
                };
              };

              const geo = SquircleSurface.createCurvedTubeGeometry(THREE, {
                numRings: 96,
                radialSegments: 44,
                cosineSpacing: true,
                mirrorX: xSign < 0,
                initialNormal: new THREE.Vector3(0, 1, 0),
                spineFn,
                profileFn,
              });

              const mesh = new THREE.Mesh(geo, human.limbMaterial);
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              mesh.name = xSign < 0 ? 'rightFoot_sculpted' : 'leftFoot_sculpted';
              return mesh;
            }
  static _spline(keys, f) {
        const n = keys.length;
        if (f <= keys[0][0]) return keys[0][1];
        if (f >= keys[n - 1][0]) return keys[n - 1][1];
        let i = 0;
        while (i < n - 2 && f > keys[i + 1][0]) i++;
        const slope = (a, b) => (keys[b][1] - keys[a][1]) / (keys[b][0] - keys[a][0]);
        const x0 = keys[i][0];
        const x1 = keys[i + 1][0];
        const y0 = keys[i][1];
        const y1 = keys[i + 1][1];
        const h = x1 - x0;
        const m0 = i === 0 ? slope(0, 1) : slope(i - 1, i + 1);
        const m1 = i + 1 === n - 1 ? slope(n - 2, n - 1) : slope(i, i + 2);
        const t = (f - x0) / h;
        const t2 = t * t;
        const t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * y0
          + (t3 - 2 * t2 + t) * h * m0
          + (-2 * t3 + 3 * t2) * y1
          + (t3 - t2) * h * m1;
      }

  static _capEnd(f, f0, p) {
        if (f <= f0) return 1;
        const t = Math.min(1, (f - f0) / Math.max(1e-4, 1 - f0));
        return Math.pow(Math.max(0, 1 - Math.pow(t, p)), 1 / p);
      }
}

globalThis.FootBuilder = FootBuilder;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = FootBuilder;
}