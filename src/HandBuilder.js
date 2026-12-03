/**
 * HandBuilder
 * Single-surface U/J-spine mitten hand:
 *   Pole A (s = 0) = Thumb Tip
 *   Apex (s ~ 0.45) = Palm Heel / Wrist Socket
 *   Pole B (s = 1) = Middle-Finger Mitten Tip
 * Keeps the inner thumb-web saddle tighter than the curve radius to avoid self-intersection.
 */
class HandBuilder {

  static get DEFAULT_HAND_OPTIONS() {
      return {
        handStyle: 'full',
        fingerCurl: 0.34,
        fingerSpread: 0.14,
        thumbLength: 0.52,
        thumbSpread: 0.42,
        thumbCurl: 0.28,
        thumbOpposition: 0.32,
        fingerLength: 1.0,
        fingerThickness: 1.0,
        palmWidth: 1.0,
        palmThickness: 1.0,
        pinkySlope: 0.30,
        wristWrap: 1.0,
        fingerCurls: {
          thumb: null,
          index: null,
          middle: null,
          ring: null,
          pinky: null,
        },
        left: null,
        right: null,
      };
    }
  static _domeCap(s, capLen) {
    const t = Math.max(0, Math.min(1, s / Math.max(1e-4, capLen)));
    return Math.sqrt(Math.max(0, 2 * t - t * t));
  }

  static buildHandMesh(THREE, human, xSign = 1) {
      const side = xSign < 0 ? 'right' : 'left';
      const o = HandBuilder.getSideHandOptions(human.handOptions, side);
      if (o.handStyle === 'mitten') {
        return HandBuilder._buildMittenHand(THREE, human, xSign, o);
      }
      return HandBuilder._buildFullHand(THREE, human, xSign, o);
    }
  static _capEnd(s, s0, p) {
        if (s <= s0) return 1;
        const t = Math.min(1, (s - s0) / Math.max(1e-4, 1 - s0));
        return Math.pow(Math.max(0, 1 - Math.pow(t, p)), 1 / p);
      }

  static _mergeGeometries(THREE, geos) {
        const pos = [];
        const nor = [];
        const uv = [];
        const idx = [];
        let offset = 0;
        for (const g of geos) {
          const pa = g.attributes.position.array;
          const na = g.attributes.normal.array;
          const ua = g.attributes.uv.array;
          for (let i = 0; i < pa.length; i++) {
            pos.push(pa[i]);
            nor.push(na[i]);
          }
          for (let i = 0; i < ua.length; i++) uv.push(ua[i]);
          const ia = g.index.array;
          for (let i = 0; i < ia.length; i++) idx.push(ia[i] + offset);
          offset += pa.length / 3;
          g.dispose();
        }
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        out.setIndex(idx);
        return out;
      }

