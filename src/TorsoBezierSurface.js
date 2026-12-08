/**
 * TorsoBezierSurface
 * Symmetric C1-continuous bicubic Bezier torso patch engine.
 *
 * Grid topology on the canonical +X (character-left) half:
 *   - 13 rows (r = 0..12): 4 vertical cubic Bezier patches (seams at r = 0, 3, 6, 9, 12)
 *   -  7 cols (c = 0..6):  2 horizontal cubic Bezier patches
 *       c = 0: Front centerline (x = 0, z > 0)
 *       c = 3: Lateral side seam (x > 0)
 *       c = 6: Back centerline (x = 0, z < 0)
 * The -X (character-right) half is mirrored across X = 0 automatically.
 */
class TorsoBezierSurface {
  static get ROWS() { return 13; }
  static get COLS() { return 7; }
  static get V_PATCHES() { return 4; }
  static get U_PATCHES() { return 2; }
  static get BASE_SQUARENESS() { return 0.30; }

  constructor(pts = null, meta = {}) {
      this.rows = TorsoBezierSurface.ROWS;
      this.cols = TorsoBezierSurface.COLS;
      this.points = pts ? TorsoBezierSurface.clonePoints(pts) : this._createEmptyGrid();
      this.meta = {
        part: meta.part || 'torso',
        yLumbar: meta.yLumbar !== undefined ? meta.yLumbar : 0.06,
        yThorax: meta.yThorax !== undefined ? meta.yThorax : 0.22,
        baseSquareness: meta.baseSquareness !== undefined ? meta.baseSquareness : TorsoBezierSurface.BASE_SQUARENESS,
      };
    }
  _createEmptyGrid() {
    const grid = [];
    for (let r = 0; r < this.rows; r++) {
      const row = [];
      for (let c = 0; c < this.cols; c++) row.push([0, 0, 0]);
      grid.push(row);
    }
    return grid;
  }

  static clonePoints(pts) {
    return pts.map((row) => row.map((p) => [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0]));
  }

  clone() {
    return new TorsoBezierSurface(this.points, this.meta);
  }

  static _bernstein(t) {
    const u = 1 - t;
    return [u * u * u, 3 * t * u * u, 3 * t * t * u, t * t * t];
  }

