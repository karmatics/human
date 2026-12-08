/**
 * TorsoBuilder
 * Sculpted pelvis (with bilateral glutes & cleft), smooth lumbar waist,
 * and anatomical thorax/ribcage so the torso reads as a cohesive body.
 */
class TorsoBuilder {

  static get DEFAULT_TORSO_OPTIONS() {
            return {
              gluteFullness: 0.022,
              gluteCleft: 0.26,
              gluteHeight: 0.48,
              crotchForward: 0.006,
              crotchVLift: 0.048,
              hipFlare: 0.010,
              pelvisDrop: 0.032,
              waistPinch: 0.10,
              lumbarCurve: 0.010,
              chestFullness: 0.024,
              chestSpread: 0.64,
              shoulderRise: 0.022,
              latTaper: 0.10,
            };
          }
  static buildPelvisMesh(THREE, human) {
      const p = human.proportions;
      const tOpts = { ...TorsoBuilder.DEFAULT_TORSO_OPTIONS, ...(human.torsoOptions || {}) };
      const sec = human.sectionProfiles.pelvis;
      const d = sec.directions;

      const dirs = {
        posX: d.outer,
        negX: d.inner,
        posZ: d.front,
        negZ: d.back,
      };

      const effectiveSq = Math.max(
        0,
        Math.min(0.45, human.shapeOptions.squareness * 0.55 + (sec.squarenessOffset || 0) * 0.18)
      );

      const geo = SquircleSurface.createSculptedSquircleGeometry(THREE, {
        yJointTop: p.pelvisHeight * 0.62,
        yJointBot: -(p.pelvisHeight * 0.30 + tOpts.pelvisDrop),
        sectionCfg: sec,
        directions: dirs,
        squareness: effectiveSq,
        radialSegments: 40,
        capSamples: 10,
        shaftSamples: 16,
        sculptFn: ({ v, cosT, sinT, rx, rz, sqRing, isPole }) => {
          if (isPole) return null;

          const poleFade =
            SquircleSurface.smoothstep(0.0, 0.12, v) *
            (1 - SquircleSurface.smoothstep(0.88, 1.0, v));

          const hipBand =
            SquircleSurface.smoothstep(0.16, 0.42, v) *
            (1 - SquircleSurface.smoothstep(0.68, 0.94, v));
          const groinTaper = 1 - SquircleSurface.smoothstep(0.0, 0.34, v);
          let modRx = (rx + (tOpts.hipFlare || 0.016) * hipBand * poleFade) * (1 - 0.12 * groinTaper);
          let modRz = rz;
          let offsetY = 0;
          let offsetZ = 0;
          let modSq = sqRing;

          if (sinT < 0) {
            const backW = -sinT;
            const gluteCenter = tOpts.gluteHeight;
            const gluteVert =
              SquircleSurface.smoothstep(0.08, gluteCenter, v) *
              (1 - SquircleSurface.smoothstep(gluteCenter + 0.16, 0.96, v));

            const lobePeak = Math.exp(-Math.pow((Math.abs(cosT) - 0.50) / 0.36, 2));
            const cleftDip = Math.exp(-Math.pow(cosT / 0.20, 2));

            modRz += tOpts.gluteFullness * gluteVert * backW * lobePeak * poleFade;
            modRz = Math.max(0.025, modRz - tOpts.gluteCleft * 0.020 * cleftDip * gluteVert * backW * poleFade);

            modSq *= 1 - 0.55 * gluteVert * backW;
            offsetY -= 0.008 * gluteVert * backW * lobePeak * poleFade;
          } else {
            const frontW = sinT;
            const pubisBand =
              SquircleSurface.smoothstep(0.08, 0.26, v) *
              (1 - SquircleSurface.smoothstep(0.36, 0.62, v));
            const centerPeak = Math.exp(-Math.pow(cosT / 0.42, 2));

            modRz += (tOpts.crotchForward || 0.015) * pubisBand * frontW * centerPeak * poleFade;
            offsetY -= 0.006 * pubisBand * frontW * centerPeak * poleFade;
            offsetZ += 0.004 * SquircleSurface.smoothstep(0.45, 0.85, v) * frontW * poleFade;
          }

          return {
            rx: modRx,
            rz: modRz,
            offsetY,
            offsetZ,
            sqRing: modSq,
          };
        },
      });

      const mesh = new THREE.Mesh(geo, human.limbMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = 'pelvis_sculpted';
      return mesh;
    }
  static buildLumbarMesh(THREE, human) {
    const p = human.proportions;
    const tOpts = { ...TorsoBuilder.DEFAULT_TORSO_OPTIONS, ...(human.torsoOptions || {}) };
    const sec = human.sectionProfiles.lumbar;
    const d = sec.directions;

    const dirs = {
      posX: d.outer,
      negX: d.inner,
      posZ: d.front,
      negZ: d.back,
    };

    const effectiveSq = Math.max(
      0,
      Math.min(0.45, human.shapeOptions.squareness * 0.55 + (sec.squarenessOffset || 0) * 0.2)
    );

    const geo = SquircleSurface.createSculptedSquircleGeometry(THREE, {
      yJointTop: p.lumbarLength,
      yJointBot: 0,
      sectionCfg: sec,
      directions: dirs,
      squareness: effectiveSq,
      radialSegments: 36,
      capSamples: 8,
      shaftSamples: 16,
      sculptFn: ({ v, cosT, sinT, rx, rz, sqRing, isPole }) => {
        if (isPole) return null;

        // Smooth organic waist curve (no blocky shelf)
        const midBelt = Math.sin(v * Math.PI);
        const modRx = rx * (1 - tOpts.waistPinch * 0.65 * midBelt);
        let modRz = rz * (1 - tOpts.waistPinch * 0.35 * midBelt);

        // Subtle lumbar lordosis curve (+Z forward arch at mid-waist) & slight spine groove in back
        const offsetZ = tOpts.lumbarCurve * midBelt;
        if (sinT < 0) {
          const spineGroove = Math.exp(-Math.pow(cosT / 0.22, 2)) * (-sinT) * midBelt;
          modRz = Math.max(0.025, modRz - 0.007 * spineGroove);
        }

        return {
          rx: modRx,
          rz: modRz,
          offsetZ,
          sqRing: sqRing * 0.75,
        };
      },
    });

    const mesh = new THREE.Mesh(geo, human.limbMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'lumbar_sculpted';
    return mesh;
  }

  static buildThoraxMesh(THREE, human) {
      const p = human.proportions;
      const tOpts = { ...TorsoBuilder.DEFAULT_TORSO_OPTIONS, ...(human.torsoOptions || {}) };
      const sec = human.sectionProfiles.thorax;
      const d = sec.directions;

      const dirs = {
        posX: d.outer,
        negX: d.inner,
        posZ: d.front,
        negZ: d.back,
      };

      const effectiveSq = Math.max(
        0,
        Math.min(0.45, human.shapeOptions.squareness * 0.52 + (sec.squarenessOffset || 0) * 0.20)
      );

      const geo = SquircleSurface.createSculptedSquircleGeometry(THREE, {
        yJointTop: p.thoraxLength,
        yJointBot: 0,
        sectionCfg: sec,
        directions: dirs,
        squareness: effectiveSq,
        radialSegments: 40,
        capSamples: 10,
        shaftSamples: 20,
        sculptFn: ({ v, cosT, sinT, rx, rz, sqRing, isPole }) => {
          if (isPole) return null;

          const poleFade =
            SquircleSurface.smoothstep(0.0, 0.10, v) *
            (1 - SquircleSurface.smoothstep(0.88, 1.0, v));

          const upperBias = SquircleSurface.smoothstep(0.22, 0.78, v) * (1 - SquircleSurface.smoothstep(0.88, 1.0, v));
          const shoulderShelf = SquircleSurface.smoothstep(0.62, 0.88, v) * (1 - SquircleSurface.smoothstep(0.92, 1.0, v));
          const lateralMask = Math.pow(Math.abs(cosT), 1.4);

          const modRx = rx * (1 + tOpts.latTaper * upperBias + 0.08 * shoulderShelf);
          const offsetY = (tOpts.shoulderRise || 0.024) * shoulderShelf * lateralMask * poleFade;

          // Round out upper shoulder corners front/back so thorax wraps cleanly into the arm joints
          const cornerRoundMask = SquircleSurface.smoothstep(0.56, 0.86, v);
          let modRz = rz * (1 - 0.26 * cornerRoundMask * Math.pow(Math.abs(cosT), 1.6));
          const modSq = Math.max(0.04, sqRing * (1 - 0.82 * cornerRoundMask));

          if (sinT > 0) {
            const pecBand =
              SquircleSurface.smoothstep(0.42, 0.52, v) *
              (1 - SquircleSurface.smoothstep(0.76, 0.94, v));
            const spread = tOpts.chestSpread || 0.66;
            const pecLobe = Math.exp(-Math.pow((Math.abs(cosT) - spread * 0.62) / 0.52, 2));
            modRz += tOpts.chestFullness * pecBand * sinT * pecLobe * poleFade;
          } else {
            const backW = -sinT;
            const groove = Math.exp(-Math.pow(cosT / 0.20, 2)) * backW * Math.sin(v * Math.PI);
            modRz = Math.max(0.03, modRz - 0.008 * groove * poleFade);
          }

          return {
            rx: modRx,
            rz: modRz,
            offsetY,
            sqRing: modSq,
          };
        },
      });

      const mesh = new THREE.Mesh(geo, human.limbMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = 'thorax_sculpted';
      return mesh;
    }

  static buildUnifiedTorso(THREE, human) {
              if (human?.bezierTorsoSurface && !human._bypassBezierTorso) {
                return human.bezierTorsoSurface.buildMesh(THREE, human);
              }

              const p = human.proportions;
              const tw = { ...TorsoBuilder.DEFAULT_TORSO_OPTIONS, ...(human.torsoOptions || {}), ...(human.torsoTweaks || {}) };
              const ss = SquircleSurface.smoothstep;
              const secPel = human.sectionProfiles.pelvis.directions;
              const secLum = human.sectionProfiles.lumbar.directions;
              const secThx = human.sectionProfiles.thorax.directions;

              const pelvisDrop = tw.pelvisDrop ?? 0.032;
              const yBot = -(p.pelvisHeight * 0.24 + pelvisDrop);
              const yLumbar = p.pelvisHeight * 0.55;
              const yThorax = yLumbar + p.lumbarLength;
              const yTop = yThorax + p.thoraxLength + (tw.shoulderExtendY ?? 0.054);
              const totalH = Math.max(0.1, yTop - yBot);

              const hipW = 0.5 * (secPel.outer.rLower + secPel.inner.rLower) + (tw.hipFlare || 0.006);
              const waistW = 0.5 * (secLum.outer.rUpper + secLum.inner.rUpper);
              const chestW = 0.5 * (secThx.outer.rUpper + secThx.inner.rUpper);

              const pelRange = Math.max(1e-4, yLumbar - yBot);
              const thxRange = Math.max(1e-4, yTop - yThorax);
              const capLenBot = 0.034;

              const saddleW = tw.crotchSaddleWidth ?? 0.018;
              const collarF = tw.collarFrontDepth ?? 0.56;
              const shWTop = tw.shoulderWidthTop ?? 0.93;

              const stations = [
                { y: yBot,                                    rx: saddleW,        rzF: 0.030,                      rzB: 0.034 },
                { y: yBot + pelRange * 0.24,                  rx: hipW * 0.62,    rzF: 0.062,                      rzB: 0.068 },
                { y: yBot + pelRange * 0.56,                  rx: hipW * 0.96,    rzF: secPel.front.rLower * 0.98, rzB: secPel.back.rLower * 0.98 },
                { y: yLumbar + (yThorax - yLumbar) * 0.16,    rx: hipW * 0.89,    rzF: 0.082,                      rzB: 0.080 },
                { y: yLumbar + (yThorax - yLumbar) * 0.56,    rx: waistW * 1.05,  rzF: secLum.front.rUpper,        rzB: secLum.back.rUpper },
                { y: yThorax + thxRange * 0.20,               rx: chestW * 0.88,  rzF: secThx.front.rLower,        rzB: secThx.back.rLower },
                { y: yThorax + thxRange * 0.54,               rx: chestW,         rzF: secThx.front.rUpper,        rzB: secThx.back.rUpper },
                { y: yThorax + thxRange * 0.86,               rx: chestW * shWTop, rzF: secThx.front.rTop * collarF, rzB: secThx.back.rTop * 0.86 },
                { y: yTop,                                    rx: 0.034,          rzF: 0.020,                      rzB: 0.026 },
              ];

              const numRings = 72;
              const radialSegments = 40;
              const ringStride = radialSegments + 1;

              const positions = [];
              const uvs = [];
              const indices = [];
              const skinWeights = [];

              const baseSq = Math.max(0, Math.min(1, human.shapeOptions.squareness));
              const blendH = 0.075;

              const vLift = tw.inguinalVLift ?? tw.crotchVLift ?? 0.048;
              const vSoft = tw.inguinalVSharpness ?? 0.15;
              const vNorm = Math.sqrt(1 + vSoft * vSoft) - vSoft;
              const backFold = tw.backFoldLift ?? 0.62;
              const lobeSep = 0.42 + 0.30 * Math.max(0, Math.min(1, tw.gluteCleft));

              const glutePeakY = tw.glutePeakY ?? 0.012;
              const gluteSpan = Math.max(0.02, tw.gluteSpan ?? 0.085);
              const gluteBotR = tw.gluteBottomRound ?? 0.018;
              const gluteShift = tw.gluteBackShift ?? -0.012;
              const sacrumFill = tw.sacrumBlend ?? 0.012;
              const pecPeakY = tw.pecPeakY ?? 0.50;
              const upperRecess = tw.upperChestRecess ?? 0.018;
              const collarShift = tw.collarBackShift ?? -0.010;

              for (let i = 0; i < numRings; i++) {
                const uRing = i / (numRings - 1);
                const v = 0.5 * (1 - Math.cos(Math.PI * uRing));
                const y = yBot + v * totalH;
                const isPole = i === 0 || i === numRings - 1;

                const capStart = TorsoBuilder._bluntCap((y - yBot) / capLenBot, 2.0);
                const capEnd = SquircleSurface.domeCap(1 - v, 0.042);
                const poleCap = Math.min(capStart, capEnd);
                const poleFade = ss(0.0, 0.10, v) * (1 - ss(0.90, 1.0, v));

                const tL = ss(yLumbar - blendH, yLumbar + blendH, y);
                const tT = ss(yThorax - blendH, yThorax + blendH, y);
                const wPelvis = 1 - tL;
                const wThorax = tT;
                const wLumbar = Math.max(0, 1 - wPelvis - wThorax);

                const st = TorsoBuilder._evalStations(stations, y);

                const vPel = Math.max(0, Math.min(1, (y - yBot) / pelRange));
                const vThx = Math.max(0, Math.min(1, (y - yThorax) / thxRange));

                const waistBell =
                  y > yLumbar - 0.005 && y < yThorax + 0.04
                    ? Math.sin(Math.max(0, Math.min(1, (y - (yLumbar - 0.005)) / Math.max(1e-4, (yThorax - yLumbar) + 0.045))) * Math.PI)
                    : 0;
                const upperChest = ss(0.18, 0.72, vThx) * (1 - ss(0.86, 1.0, vThx));
                const shoulderShelf = ss(0.56, 0.86, vThx) * (1 - ss(0.96, 1.0, vThx));

                const lowLift = ss(0.0, 0.042, y - yBot) * (1 - ss(0.28, 0.96, vPel));

                const dyGlute = y - glutePeakY;
                let gluteMain = 0;
                let gluteLowFill = 0;
                if (dyGlute >= 0) {
                  gluteMain = Math.exp(-Math.pow(dyGlute / gluteSpan, 2));
                } else {
                  const uLow = Math.max(0, Math.min(1, (y - yBot) / Math.max(1e-4, glutePeakY - yBot)));
                  gluteMain = Math.sin(uLow * Math.PI * 0.5);
                  gluteLowFill = Math.sin(uLow * Math.PI);
                }
                const sacrumEnv = Math.exp(-Math.pow((y - (glutePeakY + 0.045)) / (gluteSpan * 0.85), 2));
                const pelBackOffset = gluteShift * (1 - ss(yBot, glutePeakY + 0.030, y));

                for (let j = 0; j <= radialSegments; j++) {
                  const u = j / radialSegments;
                  const theta = u * Math.PI * 2;
                  const cosT = Math.cos(theta);
                  const sinT = Math.sin(theta);

                  let rx = 0;
                  let rz = 0;
                  let offsetY = 0;
                  let offsetZ = pelBackOffset;

                  if (!isPole) {
                    rx = st.rx;
                    rx *= 1 - tw.waistPinch * 0.40 * waistBell;
                    rx *= 1 + tw.latTaper * upperChest;

                    rz = 0.5 * (st.rzF + st.rzB) + 0.5 * (st.rzF - st.rzB) * sinT;
                    rz *= 1 - tw.waistPinch * 0.18 * waistBell;

                    const cornerRound = ss(0.54, 0.88, vThx);
                    rz *= 1 - 0.22 * cornerRound * Math.pow(Math.abs(cosT), 1.5);

                    const archSideBias = backFold + (1 - backFold) * ss(-0.45, 0.55, sinT);
                    const vShape = (Math.sqrt(cosT * cosT + vSoft * vSoft) - vSoft) / vNorm;
                    offsetY += vLift * vShape * archSideBias * lowLift * poleFade;

                    const trapShoulderMask = 0.45 + 0.55 * Math.pow(Math.abs(cosT), 0.9);
                    offsetY += (tw.shoulderRise || 0.022) * shoulderShelf * trapShoulderMask * poleFade;

                    const upperChestTuck = ss(0.58, 0.88, vThx) * Math.max(0, sinT);
                    rz = Math.max(0.016, rz - upperRecess * upperChestTuck * poleFade);
                    offsetZ += tw.lumbarCurve * waistBell + collarShift * ss(0.62, 0.96, vThx) * poleFade;

                    const phi = Math.atan2(cosT, -sinT);
                    const lobe =
                      Math.exp(-Math.pow((phi - lobeSep) / 0.56, 2)) +
                      Math.exp(-Math.pow((phi + lobeSep) / 0.56, 2));
                    const cleftDip = Math.exp(-Math.pow(phi / 0.24, 2));
                    const backBlend = ss(-0.05, 0.72, -sinT);
                    const gluteAmp = tw.gluteFullness * gluteMain + gluteBotR * gluteLowFill + sacrumFill * sacrumEnv;
                    rz += gluteAmp * lobe * backBlend;
                    rz = Math.max(0.020, rz - tw.gluteCleft * 0.012 * cleftDip * gluteMain * backBlend);

                    const backW = Math.max(0, -sinT);
                    const dorsalGroove = Math.exp(-Math.pow(cosT / 0.22, 2)) * backW * (waistBell + Math.sin(vThx * Math.PI) * 0.5);
                    rz = Math.max(0.016, rz - 0.005 * dorsalGroove * poleFade);

                    const frontW = Math.max(0, sinT);
                    const pubisBand = ss(0.08, 0.30, vPel) * (1 - ss(0.45, 0.75, vPel));
                    const broadMound = Math.exp(-Math.pow(cosT / 0.64, 2));
                    rz += (tw.pubisForward ?? tw.crotchForward ?? 0.006) * pubisBand * frontW * broadMound * poleFade;

                    const pecBand = Math.exp(-Math.pow((vThx - pecPeakY) / 0.16, 2)) * ss(0.18, 0.34, vThx) * (1 - ss(0.68, 0.86, vThx));
                    const spread = tw.chestSpread || 0.64;
                    const pecLobe = Math.exp(-Math.pow((Math.abs(cosT) - spread * 0.58) / 0.54, 2));
                    rz += tw.chestFullness * pecBand * frontW * pecLobe * poleFade;

                    rx *= poleCap;
                    rz *= poleCap;
                  }

                  const capSoft = ss(0.0, 0.14, v) * (1 - ss(0.86, 1.0, v));
                  const sqRing = baseSq * (0.35 + 0.65 * capSoft);
                  const pt = SquircleSurface.superellipsePoint(theta, sqRing);

                  const vx = isPole ? 0 : pt.x * rx;
                  const vy = y + offsetY;
                  const vz = (isPole ? 0 : pt.z * rz) + offsetZ;

                  positions.push(vx, vy, vz);
                  uvs.push(u, v);
                  skinWeights.push(wPelvis, wLumbar, wThorax);
                }
              }

              for (let i = 0; i < numRings - 1; i++) {
                for (let j = 0; j < radialSegments; j++) {
                  const a = i * ringStride + j;
                  const b = a + 1;
                  const c = (i + 1) * ringStride + (j + 1);
                  const d = (i + 1) * ringStride + j;
                  indices.push(a, d, b);
                  indices.push(b, d, c);
                }
              }

              const geometry = new THREE.BufferGeometry();
              geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
              geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
              geometry.setIndex(indices);
              geometry.computeVertexNormals();
              geometry.userData.inspectorGrid = {
                numRings,
                radialSegments,
                colOffset: Math.round(radialSegments * 0.25),
              };

              const mesh = new THREE.Mesh(geometry, human.limbMaterial);
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              mesh.name = 'torso_unified';
              mesh.userData.isUnifiedTorso = true;
              mesh.userData.restPositions = new Float32Array(positions);
              mesh.userData.skinWeights = new Float32Array(skinWeights);
              mesh.userData.yLumbar = yLumbar;
              mesh.userData.yThorax = yThorax;
              mesh.userData.numRings = numRings;
              mesh.userData.radialSegments = radialSegments;
              mesh.userData.pickJointFn = (hit) => {
                const v = hit && hit.uv ? hit.uv.y : 0.5;
                if (v < 0.34) return 'pelvis';
                if (v < 0.62) return 'lumbar';
                return 'thorax';
              };

              return mesh;
            }
  static updateUnifiedTorsoPose(THREE, human) {
      const mesh = human.unifiedTorsoMesh;
      if (!mesh || !mesh.geometry) return;

      const lumbar = human.joints.lumbar;
      const thorax = human.joints.thorax;
      if (!lumbar || !thorax) return;

      const rest = mesh.userData.restPositions;
      const weights = mesh.userData.skinWeights;
      const yL = mesh.userData.yLumbar;
      const yT = mesh.userData.yThorax;
      const numRings = mesh.userData.numRings;
      const radialSegments = mesh.userData.radialSegments;
      const ringStride = radialSegments + 1;

      // Build delta matrices in pelvis local space
      lumbar.updateMatrix();
      thorax.updateMatrix();

      const invRestL = new THREE.Matrix4().makeTranslation(0, -yL, 0);
      const invRestT = new THREE.Matrix4().makeTranslation(0, -yT, 0);

      const mLumbar = new THREE.Matrix4().multiplyMatrices(lumbar.matrix, invRestL);
      const mThoraxWorldInPelvis = new THREE.Matrix4().multiplyMatrices(lumbar.matrix, thorax.matrix);
      const mThorax = new THREE.Matrix4().multiplyMatrices(mThoraxWorldInPelvis, invRestT);

      const ml = mLumbar.elements;
      const mt = mThorax.elements;
      const posAttr = mesh.geometry.attributes.position;
      const out = posAttr.array;
      const vertCount = rest.length / 3;

      for (let k = 0; k < vertCount; k++) {
        const i3 = k * 3;
        const rx = rest[i3];
        const ry = rest[i3 + 1];
        const rz = rest[i3 + 2];

        const wp = weights[i3];
        const wl = weights[i3 + 1];
        const wt = weights[i3 + 2];

        const lx = ml[0] * rx + ml[4] * ry + ml[8] * rz + ml[12];
        const ly = ml[1] * rx + ml[5] * ry + ml[9] * rz + ml[13];
        const lz = ml[2] * rx + ml[6] * ry + ml[10] * rz + ml[14];

        const tx = mt[0] * rx + mt[4] * ry + mt[8] * rz + mt[12];
        const ty = mt[1] * rx + mt[5] * ry + mt[9] * rz + mt[13];
        const tz = mt[2] * rx + mt[6] * ry + mt[10] * rz + mt[14];

        out[i3] = wp * rx + wl * lx + wt * tx;
        out[i3 + 1] = wp * ry + wl * ly + wt * ty;
        out[i3 + 2] = wp * rz + wl * lz + wt * tz;
      }

      posAttr.needsUpdate = true;
      mesh.geometry.computeVertexNormals();

      // Weld seam normals across j = 0 and j = radialSegments, and enforce smooth pole normals
      const normals = mesh.geometry.attributes.normal;
      for (let i = 0; i < numRings; i++) {
        if (i === 0 || i === numRings - 1) {
          const ny = i === 0 ? -1 : 1;
          for (let j = 0; j <= radialSegments; j++) {
            normals.setXYZ(i * ringStride + j, 0, ny, 0);
          }
        } else {
          const idx0 = i * ringStride;
          const idxLast = i * ringStride + radialSegments;
          const nx = (normals.getX(idx0) + normals.getX(idxLast)) * 0.5;
          const ny = (normals.getY(idx0) + normals.getY(idxLast)) * 0.5;
          const nz = (normals.getZ(idx0) + normals.getZ(idxLast)) * 0.5;
          const len = Math.hypot(nx, ny, nz) || 1;
          normals.setXYZ(idx0, nx / len, ny / len, nz / len);
          normals.setXYZ(idxLast, nx / len, ny / len, nz / len);
        }
      }
      normals.needsUpdate = true;
    }

  static _catmullRom(p0, p1, p2, p3, t) {
      const t2 = t * t;
      const t3 = t2 * t;
      return 0.5 * (
        (2 * p1) +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3
      );
    }

  static _evalStations(stations, y) {
      const n = stations.length;
      if (y <= stations[0].y) return stations[0];
      if (y >= stations[n - 1].y) return stations[n - 1];

      let seg = 0;
      for (let i = 0; i < n - 1; i++) {
        if (y >= stations[i].y && y <= stations[i + 1].y) {
          seg = i;
          break;
        }
      }

      const s0 = stations[Math.max(0, seg - 1)];
      const s1 = stations[seg];
      const s2 = stations[seg + 1];
      const s3 = stations[Math.min(n - 1, seg + 2)];
      const t = Math.max(0, Math.min(1, (y - s1.y) / Math.max(1e-5, s2.y - s1.y)));

      return {
        rx: Math.max(0.002, TorsoBuilder._catmullRom(s0.rx, s1.rx, s2.rx, s3.rx, t)),
        rzF: Math.max(0.002, TorsoBuilder._catmullRom(s0.rzF, s1.rzF, s2.rzF, s3.rzF, t)),
        rzB: Math.max(0.002, TorsoBuilder._catmullRom(s0.rzB, s1.rzB, s2.rzB, s3.rzB, t)),
      };
    }

  static _bluntCap(t, p = 2.4) {
        const x = Math.max(0, Math.min(1, t));
        return Math.pow(Math.max(0, 1 - Math.pow(1 - x, p)), 1 / p);
      }
}

globalThis.TorsoBuilder = TorsoBuilder;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = TorsoBuilder;
}