  static _buildPalmGeometry(THREE, human, xSign, handOpts = null) {
      const p = human.proportions;
      const L = Math.max(0.08, p.handLength || 0.17);
      const o = handOpts || HandBuilder.getSideHandOptions(human.handOptions, xSign < 0 ? 'right' : 'left');
      const ss = SquircleSurface.smoothstep;
      const bump = (x, c, w) => Math.exp(-Math.pow((x - c) / w, 2));
      const curl = Math.max(0, Math.min(1.2, o.fingerCurl));

      const Q0 = { x: 0,                  y: L * 0.05,   z: 0 };
      const Q1 = { x: -L * 0.005,         y: -L * 0.30,  z: 0 };
      const Q2 = { x: -L * 0.05 * curl,   y: -L * 0.65,  z: 0 };
      const Q3 = { x: -L * 0.17 * curl,   y: -L * 0.975, z: 0 };

      const spineFn = (s) => ({
        x: SquircleSurface.cubicBezier(Q0.x, Q1.x, Q2.x, Q3.x, s),
        y: SquircleSurface.cubicBezier(Q0.y, Q1.y, Q2.y, Q3.y, s),
        z: 0,
      });

      const baseSq = Math.max(0.10, Math.min(0.5, (human.shapeOptions.squareness || 0) * 0.9 + 0.08));

      const profileFn = (s, theta, cosT, sinT, isPole) => {
        const wristCap = SquircleSurface.domeCap(s, 0.11);
        const palmZone = ss(0.08, 0.55, s);
        const fingerZone = ss(0.55, 0.92, s);

        const thick = L * (0.100 - 0.030 * palmZone - 0.016 * fingerZone) * o.palmThickness;
        const thenar = bump(s, 0.22, 0.12) * Math.max(0, -sinT);
        const capN = Math.min(wristCap, HandBuilder._capEnd(s, 0.80, 2.2));
        const rPosN = thick * capN;
        const rNegN = thick * (1 + 0.14 * thenar) * capN;

        const wristHalf = L * 0.150 * o.wristWrap;
        const palmHalf = L * 0.212 * o.palmWidth * (1 + 0.04 * bump(s, 0.52, 0.10));
        const halfW = wristHalf + (palmHalf - wristHalf) * ss(0.04, 0.34, s);

        const pinkyTaper = 1 - o.pinkySlope * 0.55 * ss(0.56, 0.95, s);
        const rPosB = halfW * pinkyTaper * wristCap * HandBuilder._capEnd(s, 0.74, 2.1);
        const rNegB = halfW * 0.98 * (1 - 0.06 * ss(0.70, 0.95, s)) * wristCap * HandBuilder._capEnd(s, 0.80, 2.2);

        const squareness = baseSq * (1 - 0.65 * ss(0.78, 1.0, s)) * (0.7 + 0.3 * ss(0.05, 0.30, s));

        return {
          rPosN,
          rNegN,
          rPosB,
          rNegB,
          squareness,
          offsetN: 0,
          offsetT: 0,
        };
      };

      return SquircleSurface.createCurvedTubeGeometry(THREE, {
        numRings: 72,
        radialSegments: 36,
        cosineSpacing: true,
        mirrorX: xSign < 0,
        initialNormal: new THREE.Vector3(1, 0, 0),
        spineFn,
        profileFn,
      });
    }

