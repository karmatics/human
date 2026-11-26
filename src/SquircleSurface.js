/**
 * SquircleSurface
 * Parametric superelliptical ("squareness") and cubic-Bezier-profiled loft geometry generator.
 * Allows seamless morphing from pure cylinders (squareness = 0, contour = 0)
 * into rounded-square anatomical segments for limbs, torso, pelvis, head, feet, and hands.
 */
class SquircleSurface {
  static cubicBezier(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return (
      u * u * u * p0 +
      3 * u * u * t * p1 +
      3 * u * t * t * p2 +
      t * t * t * p3
    );
  }

  static superellipsePoint(theta, squareness) {
    const sq = Math.max(0, Math.min(1, squareness));
    // Smoothly map squareness [0..1] -> superellipse power [2..12]
    const power = 2 + Math.pow(sq, 1.45) * 10;
    const exp = 2 / power;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    return {
      x: Math.sign(c) * Math.pow(Math.abs(c), exp),
      z: Math.sign(s) * Math.pow(Math.abs(s), exp),
    };
  }

  static smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
    return t * t * (3 - 2 * t);
  }

  /**
   * Builds a closed lofted mesh along the Y axis from yStart to yEnd (yStart < yEnd).
   */
  static createLoftGeometry(THREE, opts = {}) {
    const yStart = opts.yStart !== undefined ? opts.yStart : 0;
    const yEnd = opts.yEnd !== undefined ? opts.yEnd : 1;
    const radialSegments = Math.max(8, opts.radialSegments || 28);
    const heightSegments = Math.max(2, opts.heightSegments || 12);

    const rx0 = opts.rxBottom !== undefined ? opts.rxBottom : 0.05;
    const rz0 = opts.rzBottom !== undefined ? opts.rzBottom : rx0;
    const rx1 = opts.rxTop !== undefined ? opts.rxTop : rx0;
    const rz1 = opts.rzTop !== undefined ? opts.rzTop : rz0;

    const bulgeBottom = opts.bulgeBottom !== undefined ? opts.bulgeBottom : 1.0;
    const bulgeTop = opts.bulgeTop !== undefined ? opts.bulgeTop : 1.0;

    const sqBottom = opts.squarenessBottom !== undefined ? opts.squarenessBottom : 0;
    const sqTop = opts.squarenessTop !== undefined ? opts.squarenessTop : sqBottom;
    const sqMid = opts.squarenessMid !== undefined ? opts.squarenessMid : (sqBottom + sqTop) * 0.5;

    const capBottom = opts.capBottom !== false;
    const capTop = opts.capTop !== false;

    const rxCtrl1 = rx0 + (rx1 - rx0) * 0.33;
    const rxCtrl2 = rx0 + (rx1 - rx0) * 0.66;
    const rzCtrl1 = rz0 + (rz1 - rz0) * 0.33;
    const rzCtrl2 = rz0 + (rz1 - rz0) * 0.66;

    const positions = [];
    const uvs = [];
    const indices = [];

    const ringStride = radialSegments + 1;

    for (let i = 0; i <= heightSegments; i++) {
      const t = i / heightSegments;
      const y = yStart + (yEnd - yStart) * t;

      const rx = SquircleSurface.cubicBezier(rx0, rxCtrl1 * bulgeBottom, rxCtrl2 * bulgeTop, rx1, t);
      const rz = SquircleSurface.cubicBezier(rz0, rzCtrl1 * bulgeBottom, rzCtrl2 * bulgeTop, rz1, t);
      const sq = SquircleSurface.cubicBezier(sqBottom, sqMid, sqMid, sqTop, t);

      for (let j = 0; j <= radialSegments; j++) {
        const u = j / radialSegments;
        const theta = u * Math.PI * 2;
        const pt = SquircleSurface.superellipsePoint(theta, sq);
        positions.push(pt.x * rx, y, pt.z * rz);
        uvs.push(u, t);
      }
    }

    for (let i = 0; i < heightSegments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * ringStride + j;
        const b = a + 1;
        const c = (i + 1) * ringStride + (j + 1);
        const d = (i + 1) * ringStride + j;
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }

    if (capBottom) {
      const centerIdx = positions.length / 3;
      positions.push(0, yStart, 0);
      uvs.push(0.5, 0.5);

      const startRing = positions.length / 3;
      for (let j = 0; j <= radialSegments; j++) {
        const u = j / radialSegments;
        const theta = u * Math.PI * 2;
        const pt = SquircleSurface.superellipsePoint(theta, sqBottom);
        positions.push(pt.x * rx0, yStart, pt.z * rz0);
        uvs.push(0.5 + pt.x * 0.5, 0.5 + pt.z * 0.5);
      }
      for (let j = 0; j < radialSegments; j++) {
        indices.push(centerIdx, startRing + j, startRing + j + 1);
      }
    }

    if (capTop) {
      const centerIdx = positions.length / 3;
      positions.push(0, yEnd, 0);
      uvs.push(0.5, 0.5);

      const startRing = positions.length / 3;
      for (let j = 0; j <= radialSegments; j++) {
        const u = j / radialSegments;
        const theta = u * Math.PI * 2;
        const pt = SquircleSurface.superellipsePoint(theta, sqTop);
        positions.push(pt.x * rx1, yEnd, pt.z * rz1);
        uvs.push(0.5 + pt.x * 0.5, 0.5 + pt.z * 0.5);
      }
      for (let j = 0; j < radialSegments; j++) {
        indices.push(centerIdx, startRing + j + 1, startRing + j);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  static evaluateProfile(dirCfg, yJointTop, yJointBot, sectionCfg, capSamples = 8, shaftSamples = 14) {
    const topOverhang = sectionCfg.topOverhang !== undefined ? sectionCfg.topOverhang : 0;
    const botOverhang = sectionCfg.bottomOverhang !== undefined ? sectionCfg.bottomOverhang : 0;

    const yTop = yJointTop + topOverhang;
    const yBot = yJointBot - botOverhang;
    const totalH = Math.max(0.01, yTop - yBot);

    const rTop = Math.max(0.002, dirCfg.rTop);
    const rUpper = Math.max(0.002, dirCfg.rUpper);
    const rLower = Math.max(0.002, dirCfg.rLower);
    const rBot = Math.max(0.002, dirCfg.rBot);

    const capRatioTop = sectionCfg.capHeightRatioTop !== undefined ? sectionCfg.capHeightRatioTop : 1.0;
    const capRatioBot = sectionCfg.capHeightRatioBot !== undefined ? sectionCfg.capHeightRatioBot : 1.0;

    const capTopH = Math.min(totalH * 0.34, Math.max(0.004, rTop * capRatioTop));
    const capBotH = Math.min(totalH * 0.34, Math.max(0.004, rBot * capRatioBot));

    const yTopJoin = yTop - capTopH;
    const yBotJoin = yBot + capBotH;
    const shaftH = Math.max(0.004, yTopJoin - yBotJoin);

    const upperPos = Math.max(0.12, Math.min(0.48, sectionCfg.upperPos !== undefined ? sectionCfg.upperPos : 0.28));
    const lowerPos = Math.max(upperPos + 0.12, Math.min(0.88, sectionCfg.lowerPos !== undefined ? sectionCfg.lowerPos : 0.72));

    const yUpper = yTopJoin - upperPos * shaftH;
    const yLower = yTopJoin - lowerPos * shaftH;

    const topCapTangent = sectionCfg.topCapTangent !== undefined ? sectionCfg.topCapTangent : 0.65;
    const botCapTangent = sectionCfg.botCapTangent !== undefined ? sectionCfg.botCapTangent : 0.65;

    // 1. Bottom Cap Cubic (yBot -> yBotJoin)
    const beta = Math.min(0.6, (capBotH * 0.55) / Math.max(1e-5, yLower - yBotJoin));
    const B0 = { r: 0, y: yBot };
    const B1 = { r: rBot * botCapTangent, y: yBot };
    const B2 = {
      r: Math.max(rBot * 0.08, rBot + beta * (rBot - rLower)),
      y: yBotJoin - beta * (yLower - yBotJoin),
    };
    const B3 = { r: rBot, y: yBotJoin };

    // 2. Middle Shaft Cubic (yBotJoin -> yTopJoin)
    const M0 = { r: rBot, y: yBotJoin };
    const M1 = { r: rLower, y: yLower };
    const M2 = { r: rUpper, y: yUpper };
    const M3 = { r: rTop, y: yTopJoin };

    // 3. Top Cap Cubic (yTopJoin -> yTop)
    const alpha = Math.min(0.6, (capTopH * 0.55) / Math.max(1e-5, yTopJoin - yUpper));
    const T0 = { r: rTop, y: yTopJoin };
    const T1 = {
      r: Math.max(rTop * 0.08, rTop - alpha * (rUpper - rTop)),
      y: yTopJoin + alpha * (yTopJoin - yUpper),
    };
    const T2 = { r: rTop * topCapTangent, y: yTop };
    const T3 = { r: 0, y: yTop };

    const samples = [];
    const evalCubic = (c0, c1, c2, c3, t) => ({
      r: SquircleSurface.cubicBezier(c0.r, c1.r, c2.r, c3.r, t),
      y: SquircleSurface.cubicBezier(c0.y, c1.y, c2.y, c3.y, t),
    });

    for (let i = 0; i < capSamples; i++) {
      const t = i / capSamples;
      const pt = evalCubic(B0, B1, B2, B3, t);
      samples.push({ r: pt.r, y: pt.y, sqWeight: 0.25 + 0.75 * SquircleSurface.smoothstep(0, 1, t) });
    }
    for (let i = 0; i < shaftSamples; i++) {
      const t = i / shaftSamples;
      const pt = evalCubic(M0, M1, M2, M3, t);
      samples.push({ r: pt.r, y: pt.y, sqWeight: 1.0 });
    }
    for (let i = 0; i <= capSamples; i++) {
      const t = i / capSamples;
      const pt = evalCubic(T0, T1, T2, T3, t);
      samples.push({ r: pt.r, y: pt.y, sqWeight: 0.25 + 0.75 * SquircleSurface.smoothstep(0, 1, 1 - t) });
    }

    return {
      samples,
      bounds: { yBot, yTop, yBotJoin, yTopJoin },
      handles: {
        topPole: T3,
        topTangent: T2,
        upperMid: M2,
        lowerMid: M1,
        botTangent: B1,
        botPole: B0,
      },
      cubics: {
        bot: [B0, B1, B2, B3],
        mid: [M0, M1, M2, M3],
        top: [T0, T1, T2, T3],
      },
    };
  }

  static createProfiledSquircleGeometry(THREE, opts = {}) {
      return SquircleSurface.createSculptedSquircleGeometry(THREE, opts);
    }
  static computeParallelTransportFrames(THREE, points, initialNormal = null) {
      const n = points.length;
      const frames = [];
      if (n === 0) return frames;

      for (let i = 0; i < n; i++) {
        let tangent;
        if (n === 1) {
          tangent = new THREE.Vector3(0, 1, 0);
        } else if (i === 0) {
          tangent = new THREE.Vector3().subVectors(points[1], points[0]);
        } else if (i === n - 1) {
          tangent = new THREE.Vector3().subVectors(points[n - 1], points[n - 2]);
        } else {
          tangent = new THREE.Vector3().subVectors(points[i + 1], points[i - 1]);
        }
        if (tangent.lengthSq() < 1e-10) {
          tangent.set(0, 1, 0);
        } else {
          tangent.normalize();
        }

        let normal;
        if (i === 0) {
          normal = initialNormal
            ? initialNormal.clone()
            : (Math.abs(tangent.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1));
          normal.addScaledVector(tangent, -normal.dot(tangent));
          if (normal.lengthSq() < 1e-10) {
            normal = Math.abs(tangent.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
            normal.addScaledVector(tangent, -normal.dot(tangent));
          }
          normal.normalize();
        } else {
          const prevT = frames[i - 1].T;
          const prevN = frames[i - 1].N;
          const q = new THREE.Quaternion().setFromUnitVectors(prevT, tangent);
          normal = prevN.clone().applyQuaternion(q);
          normal.addScaledVector(tangent, -normal.dot(tangent));
          if (normal.lengthSq() < 1e-10) {
            normal.copy(prevN);
          } else {
            normal.normalize();
          }
        }

        // Right-handed frame matching (X, Y, Z) -> (N, T, B) so N x T = B
        const binormal = new THREE.Vector3().crossVectors(normal, tangent).normalize();
        frames.push({ T: tangent, N: normal, B: binormal });
      }

      return frames;
    }

  static createSculptedSquircleGeometry(THREE, opts = {}) {
        const yJointTop = opts.yJointTop !== undefined ? opts.yJointTop : 0.5;
        const yJointBot = opts.yJointBot !== undefined ? opts.yJointBot : -0.5;
        const sectionCfg = opts.sectionCfg || {};
        const dirs = opts.directions || {};
        const squareness = Math.max(0, Math.min(1, opts.squareness !== undefined ? opts.squareness : 0.4));
        const radialSegments = Math.max(12, opts.radialSegments || 32);
        const capSamples = opts.capSamples || 8;
        const shaftSamples = opts.shaftSamples || 14;
        const sculptFn = typeof opts.sculptFn === 'function' ? opts.sculptFn : null;
        const spineFn = typeof opts.spineFn === 'function' ? opts.spineFn : null;

        const fallback = { rTop: 0.04, rUpper: 0.045, rLower: 0.035, rBot: 0.03 };
        const pPosX = SquircleSurface.evaluateProfile(dirs.posX || fallback, yJointTop, yJointBot, sectionCfg, capSamples, shaftSamples).samples;
        const pNegX = SquircleSurface.evaluateProfile(dirs.negX || dirs.posX || fallback, yJointTop, yJointBot, sectionCfg, capSamples, shaftSamples).samples;
        const pPosZ = SquircleSurface.evaluateProfile(dirs.posZ || dirs.posX || fallback, yJointTop, yJointBot, sectionCfg, capSamples, shaftSamples).samples;
        const pNegZ = SquircleSurface.evaluateProfile(dirs.negZ || dirs.posZ || fallback, yJointTop, yJointBot, sectionCfg, capSamples, shaftSamples).samples;

        const numRings = pPosX.length;
        const ringStride = radialSegments + 1;
        const positions = [];
        const uvs = [];
        const indices = [];

        let spinePoints = null;
        let spineFrames = null;
        if (spineFn) {
          const yNoms = [];
          for (let i = 0; i < numRings; i++) {
            yNoms.push(0.25 * (pPosX[i].y + pNegX[i].y + pPosZ[i].y + pNegZ[i].y));
          }
          const yMin = yNoms[0];
          const ySpan = Math.max(1e-5, yNoms[numRings - 1] - yMin);
          spinePoints = [];
          for (let i = 0; i < numRings; i++) {
            const v = i / (numRings - 1);
            const yNorm = (yNoms[i] - yMin) / ySpan;
            const pt = spineFn(yNorm, yNoms[i], v);
            spinePoints.push(new THREE.Vector3(pt.x || 0, pt.y !== undefined ? pt.y : yNoms[i], pt.z || 0));
          }
          spineFrames = SquircleSurface.computeParallelTransportFrames(THREE, spinePoints, opts.initialNormal || null);
        }

        for (let i = 0; i < numRings; i++) {
          const sPX = pPosX[i];
          const sNX = pNegX[i];
          const sPZ = pPosZ[i];
          const sNZ = pNegZ[i];

          const isPole = i === 0 || i === numRings - 1;
          const vCoord = i / (numRings - 1);

          const sqBase = squareness * sPX.sqWeight;
          const mx = 0.5 * (sPX.r + sNX.r);
          const dx = 0.5 * (sPX.r - sNX.r);
          const mz = 0.5 * (sPZ.r + sNZ.r);
          const dz = 0.5 * (sPZ.r - sNZ.r);

          const yX = 0.5 * (sPX.y + sNX.y);
          const dyX = 0.5 * (sPX.y - sNX.y);
          const yZ = 0.5 * (sPZ.y + sNZ.y);
          const dyZ = 0.5 * (sPZ.y - sNZ.y);

          const frame = spineFrames ? spineFrames[i] : null;
          const center = spinePoints ? spinePoints[i] : null;

          for (let j = 0; j <= radialSegments; j++) {
            const u = j / radialSegments;
            const theta = u * Math.PI * 2;
            const c = Math.cos(theta);
            const s = Math.sin(theta);

            let rx = isPole ? 0 : mx + dx * c;
            let rz = isPole ? 0 : mz + dz * s;
            let sqRing = sqBase;
            let yBase = (c * c) * (yX + dyX * c) + (s * s) * (yZ + dyZ * s);
            let offsetX = 0;
            let offsetY = 0;
            let offsetZ = 0;

            if (sculptFn) {
              const mod = sculptFn({
                v: vCoord,
                theta: isPole ? 0 : theta,
                cosT: isPole ? 1 : c,
                sinT: isPole ? 0 : s,
                rx,
                rz,
                y: yBase,
                sqRing,
                isPole,
              });
              if (mod) {
                if (!isPole) {
                  if (mod.rx !== undefined) rx = mod.rx;
                  if (mod.rz !== undefined) rz = mod.rz;
                }
                if (mod.sqRing !== undefined) sqRing = Math.max(0, Math.min(1, mod.sqRing));
                if (mod.offsetX !== undefined) offsetX = mod.offsetX;
                if (mod.offsetY !== undefined) offsetY = mod.offsetY;
                if (mod.offsetZ !== undefined) offsetZ = mod.offsetZ;
              }
            }

            const pt = SquircleSurface.superellipsePoint(theta, sqRing);
            const lx = (isPole ? 0 : pt.x * rx) + offsetX;
            const lz = (isPole ? 0 : pt.z * rz) + offsetZ;
            const ly = yBase + offsetY;

            if (frame && center) {
              const vx = center.x + frame.N.x * lx + frame.B.x * lz + frame.T.x * offsetY;
              const vy = center.y + frame.N.y * lx + frame.B.y * lz + frame.T.y * offsetY;
              const vz = center.z + frame.N.z * lx + frame.B.z * lz + frame.T.z * offsetY;
              positions.push(vx, vy, vz);
            } else {
              positions.push(lx, ly, lz);
            }
            uvs.push(u, vCoord);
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

        const normals = geometry.attributes.normal;
        for (let i = 0; i < numRings; i++) {
          if (i === 0 || i === numRings - 1) {
            let nx = 0;
            let ny = i === 0 ? -1 : 1;
            let nz = 0;
            if (spineFrames) {
              const sign = i === 0 ? -1 : 1;
              nx = spineFrames[i].T.x * sign;
              ny = spineFrames[i].T.y * sign;
              nz = spineFrames[i].T.z * sign;
            }
            for (let j = 0; j <= radialSegments; j++) {
              normals.setXYZ(i * ringStride + j, nx, ny, nz);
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
        geometry.userData.inspectorGrid = {
          numRings,
          radialSegments,
          colOffset: Math.round(radialSegments * 0.25),
        };
        return geometry;
      }

  static createCurvedTubeGeometry(THREE, opts = {}) {
          const numRings = Math.max(16, opts.numRings || 60);
          const radialSegments = Math.max(12, opts.radialSegments || 32);
          const cosineSpacing = opts.cosineSpacing !== false;
          const mirrorX = Boolean(opts.mirrorX);
          const spineFn = opts.spineFn;
          const profileFn = opts.profileFn;

          const sValues = [];
          const spinePoints = [];
          for (let i = 0; i < numRings; i++) {
            const uRing = i / (numRings - 1);
            const s = cosineSpacing ? 0.5 * (1 - Math.cos(Math.PI * uRing)) : uRing;
            sValues.push(s);
            const pt = spineFn(s);
            spinePoints.push(new THREE.Vector3(pt.x || 0, pt.y || 0, pt.z || 0));
          }

          const frames = SquircleSurface.computeParallelTransportFrames(
            THREE,
            spinePoints,
            opts.initialNormal || new THREE.Vector3(1, 0, 0)
          );

          const ringStride = radialSegments + 1;
          const positions = [];
          const uvs = [];
          const indices = [];

          for (let i = 0; i < numRings; i++) {
            const s = sValues[i];
            const isPole = i === 0 || i === numRings - 1;
            const center = spinePoints[i];
            const frame = frames[i];

            const baseProf = profileFn(s, 0, 1, 0, isPole) || {};
            const defaultSq = baseProf.squareness !== undefined ? baseProf.squareness : 0.2;

            for (let j = 0; j <= radialSegments; j++) {
              const u = j / radialSegments;
              const theta = u * Math.PI * 2;
              const c = Math.cos(theta);
              const sn = Math.sin(theta);

              let localX = baseProf.offsetN || 0;
              let localZ = baseProf.offsetB || 0;
              let offsetT = baseProf.offsetT || 0;

              if (!isPole) {
                const prof = profileFn(s, theta, c, sn, false) || baseProf;
                const rPosN = prof.rPosN !== undefined ? prof.rPosN : (prof.rN || 0.02);
                const rNegN = prof.rNegN !== undefined ? prof.rNegN : rPosN;
                const rPosB = prof.rPosB !== undefined ? prof.rPosB : (prof.rB || 0.02);
                const rNegB = prof.rNegB !== undefined ? prof.rNegB : rPosB;
                const sq = Math.max(0, Math.min(1, prof.squareness !== undefined ? prof.squareness : defaultSq));

                // C-infinity smooth directional blend (avoids slope kinks where c=0 or sn=0)
                const rn = 0.5 * (rPosN + rNegN) + 0.5 * (rPosN - rNegN) * c;
                const rb = 0.5 * (rPosB + rNegB) + 0.5 * (rPosB - rNegB) * sn;
                const pt = SquircleSurface.superellipsePoint(theta, sq);
                localX = pt.x * rn + (prof.offsetN || 0);
                localZ = pt.z * rb + (prof.offsetB || 0);
                if (prof.offsetT !== undefined) offsetT = prof.offsetT;
              }

              let vx = center.x + frame.N.x * localX + frame.B.x * localZ + frame.T.x * offsetT;
              const vy = center.y + frame.N.y * localX + frame.B.y * localZ + frame.T.y * offsetT;
              const vz = center.z + frame.N.z * localX + frame.B.z * localZ + frame.T.z * offsetT;
              if (mirrorX) vx = -vx;

              positions.push(vx, vy, vz);
              uvs.push(u, s);
            }
          }

          for (let i = 0; i < numRings - 1; i++) {
            for (let j = 0; j < radialSegments; j++) {
              const a = i * ringStride + j;
              const b = a + 1;
              const c = (i + 1) * ringStride + (j + 1);
              const d = (i + 1) * ringStride + j;
              if (mirrorX) {
                indices.push(a, b, d);
                indices.push(b, c, d);
              } else {
                indices.push(a, d, b);
                indices.push(b, d, c);
              }
            }
          }

          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          geometry.setIndex(indices);
          geometry.computeVertexNormals();

          const normals = geometry.attributes.normal;
          for (let i = 0; i < numRings; i++) {
            if (i === 0 || i === numRings - 1) {
              const sign = i === 0 ? -1 : 1;
              let nx = frames[i].T.x * sign;
              const ny = frames[i].T.y * sign;
              const nz = frames[i].T.z * sign;
              if (mirrorX) nx = -nx;
              for (let j = 0; j <= radialSegments; j++) {
                normals.setXYZ(i * ringStride + j, nx, ny, nz);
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
          geometry.userData.inspectorGrid = {
            numRings,
            radialSegments,
            colOffset: Math.round(radialSegments * 0.25),
          };
          return geometry;
        }
  static domeCap(s, capLen) {
      const t = Math.max(0, Math.min(1, s / Math.max(1e-4, capLen)));
      return Math.sqrt(Math.max(0, 2 * t - t * t));
    }
}

globalThis.SquircleSurface = SquircleSurface;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = SquircleSurface;
}