  /**
   * Fits a cubic Bezier segment [P0, P1, P2, P3] through 4 sample points at t = 0, 1/3, 2/3, 1.
   */
  static _invertCubicFromThirds(q0, q1, q2, q3) {
    const p0 = [q0[0], q0[1], q0[2]];
    const p3 = [q3[0], q3[1], q3[2]];
    const p1 = [0, 0, 0];
    const p2 = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      p1[k] = (-5 * q0[k] + 18 * q1[k] - 9 * q2[k] + 2 * q3[k]) / 6;
      p2[k] = (2 * q0[k] - 9 * q1[k] + 18 * q2[k] - 5 * q3[k]) / 6;
    }
    return [p0, p1, p2, p3];
  }

  static fromUnifiedTorso(THREE, human) {
      const savedSq = human.shapeOptions?.squareness ?? 0.30;
      const baseSq = TorsoBezierSurface.BASE_SQUARENESS;
      if (human.shapeOptions) human.shapeOptions.squareness = baseSq;

      let tmpMesh;
      human._bypassBezierTorso = true;
      try {
        tmpMesh = TorsoBuilder.buildUnifiedTorso(THREE, human);
      } finally {
        human._bypassBezierTorso = false;
        if (human.shapeOptions) human.shapeOptions.squareness = savedSq;
      }

      const geo = tmpMesh.geometry;
      const pos = geo.attributes.position;
      const numRings = tmpMesh.userData.numRings;
      const radialSegments = tmpMesh.userData.radialSegments;
      const stride = radialSegments + 1;
      const yLumbar = tmpMesh.userData.yLumbar;
      const yThorax = tmpMesh.userData.yThorax;

      const getRingY = (i) => {
        let sum = 0;
        for (let j = 0; j < radialSegments; j++) sum += pos.getY(i * stride + j);
        return sum / radialSegments;
      };

      const yMin = getRingY(0);
      const yMax = getRingY(numRings - 1);
      const ySpan = Math.max(0.1, yMax - yMin);

      const sampleSurface = (f, theta) => {
        const targetY = yMin + f * ySpan;
        let i0 = 0;
        for (let i = 0; i < numRings - 1; i++) {
          if (getRingY(i + 1) >= targetY) {
            i0 = i;
            break;
          }
        }
        const i1 = Math.min(numRings - 1, i0 + 1);
        const y0 = getRingY(i0);
        const y1 = getRingY(i1);
        const ty = Math.max(0, Math.min(1, (targetY - y0) / Math.max(1e-6, y1 - y0)));

        let normTheta = theta % (Math.PI * 2);
        if (normTheta < 0) normTheta += Math.PI * 2;
        const uFloat = (normTheta / (Math.PI * 2)) * radialSegments;
        const j0 = Math.floor(uFloat) % radialSegments;
        const j1 = (j0 + 1) % radialSegments;
        const tu = uFloat - Math.floor(uFloat);

        const getV = (ri, ji) => {
          const idx = ri * stride + ji;
          return [pos.getX(idx), pos.getY(idx), pos.getZ(idx)];
        };
        const a = getV(i0, j0);
        const b = getV(i0, j1);
        const c = getV(i1, j0);
        const d = getV(i1, j1);
        const lerp = (p, q, t) => [
          p[0] + (q[0] - p[0]) * t,
          p[1] + (q[1] - p[1]) * t,
          p[2] + (q[2] - p[2]) * t,
        ];
        return lerp(lerp(a, b, tu), lerp(c, d, tu), ty);
      };

      const fSeams = [0.0, 0.24, 0.49, 0.77, 1.0];
      const rowFracs = [];
      for (let pv = 0; pv < 4; pv++) {
        const fa = fSeams[pv];
        const fb = fSeams[pv + 1];
        if (pv === 0) rowFracs.push(fa);
        rowFracs.push(fa + (fb - fa) / 3);
        rowFracs.push(fa + (2 * (fb - fa)) / 3);
        rowFracs.push(fb);
      }

      const ringFitted = rowFracs.map((f, rIdx) => {
        if (rIdx === 0 || rIdx === 12) {
          const idx = rIdx === 0 ? 0 : (numRings - 1) * stride;
          const py = pos.getY(idx);
          const pz = pos.getZ(idx);
          return Array.from({ length: 7 }, () => [0, py, pz]);
        }

        const fitQuarter = (thetaStart, thetaEnd) => {
          const q0 = sampleSurface(f, thetaStart);
          const q1 = sampleSurface(f, thetaStart + (thetaEnd - thetaStart) / 3);
          const q2 = sampleSurface(f, thetaStart + (2 * (thetaEnd - thetaStart)) / 3);
          const q3 = sampleSurface(f, thetaEnd);
          return TorsoBezierSurface._invertCubicFromThirds(q0, q1, q2, q3);
        };

        const frontSeg = fitQuarter(Math.PI * 0.5, 0);
        const backSeg = fitQuarter(0, -Math.PI * 0.5);

        const row = [
          [0, frontSeg[0][1], frontSeg[0][2]],
          frontSeg[1],
          frontSeg[2],
          [
            0.5 * (frontSeg[3][0] + backSeg[0][0]),
            0.5 * (frontSeg[3][1] + backSeg[0][1]),
            0.5 * (frontSeg[3][2] + backSeg[0][2]),
          ],
          backSeg[1],
          backSeg[2],
          [0, backSeg[3][1], backSeg[3][2]],
        ];

        row[0][1] = row[1][1];
        row[0][2] = row[1][2];
        row[6][1] = row[5][1];
        row[6][2] = row[5][2];

        for (let k = 0; k < 3; k++) {
          const dAvg = 0.5 * ((row[3][k] - row[2][k]) + (row[4][k] - row[3][k]));
          row[2][k] = row[3][k] - dAvg;
          row[4][k] = row[3][k] + dAvg;
        }
        return row;
      });

      const grid = Array.from({ length: 13 }, () => Array.from({ length: 7 }, () => [0, 0, 0]));
      for (let c = 0; c < 7; c++) {
        for (let pv = 0; pv < 4; pv++) {
          const r0 = pv * 3;
          const fitted = TorsoBezierSurface._invertCubicFromThirds(
            ringFitted[r0][c],
            ringFitted[r0 + 1][c],
            ringFitted[r0 + 2][c],
            ringFitted[r0 + 3][c]
          );
          for (let dv = 0; dv < 4; dv++) {
            grid[r0 + dv][c] = fitted[dv];
          }
        }
      }

      const surf = new TorsoBezierSurface(grid, { yLumbar, yThorax, baseSquareness: baseSq });
      surf.enforceAllConstraints();

      geo.dispose();
      return surf;
    }
  /**
   * Enforces bilateral centerline X=0, pole closure, horizontal centerline tangency,
   * and C1 continuity across internal vertical/horizontal patch seams.
   */
  enforceAllConstraints() {
    const P = this.points;

    // 1. Poles r=0 and r=12 collapse all columns onto centerline (0, yPole, zPole), and r=1 / r=11 lie on horizontal pole tangent plane
    for (const [poleR, adjR] of [[0, 1], [12, 11]]) {
      const py = P[poleR][0][1];
      const pz = P[poleR][0][2];
      for (let c = 0; c < this.cols; c++) {
        P[poleR][c][0] = 0;
        P[poleR][c][1] = py;
        P[poleR][c][2] = pz;
        P[adjR][c][1] = py;
      }
    }

    // 2. Centerline symmetry edges (c=0, c=6) stay on x=0 with horizontal tangent across x=0
    for (let r = 0; r < this.rows; r++) {
      P[r][0][0] = 0;
      P[r][6][0] = 0;
      P[r][1][0] = Math.max(0.002, P[r][1][0]);
      P[r][5][0] = Math.max(0.002, P[r][5][0]);
      P[r][2][0] = Math.max(0.002, P[r][2][0]);
      P[r][3][0] = Math.max(0.004, P[r][3][0]);
      P[r][4][0] = Math.max(0.002, P[r][4][0]);

      P[r][0][1] = P[r][1][1];
      P[r][0][2] = P[r][1][2];
      P[r][6][1] = P[r][5][1];
      P[r][6][2] = P[r][5][2];

      // C1 across lateral seam c=3
      for (let k = 0; k < 3; k++) {
        const dAvg = 0.5 * ((P[r][3][k] - P[r][2][k]) + (P[r][4][k] - P[r][3][k]));
        P[r][2][k] = P[r][3][k] - dAvg;
        P[r][4][k] = P[r][3][k] + dAvg;
      }
    }

    // 3. C1 across vertical patch seams r=3, 6, 9
    for (const rSeam of [3, 6, 9]) {
      for (let c = 0; c < this.cols; c++) {
        for (let k = 0; k < 3; k++) {
          const dAvg = 0.5 * ((P[rSeam][c][k] - P[rSeam - 1][c][k]) + (P[rSeam + 1][c][k] - P[rSeam][c][k]));
          P[rSeam - 1][c][k] = P[rSeam][c][k] - dAvg;
          P[rSeam + 1][c][k] = P[rSeam][c][k] + dAvg;
        }
      }
    }
  }

  moveControl(r, c, delta, selectionMode = 'point', opts = {}) {
      const dx = Number(delta[0]) || 0;
      const dy = Number(delta[1]) || 0;
      const dz = Number(delta[2]) || 0;
      const parallelTangents = opts.parallelTangents !== false;

      if (selectionMode === 'row') {
        this._moveRow(r, dx, dy, dz);
        return;
      }
      if (selectionMode === 'col') {
        this._moveCol(c, dx, dy, dz);
        return;
      }
      this._moveSinglePoint(r, c, dx, dy, dz, parallelTangents);
    }
  _addDelta(r, c, dx, dy, dz) {
    if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) return;
    const p = this.points[r][c];
    p[0] = (c === 0 || c === 6 || r === 0 || r === 12) ? 0 : Math.max(0.002, p[0] + dx);
    p[1] += dy;
    p[2] += dz;
  }

  _syncPoleY(poleR, adjR, newY) {
    for (let col = 0; col < this.cols; col++) {
      this.points[poleR][col][1] = newY;
      this.points[adjR][col][1] = newY;
    }
  }

  _syncHorizontalC1Around(r, movedCol) {
    const P = this.points;
    if (movedCol === 0) {
      P[r][0][0] = 0;
      P[r][1][1] = P[r][0][1];
      P[r][1][2] = P[r][0][2];
    } else if (movedCol === 1) {
      P[r][0][0] = 0;
      P[r][0][1] = P[r][1][1];
      P[r][0][2] = P[r][1][2];
    } else if (movedCol === 6) {
      P[r][6][0] = 0;
      P[r][5][1] = P[r][6][1];
      P[r][5][2] = P[r][6][2];
    } else if (movedCol === 5) {
      P[r][6][0] = 0;
      P[r][6][1] = P[r][5][1];
      P[r][6][2] = P[r][5][2];
    } else if (movedCol === 2) {
      for (let k = 0; k < 3; k++) P[r][4][k] = 2 * P[r][3][k] - P[r][2][k];
      P[r][4][0] = Math.max(0.002, P[r][4][0]);
    } else if (movedCol === 4) {
      for (let k = 0; k < 3; k++) P[r][2][k] = 2 * P[r][3][k] - P[r][4][k];
      P[r][2][0] = Math.max(0.002, P[r][2][0]);
    }
  }

  _syncVerticalC1Around(movedRow, c) {
    const P = this.points;
    if (movedRow === 0 || movedRow === 1) {
      this._syncPoleY(0, 1, P[movedRow][c][1]);
      if (movedRow === 0) {
        const pz = P[0][0][2];
        for (let col = 0; col < this.cols; col++) P[0][col][2] = pz;
      }
      return;
    }
    if (movedRow === 12 || movedRow === 11) {
      this._syncPoleY(12, 11, P[movedRow][c][1]);
      if (movedRow === 12) {
        const pz = P[12][0][2];
        for (let col = 0; col < this.cols; col++) P[12][col][2] = pz;
      }
      return;
    }
    if (movedRow === 2 || movedRow === 4) {
      const opp = movedRow === 2 ? 4 : 2;
      for (let k = 0; k < 3; k++) P[opp][c][k] = 2 * P[3][c][k] - P[movedRow][c][k];
      if (c > 0 && c < 6) P[opp][c][0] = Math.max(0.002, P[opp][c][0]);
    } else if (movedRow === 5 || movedRow === 7) {
      const opp = movedRow === 5 ? 7 : 5;
      for (let k = 0; k < 3; k++) P[opp][c][k] = 2 * P[6][c][k] - P[movedRow][c][k];
      if (c > 0 && c < 6) P[opp][c][0] = Math.max(0.002, P[opp][c][0]);
    } else if (movedRow === 8 || movedRow === 10) {
      const opp = movedRow === 8 ? 10 : 8;
      for (let k = 0; k < 3; k++) P[opp][c][k] = 2 * P[9][c][k] - P[movedRow][c][k];
      if (c > 0 && c < 6) P[opp][c][0] = Math.max(0.002, P[opp][c][0]);
    }
  }

  _moveSinglePoint(r, c, dx, dy, dz, parallelTangents = true) {
        const P = this.points;
        const role = TorsoBezierSurface.getControlRole(r, c);

        if (role.kind === 'pole') {
          for (let col = 0; col < this.cols; col++) {
            P[r][col][0] = 0;
            P[r][col][1] += dy;
            P[r][col][2] += dz;
          }
          const adjR = r === 0 ? 1 : 11;
          for (let col = 0; col < this.cols; col++) {
            P[adjR][col][1] = P[r][0][1];
            if (parallelTangents) P[adjR][col][2] += dz;
          }
          return;
        }

        if (!parallelTangents) {
          const isCenterCol = c === 0 || c === 6;
          if (role.kind === 'poleRing') {
            const poleR = role.rSeam;
            P[r][c][0] = isCenterCol ? 0 : Math.max(0.002, P[r][c][0] + dx);
            P[r][c][1] = P[poleR][0][1];
            P[r][c][2] += dz;
            return;
          }
          this._addDelta(r, c, isCenterCol ? 0 : dx, dy, dz);
          return;
        }

        const rGrp = TorsoBezierSurface.getRowGroup(r);
        const cGrp = TorsoBezierSurface.getColGroup(c);
        const rSeam = role.rSeam;
        const cSeam = role.cSeam;
        const isCenterline = cSeam === 0 || cSeam === 6;
        const cAdj = cSeam === 0 ? 1 : (cSeam === 6 ? 5 : null);

        const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        const alignOpp = (src, piv, opp, clampX = true) => {
          const vx = src[0] - piv[0], vy = src[1] - piv[1], vz = src[2] - piv[2];
          const ls = Math.hypot(vx, vy, vz);
          if (ls < 1e-6) return;
          const lo = dist3(opp, piv);
          opp[0] = clampX ? Math.max(0.002, piv[0] - (vx / ls) * lo) : (piv[0] - (vx / ls) * lo);
          opp[1] = piv[1] - (vy / ls) * lo;
          opp[2] = piv[2] - (vz / ls) * lo;
        };

        if (role.kind === 'poleRing') {
          const poleR = role.rSeam;
          if (Math.abs(dy) > 1e-7) {
            for (let col = 0; col < this.cols; col++) {
              P[poleR][col][1] += dy;
              P[r][col][1] = P[poleR][0][1];
            }
          }
          if (isCenterline) {
            if (c === cSeam) {
              P[poleR][0][2] += dz;
              for (let col = 0; col < this.cols; col++) P[poleR][col][2] = P[poleR][0][2];
              P[r][cSeam][2] += dz;
              P[r][cAdj][2] = P[r][cSeam][2];
            } else {
              P[r][cAdj][0] = Math.max(0.002, P[r][cAdj][0] + dx);
              P[r][cSeam][2] += dz;
              P[r][cAdj][2] = P[r][cSeam][2];
            }
          } else {
            const sc = c - cSeam;
            if (sc === 0) {
              for (const cc of cGrp) {
                P[r][cc][0] = Math.max(0.002, P[r][cc][0] + dx);
                P[r][cc][2] += dz;
              }
            } else {
              const cA = cSeam + sc;
              const cB = cSeam - sc;
              const lenOpp = dist3(P[r][cB], P[r][3]);
              this._addDelta(r, cA, dx, 0, dz);
              const vx = P[r][cA][0] - P[r][3][0];
              const vz = P[r][cA][2] - P[r][3][2];
              const lenA = Math.hypot(vx, vz);
              if (lenA > 1e-6) {
                P[r][cB][0] = Math.max(0.002, P[r][3][0] - (vx / lenA) * lenOpp);
                P[r][cB][1] = P[r][3][1];
                P[r][cB][2] = P[r][3][2] - (vz / lenA) * lenOpp;
              }
            }
          }
          return;
        }

        if (role.kind === 'middle') {
          const effDx = isCenterline ? 0 : dx;
          for (const rr of rGrp) {
            for (const cc of cGrp) {
              this._addDelta(rr, cc, effDx, dy, dz);
            }
          }
          return;
        }

        if (role.kind === 'vertSide') {
          const sr = role.sr;
          const rA = rSeam + sr;
          const rB = rSeam - sr;
          const effDx = isCenterline ? 0 : dx;

          const lenB = dist3(P[rB][cSeam], P[rSeam][cSeam]);
          const oldB = [P[rB][cSeam][0], P[rB][cSeam][1], P[rB][cSeam][2]];
          for (const cc of cGrp) {
            this._addDelta(rA, cc, effDx, dy, dz);
          }

          const vx = P[rA][cSeam][0] - P[rSeam][cSeam][0];
          const vy = P[rA][cSeam][1] - P[rSeam][cSeam][1];
          const vz = P[rA][cSeam][2] - P[rSeam][cSeam][2];
          const lenA = Math.hypot(vx, vy, vz);
          if (lenA > 1e-6) {
            const nx = P[rSeam][cSeam][0] - (vx / lenA) * lenB;
            const ny = P[rSeam][cSeam][1] - (vy / lenA) * lenB;
            const nz = P[rSeam][cSeam][2] - (vz / lenA) * lenB;
            const dBx = isCenterline ? 0 : (nx - oldB[0]);
            const dBy = ny - oldB[1];
            const dBz = nz - oldB[2];
            for (const cc of cGrp) {
              this._addDelta(rB, cc, dBx, dBy, dBz);
            }
            if (isCenterline) {
              P[rB][cSeam][0] = 0;
              P[rB][cAdj][1] = P[rB][cSeam][1];
              P[rB][cAdj][2] = P[rB][cSeam][2];
            } else {
              const t = lenB / Math.max(1e-6, lenA + lenB);
              for (const cc of [2, 4]) {
                const pB = P[rB][cc], pA = P[rA][cc];
                P[rSeam][cc][0] = Math.max(0.002, pB[0] + (pA[0] - pB[0]) * t);
                P[rSeam][cc][1] = pB[1] + (pA[1] - pB[1]) * t;
                P[rSeam][cc][2] = pB[2] + (pA[2] - pB[2]) * t;
              }
            }
          }
          return;
        }

        if (role.kind === 'horizSide') {
          if (isCenterline) {
            for (const rr of rGrp) {
              P[rr][cAdj][0] = Math.max(0.004, P[rr][cAdj][0] + dx);
              P[rr][cSeam][1] += dy;
              P[rr][cSeam][2] += dz;
              P[rr][cAdj][1] = P[rr][cSeam][1];
              P[rr][cAdj][2] = P[rr][cSeam][2];
            }
            return;
          }
          const sc = role.sc;
          const cA = cSeam + sc;
          const cB = cSeam - sc;
          const lenB = dist3(P[rSeam][cB], P[rSeam][cSeam]);
          const oldB = [P[rSeam][cB][0], P[rSeam][cB][1], P[rSeam][cB][2]];

          for (const rr of rGrp) {
            this._addDelta(rr, cA, dx, dy, dz);
          }

          const vx = P[rSeam][cA][0] - P[rSeam][cSeam][0];
          const vy = P[rSeam][cA][1] - P[rSeam][cSeam][1];
          const vz = P[rSeam][cA][2] - P[rSeam][cSeam][2];
          const lenA = Math.hypot(vx, vy, vz);
          if (lenA > 1e-6) {
            const nx = P[rSeam][cSeam][0] - (vx / lenA) * lenB;
            const ny = P[rSeam][cSeam][1] - (vy / lenA) * lenB;
            const nz = P[rSeam][cSeam][2] - (vz / lenA) * lenB;
            const dBx = nx - oldB[0], dBy = ny - oldB[1], dBz = nz - oldB[2];
            for (const rr of rGrp) {
              this._addDelta(rr, cB, dBx, dBy, dBz);
            }
            const t = lenB / Math.max(1e-6, lenA + lenB);
            for (const rr of [rSeam - 1, rSeam + 1]) {
              const pB = P[rr][cB], pA = P[rr][cA];
              P[rr][cSeam][0] = Math.max(0.002, pB[0] + (pA[0] - pB[0]) * t);
              P[rr][cSeam][1] = pB[1] + (pA[1] - pB[1]) * t;
              P[rr][cSeam][2] = pB[2] + (pA[2] - pB[2]) * t;
            }
          }
          return;
        }

        if (role.kind === 'corner') {
          const sr = role.sr;
          if (isCenterline) {
            P[r][cAdj][0] = Math.max(0.004, P[r][cAdj][0] + dx);
            return;
          }
          const rA = rSeam + sr;
          const rB = rSeam - sr;
          const cA = cSeam + role.sc;
          const cB = cSeam - role.sc;

          const lenT = dist3(P[rSeam + 1][3], P[rSeam][3]);
          const lenB = dist3(P[rSeam - 1][3], P[rSeam][3]);
          const tCol = sr > 0
            ? lenB / Math.max(1e-6, lenT + lenB)
            : lenT / Math.max(1e-6, lenT + lenB);

          const midHDir = [
            P[rSeam][cA][0] - P[rSeam][3][0],
            P[rSeam][cA][1] - P[rSeam][3][1],
            P[rSeam][cA][2] - P[rSeam][3][2],
          ];
          const mhl = Math.hypot(midHDir[0], midHDir[1], midHDir[2]) || 1;
          midHDir[0] /= mhl; midHDir[1] /= mhl; midHDir[2] /= mhl;

          this._addDelta(rA, cA, dx, dy, dz);

          // Keep top/bot edge straight through P[rA, 3] at P[rA, cB]'s own distance
          alignOpp(P[rA][cA], P[rA][3], P[rA][cB], true);

          // Slide P[rSeam, cA] along the middle horizontal line (through M) so P[rB, cA] - P[rSeam, cA] - P[rA, cA] stays straight!
          const qx = P[rB][cA][0] + (P[rA][cA][0] - P[rB][cA][0]) * tCol;
          const qy = P[rB][cA][1] + (P[rA][cA][1] - P[rB][cA][1]) * tCol;
          const qz = P[rB][cA][2] + (P[rA][cA][2] - P[rB][cA][2]) * tCol;
          const proj = Math.max(0.008, (qx - P[rSeam][3][0]) * midHDir[0] + (qy - P[rSeam][3][1]) * midHDir[1] + (qz - P[rSeam][3][2]) * midHDir[2]);
          P[rSeam][cA][0] = Math.max(0.002, P[rSeam][3][0] + midHDir[0] * proj);
          P[rSeam][cA][1] = P[rSeam][3][1] + midHDir[1] * proj;
          P[rSeam][cA][2] = P[rSeam][3][2] + midHDir[2] * proj;

          // Align P[rB, cA] across the updated P[rSeam, cA] at P[rB, cA]'s own distance (handles out-of-plane tilt)
          alignOpp(P[rA][cA], P[rSeam][cA], P[rB][cA], true);
          // Align P[rB, cB] across P[rB, 3] at P[rB, cB]'s own distance so bottom edge stays straight too
          alignOpp(P[rB][cA], P[rB][3], P[rB][cB], true);
          // Keep P[rSeam, cB] collinear with P[rSeam, cA] across M and on P[rB, cB]-P[rA, cB]
          alignOpp(P[rSeam][cA], P[rSeam][3], P[rSeam][cB], true);
        }
      }
  _moveRow(r, dx, dy, dz) {
    const isVertSeam = r === 3 || r === 6 || r === 9;
    const isPole = r === 0 || r === 12;

    if (isPole) {
      this._moveSinglePoint(r, 0, 0, dy, dz);
      return;
    }

    for (let c = 0; c < this.cols; c++) {
      this._addDelta(r, c, dx, dy, dz);
      if (isVertSeam) {
        this._addDelta(r - 1, c, dx, dy, dz);
        this._addDelta(r + 1, c, dx, dy, dz);
      }
    }

    const touchedRows = isVertSeam ? [r - 1, r, r + 1] : [r];
    for (const tr of touchedRows) {
      this.points[tr][0][0] = 0;
      this.points[tr][6][0] = 0;
    }

    for (let c = 0; c < this.cols; c++) {
      this._syncVerticalC1Around(r, c);
    }
  }

  _moveCol(c, dx, dy, dz) {
    const isHorizSeam = c === 3;
    for (let r = 1; r < this.rows - 1; r++) {
      this._addDelta(r, c, dx, dy, dz);
      if (isHorizSeam) {
        this._addDelta(r, c - 1, dx, dy, dz);
        this._addDelta(r, c + 1, dx, dy, dz);
      }
      this._syncHorizontalC1Around(r, c);
    }
    // Keep poles locked to r=1 / r=11 tangent height
    this._syncPoleY(0, 1, this.points[1][0][1]);
    this._syncPoleY(12, 11, this.points[11][0][1]);
  }

  /**
   * Returns a squareness-modulated copy of the control grid when global squareness
   * deviates from BASE_SQUARENESS (0.30) toward circular (0) or squared (1).
   */
  getEffectivePoints(squareness = null) {
    const sq = squareness !== null && squareness !== undefined ? Math.max(0, Math.min(1, squareness)) : this.meta.baseSquareness;
    const base = this.meta.baseSquareness;
    if (Math.abs(sq - base) < 1e-4) return this.points;

    // Map squareness [0 .. 0.30 .. 1.0] -> corner handle multiplier [0.78 .. 1.0 .. 1.32]
    const ratio = sq >= base
      ? 1 + ((sq - base) / Math.max(1e-4, 1 - base)) * 0.32
      : 1 - ((base - sq) / Math.max(1e-4, base)) * 0.22;

    const out = TorsoBezierSurface.clonePoints(this.points);
    for (let r = 1; r < this.rows - 1; r++) {
      // Scale X-offset of c=1,5 from centerline, and Z-offset of c=2,4 from lateral seam c=3
      out[r][1][0] *= ratio;
      out[r][5][0] *= ratio;
      out[r][2][2] = out[r][3][2] + (out[r][2][2] - out[r][3][2]) * ratio;
      out[r][4][2] = out[r][3][2] + (out[r][4][2] - out[r][3][2]) * ratio;
    }
    return out;
  }

  evaluatePatch(pts, pv, pu, tv, tu, mirrorX = false) {
    const bv = TorsoBezierSurface._bernstein(tv);
    const bu = TorsoBezierSurface._bernstein(tu);
    const r0 = pv * 3;
    const c0 = pu * 3;
    let x = 0, y = 0, z = 0;

    for (let dv = 0; dv < 4; dv++) {
      const wv = bv[dv];
      const row = pts[r0 + dv];
      for (let du = 0; du < 4; du++) {
        const w = wv * bu[du];
        const pt = row[c0 + du];
        x += pt[0] * w;
        y += pt[1] * w;
        z += pt[2] * w;
      }
    }
    return [mirrorX ? -x : x, y, z];
  }

  buildGeometry(THREE, human, opts = {}) {
      const samplesPerVPatch = Math.max(6, opts.samplesPerVPatch || 16);
      const samplesPerUPatch = Math.max(6, opts.samplesPerUPatch || 10);
      const numRings = TorsoBezierSurface.V_PATCHES * samplesPerVPatch + 1;
      const radialSegments = 4 * samplesPerUPatch;
      const ringStride = radialSegments + 1;

      const sq = human?.shapeOptions?.squareness !== undefined ? human.shapeOptions.squareness : this.meta.baseSquareness;
      const pts = this.getEffectivePoints(sq);

      const yLumbar = this.meta.yLumbar;
      const yThorax = this.meta.yThorax;
      const ss = SquircleSurface.smoothstep;
      const blendH = 0.075;

      const positions = [];
      const uvs = [];
      const indices = [];
      const skinWeights = [];

      const evalCircleU = (pv, tv, j) => {
        const seg = j % radialSegments;
        const q = Math.floor(seg / samplesPerUPatch);
        const localT = (seg % samplesPerUPatch) / samplesPerUPatch;

        if (q === 0) return this.evaluatePatch(pts, pv, 0, tv, 1 - localT, false); // +X -> +Z
        if (q === 1) return this.evaluatePatch(pts, pv, 0, tv, localT, true);      // +Z -> -X
        if (q === 2) return this.evaluatePatch(pts, pv, 1, tv, localT, true);      // -X -> -Z
        return this.evaluatePatch(pts, pv, 1, tv, 1 - localT, false);              // -Z -> +X
      };

      for (let i = 0; i < numRings; i++) {
        const pv = i === numRings - 1 ? 3 : Math.floor(i / samplesPerVPatch);
        const tv = i === numRings - 1 ? 1 : (i % samplesPerVPatch) / samplesPerVPatch;
        const vCoord = i / (numRings - 1);

        for (let j = 0; j <= radialSegments; j++) {
          const uCoord = j / radialSegments;
          const [vx, vy, vz] = evalCircleU(pv, tv, j);

          const tL = ss(yLumbar - blendH, yLumbar + blendH, vy);
          const tT = ss(yThorax - blendH, yThorax + blendH, vy);
          const wPelvis = 1 - tL;
          const wThorax = tT;
          const wLumbar = Math.max(0, 1 - wPelvis - wThorax);

          positions.push(vx, vy, vz);
          uvs.push(uCoord, vCoord);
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

      const normals = geometry.attributes.normal;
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
      geometry.userData.inspectorGrid = {
        numRings,
        radialSegments,
        colOffset: Math.round(radialSegments * 0.25),
      };

      return {
        geometry,
        restPositions: new Float32Array(positions),
        skinWeights: new Float32Array(skinWeights),
        yLumbar,
        yThorax,
        numRings,
        radialSegments,
      };
    }

  buildMesh(THREE, human, opts = {}) {
      const built = this.buildGeometry(THREE, human, opts);
      const part = opts.part || this.meta.part || 'torso';
      const isHead = part === 'head';
      const mesh = new THREE.Mesh(built.geometry, human.limbMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = isHead ? 'head_sculpted' : 'torso_unified';
      mesh.userData.isUnifiedTorso = !isHead;
      mesh.userData.isBezierTorso = !isHead;
      mesh.userData.isBezierHead = isHead;
      if (isHead) mesh.userData.jointName = 'head';
      mesh.userData.restPositions = built.restPositions;
      mesh.userData.skinWeights = built.skinWeights;
      mesh.userData.yLumbar = built.yLumbar;
      mesh.userData.yThorax = built.yThorax;
      mesh.userData.numRings = built.numRings;
      mesh.userData.radialSegments = built.radialSegments;
      mesh.userData.pickJointFn = isHead
        ? (() => 'head')
        : ((hit) => {
            const v = hit && hit.uv ? hit.uv.y : 0.5;
            if (v < 0.34) return 'pelvis';
            if (v < 0.62) return 'lumbar';
            return 'thorax';
          });
      return mesh;
    }

  toCompactJSON() {
      const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
      return {
        type: 'torso-bezier-v1',
        rows: this.rows,
        cols: this.cols,
        meta: {
          part: this.meta.part || 'torso',
          yLumbar: r4(this.meta.yLumbar),
          yThorax: r4(this.meta.yThorax),
          baseSquareness: r4(this.meta.baseSquareness),
        },
        poles: {
          bot: [r4(this.points[0][0][1]), r4(this.points[0][0][2])],
          top: [r4(this.points[12][0][1]), r4(this.points[12][0][2])],
        },
        rings: this.points.slice(1, 12).map((row) => row.map((p) => [r4(p[0]), r4(p[1]), r4(p[2])])),
      };
    }
  static fromCompactJSON(data) {
    if (!data) return null;
    if (Array.isArray(data.points)) {
      return new TorsoBezierSurface(data.points, data.meta || {});
    }
    if (Array.isArray(data.rings) && data.rings.length === 11 && data.poles) {
      const bot = [0, data.poles.bot[0], data.poles.bot[1]];
      const top = [0, data.poles.top[0], data.poles.top[1]];
      const pts = [
        Array.from({ length: 7 }, () => [...bot]),
        ...TorsoBezierSurface.clonePoints(data.rings),
        Array.from({ length: 7 }, () => [...top]),
      ];
      return new TorsoBezierSurface(pts, data.meta || {});
    }
    return null;
  }

  exportAsCode() {
    const compact = this.toCompactJSON();
    return `// Pasteable TorsoBezierSurface preset\nconst TORSO_BEZIER_PRESET = ${JSON.stringify(compact)};\n`;
  }

  updateMeshInPlace(mesh, human, opts = {}) {
      if (!mesh || !mesh.geometry) return false;
      const samplesPerVPatch = Math.max(6, opts.samplesPerVPatch || 16);
      const samplesPerUPatch = Math.max(6, opts.samplesPerUPatch || 10);
      const numRings = TorsoBezierSurface.V_PATCHES * samplesPerVPatch + 1;
      const radialSegments = 4 * samplesPerUPatch;
      const ringStride = radialSegments + 1;

      const posAttr = mesh.geometry.attributes.position;
      if (!posAttr || posAttr.count !== numRings * ringStride) return false;

      const sq = human?.shapeOptions?.squareness !== undefined ? human.shapeOptions.squareness : this.meta.baseSquareness;
      const pts = this.getEffectivePoints(sq);
      const yLumbar = this.meta.yLumbar;
      const yThorax = this.meta.yThorax;
      const ss = SquircleSurface.smoothstep;
      const blendH = 0.075;

      const out = posAttr.array;
      const rest = mesh.userData.restPositions;
      const weights = mesh.userData.skinWeights;

      const evalCircleU = (pv, tv, j) => {
        const seg = j % radialSegments;
        const q = Math.floor(seg / samplesPerUPatch);
        const localT = (seg % samplesPerUPatch) / samplesPerUPatch;
        if (q === 0) return this.evaluatePatch(pts, pv, 0, tv, 1 - localT, false);
        if (q === 1) return this.evaluatePatch(pts, pv, 0, tv, localT, true);
        if (q === 2) return this.evaluatePatch(pts, pv, 1, tv, localT, true);
        return this.evaluatePatch(pts, pv, 1, tv, 1 - localT, false);
      };

      let k = 0;
      for (let i = 0; i < numRings; i++) {
        const pv = i === numRings - 1 ? 3 : Math.floor(i / samplesPerVPatch);
        const tv = i === numRings - 1 ? 1 : (i % samplesPerVPatch) / samplesPerVPatch;
        for (let j = 0; j <= radialSegments; j++) {
          const [vx, vy, vz] = evalCircleU(pv, tv, j);
          const i3 = k * 3;
          out[i3] = vx;
          out[i3 + 1] = vy;
          out[i3 + 2] = vz;
          if (rest) {
            rest[i3] = vx;
            rest[i3 + 1] = vy;
            rest[i3 + 2] = vz;
          }
          if (weights) {
            const tL = ss(yLumbar - blendH, yLumbar + blendH, vy);
            const tT = ss(yThorax - blendH, yThorax + blendH, vy);
            const wPelvis = 1 - tL;
            const wThorax = tT;
            weights[i3] = wPelvis;
            weights[i3 + 1] = Math.max(0, 1 - wPelvis - wThorax);
            weights[i3 + 2] = wThorax;
          }
          k++;
        }
      }

      posAttr.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      const normals = mesh.geometry.attributes.normal;
      for (let i = 0; i < numRings; i++) {
        if (i === 0 || i === numRings - 1) {
          const ny = i === 0 ? -1 : 1;
          for (let j = 0; j <= radialSegments; j++) normals.setXYZ(i * ringStride + j, 0, ny, 0);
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
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
      return true;
    }

  static getRowGroup(r) {
      if (r <= 1) return [0, 1];
      if (r <= 4) return [2, 3, 4];
      if (r <= 7) return [5, 6, 7];
      if (r <= 10) return [8, 9, 10];
      return [11, 12];
    }

  static getColGroup(c) {
      if (c <= 1) return [0, 1];
      if (c <= 4) return [2, 3, 4];
      return [5, 6];
    }

  rotateTangentBar(THREE, r, c, worldAxisLocal, angleRad, opts = {}) {
        return this.rotateControl(THREE, r, c, worldAxisLocal, angleRad, opts);
      }
  static getSeamPivot(r, c) {
      const rSeam = r <= 1 ? 0 : (r <= 4 ? 3 : (r <= 7 ? 6 : (r <= 10 ? 9 : 12)));
      const cSeam = c <= 1 ? 0 : (c <= 4 ? 3 : 6);
      return { rSeam, cSeam };
    }

  static canRotateAt(r, c, planeKey = 'tangent', selectionMode = 'point') {
        if (selectionMode !== 'point') return false;
        const role = TorsoBezierSurface.getControlRole(r, c);
        const isCenterline = role.cSeam === 0 || role.cSeam === 6;
        if (role.kind === 'middle') {
          return isCenterline ? (planeKey === 'profile' || planeKey === 'x') : true;
        }
        if (role.kind === 'vertSide' || role.kind === 'horizSide') {
          return !isCenterline && planeKey === 'tangent';
        }
        if (role.kind === 'poleRing') {
          return !isCenterline && c === 3 && planeKey === 'ring';
        }
        return false;
      }
  static getControlRole(r, c) {
        if (r === 0 || r === 12) {
          return { kind: 'pole', rSeam: r, cSeam: 0, sr: 0, sc: 0 };
        }
        if (r === 1 || r === 11) {
          const cSeam = c <= 1 ? 0 : (c <= 4 ? 3 : 6);
          return { kind: 'poleRing', rSeam: r === 1 ? 0 : 12, cSeam, sr: r === 1 ? 1 : -1, sc: c - cSeam };
        }
        const rSeam = r <= 4 ? 3 : (r <= 7 ? 6 : 9);
        const cSeam = c <= 1 ? 0 : (c <= 4 ? 3 : 6);
        const sr = r - rSeam;
        const sc = c - cSeam;
        if (sr === 0 && sc === 0) return { kind: 'middle', rSeam, cSeam, sr: 0, sc: 0 };
        if (sr !== 0 && sc === 0) return { kind: 'vertSide', rSeam, cSeam, sr, sc: 0 };
        if (sr === 0 && sc !== 0) return { kind: 'horizSide', rSeam, cSeam, sr: 0, sc };
        return { kind: 'corner', rSeam, cSeam, sr, sc };
      }

  getFrameBasis(THREE, r, c, side = 1) {
        const role = TorsoBezierSurface.getControlRole(r, c);
        const P = this.points;
        const rSeam = role.rSeam;
        const cSeam = role.cSeam;
        const effSide = (cSeam === 0 || cSeam === 6 || r === 0 || r === 12) ? 1 : (side < 0 ? -1 : 1);

        const getPt = (rr, cc) => {
          const pt = P[Math.max(0, Math.min(this.rows - 1, rr))][Math.max(0, Math.min(this.cols - 1, cc))];
          return new THREE.Vector3(effSide * pt[0], pt[1], pt[2]);
        };

        const center = getPt(rSeam, cSeam);
        const rLo = Math.max(0, rSeam - 1);
        const rHi = Math.min(this.rows - 1, rSeam + 1);
        const vRaw = getPt(rHi, cSeam).sub(getPt(rLo, cSeam));
        if (vRaw.lengthSq() < 1e-8) vRaw.set(0, 1, 0);
        const vHat = vRaw.clone().normalize();

        let uRaw;
        if (cSeam === 0) {
          uRaw = new THREE.Vector3(1, 0, 0);
        } else if (cSeam === 6) {
          uRaw = new THREE.Vector3(-1, 0, 0);
        } else {
          uRaw = getPt(rSeam, 4).sub(getPt(rSeam, 2));
          if (effSide < 0) uRaw.negate();
          if (uRaw.lengthSq() < 1e-8) uRaw.set(0, 0, -effSide);
        }

        const uHat = uRaw.clone().addScaledVector(vHat, -uRaw.dot(vHat));
        if (uHat.lengthSq() < 1e-8) {
          uHat.set(cSeam === 0 ? 1 : (cSeam === 6 ? -1 : 0), 0, cSeam === 3 ? -effSide : 0);
          uHat.addScaledVector(vHat, -uHat.dot(vHat));
        }
        uHat.normalize();

        const nHat = new THREE.Vector3().crossVectors(uHat, vHat).normalize();
        const outwardHint = cSeam === 0
          ? new THREE.Vector3(0, 0, 1)
          : (cSeam === 6 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(effSide, 0, 0));
        if (nHat.dot(outwardHint) < 0) {
          nHat.negate();
          uHat.negate();
        }

        return { role, center, effSide, uHat, vHat, nHat };
      }

  rotateControl(THREE, r, c, worldAxisLocal, angleRad, opts = {}) {
        if (!THREE || !Math.abs(angleRad)) return false;
        const role = TorsoBezierSurface.getControlRole(r, c);
        if (role.kind === 'pole' || role.kind === 'corner') return false;

        const P = this.points;
        const rSeam = role.rSeam;
        const cSeam = role.cSeam;
        const rGrp = TorsoBezierSurface.getRowGroup(r);
        const cGrp = TorsoBezierSurface.getColGroup(c);
        const isCenterline = cSeam === 0 || cSeam === 6;
        const parallelTangents = opts.parallelTangents !== false;
        const axis = worldAxisLocal.clone().normalize();

        if (role.kind === 'poleRing') {
          if (isCenterline || c !== 3) return false;
          const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, Math.sign(axis.y) || 1, 0), angleRad * (axis.y < 0 ? -1 : 1));
          const piv = new THREE.Vector3(...P[r][3]);
          for (const cc of [2, 4]) {
            const v = new THREE.Vector3(...P[r][cc]).sub(piv).applyQuaternion(q).add(piv);
            P[r][cc][0] = Math.max(0.002, v.x);
            P[r][cc][1] = piv.y;
            P[r][cc][2] = v.z;
          }
          return true;
        }

        if (role.kind === 'middle') {
          if (isCenterline) {
            if (Math.abs(axis.x) < 0.7) return false;
            axis.set(Math.sign(axis.x), 0, 0);
          }
          const q = new THREE.Quaternion().setFromAxisAngle(axis, angleRad);
          const pivot = new THREE.Vector3(...P[rSeam][cSeam]);
          for (const rr of rGrp) {
            for (const cc of cGrp) {
              const v = new THREE.Vector3(...P[rr][cc]).sub(pivot).applyQuaternion(q).add(pivot);
              P[rr][cc][0] = (cc === 0 || cc === 6) ? 0 : Math.max(0.002, v.x);
              P[rr][cc][1] = v.y;
              P[rr][cc][2] = v.z;
            }
            if (isCenterline) {
              const cEdge = cSeam;
              const cAdj = cSeam === 0 ? 1 : 5;
              P[rr][cEdge][0] = 0;
              P[rr][cEdge][1] = P[rr][cAdj][1];
              P[rr][cEdge][2] = P[rr][cAdj][2];
            }
          }
          return true;
        }

        if (isCenterline || !parallelTangents) return false;

        if (role.kind === 'vertSide') {
          const q = new THREE.Quaternion().setFromAxisAngle(axis, angleRad);
          for (const rr of [rSeam - 1, rSeam, rSeam + 1]) {
            const piv = new THREE.Vector3(...P[rr][3]);
            for (const cc of [2, 4]) {
              const v = new THREE.Vector3(...P[rr][cc]).sub(piv).applyQuaternion(q).add(piv);
              P[rr][cc][0] = Math.max(0.002, v.x);
              P[rr][cc][1] = v.y;
              P[rr][cc][2] = v.z;
            }
          }
          return true;
        }

        if (role.kind === 'horizSide') {
          const q = new THREE.Quaternion().setFromAxisAngle(axis, angleRad);
          for (const cc of [2, 3, 4]) {
            const piv = new THREE.Vector3(...P[rSeam][cc]);
            for (const rr of [rSeam - 1, rSeam + 1]) {
              const v = new THREE.Vector3(...P[rr][cc]).sub(piv).applyQuaternion(q).add(piv);
              P[rr][cc][0] = Math.max(0.002, v.x);
              P[rr][cc][1] = v.y;
              P[rr][cc][2] = v.z;
            }
          }
          return true;
        }

        return false;
      }

  scaleEdgeSpread(r, c, scaleFactor = 1.0, opts = {}) {
        const f = Math.max(0.15, Math.min(2.5, Number(scaleFactor) || 1.0));
        if (Math.abs(f - 1.0) < 1e-5) return false;
        const role = TorsoBezierSurface.getControlRole(r, c);
        if (role.kind === 'pole') return false;

        const P = this.points;
        const rSeam = role.rSeam;
        const cSeam = role.cSeam;
        const isCenterline = cSeam === 0 || cSeam === 6;
        const cAdj = cSeam === 0 ? 1 : (cSeam === 6 ? 5 : null);

        const scaleAlongCol = (rr, ccCenter, ccA, ccB) => {
          const ctr = P[rr][ccCenter];
          P[rr][ccA][0] = Math.max(0.002, ctr[0] + (P[rr][ccA][0] - ctr[0]) * f);
          P[rr][ccA][1] = ctr[1] + (P[rr][ccA][1] - ctr[1]) * f;
          P[rr][ccA][2] = ctr[2] + (P[rr][ccA][2] - ctr[2]) * f;
          P[rr][ccB][0] = Math.max(0.002, ctr[0] + (P[rr][ccB][0] - ctr[0]) * f);
          P[rr][ccB][1] = ctr[1] + (P[rr][ccB][1] - ctr[1]) * f;
          P[rr][ccB][2] = ctr[2] + (P[rr][ccB][2] - ctr[2]) * f;
        };

        const scaleAlongRow = (cc, rrCenter, rrA, rrB) => {
          const ctr = P[rrCenter][cc];
          P[rrA][cc][0] = cc === 0 || cc === 6 ? 0 : Math.max(0.002, ctr[0] + (P[rrA][cc][0] - ctr[0]) * f);
          P[rrA][cc][1] = ctr[1] + (P[rrA][cc][1] - ctr[1]) * f;
          P[rrA][cc][2] = ctr[2] + (P[rrA][cc][2] - ctr[2]) * f;
          P[rrB][cc][0] = cc === 0 || cc === 6 ? 0 : Math.max(0.002, ctr[0] + (P[rrB][cc][0] - ctr[0]) * f);
          P[rrB][cc][1] = ctr[1] + (P[rrB][cc][1] - ctr[1]) * f;
          P[rrB][cc][2] = ctr[2] + (P[rrB][cc][2] - ctr[2]) * f;
        };

        if (role.kind === 'poleRing') {
          if (isCenterline) {
            P[r][cAdj][0] = Math.max(0.004, P[r][cAdj][0] * f);
          } else {
            scaleAlongCol(r, 3, 2, 4);
          }
          return true;
        }

        if (role.kind === 'vertSide') {
          if (isCenterline) {
            P[r][cAdj][0] = Math.max(0.004, P[r][cAdj][0] * f);
          } else {
            scaleAlongCol(r, 3, 2, 4);
          }
          return true;
        }

        if (role.kind === 'horizSide') {
          if (isCenterline) {
            scaleAlongRow(cSeam, rSeam, rSeam - 1, rSeam + 1);
            scaleAlongRow(cAdj, rSeam, rSeam - 1, rSeam + 1);
          } else {
            scaleAlongRow(c, rSeam, rSeam - 1, rSeam + 1);
          }
          return true;
        }

        if (role.kind === 'corner' || role.kind === 'middle') {
          if (isCenterline) {
            for (const rr of [rSeam - 1, rSeam, rSeam + 1]) {
              P[rr][cAdj][0] = Math.max(0.004, P[rr][cAdj][0] * f);
            }
            scaleAlongRow(cSeam, rSeam, rSeam - 1, rSeam + 1);
            scaleAlongRow(cAdj, rSeam, rSeam - 1, rSeam + 1);
          } else {
            for (const rr of [rSeam - 1, rSeam, rSeam + 1]) {
              scaleAlongCol(rr, 3, 2, 4);
            }
            for (const cc of [2, 3, 4]) {
              scaleAlongRow(cc, rSeam, rSeam - 1, rSeam + 1);
            }
          }
          return true;
        }
        return false;
      }

  static get DEFAULT_PRESET() {
      return {
        type: 'torso-bezier-v1',
        rows: 13,
        cols: 7,
        meta: { yLumbar: 0.0605, yThorax: 0.2205, baseSquareness: 0.3 },
        poles: { bot: [-0.0775, 0.0293], top: [0.5545, 0] },
        rings: [
          [[0, -0.0775, 0.0899], [0.0262, -0.0775, 0.1123], [0.0795, -0.0775, 0.0351], [0.1425, -0.0775, -0.0527], [0.1719, -0.0775, -0.0936], [0.0862, -0.0775, -0.1622], [0, -0.0775, -0.1622]],
          [[0, -0.0258, 0.0754], [0.0336, 0.0171, 0.0931], [0.195, -0.0279, 0.0538], [0.1766, 0.015, -0.0183], [0.1938, -0.0074, -0.1023], [0.1686, 0.0324, -0.1223], [0, 0.0324, -0.1223]],
          [[0, 0.0551, 0.0925], [0.0818, 0.0502, 0.093], [0.1515, 0.087, 0.0615], [0.1671, 0.09, -0.0079], [0.1668, 0.0805, -0.0831], [0.1072, 0.0837, -0.1057], [0, 0.0837, -0.1057]],
          [[0, 0.1025, 0.0911], [0.1002, 0.105, 0.1071], [0.1494, 0.1742, 0.0641], [0.1467, 0.1703, -0.0002], [0.1439, 0.1663, -0.0644], [0.0746, 0.1316, -0.0902], [0, 0.1316, -0.0902]],
          [[0, 0.1625, 0.0889], [0.1166, 0.1471, 0.098], [0.1339, 0.1795, 0.0676], [0.1331, 0.1888, 0.0377], [0.1309, 0.1918, -0.0436], [0.122, 0.1878, -0.0672], [0, 0.1878, -0.0672]],
          [[0, 0.2093, 0.0874], [0.133, 0.2058, 0.0953], [0.1334, 0.2332, 0.0641], [0.1323, 0.2423, 0.027], [0.1302, 0.2476, -0.0537], [0.1335, 0.2419, -0.0744], [0, 0.2419, -0.0744]],
          [[0, 0.2981, 0.0768], [0.1265, 0.2749, 0.0948], [0.123, 0.2873, 0.0711], [0.1319, 0.2999, 0.0284], [0.1294, 0.3033, -0.0638], [0.1449, 0.2961, -0.0816], [0, 0.2961, -0.0816]],
          [[0, 0.3001, 0.1109], [0.1945, 0.3039, 0.1114], [0.1541, 0.3412, 0.083], [0.1512, 0.3381, 0.004], [0.1483, 0.3356, -0.0881], [0.1698, 0.3517, -0.0794], [0, 0.3592, -0.0808]],
          [[0, 0.4026, 0.1005], [0.2019, 0.4028, 0.0862], [0.1818, 0.4242, 0.094], [0.1788, 0.4124, -0.0049], [0.1709, 0.4041, -0.0941], [0.1782, 0.4135, -0.0911], [0, 0.4117, -0.0797]],
          [[0, 0.5053, 0.085], [0.1469, 0.4644, 0.1011], [0.1997, 0.4799, 0.0705], [0.1933, 0.4656, -0.0045], [0.188, 0.4534, -0.0569], [0.1907, 0.5031, -0.1108], [0, 0.4757, -0.0863]],
          [[0, 0.5545, 0.0109], [0.2868, 0.5545, 0.0269], [0.2451, 0.5545, 0.0502], [0.31, 0.5545, -0.0157], [0.2879, 0.5545, -0.0316], [0.2518, 0.5545, -0.1239], [0, 0.5545, -0.0744]]
        ]
      };
    }

  static createDefault() {
      return TorsoBezierSurface.fromCompactJSON(TorsoBezierSurface.DEFAULT_PRESET);
    }

  static _smallestEigenvector3x3(cov) {
      // Symmetric 3x3 Jacobi eigensolver returning unit eigenvector for smallest eigenvalue
      const A = [
        [cov[0], cov[1], cov[2]],
        [cov[1], cov[3], cov[4]],
        [cov[2], cov[4], cov[5]]
      ];
      const V = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1]
      ];
      for (let iter = 0; iter < 18; iter++) {
        let p = 0, q = 1, maxOff = Math.abs(A[0][1]);
        if (Math.abs(A[0][2]) > maxOff) { maxOff = Math.abs(A[0][2]); p = 0; q = 2; }
        if (Math.abs(A[1][2]) > maxOff) { maxOff = Math.abs(A[1][2]); p = 1; q = 2; }
        if (maxOff < 1e-12) break;
        const app = A[p][p], aqq = A[q][q], apq = A[p][q];
        const tau = (aqq - app) / (2 * apq);
        const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;
        A[p][p] = app - t * apq;
        A[q][q] = aqq + t * apq;
        A[p][q] = 0;
        A[q][p] = 0;
        for (let r = 0; r < 3; r++) {
          if (r !== p && r !== q) {
            const arp = A[r][p], arq = A[r][q];
            A[r][p] = A[p][r] = c * arp - s * arq;
            A[r][q] = A[q][r] = s * arp + c * arq;
          }
          const vrp = V[r][p], vrq = V[r][q];
          V[r][p] = c * vrp - s * vrq;
          V[r][q] = s * vrp + c * vrq;
        }
      }
      let minIdx = 0;
      if (A[1][1] < A[minIdx][minIdx]) minIdx = 1;
      if (A[2][2] < A[minIdx][minIdx]) minIdx = 2;
      const nx = V[0][minIdx], ny = V[1][minIdx], nz = V[2][minIdx];
      const len = Math.hypot(nx, ny, nz) || 1;
      return [nx / len, ny / len, nz / len];
    }

  static _solve4x4(M, b) {
      const A = M.map((row, i) => [...row, b[i]]);
      for (let col = 0; col < 4; col++) {
        let piv = col;
        for (let r = col + 1; r < 4; r++) {
          if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
        }
        if (Math.abs(A[piv][col]) < 1e-10) return null;
        if (piv !== col) {
          const tmp = A[col]; A[col] = A[piv]; A[piv] = tmp;
        }
        const div = A[col][col];
        for (let c = col; c < 5; c++) A[col][c] /= div;
        for (let r = 0; r < 4; r++) {
          if (r === col) continue;
          const f = A[r][col];
          for (let c = col; c < 5; c++) A[r][c] -= f * A[col][c];
        }
      }
      return [A[0][4], A[1][4], A[2][4], A[3][4]];
    }

  flattenAllFrames() {
      const P = this.points;
      const clamp = (lo, hi, v) => Math.max(lo, Math.min(hi, v));
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const norm = (v) => {
        const l = Math.hypot(v[0], v[1], v[2]) || 1;
        return [v[0] / l, v[1] / l, v[2] / l];
      };
      const cross = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0]
      ];

      // 1. Centerline frames (cSeam = 0 front, cSeam = 6 back)
      for (const rSeam of [3, 6, 9]) {
        for (const [cSeam, cAdj] of [[0, 1], [6, 5]]) {
          const rows = [rSeam - 1, rSeam, rSeam + 1];
          const yz = rows.map((rr) => [
            0.5 * (P[rr][cSeam][1] + P[rr][cAdj][1]),
            0.5 * (P[rr][cSeam][2] + P[rr][cAdj][2])
          ]);
          const cy = (yz[0][0] + yz[1][0] + yz[2][0]) / 3;
          const cz = (yz[0][1] + yz[1][1] + yz[2][1]) / 3;
          let syy = 0, syz = 0, szz = 0;
          for (const [y, z] of yz) {
            const dy = y - cy, dz = z - cz;
            syy += dy * dy; syz += dy * dz; szz += dz * dz;
          }
          const ang = 0.5 * Math.atan2(2 * syz, syy - szz);
          let vy = Math.cos(ang), vz = Math.sin(ang);
          if (vy * (yz[2][0] - yz[0][0]) + vz * (yz[2][1] - yz[0][1]) < 0) {
            vy = -vy; vz = -vz;
          }

          const ts = yz.map(([y, z]) => (y - cy) * vy + (z - cz) * vz);
          const xs = rows.map((rr) => P[rr][cAdj][0]);
          const tMean = (ts[0] + ts[1] + ts[2]) / 3;
          const xMean = (xs[0] + xs[1] + xs[2]) / 3;
          let num = 0, den = 0;
          for (let i = 0; i < 3; i++) {
            num += (ts[i] - tMean) * (xs[i] - xMean);
            den += (ts[i] - tMean) * (ts[i] - tMean);
          }
          const slope = den > 1e-10 ? num / den : 0;

          rows.forEach((rr, i) => {
            const py = cy + ts[i] * vy;
            const pz = cz + ts[i] * vz;
            const px = Math.max(0.004, xMean + slope * (ts[i] - tMean));
            P[rr][cSeam][0] = 0;
            P[rr][cSeam][1] = py;
            P[rr][cSeam][2] = pz;
            P[rr][cAdj][0] = px;
            P[rr][cAdj][1] = py;
            P[rr][cAdj][2] = pz;
          });
        }
      }

      // 2. Lateral 9-point frames (rSeam = 3, 6, 9; cSeam = 3)
      for (const rSeam of [3, 6, 9]) {
        const pts9 = [];
        for (let sr = -1; sr <= 1; sr++) {
          const row = [];
          for (let sc = -1; sc <= 1; sc++) {
            const p = P[rSeam + sr][3 + sc];
            row.push([p[0], p[1], p[2]]);
          }
          pts9.push(row);
        }

        const C = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) {
            C[0] += pts9[i][j][0]; C[1] += pts9[i][j][1]; C[2] += pts9[i][j][2];
          }
        }
        C[0] /= 9; C[1] /= 9; C[2] /= 9;

        const cov = [0, 0, 0, 0, 0, 0];
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) {
            const dx = pts9[i][j][0] - C[0];
            const dy = pts9[i][j][1] - C[1];
            const dz = pts9[i][j][2] - C[2];
            cov[0] += dx * dx; cov[1] += dx * dy; cov[2] += dx * dz;
            cov[3] += dy * dy; cov[4] += dy * dz; cov[5] += dz * dz;
          }
        }

        let nHat = TorsoBezierSurface._smallestEigenvector3x3(cov);
        if (dot(nHat, [C[0], 0, C[2]]) < 0) nHat = [-nHat[0], -nHat[1], -nHat[2]];

        const proj = (p) => {
          const d = (p[0] - C[0]) * nHat[0] + (p[1] - C[1]) * nHat[1] + (p[2] - C[2]) * nHat[2];
          return [p[0] - d * nHat[0], p[1] - d * nHat[1], p[2] - d * nHat[2]];
        };
        const Q = pts9.map((row) => row.map(proj));

        const vRaw = [Q[2][1][0] - Q[0][1][0], Q[2][1][1] - Q[0][1][1], Q[2][1][2] - Q[0][1][2]];
        const vLenSq = vRaw[0] * vRaw[0] + vRaw[1] * vRaw[1] + vRaw[2] * vRaw[2];
        const vHat = norm(vLenSq > 1e-8 ? vRaw : [0, 1, 0]);
        const uHat = norm(cross(vHat, nHat));

        const uv = Q.map((row) => row.map((p) => [
          (p[0] - C[0]) * uHat[0] + (p[1] - C[1]) * uHat[1] + (p[2] - C[2]) * uHat[2],
          (p[0] - C[0]) * vHat[0] + (p[1] - C[1]) * vHat[1] + (p[2] - C[2]) * vHat[2]
        ]));

        const dL = Math.hypot(uv[1][0][0] - uv[1][1][0], uv[1][0][1] - uv[1][1][1]);
        const dR = Math.hypot(uv[1][2][0] - uv[1][1][0], uv[1][2][1] - uv[1][1][1]);
        const dB = Math.hypot(uv[0][1][0] - uv[1][1][0], uv[0][1][1] - uv[1][1][1]);
        const dT = Math.hypot(uv[2][1][0] - uv[1][1][0], uv[2][1][1] - uv[1][1][1]);
        const s = clamp(0.18, 0.82, dL / Math.max(1e-6, dL + dR));
        const t = clamp(0.18, 0.82, dB / Math.max(1e-6, dB + dT));
        const sVals = [0, s, 1];
        const tVals = [0, t, 1];

        const ATA = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
        const ATbu = [0, 0, 0, 0];
        const ATbv = [0, 0, 0, 0];

        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) {
            const si = sVals[j], ti = tVals[i];
            const w = [(1 - si) * (1 - ti), si * (1 - ti), (1 - si) * ti, si * ti];
            const [uVal, vVal] = uv[i][j];
            for (let a = 0; a < 4; a++) {
              ATbu[a] += w[a] * uVal;
              ATbv[a] += w[a] * vVal;
              for (let b = 0; b < 4; b++) ATA[a][b] += w[a] * w[b];
            }
          }
        }

        const cu = TorsoBezierSurface._solve4x4(ATA, ATbu);
        const cv = TorsoBezierSurface._solve4x4(ATA, ATbv);
        if (cu && cv) {
          for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 3; j++) {
              const si = sVals[j], ti = tVals[i];
              const w = [(1 - si) * (1 - ti), si * (1 - ti), (1 - si) * ti, si * ti];
              const uOut = w[0] * cu[0] + w[1] * cu[1] + w[2] * cu[2] + w[3] * cu[3];
              const vOut = w[0] * cv[0] + w[1] * cv[1] + w[2] * cv[2] + w[3] * cv[3];
              const pt = P[rSeam - 1 + i][2 + j];
              pt[0] = Math.max(0.002, C[0] + uOut * uHat[0] + vOut * vHat[0]);
              pt[1] = C[1] + uOut * uHat[1] + vOut * vHat[1];
              pt[2] = C[2] + uOut * uHat[2] + vOut * vHat[2];
            }
          }
        }
      }

      // 3. Keep top & bottom pole rings flat and collinear across seams
      for (const [poleR, adjR] of [[0, 1], [12, 11]]) {
        const py = P[poleR][0][1];
        const pz = P[poleR][0][2];
        for (let c = 0; c < this.cols; c++) {
          P[poleR][c][0] = 0;
          P[poleR][c][1] = py;
          P[poleR][c][2] = pz;
          P[adjR][c][1] = py;
        }
        P[adjR][0][0] = 0; P[adjR][1][2] = P[adjR][0][2];
        P[adjR][6][0] = 0; P[adjR][5][2] = P[adjR][6][2];
        // Make lateral pole-ring [c=2,3,4] collinear in XZ across c=3
        const dL = Math.hypot(P[adjR][2][0] - P[adjR][3][0], P[adjR][2][2] - P[adjR][3][2]);
        const dR = Math.hypot(P[adjR][4][0] - P[adjR][3][0], P[adjR][4][2] - P[adjR][3][2]);
        const ux = P[adjR][4][0] - P[adjR][2][0];
        const uz = P[adjR][4][2] - P[adjR][2][2];
        const uLen = Math.hypot(ux, uz);
        if (uLen > 1e-6) {
          const s = clamp(0.18, 0.82, dL / Math.max(1e-6, dL + dR));
          const cx = 0.5 * (P[adjR][3][0] + 0.5 * (P[adjR][2][0] + P[adjR][4][0]));
          const cz = 0.5 * (P[adjR][3][2] + 0.5 * (P[adjR][2][2] + P[adjR][4][2]));
          const half = uLen * 0.5;
          const tx = ux / uLen, tz = uz / uLen;
          P[adjR][2][0] = Math.max(0.002, cx - tx * half);
          P[adjR][2][2] = cz - tz * half;
          P[adjR][4][0] = Math.max(0.002, cx + tx * half);
          P[adjR][4][2] = cz + tz * half;
          P[adjR][3][0] = Math.max(0.002, P[adjR][2][0] + (P[adjR][4][0] - P[adjR][2][0]) * s);
          P[adjR][3][2] = P[adjR][2][2] + (P[adjR][4][2] - P[adjR][2][2]) * s;
        }
      }
      return true;
    }

  static fromHeadMesh(THREE, human) {
        if (typeof HeadBuilder === 'undefined') return null;
        const savedSq = human.shapeOptions?.squareness ?? 0.30;
        const baseSq = TorsoBezierSurface.BASE_SQUARENESS;
        if (human.shapeOptions) human.shapeOptions.squareness = baseSq;

        let tmpMesh;
        human._bypassBezierHead = true;
        try {
          tmpMesh = HeadBuilder.buildHeadMesh(THREE, human);
        } finally {
          human._bypassBezierHead = false;
          if (human.shapeOptions) human.shapeOptions.squareness = savedSq;
        }

        tmpMesh.updateMatrix();
        const geo = tmpMesh.geometry;
        const pos = geo.attributes.position;
        const gridInfo = geo.userData?.inspectorGrid || { numRings: 96, radialSegments: 72 };
        const numRings = gridInfo.numRings || 96;
        const radialSegments = gridInfo.radialSegments || 72;
        const stride = radialSegments + 1;

        const vTmp = new THREE.Vector3();
        const getV = (ri, ji) => {
          const idx = ri * stride + ji;
          vTmp.fromBufferAttribute(pos, idx).applyMatrix4(tmpMesh.matrix);
          return [vTmp.x, vTmp.y, vTmp.z];
        };

        const sampleSurface = (f, theta) => {
          const uRing = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * Math.max(0, Math.min(1, f))))) / Math.PI;
          const iFloat = uRing * (numRings - 1);
          const i0 = Math.max(0, Math.min(numRings - 2, Math.floor(iFloat)));
          const i1 = i0 + 1;
          const ty = iFloat - i0;

          let normTheta = theta % (Math.PI * 2);
          if (normTheta < 0) normTheta += Math.PI * 2;
          const uFloat = (normTheta / (Math.PI * 2)) * radialSegments;
          const j0 = Math.floor(uFloat) % radialSegments;
          const j1 = (j0 + 1) % radialSegments;
          const tu = uFloat - Math.floor(uFloat);

          const a = getV(i0, j0);
          const b = getV(i0, j1);
          const c = getV(i1, j0);
          const d = getV(i1, j1);
          const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
          return lerp(lerp(a, b, tu), lerp(c, d, tu), ty);
        };

        const fSeams = [0.0, 0.25, 0.50, 0.75, 1.0];
        const rowFracs = [];
        for (let pv = 0; pv < 4; pv++) {
          const fa = fSeams[pv], fb = fSeams[pv + 1];
          if (pv === 0) rowFracs.push(fa);
          rowFracs.push(fa + (fb - fa) / 3);
          rowFracs.push(fa + (2 * (fb - fa)) / 3);
          rowFracs.push(fb);
        }

        const ringFitted = rowFracs.map((f, rIdx) => {
          if (rIdx === 0 || rIdx === 12) {
            const p = getV(rIdx === 0 ? 0 : (numRings - 1), 0);
            return Array.from({ length: 7 }, () => [0, p[1], p[2]]);
          }
          const fitQuarter = (thetaStart, thetaEnd) => {
            const q0 = sampleSurface(f, thetaStart);
            const q1 = sampleSurface(f, thetaStart + (thetaEnd - thetaStart) / 3);
            const q2 = sampleSurface(f, thetaStart + (2 * (thetaEnd - thetaStart)) / 3);
            const q3 = sampleSurface(f, thetaEnd);
            return TorsoBezierSurface._invertCubicFromThirds(q0, q1, q2, q3);
          };
          const frontSeg = fitQuarter(Math.PI * 0.5, 0);
          const backSeg = fitQuarter(0, -Math.PI * 0.5);
          const row = [
            [0, frontSeg[0][1], frontSeg[0][2]],
            frontSeg[1],
            frontSeg[2],
            [
              0.5 * (frontSeg[3][0] + backSeg[0][0]),
              0.5 * (frontSeg[3][1] + backSeg[0][1]),
              0.5 * (frontSeg[3][2] + backSeg[0][2])
            ],
            backSeg[1],
            backSeg[2],
            [0, backSeg[3][1], backSeg[3][2]]
          ];
          row[0][1] = row[1][1]; row[0][2] = row[1][2];
          row[6][1] = row[5][1]; row[6][2] = row[5][2];
          for (let k = 0; k < 3; k++) {
            const dAvg = 0.5 * ((row[3][k] - row[2][k]) + (row[4][k] - row[3][k]));
            row[2][k] = row[3][k] - dAvg;
            row[4][k] = row[3][k] + dAvg;
          }
          return row;
        });

        const grid = Array.from({ length: 13 }, () => Array.from({ length: 7 }, () => [0, 0, 0]));
        for (let c = 0; c < 7; c++) {
          for (let pv = 0; pv < 4; pv++) {
            const r0 = pv * 3;
            const fitted = TorsoBezierSurface._invertCubicFromThirds(
              ringFitted[r0][c], ringFitted[r0 + 1][c], ringFitted[r0 + 2][c], ringFitted[r0 + 3][c]
            );
            for (let dv = 0; dv < 4; dv++) grid[r0 + dv][c] = fitted[dv];
          }
        }

        const surf = new TorsoBezierSurface(grid, { yLumbar: 0, yThorax: 0, baseSquareness: baseSq });
        surf.meta.part = 'head';
        surf.enforceAllConstraints();
        geo.dispose();
        return surf;
      }
}

globalThis.TorsoBezierSurface = TorsoBezierSurface;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = TorsoBezierSurface;
}