  static _buildThumbGeometry(THREE, human, xSign, handOpts = null) {
      const p = human.proportions;
      const L = Math.max(0.08, p.handLength || 0.17);
      const o = handOpts || HandBuilder.getSideHandOptions(human.handOptions, xSign < 0 ? 'right' : 'left');
      const bump = (x, c, w) => Math.exp(-Math.pow((x - c) / w, 2));

      const tl = L * (0.18 + 0.65 * o.thumbLength);
      const ang = 0.15 + 0.9 * o.thumbSpread;
      const curlX = tl * 0.20 * (o.thumbCurl / 0.58);

      const dir = (a) => ({ y: -Math.cos(a), z: Math.sin(a) });
      const d1 = dir(ang);
      const d2 = dir(ang * 0.80);
      const d3 = dir(ang * 0.55);

      const P0 = { x: -L * 0.03, y: -L * 0.05, z: L * 0.095 };
      const P1 = { x: P0.x - curlX * 0.10, y: P0.y + d1.y * tl * 0.34, z: P0.z + d1.z * tl * 0.34 };
      const P2 = { x: P1.x - curlX * 0.45, y: P1.y + d2.y * tl * 0.34, z: P1.z + d2.z * tl * 0.34 };
      const P3 = { x: P2.x - curlX * 0.45, y: P2.y + d3.y * tl * 0.32, z: P2.z + d3.z * tl * 0.32 };

      const spineFn = (s) => ({
        x: SquircleSurface.cubicBezier(P0.x, P1.x, P2.x, P3.x, s),
        y: SquircleSurface.cubicBezier(P0.y, P1.y, P2.y, P3.y, s),
        z: SquircleSurface.cubicBezier(P0.z, P1.z, P2.z, P3.z, s),
      });

      const profileFn = (s, theta, cosT, sinT, isPole) => {
        const cap = Math.min(
          SquircleSurface.domeCap(s, 0.20),
          SquircleSurface.domeCap(1 - s, 0.16)
        );
        const rad = L * (0.082 - 0.028 * s) * (1 + 0.07 * bump(s, 0.62, 0.10));
        return {
          rPosN: rad * 0.86 * cap,
          rNegN: rad * 0.86 * cap,
          rPosB: rad * cap,
          rNegB: rad * cap,
          squareness: 0.08,
          offsetN: 0,
          offsetB: 0,
          offsetT: 0,
        };
      };

      return SquircleSurface.createCurvedTubeGeometry(THREE, {
        numRings: 40,
        radialSegments: 28,
        cosineSpacing: true,
        mirrorX: xSign < 0,
        initialNormal: new THREE.Vector3(1, 0, 0),
        spineFn,
        profileFn,
      });
    }
  static get HAND_POSE_PRESETS() {
      return {
        relaxed: {
          label: 'Relaxed',
          fingerCurl: 0.34,
          fingerSpread: 0.14,
          thumbSpread: 0.42,
          thumbCurl: 0.28,
          thumbOpposition: 0.32,
          fingerCurls: { thumb: null, index: null, middle: null, ring: null, pinky: null },
        },
        open: {
          label: 'Open',
          fingerCurl: 0.04,
          fingerSpread: 0.55,
          thumbSpread: 0.65,
          thumbCurl: 0.08,
          thumbOpposition: 0.12,
          fingerCurls: { thumb: 0.08, index: 0.03, middle: 0.04, ring: 0.05, pinky: 0.06 },
        },
        fist: {
          label: 'Fist',
          fingerCurl: 0.94,
          fingerSpread: 0.0,
          thumbSpread: 0.30,
          thumbCurl: 0.72,
          thumbOpposition: 0.85,
          fingerCurls: { thumb: 0.72, index: 0.92, middle: 0.95, ring: 0.96, pinky: 0.98 },
        },
        point: {
          label: 'Point',
          fingerCurl: 0.88,
          fingerSpread: 0.08,
          thumbSpread: 0.36,
          thumbCurl: 0.62,
          thumbOpposition: 0.72,
          fingerCurls: { thumb: 0.62, index: 0.05, middle: 0.90, ring: 0.93, pinky: 0.95 },
        },
        pinch: {
          label: 'Pinch',
          fingerCurl: 0.55,
          fingerSpread: 0.10,
          thumbSpread: 0.32,
          thumbCurl: 0.58,
          thumbOpposition: 0.88,
          fingerCurls: { thumb: 0.58, index: 0.64, middle: 0.42, ring: 0.48, pinky: 0.54 },
        },
        peace: {
          label: 'Peace',
          fingerCurl: 0.88,
          fingerSpread: 0.45,
          thumbSpread: 0.34,
          thumbCurl: 0.68,
          thumbOpposition: 0.80,
          fingerCurls: { thumb: 0.68, index: 0.05, middle: 0.06, ring: 0.92, pinky: 0.94 },
        },
      };
    }

  static cloneHandOptions(opts = {}) {
      const def = HandBuilder.DEFAULT_HAND_OPTIONS;
      const cloneSide = (s) => {
        if (!s || typeof s !== 'object') return null;
        return {
          ...s,
          ...(s.fingerCurls ? { fingerCurls: { ...s.fingerCurls } } : {}),
        };
      };
      return {
        ...def,
        ...(opts || {}),
        fingerCurls: {
          ...def.fingerCurls,
          ...((opts && opts.fingerCurls) || {}),
        },
        left: cloneSide(opts?.left),
        right: cloneSide(opts?.right),
      };
    }

