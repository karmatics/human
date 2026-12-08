/**
 * HeadBuilder
 * Builds an anatomically sculpted human head whose degenerate-pole axis runs
 * diagonally from the upper-back crown (v = 1) down to the tip of the chin (v = 0).
 */
class HeadBuilder {

  static get DEFAULT_HEAD_OPTIONS() {
            return {
              axisTiltDeg: 22,
              chinProjection: 0.008,
              chinDrop: 0.000,
              jawTaper: 0.26,
              underChinTuck: 0.30,
              noseProjection: 0.009,
              browProjection: 0.003,
              foreheadRound: 0.008,
              craniumBulge: 0.14,
              neckAnchorY: 0.44,
              neckAnchorZ: 0.04,
            };
          }

  static buildHeadMesh(THREE, human) {
              if (human?.bezierHeadSurface && !human._bypassBezierHead) {
                return human.bezierHeadSurface.buildMesh(THREE, human, { part: 'head' });
              }

              const p = human.proportions;
              const hOpts = { ...HeadBuilder.DEFAULT_HEAD_OPTIONS, ...(human.headOptions || {}) };
              const sec = human.sectionProfiles.head;
              const d = sec.directions;
              const ss = SquircleSurface.smoothstep;
              const bump = (x, c, w) => Math.exp(-Math.pow((x - c) / w, 2));

              const halfH = p.headHeight * 0.54;
              const baseW = 0.5 * (d.outer.rUpper + d.inner.rUpper);
              const baseFront = d.front.rUpper;
              const baseBack = d.back.rUpper;

              const chinEnv = (s) => Math.pow(Math.max(0, 1 - s), 2.2);
              const spineFn = (s) => {
                const ce = chinEnv(s);
                return {
                  x: 0,
                  y: -halfH + 2 * halfH * s - (hOpts.chinDrop || 0) * ce,
                  z: (hOpts.chinProjection || 0) * ce,
                };
              };

              const silhouette = (s) => {
                const x = Math.abs(2 * s - 1);
                const n = 2.0 + 0.18 * ss(0.25, 0.80, s);
                return Math.pow(Math.max(0, 1 - Math.pow(x, n)), 1 / n);
              };

              const profileFn = (s, theta, cosT, sinT, isPole) => {
                const ellip = silhouette(s);
                const upperBlend = ss(0.12, 0.78, s);

                const jawFactor = Math.max(0.28, 1 - hOpts.jawTaper * 1.10 * (1 - ss(0.0, 0.72, s)));
                const rLat = baseW * (0.88 + 0.13 * upperBlend) * jawFactor * ellip;

                const frontCranium = baseFront * (0.91 + 0.09 * upperBlend + (hOpts.foreheadRound || 0.008) * 0.65 * upperBlend);
                const backCranium = baseBack * (0.83 + (0.17 + hOpts.craniumBulge * 0.50) * upperBlend);

                const underChin = 1 - hOpts.underChinTuck * 0.28 * (1 - ss(0.08, 0.55, s));
                let rFront = frontCranium * ellip;
                const rBack = backCranium * underChin * ellip;

                if (!isPole && sinT > 0) {
                  const poleFade = ss(0.12, 0.28, s) * (1 - ss(0.72, 0.92, s));
                  const noseBridgeMask = Math.exp(-Math.pow(cosT / 0.22, 2)) * ss(0.20, 0.80, sinT);
                  const noseVert = ss(0.24, 0.35, s) * (1 - ss(0.46, 0.60, s));
                  const browVert = bump(s, 0.57, 0.105);
                  const browHoriz = Math.exp(-Math.pow(cosT / 0.66, 2)) * Math.pow(sinT, 1.4);

                  rFront += poleFade * (
                    hOpts.noseProjection * noseVert * noseBridgeMask +
                    hOpts.browProjection * browVert * browHoriz
                  );
                }

                return {
                  rPosN: rLat,
                  rNegN: rLat,
                  rPosB: Math.max(0, rFront),
                  rNegB: Math.max(0, rBack),
                  squareness: 0.0,
                  offsetB: 0,
                  offsetT: 0,
                };
              };

              const geo = SquircleSurface.createCurvedTubeGeometry(THREE, {
                numRings: 96,
                radialSegments: 72,
                cosineSpacing: true,
                initialNormal: new THREE.Vector3(1, 0, 0),
                spineFn,
                profileFn,
              });

              const mesh = new THREE.Mesh(geo, human.limbMaterial);
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              mesh.name = 'head_sculpted';

              const tiltRad = (hOpts.axisTiltDeg * Math.PI) / 180;
              mesh.rotation.x = -tiltRad;

              mesh.position.set(
                0,
                halfH * Math.cos(tiltRad) + p.headHeight * (hOpts.neckAnchorY - 0.5) * 0.45,
                -halfH * Math.sin(tiltRad) * 0.10 + p.headDepth * (hOpts.neckAnchorZ - 0.12) + 0.012
              );

              return mesh;
            }
}

globalThis.HeadBuilder = HeadBuilder;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = HeadBuilder;
}