  static _buildMittenHand(THREE, human, xSign = 1, handOpts = null) {
      const o = handOpts || HandBuilder.getSideHandOptions(human.handOptions, xSign < 0 ? 'right' : 'left');
      const palm = HandBuilder._buildPalmGeometry(THREE, human, xSign, o);
      const thumb = HandBuilder._buildThumbGeometry(THREE, human, xSign, o);
      const geo = HandBuilder._mergeGeometries(THREE, [palm, thumb]);

      const mesh = new THREE.Mesh(geo, human.limbMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = xSign < 0 ? 'rightHand_mitten' : 'leftHand_mitten';
      return mesh;
    }

  static _buildFullHand(THREE, human, xSign = 1, handOpts = null) {
        const p = human.proportions;
        const L = Math.max(0.08, p.handLength || 0.17);
        const side = xSign < 0 ? 'right' : 'left';
        const o = handOpts || HandBuilder.getSideHandOptions(human.handOptions, side);
        const sidePrefix = xSign < 0 ? 'rightHand' : 'leftHand';
        const mirrorX = xSign < 0;

        const handGroup = new THREE.Group();
        handGroup.name = `${sidePrefix}_full`;

        const palmGeo = HandBuilder._buildFullPalmGeometry(THREE, human, xSign, o);
        const palmMesh = new THREE.Mesh(palmGeo, human.limbMaterial);
        palmMesh.castShadow = true;
        palmMesh.receiveShadow = true;
        palmMesh.name = `${sidePrefix}_palm`;
        palmMesh.userData.handSide = side;
        palmMesh.userData.fingerKey = 'palm';
        handGroup.add(palmMesh);

        const jointScale = human.shapeOptions?.jointScale !== undefined ? human.shapeOptions.jointScale : 0.86;
        const showJointSpheres = human.shapeOptions?.showJointSpheres !== false;
        const makeJointSphere = (radius, label, fingerKey) => {
          const sGeo = new THREE.SphereGeometry(Math.max(0.0025, radius * 0.78 * jointScale), 12, 10);
          const sphere = new THREE.Mesh(sGeo, human.jointMaterial || human.limbMaterial);
          sphere.castShadow = true;
          sphere.receiveShadow = true;
          sphere.visible = showJointSpheres;
          sphere.name = `${sidePrefix}_${label}_joint`;
          sphere.userData.isFingerJointSphere = true;
          sphere.userData.handSide = side;
          sphere.userData.fingerKey = fingerKey;
          return sphere;
        };

        const makeSegmentMesh = (len, r0, r1, isDistal, name, fingerKey, isThumb = false) => {
          const geo = HandBuilder._buildPhalanxGeometry(THREE, {
            length: len,
            rBase: r0,
            rTip: r1,
            isDistal,
            isThumb,
            mirrorX,
            squareness: human.shapeOptions?.squareness || 0,
          });
          const mesh = new THREE.Mesh(geo, human.limbMaterial);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.name = `${sidePrefix}_${name}`;
          mesh.userData.handSide = side;
          mesh.userData.fingerKey = fingerKey;
          return mesh;
        };

        const pw = o.palmWidth;
        const fl = o.fingerLength;
        const ft = o.fingerThickness;
        const slope = o.pinkySlope;

        const fingerSpecs = [
          {
            key: 'index',
            mcp: { x: xSign * (0.002 * L), y: -0.495 * L, z: 0.162 * L * pw },
            lengths: [0.210 * L * fl, 0.132 * L * fl, 0.108 * L * fl],
            radii: [0.044 * L * ft, 0.036 * L * ft, 0.030 * L * ft, 0.022 * L * ft],
            baseSplayDeg: 5.5,
            convDeg: -2.0,
          },
          {
            key: 'middle',
            mcp: { x: xSign * (0.006 * L), y: -0.512 * L, z: 0.055 * L * pw },
            lengths: [0.228 * L * fl, 0.144 * L * fl, 0.118 * L * fl],
            radii: [0.046 * L * ft, 0.038 * L * ft, 0.031 * L * ft, 0.023 * L * ft],
            baseSplayDeg: 0.5,
            convDeg: 0.0,
          },
          {
            key: 'ring',
            mcp: { x: xSign * (0.002 * L), y: -0.492 * L, z: -0.052 * L * pw },
            lengths: [0.214 * L * fl, 0.135 * L * fl, 0.111 * L * fl],
            radii: [0.043 * L * ft, 0.035 * L * ft, 0.029 * L * ft, 0.021 * L * ft],
            baseSplayDeg: -4.0,
            convDeg: 3.0,
          },
          {
            key: 'pinky',
            mcp: { x: xSign * (-0.008 * L), y: -(0.478 - 0.055 * slope) * L, z: -0.156 * L * pw },
            lengths: [0.168 * L * fl, 0.105 * L * fl, 0.087 * L * fl],
            radii: [0.036 * L * ft, 0.029 * L * ft, 0.024 * L * ft, 0.018 * L * ft],
            baseSplayDeg: -9.5,
            convDeg: 7.0,
          },
        ];

        const fingerRigs = {};
        for (const spec of fingerSpecs) {
          const [l1, l2, l3] = spec.lengths;
          const [r0, r1, r2, r3] = spec.radii;

          const mcpPivot = new THREE.Group();
          mcpPivot.name = `${sidePrefix}_${spec.key}_mcp`;
          mcpPivot.position.set(spec.mcp.x, spec.mcp.y, spec.mcp.z);
          mcpPivot.add(makeJointSphere(r0, `${spec.key}_mcp`, spec.key));
          mcpPivot.add(makeSegmentMesh(l1, r0, r1, false, `${spec.key}_1`, spec.key));
          handGroup.add(mcpPivot);

          const pipPivot = new THREE.Group();
          pipPivot.name = `${sidePrefix}_${spec.key}_pip`;
          pipPivot.position.set(0, -l1, 0);
          pipPivot.add(makeJointSphere(r1, `${spec.key}_pip`, spec.key));
          pipPivot.add(makeSegmentMesh(l2, r1, r2, false, `${spec.key}_2`, spec.key));
          mcpPivot.add(pipPivot);

          const dipPivot = new THREE.Group();
          dipPivot.name = `${sidePrefix}_${spec.key}_dip`;
          dipPivot.position.set(0, -l2, 0);
          dipPivot.add(makeJointSphere(r2, `${spec.key}_dip`, spec.key));
          dipPivot.add(makeSegmentMesh(l3, r2, r3, true, `${spec.key}_3`, spec.key));
          pipPivot.add(dipPivot);

          fingerRigs[spec.key] = {
            spec,
            proximal: mcpPivot,
            middle: pipPivot,
            distal: dipPivot,
            tipOffsetY: -l3,
          };
        }

        const thumbScale = 0.65 + 0.68 * o.thumbLength;
        const tl1 = 0.235 * L * thumbScale;
        const tl2 = 0.175 * L * thumbScale;
        const tl3 = 0.145 * L * thumbScale;
        const tr0 = 0.068 * L * ft;
        const tr1 = 0.049 * L * ft;
        const tr2 = 0.040 * L * ft;
        const tr3 = 0.029 * L * ft;

        const cmcPivot = new THREE.Group();
        cmcPivot.name = `${sidePrefix}_thumb_cmc`;
        cmcPivot.position.set(
          xSign * (-0.022 * L * o.palmThickness),
          -0.125 * L,
          0.118 * L * pw
        );
        cmcPivot.add(makeJointSphere(tr0 * 0.85, 'thumb_cmc', 'thumb'));
        cmcPivot.add(makeSegmentMesh(tl1, tr0, tr1, false, 'thumb_1', 'thumb', true));
        handGroup.add(cmcPivot);

        const thumbMcpPivot = new THREE.Group();
        thumbMcpPivot.name = `${sidePrefix}_thumb_mcp`;
        thumbMcpPivot.position.set(0, -tl1, 0);
        thumbMcpPivot.add(makeJointSphere(tr1, 'thumb_mcp', 'thumb'));
        thumbMcpPivot.add(makeSegmentMesh(tl2, tr1, tr2, false, 'thumb_2', 'thumb', true));
        cmcPivot.add(thumbMcpPivot);

        const thumbIpPivot = new THREE.Group();
        thumbIpPivot.name = `${sidePrefix}_thumb_ip`;
        thumbIpPivot.position.set(0, -tl2, 0);
        thumbIpPivot.add(makeJointSphere(tr2, 'thumb_ip', 'thumb'));
        thumbIpPivot.add(makeSegmentMesh(tl3, tr2, tr3, true, 'thumb_3', 'thumb', true));
        thumbMcpPivot.add(thumbIpPivot);

        const handRig = {
          xSign,
          palmMesh,
          fingers: fingerRigs,
          thumb: {
            metacarpal: cmcPivot,
            proximal: thumbMcpPivot,
            distal: thumbIpPivot,
            tipOffsetY: -tl3,
          },
        };
        handGroup.userData.handRig = handRig;

        HandBuilder.applyHandPose(handRig, o);
        return handGroup;
      }
  static _buildFullPalmGeometry(THREE, human, xSign, handOpts = null) {
      const p = human.proportions;
      const L = Math.max(0.08, p.handLength || 0.17);
      const o = handOpts || HandBuilder.getSideHandOptions(human.handOptions, xSign < 0 ? 'right' : 'left');
      const ss = SquircleSurface.smoothstep;
      const bump = (x, c, w) => Math.exp(-Math.pow((x - c) / w, 2));

      const Q0 = { x: 0,           y: L * 0.048 * o.wristWrap, z: 0 };
      const Q1 = { x: -L * 0.004,  y: -L * 0.14,               z: 0 };
      const Q2 = { x: -L * 0.010,  y: -L * 0.34,               z: 0 };
      const Q3 = { x: -L * 0.004,  y: -L * 0.525,              z: 0 };

      const spineFn = (s) => ({
        x: SquircleSurface.cubicBezier(Q0.x, Q1.x, Q2.x, Q3.x, s),
        y: SquircleSurface.cubicBezier(Q0.y, Q1.y, Q2.y, Q3.y, s),
        z: 0,
      });

      const baseSq = Math.max(0.12, Math.min(0.55, (human.shapeOptions.squareness || 0) * 0.85 + 0.14));

      const profileFn = (s, theta, cosT, sinT, isPole) => {
        const wristCap = SquircleSurface.domeCap(s, 0.10);
        const distalCap = HandBuilder._capEnd(s, 0.82, 2.2);
        const capN = Math.min(wristCap, distalCap);

        const palmZone = ss(0.08, 0.62, s);
        const thick = L * (0.095 - 0.018 * palmZone) * o.palmThickness;

        const thenar = bump(s, 0.38, 0.17) * ss(0.10, 0.85, -sinT);
        const hypothenar = bump(s, 0.44, 0.19) * ss(0.20, 0.90, sinT);
        const palmHollow = bump(s, 0.56, 0.14) * Math.exp(-Math.pow(sinT / 0.35, 2));
        const knuckleRidge = bump(s, 0.84, 0.10) * ss(0.20, 0.80, cosT);

        const dorsalArch = 1 + 0.08 * (1 - sinT * sinT) * palmZone + 0.10 * knuckleRidge;
        const palmarScale = Math.max(0.65, 1 + 0.34 * thenar + 0.18 * hypothenar - 0.14 * palmHollow);

        const rPosN = thick * dorsalArch * capN;
        const rNegN = thick * palmarScale * capN;

        const wristHalf = L * 0.148 * o.wristWrap;
        const palmHalf = L * 0.222 * o.palmWidth * (1 + 0.06 * bump(s, 0.58, 0.20));
        const halfW = wristHalf + (palmHalf - wristHalf) * ss(0.05, 0.58, s);

        const thumbWebFlare = 1 + 0.10 * bump(s, 0.30, 0.14);
        const pinkyTapStart = Math.max(0.56, 0.72 - 0.16 * o.pinkySlope);
        const rPosB = halfW * (1 - 0.06 * o.pinkySlope * ss(0.45, 0.92, s)) * wristCap * HandBuilder._capEnd(s, pinkyTapStart, 2.0);
        const rNegB = halfW * thumbWebFlare * wristCap * HandBuilder._capEnd(s, 0.79, 2.1);

        let offsetT = 0;
        if (!isPole && sinT > 0.05) {
          const distalBand = ss(0.45, 0.78, s) * (1 - ss(0.88, 1.0, s));
          offsetT = -L * 0.048 * o.pinkySlope * ss(0.05, 0.85, sinT) * distalBand;
        }

        const squareness = baseSq * (1 - 0.50 * ss(0.80, 1.0, s)) * (0.72 + 0.28 * ss(0.05, 0.35, s));

        return {
          rPosN,
          rNegN,
          rPosB,
          rNegB,
          squareness,
          offsetN: 0,
          offsetB: 0,
          offsetT,
        };
      };

      return SquircleSurface.createCurvedTubeGeometry(THREE, {
        numRings: 52,
        radialSegments: 32,
        cosineSpacing: true,
        mirrorX: xSign < 0,
        initialNormal: new THREE.Vector3(1, 0, 0),
        spineFn,
        profileFn,
      });
    }
  static _buildPhalanxGeometry(THREE, opts = {}) {
      const len = Math.max(0.008, opts.length || 0.03);
      const rBase = Math.max(0.002, opts.rBase || 0.007);
      const rTip = Math.max(0.0018, opts.rTip || rBase * 0.85);
      const isDistal = Boolean(opts.isDistal);
      const isThumb = Boolean(opts.isThumb);
      const mirrorX = Boolean(opts.mirrorX);
      const ss = SquircleSurface.smoothstep;

      const overTop = rBase * 0.44;
      const overBot = isDistal ? 0 : rTip * 0.40;
      const yStart = overTop;
      const yEnd = -len - overBot;
      const totalLen = yStart - yEnd;

      const spineFn = (s) => ({
        x: 0,
        y: yStart - s * totalLen,
        z: 0,
      });

      const baseSq = Math.max(0.08, Math.min(0.32, (opts.squareness || 0) * 0.45 + 0.12));

      const profileFn = (s, theta, cosT, sinT, isPole) => {
        const y = yStart - s * totalLen;
        const f = Math.max(0, Math.min(1, -y / len));

        const topCap = SquircleSurface.domeCap(s, Math.min(0.32, Math.max(0.12, overTop / totalLen + 0.08)));
        const botCap = isDistal
          ? HandBuilder._capEnd(s, 0.68, 2.15)
          : SquircleSurface.domeCap(1 - s, Math.min(0.32, Math.max(0.12, overBot / totalLen + 0.08)));
        const cap = Math.min(topCap, botCap);

        // Smooth taper from proximal joint to distal joint with subtle mid-shaft waisting
        const waist = 1 - 0.06 * Math.sin(f * Math.PI);
        const baseR = (rBase + (rTip - rBase) * f) * waist;

        let rPosN = baseR * 0.86;
        let rNegN = baseR * 0.90;
        const rLat = baseR * (isThumb ? 1.02 : 0.98);

        if (isDistal && !isPole) {
          // Subtle fingertip pad fullness (-N) and gentle nail-bed flattening (+N)
          const padBand = ss(0.28, 0.65, f) * (1 - ss(0.84, 1.0, f));
          if (cosT < 0) {
            rNegN *= 1 + 0.16 * padBand * (-cosT);
          } else {
            rPosN *= 1 - 0.10 * ss(0.45, 0.78, f) * cosT;
          }
        }

        const sq = baseSq * (1 - 0.45 * ss(0.75, 1.0, s));

        return {
          rPosN: rPosN * cap,
          rNegN: rNegN * cap,
          rPosB: rLat * cap,
          rNegB: rLat * cap,
          squareness: sq,
          offsetN: 0,
          offsetB: 0,
          offsetT: 0,
        };
      };

      return SquircleSurface.createCurvedTubeGeometry(THREE, {
        numRings: isDistal ? 24 : 20,
        radialSegments: 16,
        cosineSpacing: true,
        mirrorX,
        initialNormal: new THREE.Vector3(1, 0, 0),
        spineFn,
        profileFn,
      });
    }

  static applyHandPose(handRig, handOptions = {}) {
      if (!handRig || !handRig.fingers || !handRig.thumb) return;
      const o = HandBuilder.cloneHandOptions(handOptions);
      const curls = o.fingerCurls || {};
      const xSign = handRig.xSign || 1;
      const D2R = Math.PI / 180;

      const masterCurl = Math.max(0, Math.min(1.1, o.fingerCurl));
      const spread = Math.max(-0.25, Math.min(1.1, o.fingerSpread));
      const cascadeScale = Math.sin(Math.max(0, Math.min(1, masterCurl)) * Math.PI);

      const fingerKeys = ['index', 'middle', 'ring', 'pinky'];
      fingerKeys.forEach((key, idx) => {
        const fRig = handRig.fingers[key];
        if (!fRig) return;

        const customC = curls[key];
        const cascadeOffset = (idx - 1) * 0.055 * cascadeScale;
        const c = customC !== null && customC !== undefined
          ? Math.max(0, Math.min(1.1, customC))
          : Math.max(0, Math.min(1.1, masterCurl + cascadeOffset));

        const mcpFlex = (-2 + c * 88) * D2R;
        const pipFlex = (2 + c * 102) * D2R;
        const dipFlex = (c * 74) * D2R;

        const splayDeg = fRig.spec.baseSplayDeg * (0.20 + 1.55 * spread);
        const convDeg = fRig.spec.convDeg * (0.25 + 0.75 * c);

        fRig.proximal.rotation.set(-splayDeg * D2R, xSign * convDeg * D2R, -xSign * mcpFlex, 'XZY');
        fRig.middle.rotation.set(0, 0, -xSign * pipFlex, 'XYZ');
        fRig.distal.rotation.set(0, 0, -xSign * dipFlex, 'XYZ');
      });

      const tCurl = curls.thumb !== null && curls.thumb !== undefined
        ? Math.max(0, Math.min(1.1, curls.thumb))
        : Math.max(0, Math.min(1.1, o.thumbCurl));
      const tSpread = Math.max(0, Math.min(1.3, o.thumbSpread));
      const tOpp = Math.max(0, Math.min(1.1, o.thumbOpposition !== undefined ? o.thumbOpposition : 0.32));

      const cmcSpread = (16 + 34 * tSpread) * D2R;
      const cmcOpp = (10 + 36 * tOpp) * D2R;
      const cmcPronate = (32 + 46 * tOpp) * D2R;

      const tMcpFlex = (4 + 46 * tCurl + 10 * tOpp) * D2R;
      const tIpFlex = (-4 + 74 * tCurl) * D2R;

      handRig.thumb.metacarpal.rotation.set(-cmcSpread, -xSign * cmcPronate, -xSign * cmcOpp, 'XZY');
      handRig.thumb.proximal.rotation.set(0, 0, -xSign * tMcpFlex, 'XYZ');
      handRig.thumb.distal.rotation.set(0, 0, -xSign * tIpFlex, 'XYZ');
    }

  static getSideHandOptions(opts = {}, side = null) {
      const base = HandBuilder.cloneHandOptions(opts);
      const sideOv = (side === 'left' || side === 'right') ? base[side] : null;
      if (!sideOv) return base;
      return {
        ...base,
        ...sideOv,
        fingerCurls: {
          ...base.fingerCurls,
          ...(sideOv.fingerCurls || {}),
        },
      };
    }
}

globalThis.HandBuilder = HandBuilder;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = HandBuilder;
}