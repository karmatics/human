/**
 * TorsoBezierEditor
 * Interactive 3D SmartPlane (AccuDrawManipulator) control-vertex editor for
 * TorsoBezierSurface. Supports Point, Row, and Column editing with automatic
 * C1 tangency, bilateral symmetry across X = 0, upright neutral spine lock,
 * limb/head visibility toggles, undo/redo, snapshot capture, and code export.
 */
class TorsoBezierEditor {

  constructor(human) {
      this.human = human;
      this.isActive = false;
      this.activePart = 'torso'; // 'torso' | 'head'
      this.selectionMode = 'point'; // 'point' | 'row' | 'col'
      this.selected = null;

      this.showArms = false;
      this.showLegs = false;
      this.showHead = false;
      this.showMirrorHandles = true;
      this.showControlNet = true;

      this._savedPose = null;
      this._savedSelectedJoint = null;
      this._undoStack = [];
      this._redoStack = [];

      this.cageGroup = null;
      this.dotMeshes = [];
      this.backDotMeshes = [];
      this.tangentBars = [];
      this.netLine = null;
      this.frameBoxLine = null;
      this.rowHighlightLine = null;
      this.colHighlightLine = null;

      this.manip = null;
      this._manipDragActive = false;
      this._dragCtx = null;
      this._raycaster = null;
      this._hookedLoop = false;
      this._lastFrameMs = 0;

      this.dialog = null;
      this.ui = {};
    }
  _getCanvasWrap() {
    const h = this.human;
    return h.gizmo?._canvasWrap ||
      h.loader?.renderer?.domElement?.parentElement ||
      h.loader?.renderer?.domElement ||
      null;
  }

  _ensureRaycaster() {
    const THREE = this.human?.THREE;
    if (!this._raycaster && THREE) this._raycaster = new THREE.Raycaster();
    return this._raycaster;
  }

  _ensureUpdateHook() {
    const loader = this.human?.loader;
    if (!loader || this._hookedLoop) return;
    this._hookedLoop = true;
    const prev = loader.onUpdateCallback;
    loader.onUpdateCallback = () => {
      if (prev) prev();
      if (this.isActive && this.manip?.group?.visible) {
        const now = performance.now();
        const dt = this._lastFrameMs ? Math.min(0.05, (now - this._lastFrameMs) / 1000) : 0.016;
        this._lastFrameMs = now;
        this.manip.update(dt);
      }
    };
  }

  open() {
        if (this.isActive) {
          if (this.dialog?.element) {
            this.dialog.element.style.display = 'flex';
            this.dialog.bringToFront?.();
          }
          return;
        }

        const h = this.human;
        const THREE = h?.THREE;
        if (!THREE || !h.joints?.pelvis) return;

        this.isActive = true;
        this.showWireOverlay = this.showWireOverlay !== undefined ? this.showWireOverlay : true;
        this._ensureRaycaster();
        this._ensureUpdateHook();

        this._savedPose = HumanPresets.clonePose(h.pose);
        this._savedSelectedJoint = h.selectedJoint;
        h.deselectJoint();

        const upright = HumanPresets.clonePose(HumanPresets.POSE_PRESETS.tpose.joints);
        h.pose = upright;

        if (!h.bezierTorsoSurface && typeof TorsoBezierSurface !== 'undefined') {
          h.bezierTorsoSurface = TorsoBezierSurface.createDefault();
        }

        h.shapeOptions.unifiedTorso = true;
        h._buildSkeleton();
        h.applyPose();

        this._applyPartVisibility();
        this._syncWireOverlay();
        this._buildControlCage();
        this._syncManipulatorToSelection(false, false);
        this._bindEvents();
        this._openDialog();
        this._refreshUI();
        h.ui?.syncTorsoEditorButton?.(true);
      }
  close(restorePose = true) {
      if (!this.isActive) return;
      this.isActive = false;
      this._manipDragActive = false;
      this._dragCtx = null;

      this._unbindEvents();
      if (this.manip) {
        this.manip.dispose();
        this.manip = null;
      }
      this._disposeWireOverlay();
      this._syncTorsoMaterialBias();
      this._disposeControlCage();

      if (this.human.loader?.controls) {
        this.human.loader.controls.enabled = true;
      }

      this._restorePartVisibility();
      if (restorePose && this._savedPose) {
        this.human.pose = HumanPresets.clonePose(this._savedPose);
      }
      this._savedPose = null;
      this.human.applyPose();
      if (this._savedSelectedJoint) {
        this.human.selectJoint(this._savedSelectedJoint);
      }
      this._savedSelectedJoint = null;

      if (this.dialog?.element) {
        this.dialog.element.style.display = 'none';
      }
      this.human.ui?.syncTorsoEditorButton?.(false);
      this.human.ui?.syncValues?.();
    }
  toggle() {
    if (this.isActive) this.close(true);
    else this.open();
  }

  _applyPartVisibility() {
    const j = this.human?.joints;
    if (!j) return;
    const visArms = this.isActive ? Boolean(this.showArms) : true;
    const visLegs = this.isActive ? Boolean(this.showLegs) : true;
    const visHead = this.isActive ? Boolean(this.showHead) : true;

    if (j.leftShoulder) j.leftShoulder.visible = visArms;
    if (j.rightShoulder) j.rightShoulder.visible = visArms;
    if (j.leftHip) j.leftHip.visible = visLegs;
    if (j.rightHip) j.rightHip.visible = visLegs;
    if (j.neck) j.neck.visible = visHead;
  }

  _restorePartVisibility() {
    const j = this.human?.joints;
    if (!j) return;
    if (j.leftShoulder) j.leftShoulder.visible = true;
    if (j.rightShoulder) j.rightShoulder.visible = true;
    if (j.leftHip) j.leftHip.visible = true;
    if (j.rightHip) j.rightHip.visible = true;
    if (j.neck) j.neck.visible = true;
  }

  _disposeControlCage() {
        if (!this.cageGroup) return;
        this.cageGroup.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
        if (this.cageGroup.parent) this.cageGroup.parent.remove(this.cageGroup);
        this.cageGroup = null;
        this.dotMeshes = [];
        this.backDotMeshes = [];
        this.tangentBars = [];
        this.netLine = null;
        this.frameBoxLine = null;
        this.rowHighlightLine = null;
        this.colHighlightLine = null;
      }

  _buildControlCage() {
        this._disposeControlCage();
        const THREE = this.human?.THREE;
        const parentJoint = this._getActiveParentJoint();
        const surf = this._getActiveSurface();
        if (!THREE || !parentJoint || !surf) return;

        const grp = new THREE.Group();
        grp.name = 'TorsoBezierControlCage';
        grp.userData.isPickable = false;
        parentJoint.add(grp);
        this.cageGroup = grp;

        this.dimBackPoints = this.dimBackPoints !== undefined ? this.dimBackPoints : true;
        this.parallelTangents = this.parallelTangents !== undefined ? this.parallelTangents : true;

        const dotScale = this.activePart === 'head' ? 0.68 : 1.0;
        const hitGeo = new THREE.SphereGeometry(0.017 * dotScale, 10, 8);
        const visGeo = new THREE.SphereGeometry(0.0076 * dotScale, 14, 10);
        this.dotMeshes = [];
        this.backDotMeshes = [];

        for (let r = 0; r < surf.rows; r++) {
          for (let c = 0; c < surf.cols; c++) {
            const sides = (c === 0 || c === 6 || r === 0 || r === 12) ? [1] : [1, -1];
            for (const side of sides) {
              const isMasterCorner = (r % 3 === 0) && (c % 3 === 0);
              const isSeam = (r % 3 === 0) || (c % 3 === 0);
              const baseRadius = isMasterCorner ? 1.28 : (isSeam ? 1.08 : 0.88);

              const mat = new THREE.MeshBasicMaterial({
                color: 0xffffff,
                depthTest: true,
                depthWrite: true,
              });
              const dot = new THREE.Mesh(visGeo, mat);
              dot.scale.setScalar(baseRadius);
              dot.renderOrder = 29;
              dot.userData = { r, c, side, baseRadius, isMasterCorner, isSeam, isPickable: false };

              const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
              const hit = new THREE.Mesh(hitGeo, hitMat);
              hit.userData = { r, c, side, visDot: dot, isBezierControl: true, isPickable: false };
              dot.add(hit);

              const backMat = new THREE.MeshBasicMaterial({
                color: 0x64748b,
                transparent: true,
                opacity: 0.16,
                depthTest: true,
                depthWrite: false,
                depthFunc: THREE.GreaterDepth,
              });
              const backDot = new THREE.Mesh(visGeo, backMat);
              backDot.scale.setScalar(baseRadius * 0.56);
              backDot.renderOrder = 27;
              backDot.userData = { r, c, side, baseRadius, isPickable: false };

              grp.add(dot, backDot);
              this.dotMeshes.push(dot);
              this.backDotMeshes.push(backDot);
            }
          }
        }

        const barGeo = new THREE.CylinderGeometry(0.0022 * dotScale, 0.0022 * dotScale, 1.0, 8);
        this.tangentBars = [];
        const addBar = (rA, cA, rB, cB, rMid, cMid, side, axisKind) => {
          const mat = new THREE.MeshBasicMaterial({
            color: 0xf472b6,
            depthTest: true,
            transparent: true,
            opacity: 0.92,
          });
          const bar = new THREE.Mesh(barGeo, mat);
          bar.renderOrder = 28;
          bar.userData = { rA, cA, rB, cB, rMid, cMid, side, axisKind, isTangentBar: true, isPickable: false };
          grp.add(bar);
          this.tangentBars.push(bar);
        };

        for (const side of [1, -1]) {
          for (const rSeam of [3, 6, 9]) {
            for (let c = 0; c < surf.cols; c++) {
              if (side === -1 && (c === 0 || c === 6)) continue;
              addBar(rSeam - 1, c, rSeam + 1, c, rSeam, c, side, 'v');
            }
          }
          for (let r = 1; r < surf.rows - 1; r++) {
            addBar(r, 2, r, 4, r, 3, side, 'h');
          }
        }
        for (let r = 1; r < surf.rows - 1; r++) {
          addBar(r, 1, r, -1, r, 0, 1, 'symFront');
          addBar(r, 5, r, -5, r, 6, 1, 'symBack');
        }

        this.netLine = new THREE.LineSegments(
          new THREE.BufferGeometry(),
          new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35, depthTest: true })
        );
        this.netLine.renderOrder = 26;
        this.netLine.visible = this.showControlNet;

        this.frameBoxLine = new THREE.LineSegments(
          new THREE.BufferGeometry(),
          new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.88, depthTest: false })
        );
        this.frameBoxLine.renderOrder = 30;

        this.rowHighlightLine = new THREE.Line(
          new THREE.BufferGeometry(),
          new THREE.LineBasicMaterial({ color: 0x00f2fe, transparent: true, opacity: 0.95, depthTest: false })
        );
        this.rowHighlightLine.renderOrder = 31;

        this.colHighlightLine = new THREE.Line(
          new THREE.BufferGeometry(),
          new THREE.LineBasicMaterial({ color: 0xffab40, transparent: true, opacity: 0.95, depthTest: false })
        );
        this.colHighlightLine.renderOrder = 31;

        grp.add(this.netLine, this.frameBoxLine, this.rowHighlightLine, this.colHighlightLine);
        this._syncTorsoMaterialBias();
        this._syncControlCageGeometry();
      }

  _syncControlCageGeometry() {
        const THREE = this.human?.THREE;
        const surf = this._getActiveSurface();
        if (!THREE || !surf || !this.cageGroup) return;

        const sq = this.human?.shapeOptions?.squareness;
        const pts = surf.getEffectivePoints(sq);
        const sel = this.selected;

        const activeRowGrp = (sel && this.parallelTangents !== false) ? TorsoBezierSurface.getRowGroup(sel.r) : (sel ? [sel.r] : []);
        const activeColGrp = (sel && this.parallelTangents !== false) ? TorsoBezierSurface.getColGroup(sel.c) : (sel ? [sel.c] : []);

        for (let i = 0; i < this.dotMeshes.length; i++) {
          const dot = this.dotMeshes[i];
          const backDot = this.backDotMeshes[i];
          const { r, c, side, baseRadius, isMasterCorner, isSeam } = dot.userData;
          const p = pts[r][c];
          dot.position.set(side * p[0], p[1], p[2]);

          const visible = side === 1 || this.showMirrorHandles;
          dot.visible = visible;
          if (backDot) {
            backDot.position.copy(dot.position);
            backDot.visible = visible && Boolean(this.dimBackPoints) && !this.xrayTorso;
          }

          const isPrimarySel = Boolean(sel && r === sel.r && c === sel.c && side === sel.side);
          const isRowMatch = Boolean(sel && this.selectionMode === 'row' && r === sel.r);
          const isColMatch = Boolean(sel && this.selectionMode === 'col' && c === sel.c && (side === sel.side || c === 0 || c === 6));
          const isBlockMember = Boolean(
            sel &&
            this.selectionMode === 'point' &&
            activeRowGrp.includes(r) &&
            activeColGrp.includes(c) &&
            (side === sel.side || c === 0 || c === 6)
          );

          if (isPrimarySel) {
            dot.material.color.setHex(0xffffff);
            dot.scale.setScalar(baseRadius * 1.48);
          } else if (isBlockMember) {
            dot.material.color.setHex(0xfde047);
            dot.scale.setScalar(baseRadius * 1.24);
          } else if (isRowMatch) {
            dot.material.color.setHex(0x00f2fe);
            dot.scale.setScalar(baseRadius * 1.25);
          } else if (isColMatch) {
            dot.material.color.setHex(0xffab40);
            dot.scale.setScalar(baseRadius * 1.25);
          } else if (isMasterCorner) {
            dot.material.color.setHex(0xfbbf24);
            dot.scale.setScalar(baseRadius);
          } else if (isSeam) {
            dot.material.color.setHex(0x38bdf8);
            dot.scale.setScalar(baseRadius);
          } else {
            dot.material.color.setHex(0x34d399);
            dot.scale.setScalar(baseRadius);
          }
        }

        const up = new THREE.Vector3(0, 1, 0);
        const pA = new THREE.Vector3();
        const pB = new THREE.Vector3();
        const dir = new THREE.Vector3();
        const getGridPt = (r, cRaw, side) => {
          const c = Math.abs(cRaw);
          const s = cRaw < 0 ? -1 : side;
          const pt = pts[r][c];
          return [s * pt[0], pt[1], pt[2]];
        };

        for (const bar of (this.tangentBars || [])) {
          const { rA, cA, rB, cB, rMid, cMid, side, axisKind } = bar.userData;
          const vis = (side === 1 || this.showMirrorHandles) && this.showControlNet;
          bar.visible = vis;
          if (!vis) continue;

          pA.set(...getGridPt(rA, cA, side));
          pB.set(...getGridPt(rB, cB, side));
          dir.subVectors(pB, pA);
          const len = dir.length();
          if (len < 1e-5) {
            bar.visible = false;
            continue;
          }
          bar.position.copy(pA).add(pB).multiplyScalar(0.5);
          bar.scale.set(1, len, 1);
          bar.quaternion.setFromUnitVectors(up, dir.divideScalar(len));

          const isActiveBar = Boolean(sel && (
            (axisKind === 'v' && sel.side === side && sel.c === cMid && Math.abs(sel.r - rMid) <= 1) ||
            (axisKind === 'h' && sel.side === side && sel.r === rMid && Math.abs(sel.c - cMid) <= 1) ||
            (axisKind === 'symFront' && sel.r === rMid && sel.c <= 1) ||
            (axisKind === 'symBack' && sel.r === rMid && sel.c >= 5)
          ));
          bar.material.color.setHex(isActiveBar ? 0xffffff : 0xf472b6);
          bar.scale.x = isActiveBar ? 1.55 : 1.0;
          bar.scale.z = isActiveBar ? 1.55 : 1.0;
        }

        if (this.frameBoxLine) {
          const showBox = Boolean(sel && this.selectionMode === 'point' && this.parallelTangents !== false && activeRowGrp.length > 1);
          this.frameBoxLine.visible = showBox;
          if (showBox) {
            const segs = [];
            const colSpecs = (sel.c <= 1)
              ? [-1, 0, 1]
              : (sel.c >= 5 ? [-5, 6, 5] : activeColGrp);
            const sgn = (sel.c <= 1 || sel.c >= 5) ? 1 : sel.side;
            for (const rr of activeRowGrp) {
              for (let k = 0; k < colSpecs.length - 1; k++) {
                const a = getGridPt(rr, colSpecs[k], sgn);
                const b = getGridPt(rr, colSpecs[k + 1], sgn);
                segs.push(a[0], a[1], a[2], b[0], b[1], b[2]);
              }
            }
            for (const cc of colSpecs) {
              for (let k = 0; k < activeRowGrp.length - 1; k++) {
                const a = getGridPt(activeRowGrp[k], cc, sgn);
                const b = getGridPt(activeRowGrp[k + 1], cc, sgn);
                segs.push(a[0], a[1], a[2], b[0], b[1], b[2]);
              }
            }
            this.frameBoxLine.geometry.dispose();
            this.frameBoxLine.geometry = new THREE.BufferGeometry();
            this.frameBoxLine.geometry.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
          }
        }

        if (this.netLine) {
          this.netLine.visible = this.showControlNet;
          if (this.showControlNet) {
            const segPts = [];
            const addSideNet = (sgn) => {
              for (let r = 0; r < surf.rows; r++) {
                for (let c = 0; c < surf.cols - 1; c++) {
                  const a = pts[r][c], b = pts[r][c + 1];
                  segPts.push(sgn * a[0], a[1], a[2], sgn * b[0], b[1], b[2]);
                }
              }
              for (let c = 0; c < surf.cols; c++) {
                for (let r = 0; r < surf.rows - 1; r++) {
                  const a = pts[r][c], b = pts[r + 1][c];
                  segPts.push(sgn * a[0], a[1], a[2], sgn * b[0], b[1], b[2]);
                }
              }
            };
            addSideNet(1);
            if (this.showMirrorHandles) addSideNet(-1);
            this.netLine.geometry.dispose();
            this.netLine.geometry = new THREE.BufferGeometry();
            this.netLine.geometry.setAttribute('position', new THREE.Float32BufferAttribute(segPts, 3));
          }
        }

        if (this.rowHighlightLine) {
          this.rowHighlightLine.visible = Boolean(sel);
          if (sel) {
            const rPts = [];
            const row = pts[sel.r];
            for (let c = 0; c < surf.cols; c++) rPts.push(new THREE.Vector3(row[c][0], row[c][1], row[c][2]));
            for (let c = surf.cols - 2; c >= 0; c--) rPts.push(new THREE.Vector3(-row[c][0], row[c][1], row[c][2]));
            this.rowHighlightLine.geometry.dispose();
            this.rowHighlightLine.geometry = new THREE.BufferGeometry().setFromPoints(rPts);
          }
        }

        if (this.colHighlightLine) {
          this.colHighlightLine.visible = Boolean(sel);
          if (sel) {
            const cPts = [];
            for (let r = 0; r < surf.rows; r++) {
              const p = pts[r][sel.c];
              cPts.push(new THREE.Vector3(sel.side * p[0], p[1], p[2]));
            }
            this.colHighlightLine.geometry.dispose();
            this.colHighlightLine.geometry = new THREE.BufferGeometry().setFromPoints(cPts);
          }
        }
      }

  _getSelectedWorldPos(outVec = null) {
      const THREE = this.human?.THREE;
      const parentJoint = this._getActiveParentJoint();
      const surf = this._getActiveSurface();
      if (!THREE || !parentJoint || !surf || !this.selected) return null;
      const sq = this.human?.shapeOptions?.squareness;
      const pts = surf.getEffectivePoints(sq);
      const p = pts[this.selected.r]?.[this.selected.c];
      if (!p) return null;
      this.human.rootGroup?.updateMatrixWorld(true);
      const v = outVec || new THREE.Vector3();
      v.set(this.selected.side * p[0], p[1], p[2]).applyMatrix4(parentJoint.matrixWorld);
      return v;
    }

  _ensureManipulator() {
        if (this.manip || !this.human?.THREE || typeof globalThis.AccuDrawManipulator === 'undefined') {
          return this.manip;
        }
        const THREE = this.human.THREE;
        const scene = this.human.loader?.scene || this.human.rootGroup?.parent;
        const cam = this.human.loader?.camera || null;
        const dom = this._getCanvasWrap();
        if (!scene || !dom) return null;

        this.manip = new globalThis.AccuDrawManipulator(THREE, {
          scene,
          camera: cam,
          domElement: dom,
          autoAttach: true,
          mode: 'planeFlip',
          planeProvider: () => this.selected
            ? this._getControlPlaneSpecs(this.selected.r, this.selected.c, this.selected.side)
            : [],
          discRadius: 0.082,
          viewRadiusFraction: 0.050,
          minVisualScale: 0.25,
          maxVisualScale: 2.2,
          snapStep: 0.005,
          snapDeg: 5,
          popToCursorOnDisc: false,
          allowTranslate: true,
          allowRimRotate: true,
          cycleAllOnTap: true,
          autoViewDepth: true,
          onDragStart: () => {
            const surf = this._getActiveSurface();
            const parentJoint = this._getActiveParentJoint();
            if (!surf || !parentJoint || !this.selected) return;
            const p = surf.points[this.selected.r][this.selected.c];
            this._dragCtx = {
              r: this.selected.r,
              c: this.selected.c,
              side: this.selected.side,
              mode: this.selectionMode,
              parallelTangents: this.parallelTangents !== false,
              startSurface: surf.clone(),
              startLocal: new THREE.Vector3(this.selected.side * p[0], p[1], p[2]),
              preHistorySnap: this.human.history?.captureSnapshot() || null,
              didMove: false,
            };
          },
          onDragMove: (info) => {
            const parentJoint = this._getActiveParentJoint();
            const surf = this._getActiveSurface();
            const mesh = this._getActiveMesh();
            if (!parentJoint || !surf) return;

            if (!this._dragCtx && this.selected && (info?.isNormalNudge || info?.isPlanarNudge) && info.deltaWorld) {
              this._beginDebouncedJogUndo();
              parentJoint.updateMatrixWorld(true);
              const pInvQ = new THREE.Quaternion();
              parentJoint.getWorldQuaternion(pInvQ).invert();
              const pScale = new THREE.Vector3();
              parentJoint.getWorldScale(pScale);
              const localD = info.deltaWorld.clone().applyQuaternion(pInvQ);
              surf.moveControl(this.selected.r, this.selected.c, [
                (localD.x / Math.max(1e-4, pScale.x)) * this.selected.side,
                localD.y / Math.max(1e-4, pScale.y),
                localD.z / Math.max(1e-4, pScale.z),
              ], this.selectionMode, {
                parallelTangents: this.parallelTangents !== false,
              });
              if (mesh && !surf.updateMeshInPlace(mesh, this.human)) {
                this.human._buildSkeleton();
                this.human.applyPose();
                this._syncWireOverlay();
                this._buildControlCage();
              }
              this._syncControlCageGeometry();
              const wp = this._getSelectedWorldPos();
              if (wp) this.manip?.setAnchorPosition(wp);
              this.human.inspector?.redrawOverlay?.();
              this._updateLiveReadout();
              this._commitDebouncedJogUndo();
              return;
            }

            if (!this._dragCtx && this.selected && info?.isRotateNudge && info.worldAxis && Math.abs(info.deltaAngleRad || 0) > 1e-6) {
              this._beginDebouncedJogUndo();
              parentJoint.updateMatrixWorld(true);
              const pInvQ = new THREE.Quaternion();
              parentJoint.getWorldQuaternion(pInvQ).invert();
              const localAxis = info.worldAxis.clone().applyQuaternion(pInvQ).normalize();
              localAxis.x *= this.selected.side;
              const rotated = surf.rotateControl(
                THREE,
                this.selected.r,
                this.selected.c,
                localAxis,
                this.selected.side * info.deltaAngleRad,
                { parallelTangents: this.parallelTangents !== false }
              );
              if (rotated) {
                if (mesh && !surf.updateMeshInPlace(mesh, this.human)) {
                  this.human._buildSkeleton();
                  this.human.applyPose();
                  this._syncWireOverlay();
                  this._buildControlCage();
                }
                this._syncControlCageGeometry();
                this._syncManipulatorToSelection(false, false);
                this.human.inspector?.redrawOverlay?.();
                this._updateLiveReadout();
              }
              this._commitDebouncedJogUndo();
              return;
            }

            const ctx = this._dragCtx;
            if (!ctx) return;

            parentJoint.updateMatrixWorld(true);
            if (info.worldAxis && info.angleRad !== undefined) {
              const pInvQ = new THREE.Quaternion();
              parentJoint.getWorldQuaternion(pInvQ).invert();
              const localAxis = info.worldAxis.clone().applyQuaternion(pInvQ).normalize();
              localAxis.x *= ctx.side;
              surf.points = TorsoBezierSurface.clonePoints(ctx.startSurface.points);
              const rotated = surf.rotateControl(
                THREE,
                ctx.r,
                ctx.c,
                localAxis,
                ctx.side * info.angleRad,
                { parallelTangents: ctx.parallelTangents }
              );
              if (!rotated) return;
              if (Math.abs(info.angleRad) > 1e-4) ctx.didMove = true;
            } else if (info?.worldPos) {
              const curLocal = parentJoint.worldToLocal(info.worldPos.clone());
              const dx = (curLocal.x - ctx.startLocal.x) * ctx.side;
              const dy = curLocal.y - ctx.startLocal.y;
              const dz = curLocal.z - ctx.startLocal.z;
              if (Math.hypot(dx, dy, dz) > 1e-4) ctx.didMove = true;
              surf.points = TorsoBezierSurface.clonePoints(ctx.startSurface.points);
              surf.moveControl(ctx.r, ctx.c, [dx, dy, dz], ctx.mode, { parallelTangents: ctx.parallelTangents });
            } else {
              return;
            }

            if (mesh) {
              if (!surf.updateMeshInPlace(mesh, this.human)) {
                this.human._buildSkeleton();
                this.human.applyPose();
                this._syncWireOverlay();
                this._buildControlCage();
              }
            }
            this._syncControlCageGeometry();
            const wp = this._getSelectedWorldPos();
            if (wp) this.manip?.setAnchorPosition(wp);
            this.human.inspector?.redrawOverlay?.();
            this._updateLiveReadout();
          },
          onDragEnd: () => {
            const ctx = this._dragCtx;
            this._dragCtx = null;
            if (this.human.loader?.controls) this.human.loader.controls.enabled = true;
            if (ctx?.didMove) {
              if (ctx.preHistorySnap) {
                this.human.history?.pushSnapshot(ctx.preHistorySnap);
              } else if (ctx.startSurface) {
                this._pushUndo(ctx.startSurface);
              }
              const wp = this._getSelectedWorldPos();
              if (wp) this.manip?._applyViewDepth(wp);
            }
            this._refreshUI();
            this.human.midiPanel?.syncProfile?.();
          },
          onPlaneChanged: () => {
            this._syncManipulatorToSelection(false, false);
            this._refreshUI();
          },
        });
        this.manip._attachedControls = this.human.loader?.controls || null;
        this.manip._attachedTarget = this.human.loader?.controls?.target || null;
        return this.manip;
      }
  _syncManipulatorToSelection(updateDepth = false, resetPin = false) {
        const manip = this._ensureManipulator();
        if (!manip) return;
        const wp = this._getSelectedWorldPos();
        if (!wp || !this.selected) {
          manip.setVisible(false);
          this.human.midiPanel?.syncProfile?.();
          return;
        }

        if (resetPin) {
          manip.frame.clearPreferredPlane();
          if (manip.planeFlipper) {
            manip.planeFlipper.isPinned = false;
          }
        }
        manip.setAnchorPosition(wp);
        if (resetPin && manip.planeFlipper) {
          manip.planeFlipper._syncOrientationToFrame(false);
        }
        manip.setVisible(this.isActive);
        manip.update(0.016);
        if (updateDepth) manip._applyViewDepth(wp);
        this.human.midiPanel?.syncProfile?.();
      }

  selectControl(r, c, side = 1) {
      const surf = this._getActiveSurface();
      if (!surf) return;
      this.selected = {
        r: Math.max(0, Math.min(surf.rows - 1, r)),
        c: Math.max(0, Math.min(surf.cols - 1, c)),
        side: (c === 0 || c === 6 || r === 0 || r === 12) ? 1 : (side < 0 ? -1 : 1),
      };
      this._syncControlCageGeometry();
      this._syncManipulatorToSelection(true, true);
      this._refreshUI();
    }
  setSelectionMode(mode) {
      if (!['point', 'row', 'col'].includes(mode)) return;
      this.selectionMode = mode;
      this._syncControlCageGeometry();
      this._syncManipulatorToSelection(false, true);
      this._refreshUI();
    }

  _pushUndo(prevSurface = null) {
      const snap = (prevSurface || this._getActiveSurface())?.toCompactJSON();
      if (!snap) return;
      this._undoStack.push(JSON.stringify(snap));
      if (this._undoStack.length > 50) this._undoStack.shift();
      this._redoStack = [];
    }

  undo() {
        if (this.human?.history && this.human.history.undoStack.length > 0) {
          return this.human.history.undo();
        }
        if (this._undoStack.length === 0 || !this._getActiveSurface()) return false;
        this._redoStack.push(JSON.stringify(this._getActiveSurface().toCompactJSON()));
        const prev = JSON.parse(this._undoStack.pop());
        const restored = TorsoBezierSurface.fromCompactJSON(prev);
        if (this.activePart === 'head') this.human.bezierHeadSurface = restored;
        else this.human.bezierTorsoSurface = restored;
        this._rebuildMeshFromSurface();
        return true;
      }

  redo() {
        if (this.human?.history && this.human.history.redoStack.length > 0) {
          return this.human.history.redo();
        }
        if (this._redoStack.length === 0 || !this._getActiveSurface()) return false;
        this._undoStack.push(JSON.stringify(this._getActiveSurface().toCompactJSON()));
        const next = JSON.parse(this._redoStack.pop());
        const restored = TorsoBezierSurface.fromCompactJSON(next);
        if (this.activePart === 'head') this.human.bezierHeadSurface = restored;
        else this.human.bezierTorsoSurface = restored;
        this._rebuildMeshFromSurface();
        return true;
      }

  resetToDefaultTorso(useProcedural = false) {
        const THREE = this.human?.THREE;
        if (!THREE) return;
        this.human.history?.pushSnapshot();
        this._pushUndo();
        if (this.activePart === 'head') {
          this.human.bezierHeadSurface = TorsoBezierSurface.fromHeadMesh(THREE, this.human);
        } else {
          this.human.bezierTorsoSurface = useProcedural
            ? TorsoBezierSurface.fromUnifiedTorso(THREE, this.human)
            : TorsoBezierSurface.createDefault();
        }
        this._rebuildMeshFromSurface();
      }

  _rebuildMeshFromSurface() {
        const surf = this._getActiveSurface();
        const mesh = this._getActiveMesh();
        if (surf && mesh) {
          if (!surf.updateMeshInPlace(mesh, this.human)) {
            this.human._buildSkeleton();
            this.human.applyPose();
            this._syncWireOverlay();
            this._buildControlCage();
          }
          this._syncControlCageGeometry();
          this._syncManipulatorToSelection(false, false);
          this.human.inspector?.redrawOverlay?.();
          this._refreshUI();
        }
      }
  _getHitTargets() {
    const out = [];
    for (const dot of this.dotMeshes) {
      if (dot.visible && dot.children[0]) out.push(dot.children[0]);
    }
    return out;
  }

  _bindEvents() {
        const canvasWrap = this._getCanvasWrap();
        if (!canvasWrap || this._bound) return;

        let rmbDown = null;
        let lmbEmptyDown = null;
        let suppressCtxUntil = 0;

        const getNdc = (ev) => {
          const rect = canvasWrap.getBoundingClientRect();
          return {
            x: ((ev.clientX - rect.left) / rect.width) * 2 - 1,
            y: -((ev.clientY - rect.top) / rect.height) * 2 + 1,
          };
        };

        const pickForegroundHit = (rc, targets) => {
          const hits = rc.intersectObjects(targets, false);
          if (hits.length === 0) return null;
          const activeMesh = this._getActiveMesh();
          if (this.xrayTorso || !activeMesh) return hits[0];
          const surfHits = rc.intersectObject(activeMesh, false);
          if (surfHits.length === 0) return hits[0];
          const frontSurfaceDist = surfHits[0].distance;
          return hits.find((h) => h.distance <= frontSurfaceDist + 0.032) || null;
        };

        const startManipDrag = (e, hitObj, hitPoint, extra = {}) => {
          if (this.human.loader?.controls) this.human.loader.controls.enabled = false;
          this._manipDragActive = true;
          this.manip.beginDrag(e, hitPoint, {
            fromDisc: Boolean(hitObj?.userData?.isPlaneDisc || extra.fromDisc),
            fromRim: Boolean(hitObj?.userData?.isPlaneRim || extra.fromRim),
            fromArrow: Boolean(hitObj?.userData?.isPlaneArrow || extra.fromArrow),
            fromBody: Boolean(extra.fromBody),
            hitObject: hitObj,
          });
          canvasWrap.style.cursor = (hitObj?.userData?.isPlaneRim || extra.fromRim) ? 'grab' : 'grabbing';
          e.stopImmediatePropagation();
          e.stopPropagation();
        };

        const onDown = (e) => {
          if (!this.isActive) return;

          if (e.button === 2) {
            if (this._manipDragActive) {
              const surf = this._getActiveSurface();
              if (this._dragCtx?.startSurface && surf) {
                surf.points = TorsoBezierSurface.clonePoints(this._dragCtx.startSurface.points);
                this._rebuildMeshFromSurface();
              }
              this._dragCtx = null;
              this._manipDragActive = false;
              this.manip?.dismiss?.();
              if (this.human.loader?.controls) this.human.loader.controls.enabled = true;
              suppressCtxUntil = performance.now() + 450;
              e.stopImmediatePropagation();
              e.preventDefault();
              return;
            }
            rmbDown = { x: e.clientX, y: e.clientY };
            return;
          }

          if (e.button !== 0 || e.altKey) return;
          const cam = this.human.loader?.camera;
          const rc = this._ensureRaycaster();
          if (!cam || !rc) return;

          rc.setFromCamera(getNdc(e), cam);

          const manipTargets = (this.selected && this.manip?.group?.visible) ? this.manip.getHitTargets() : [];
          const manipHits = manipTargets.length > 0 ? rc.intersectObjects(manipTargets, false) : [];
          const rimOrArrowHit = manipHits.find((h) => h.object.userData?.isPlaneRim || h.object.userData?.isPlaneArrow);
          if (rimOrArrowHit) {
            startManipDrag(e, rimOrArrowHit.object, rimOrArrowHit.point);
            return;
          }

          const dotHit = pickForegroundHit(rc, this._getHitTargets());
          if (dotHit) {
            const ud = dotHit.object.userData;
            const same = Boolean(this.selected && ud.r === this.selected.r && ud.c === this.selected.c && ud.side === this.selected.side);
            if (!same) this.selectControl(ud.r, ud.c, ud.side);

            if (this.manip && this.manip.group.visible) {
              const wp = this._getSelectedWorldPos() || dotHit.point;
              startManipDrag(e, dotHit.object, wp, { fromDisc: same, fromBody: !same });
            } else {
              e.stopImmediatePropagation();
              e.stopPropagation();
            }
            return;
          }

          const discHit = manipHits.find((h) => h.object.userData?.isPlaneDisc);
          if (discHit) {
            startManipDrag(e, discHit.object, discHit.point);
            return;
          }

          const barTargets = (this.tangentBars || []).filter((b) => b.visible);
          const barHit = pickForegroundHit(rc, barTargets);
          if (barHit) {
            const ud = barHit.object.userData;
            this.selectControl(ud.rMid, ud.cMid, ud.side);
            if (this.manip && this.manip.group.visible) {
              const wp = this._getSelectedWorldPos() || barHit.point;
              startManipDrag(e, barHit.object, wp, { fromBody: true });
            } else {
              e.stopImmediatePropagation();
              e.stopPropagation();
            }
            return;
          }

          lmbEmptyDown = { x: e.clientX, y: e.clientY };
        };

        const onMove = (e) => {
          if (!this.isActive) return;
          if (this._manipDragActive && this.manip) {
            if (e.buttons !== undefined && (e.buttons & 1) === 0) {
              this._endDrag();
              return;
            }
            e.stopImmediatePropagation();
            e.stopPropagation();
            this.manip.updateDrag(e);
            return;
          }

          const cam = this.human.loader?.camera;
          const rc = this._ensureRaycaster();
          const THREE = this.human?.THREE;
          if (!cam || !rc) return;
          rc.setFromCamera(getNdc(e), cam);

          const manipTargets = (this.selected && this.manip?.group?.visible) ? this.manip.getHitTargets() : [];
          const mHits = manipTargets.length > 0 ? rc.intersectObjects(manipTargets, false) : [];
          const rimOrArrow = mHits.find((h) => h.object.userData?.isPlaneRim || h.object.userData?.isPlaneArrow);

          if (rimOrArrow) {
            const ho = rimOrArrow.object;
            const pf = this.manip.planeFlipper;
            if (ho.userData?.isPlaneArrow) {
              const ax = ho.userData.planeAxis || 'u';
              const sign = ho.userData.planeSign || 1;
              pf?.setHoverZone?.('arrow', { axis: ax, sign });
              const spec = this.manip.frame.getPlaneSpec(pf.activePlane);
              const dir = ax === 'v' ? spec.vAxis : spec.uAxis;
              const colHex = ax === 'v' ? (spec.vColor || spec.colorHex) : (spec.uColor || spec.colorHex);
              const rect = canvasWrap.getBoundingClientRect();
              const p0 = this.manip._anchorWorld.clone().project(cam);
              const p1 = this.manip._anchorWorld.clone().addScaledVector(dir, 0.1).project(cam);
              const deg = (Math.atan2(-(p1.y - p0.y) * rect.height, (p1.x - p0.x) * rect.width) * 180) / Math.PI;
              canvasWrap.style.cursor = globalThis.AccuDrawManipulator?.getCursorForZone?.('arrow', {
                screenAngleDeg: deg,
                colorCss: THREE ? ('#' + new THREE.Color(colHex).getHexString()) : '#38bdf8'
              }) || 'move';
            } else {
              const spec = this.manip.frame.getPlaneSpec(pf.activePlane);
              const rel = rimOrArrow.point.clone().sub(this.manip._anchorWorld);
              const rimAngle = Math.atan2(rel.dot(spec.vAxis), rel.dot(spec.uAxis));
              pf?.setHoverZone?.('rim', { rimAngle });
              canvasWrap.style.cursor = globalThis.AccuDrawManipulator?.getCursorForZone?.('rim') || 'grab';
            }
            return;
          }

          const dotHit = pickForegroundHit(rc, this._getHitTargets());
          if (dotHit) {
            const ud = dotHit.object.userData;
            const same = Boolean(this.selected && ud.r === this.selected.r && ud.c === this.selected.c && ud.side === this.selected.side);
            if (same && this.manip?.planeFlipper) {
              this.manip.planeFlipper.setHoverZone?.('disc');
              canvasWrap.style.cursor = 'move';
            } else {
              this.manip?.planeFlipper?.setHoverZone?.(null);
              canvasWrap.style.cursor = 'pointer';
            }
            return;
          }

          if (mHits.length > 0) {
            const pf = this.manip.planeFlipper;
            pf?.setHoverZone?.('disc');
            canvasWrap.style.cursor = globalThis.AccuDrawManipulator?.getCursorForZone?.('disc', {
              allowTranslate: pf?._isAxisAllowed?.('u') || pf?._isAxisAllowed?.('v'),
              canRotate: pf?._isRimRotateAllowedForPlane?.()
            }) || 'move';
            return;
          }

          this.manip?.planeFlipper?.setHoverZone?.(null);
          if (pickForegroundHit(rc, (this.tangentBars || []).filter((b) => b.visible))) {
            canvasWrap.style.cursor = 'pointer';
          } else {
            canvasWrap.style.cursor = 'default';
          }
        };

        const onUp = (e) => {
          if (!this.isActive) return;
          if (e.button === 2 && rmbDown) {
            const dist = Math.hypot(e.clientX - rmbDown.x, e.clientY - rmbDown.y);
            rmbDown = null;
            if (dist <= 5 && this.selected) {
              suppressCtxUntil = performance.now() + 450;
              this.deselectControl();
              e.preventDefault();
              e.stopImmediatePropagation();
            }
            return;
          }
          if (lmbEmptyDown) {
            const dist = Math.hypot(e.clientX - lmbEmptyDown.x, e.clientY - lmbEmptyDown.y);
            lmbEmptyDown = null;
            if (dist <= 5 && this.selected && !this._manipDragActive) {
              const rc = this._ensureRaycaster();
              const cam = this.human.loader?.camera;
              const activeMesh = this._getActiveMesh();
              const rect = canvasWrap.getBoundingClientRect();
              const inCanvas = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
              if (inCanvas && rc && cam && activeMesh) {
                rc.setFromCamera(getNdc(e), cam);
                if (rc.intersectObject(activeMesh, false).length === 0) {
                  this.deselectControl();
                }
              }
            }
          }
          if (!this._manipDragActive) return;
          this._endDrag();
          e.stopImmediatePropagation();
        };

        const onContextMenu = (e) => {
          if (performance.now() < suppressCtxUntil) {
            e.preventDefault();
            e.stopPropagation();
          }
        };

        const pickAxisAlignedPlane = (worldAxisVec) => {
          if (!this.manip || !this.selected) return;
          const keys = this.manip.frame.getPlaneKeys();
          let bestK = keys[0];
          let bestDot = -1;
          for (const k of keys) {
            const sp = this.manip.frame.getPlaneSpec(k);
            const d = Math.abs(sp.normal.dot(worldAxisVec));
            if (d > bestDot) {
              bestDot = d;
              bestK = k;
            }
          }
          if (bestK) {
            this.manip.planeFlipper.activePlane = bestK;
            this.manip.planeFlipper.isPinned = true;
            this.manip.frame.setPreferredPlane(bestK, this.human.loader?.camera, this.manip._anchorWorld);
            this.manip.planeFlipper._syncOrientationToFrame(true);
            this._syncManipulatorToSelection(false, false);
            this._refreshUI();
          }
        };

        const onKey = (e) => {
          if (!this.isActive) return;
          const tag = document.activeElement?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
          const k = e.key.toLowerCase();
          const THREE = this.human?.THREE;
          if ((e.metaKey || e.ctrlKey) && k === 'z') {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (e.shiftKey) this.redo();
            else this.undo();
          } else if ((e.metaKey || e.ctrlKey) && k === 'y') {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.redo();
          } else if (e.key === ' ') {
            if (this.selected) {
              e.preventDefault();
              this.manip?.planeFlipper?.flipNextPlane();
              this._syncManipulatorToSelection(false, false);
              this._refreshUI();
            }
          } else if (THREE && (k === 't' || k === 'f' || k === 's')) {
            const vec = k === 't' ? new THREE.Vector3(0, 1, 0) : (k === 'f' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0));
            pickAxisAlignedPlane(vec);
          } else if (k === '1') {
            this.setSelectionMode('point');
          } else if (k === '2') {
            this.setSelectionMode('row');
          } else if (k === '3') {
            this.setSelectionMode('col');
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (this.selected) {
              this.deselectControl();
            } else {
              this.close(true);
            }
          }
        };

        canvasWrap.addEventListener('pointerdown', onDown, { capture: true });
        canvasWrap.addEventListener('pointermove', onMove, { capture: true });
        canvasWrap.addEventListener('contextmenu', onContextMenu, { capture: true });
        window.addEventListener('pointerup', onUp, { capture: true });
        window.addEventListener('keydown', onKey, { capture: true });
        this._bound = { canvasWrap, onDown, onMove, onUp, onKey, onContextMenu };
      }
  _endDrag() {
    this._manipDragActive = false;
    this.manip?.endDrag();
    if (this.human.loader?.controls) this.human.loader.controls.enabled = true;
    const cw = this._getCanvasWrap();
    if (cw) cw.style.cursor = 'default';
  }

  _unbindEvents() {
      if (!this._bound) return;
      const { canvasWrap, onDown, onMove, onUp, onKey, onContextMenu } = this._bound;
      canvasWrap?.removeEventListener('pointerdown', onDown, { capture: true });
      canvasWrap?.removeEventListener('pointermove', onMove, { capture: true });
      if (onContextMenu) canvasWrap?.removeEventListener('contextmenu', onContextMenu, { capture: true });
      window.removeEventListener('pointerup', onUp, { capture: true });
      window.removeEventListener('keydown', onKey, { capture: true });
      this._bound = null;
    }

  _updateLiveReadout() {
      if (!this.ui.readout) return;
      const surf = this._getActiveSurface();
      if (!surf) return;
      const partLbl = this.activePart === 'head' ? 'Head' : 'Torso';
      if (!this.selected) {
        this.ui.readout.textContent = `[${partLbl}] No control point selected.\nClick any dot or pink tangent bar to edit • Right-click to release.`;
        return;
      }
      const p = surf.points[this.selected.r][this.selected.c];
      const role = TorsoBezierSurface.getControlRole(this.selected.r, this.selected.c);
      const isCenterline = role.cSeam === 0 || role.cSeam === 6;

      const pf = this.manip?.planeFlipper;
      const planeKey = pf?.activePlane || 'tangent';
      const spec = this.manip?.frame?.getPlaneSpec(planeKey);
      const planeLbl = spec?.label || planeKey;
      const canRot = pf?._isRimRotateAllowedForPlane?.(planeKey);

      let roleTxt = 'Handle';
      let dofTxt = 'Move';
      if (this.selectionMode === 'row') {
        roleTxt = 'Full Ring (Row)';
        dofTxt = 'Move Ring';
      } else if (this.selectionMode === 'col') {
        roleTxt = isCenterline ? 'Centerline Col (X=0)' : 'Full Profile (Col)';
        dofTxt = isCenterline ? 'Move Y/Z' : 'Move Col';
      } else if (role.kind === 'middle') {
        roleTxt = isCenterline ? 'Centerline Frame Center' : '9-Pt Frame Center';
        dofTxt = isCenterline ? 'Move Y/Z • Rot 1D Pitch' : 'Move All 9 • Rot 3D';
      } else if (role.kind === 'vertSide' || role.kind === 'horizSide') {
        roleTxt = isCenterline ? 'Centerline Side Handle' : '9-Pt Edge Midpoint';
        dofTxt = canRot ? 'G1 Tangency • Rot 1D Main' : (isCenterline ? 'G1 Tangency • Rot Locked' : 'G1 Tangency • Flip Main to Rot');
      } else if (role.kind === 'corner') {
        roleTxt = '9-Pt Frame Corner';
        dofTxt = 'Free Corner (G1 Straight Edges)';
      } else if (role.kind === 'pole' || role.kind === 'poleRing') {
        roleTxt = role.kind === 'pole' ? 'Pole (X=0)' : 'Cap Tangent Ring';
        dofTxt = 'Move';
      }

      this.ui.readout.textContent =
        `[${partLbl}] R${this.selected.r} C${this.selected.c} (${roleTxt}) • ${dofTxt}\n` +
        `Plane: ${planeLbl} • Pos: (${(this.selected.side * p[0]).toFixed(3)}, ${p[1].toFixed(3)}, ${p[2].toFixed(3)}) m`;
    }

  _openDialog() {
        if (this.dialog?.element) {
          this.dialog.element.style.display = 'flex';
          this.dialog.bringToFront?.();
          return;
        }
        const make = globalThis.makeElement;
        if (!make || typeof UITools === 'undefined') return;

        this.human.ui?.injectStyles?.();
        const root = make('div', { className: 'hu-panel' });

        this.ui.partBtns = {};
        const partBar = make('div', { style: { display: 'flex', gap: '5px', alignItems: 'center' } },
          make('div', { className: 'hu-seg' },
            ...[['torso', 'Torso'], ['head', 'Head (Sym)']].map(([pk, pl]) => {
              const b = make('button', {
                className: `hu-seg-btn${this.activePart === pk ? ' active' : ''}`,
                onClick: () => {
                  this.setActivePart(pk);
                  if (pk === 'head') this.human.setCameraView?.('head');
                  else this.human.setCameraView?.('threeQuarter');
                },
              }, pl);
              this.ui.partBtns[pk] = b;
              return b;
            })
          ),
          make('button', {
            className: 'hu-btn',
            title: 'Focus camera on active part',
            onClick: () => this.human.setCameraView?.(this.activePart === 'head' ? 'head' : 'threeQuarter'),
          }, '🔍')
        );

        const readout = make('div', {
          style: { fontFamily: 'monospace', fontSize: '11px', color: '#7cc4ff', whiteSpace: 'pre-line', lineHeight: '1.4' }
        }, '');
        this.ui.readout = readout;

        this.ui.modeBtns = {};
        const modeRow = make('div', { className: 'hu-seg' },
          ...[
            ['point', '• Frame / Point'],
            ['row', '― Row (Ring)'],
            ['col', '| Col (Prof)'],
          ].map(([mKey, mLbl]) => {
            const b = make('button', {
              className: `hu-seg-btn${this.selectionMode === mKey ? ' active' : ''}`,
              onClick: () => this.setSelectionMode(mKey),
            }, mLbl);
            this.ui.modeBtns[mKey] = b;
            return b;
          })
        );

        const planeRow = make('div', { style: { display: 'flex', gap: '4px' } },
          ...[['tangent', 'Main Surf'], ['ring', 'T: Ring (XZ)'], ['profile', 'Profile']].map(([pk, pl]) =>
            make('button', {
              className: 'hu-btn',
              style: { flex: '1' },
              onClick: () => {
                if (!this.manip || !this.selected) return;
                const keys = this.manip.frame.getPlaneKeys();
                const targetK = keys.includes(pk) ? pk : keys[0];
                this.manip.planeFlipper.activePlane = targetK;
                this.manip.planeFlipper.isPinned = true;
                this.manip.frame.setPreferredPlane(targetK, this.human.loader?.camera, this.manip._anchorWorld);
                this.manip.planeFlipper._syncOrientationToFrame(true);
                this._syncManipulatorToSelection(false, false);
                this._refreshUI();
              },
            }, pl)
          )
        );

        const btnFlatten = make('button', {
          className: 'hu-btn active',
          style: { width: '100%', fontWeight: '600', color: '#fef08a', borderColor: 'rgba(250,204,21,0.55)', background: 'rgba(113,63,18,0.28)' },
          title: 'Best-fit flatten every 9-point frame into a true plane with straight edges (least-squares average across all 9 points)',
          onClick: () => this.flattenFrames(),
        }, '📐 Flatten All 9-Pt Planes (Best-Fit + Straight Edges)');

        const spreadVal = make('span', { className: 'hu-val' }, '1.00x');
        let spreadBaseSurf = null;
        let spreadPreHist = null;
        const spreadSlider = make('input', {
          type: 'range',
          className: 'hu-slider',
          min: '0.25',
          max: '1.85',
          step: '0.02',
          value: '1.0',
          onPointerdown: () => {
            spreadBaseSurf = this._getActiveSurface()?.clone() || null;
            spreadPreHist = this.human.history?.captureSnapshot() || null;
          },
          onInput: (e) => {
            if (!this.selected) return;
            const f = parseFloat(e.target.value);
            spreadVal.textContent = `${f.toFixed(2)}x`;
            const surf = this._getActiveSurface();
            if (!surf || !spreadBaseSurf) return;
            surf.points = TorsoBezierSurface.clonePoints(spreadBaseSurf.points);
            surf.scaleEdgeSpread(this.selected.r, this.selected.c, f);
            this._rebuildMeshFromSurface();
          },
          onChange: () => {
            if (spreadPreHist) this.human.history?.pushSnapshot(spreadPreHist);
            spreadBaseSurf = null;
            spreadPreHist = null;
            spreadSlider.value = '1.0';
            spreadVal.textContent = '1.00x';
          }
        });
        this.ui.spreadSlider = spreadSlider;
        this.ui.spreadVal = spreadVal;

        const spreadRow = make('div', { className: 'hu-row' },
          make('div', { className: 'hu-row-head' }, make('span', 'Edge / Corner Spread (Pinch ↔ Pull)'), spreadVal),
          spreadSlider
        );

        const mkChk = (label, checked, fn) => {
          const cb = make('input', { type: 'checkbox', checked, onChange: (e) => fn(e.target.checked) });
          return make('label', { className: 'hu-check-row' }, cb, make('span', label));
        };

        const isWobbleOn = () => {
          if (globalThis.basic3d?._workshopSettings) return Boolean(globalThis.basic3d._workshopSettings.oscillationEnabled);
          return Boolean(this.human.wobbleSettings?.oscillationEnabled);
        };

        const visCard = make('div', { className: 'hu-card' },
          make('div', { style: { fontWeight: '600', color: '#e2e8f0' } }, 'View, Tangents & Limb Visibility'),
          mkChk('🌀 3D Wobble (pivots on SmartPlane)', isWobbleOn(), (v) => {
            if (globalThis.basic3d?._workshopSettings) {
              globalThis.basic3d._workshopSettings.oscillationEnabled = v;
              globalThis.basic3d._saveSettings?.();
              const chk = document.getElementById('wsOscToggle');
              if (chk) chk.checked = v;
            } else {
              this.human.setCameraWobble?.(v);
            }
          }),
          mkChk('G1 Straight-Edge Tangency (unchecked = Free Point)', this.parallelTangents !== false, (v) => {
            this.parallelTangents = v;
            this._syncControlCageGeometry();
            this._syncManipulatorToSelection(false, false);
            this._refreshUI();
          }),
          mkChk('Show Surface Wireframe', this.showWireOverlay !== false, (v) => { this.showWireOverlay = v; this._syncWireOverlay(); }),
          mkChk('X-Ray Translucent Surface', Boolean(this.xrayTorso), (v) => { this.xrayTorso = v; this._syncTorsoMaterialBias(); this._syncControlCageGeometry(); }),
          mkChk('Dim Occluded Back Points', this.dimBackPoints !== false, (v) => { this.dimBackPoints = v; this._syncControlCageGeometry(); }),
          mkChk('Show Arms (T-Pose)', this.showArms, (v) => { this.showArms = v; this._applyPartVisibility(); }),
          mkChk('Show Legs', this.showLegs, (v) => { this.showLegs = v; this._applyPartVisibility(); }),
          mkChk('Show Head & Neck', this.showHead, (v) => { this.showHead = v; this._applyPartVisibility(); }),
          mkChk('Show Mirror Handles (-X)', this.showMirrorHandles, (v) => { this.showMirrorHandles = v; this._syncControlCageGeometry(); }),
          mkChk('Show Control Net & Tangent Bars', this.showControlNet, (v) => { this.showControlNet = v; this._syncControlCageGeometry(); })
        );

        const status = make('div', { className: 'hu-hint', style: { color: '#34d399' } },
          'Click any dot/bar to show SmartPlane • Right-click to release & hide SmartPlane!'
        );
        this.ui.status = status;

        const actionsCard = make('div', { className: 'hu-card' },
          make('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
            make('button', { className: 'hu-btn', onClick: () => this.undo() }, '↺ Undo'),
            make('button', { className: 'hu-btn', onClick: () => this.redo() }, '↻ Redo'),
            make('button', { className: 'hu-btn', onClick: () => this.resetToDefaultTorso(false) }, 'Reset Preset'),
            make('button', { className: 'hu-btn', onClick: () => this.resetToDefaultTorso(true) }, 'Procedural'),
            typeof HumanMidiPanel !== 'undefined' ? make('button', { className: 'hu-btn', onClick: () => this.human.openMidiPanel?.() }, '🎛️ 2D MIDI') : null
          ),
          make('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
            make('button', {
              className: 'hu-btn active',
              onClick: async () => {
                const res = await this.human.captureDiagnosticScreenshot?.(false);
                status.textContent = res?.copied ? '✓ Copied snapshot to clipboard!' : 'Snapshot captured.';
              },
            }, '📸 Snap View'),
            make('button', {
              className: 'hu-btn',
              onClick: async () => {
                await this.human.captureDiagnosticScreenshot?.(true);
                status.textContent = '✓ Opened 4-View Sheet!';
              },
            }, '4-View Sheet'),
            make('button', {
              className: 'hu-btn active',
              onClick: async () => {
                const code = this._getActiveSurface()?.exportAsCode();
                if (!code) return;
                try {
                  await navigator.clipboard.writeText(code);
                  status.textContent = `✓ Copied ${this.activePart} Bezier Code (${Math.round(code.length / 1024)} KB) to clipboard!`;
                } catch (_) {
                  console.log(code);
                  status.textContent = 'Clipboard blocked; logged Bezier code to console.';
                }
              },
            }, '📋 Copy Code')
          ),
          make('button', {
            className: 'hu-btn',
            style: { background: '#052e16', borderColor: '#34d399', color: '#a7f3d0', fontWeight: '600' },
            onClick: () => this.close(true),
          }, '✓ Done — Return to Pose Mode')
        );

        root.append(
          partBar,
          make('div', { className: 'hu-card' }, readout, modeRow, planeRow, btnFlatten, spreadRow),
          visCard,
          actionsCard,
          status
        );

        this.dialog = UITools.makeDialog({
          title: 'Bezier SmartPlane Editor (Torso & Head)',
          content: root,
          width: '325px',
          height: 'auto',
          position: [Math.max(380, window.innerWidth - 345), 18],
          allowMaximize: false,
          allowTransparency: true,
          stateId: 'human_torso_bezier_editor',
          onClose: () => {
            this.dialog = null;
            this.close(true);
          },
        });
      }

  _refreshUI() {
      if (this.ui.partBtns) {
        for (const [k, b] of Object.entries(this.ui.partBtns)) {
          b.classList.toggle('active', k === this.activePart);
        }
      }
      if (this.ui.modeBtns) {
        for (const [k, b] of Object.entries(this.ui.modeBtns)) {
          b.classList.toggle('active', k === this.selectionMode);
        }
      }
      this._updateLiveReadout();
    }
  destroy() {
    this.close(true);
    if (this.dialog && typeof this.dialog.close === 'function') {
      try { this.dialog.close(); } catch (e) {}
    }
    this.dialog = null;
    this.ui = {};
  }

  _syncWireOverlay() {
        this._disposeWireOverlay();
        if (!this.isActive || !this.showWireOverlay) return;
        const THREE = this.human?.THREE;
        const mesh = this._getActiveMesh();
        if (!THREE || !mesh || !mesh.geometry) return;

        const wMat = new THREE.MeshBasicMaterial({
          color: 0x79c0ff,
          wireframe: true,
          transparent: true,
          opacity: 0.30,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const ov = new THREE.Mesh(mesh.geometry, wMat);
        ov.name = 'TorsoBezierWireOverlay';
        ov.userData.isPickable = false;
        ov.userData.isInspectorOverlay = true;
        ov.renderOrder = 6;
        mesh.add(ov);
        this._wireOverlay = ov;
      }
  _disposeWireOverlay() {
      if (!this._wireOverlay) return;
      if (this._wireOverlay.parent) this._wireOverlay.parent.remove(this._wireOverlay);
      this._wireOverlay.material?.dispose?.();
      this._wireOverlay = null;
    }

  _syncTorsoMaterialBias() {
        if (this._biasMesh && this._savedTorsoMat) {
          const old = this._biasMesh.material;
          this._biasMesh.material = this._savedTorsoMat;
          if (old && old !== this._savedTorsoMat) old.dispose?.();
          this._savedTorsoMat = null;
          this._biasMesh = null;
        }
        const mesh = this._getActiveMesh();
        if (!this.isActive || !mesh || !mesh.material) return;

        this._biasMesh = mesh;
        this._savedTorsoMat = mesh.material;
        const c = mesh.material.clone();
        c.polygonOffset = true;
        c.polygonOffsetFactor = 2;
        c.polygonOffsetUnits = 2;
        if (this.xrayTorso) {
          c.transparent = true;
          c.opacity = 0.42;
          c.depthWrite = false;
        }
        mesh.material = c;
      }

  _onHistoryRestored() {
        if (!this.isActive) return;
        if (!this.human.bezierTorsoSurface && typeof TorsoBezierSurface !== 'undefined') {
          this.human.bezierTorsoSurface = TorsoBezierSurface.createDefault();
        }
        if (this.activePart === 'head' && !this.human.bezierHeadSurface && typeof TorsoBezierSurface !== 'undefined') {
          this.human.bezierHeadSurface = TorsoBezierSurface.fromHeadMesh(this.human.THREE, this.human);
        }
        this._rebuildMeshFromSurface();
      }
  _beginDebouncedJogUndo() {
      if (!this._jogPreSnap) {
        this._jogPreSnap = this.human.history?.captureSnapshot() || null;
      }
      if (this._jogUndoTimer) clearTimeout(this._jogUndoTimer);
    }

  _commitDebouncedJogUndo() {
      this._jogUndoTimer = setTimeout(() => {
        if (this._jogPreSnap) {
          this.human.history?.pushSnapshot(this._jogPreSnap);
          this._jogPreSnap = null;
        }
        const wp = this._getSelectedWorldPos();
        if (wp) this.manip?._applyViewDepth(wp);
      }, 450);
    }

  nudgeWorldDelta(deltaWorld) {
        const THREE = this.human?.THREE;
        const parentJoint = this._getActiveParentJoint();
        const surf = this._getActiveSurface();
        const mesh = this._getActiveMesh();
        if (!THREE || !parentJoint || !surf || !deltaWorld || !this.selected) return false;
        this._beginDebouncedJogUndo();
        parentJoint.updateMatrixWorld(true);
        const pInvQ = new THREE.Quaternion();
        parentJoint.getWorldQuaternion(pInvQ).invert();
        const pScale = new THREE.Vector3();
        parentJoint.getWorldScale(pScale);
        const localD = deltaWorld.clone().applyQuaternion(pInvQ);
        surf.moveControl(this.selected.r, this.selected.c, [
          (localD.x / Math.max(1e-4, pScale.x)) * this.selected.side,
          localD.y / Math.max(1e-4, pScale.y),
          localD.z / Math.max(1e-4, pScale.z),
        ], this.selectionMode, { parallelTangents: this.parallelTangents !== false });
        if (mesh && !surf.updateMeshInPlace(mesh, this.human)) {
          this.human._buildSkeleton();
          this.human.applyPose();
        }
        this._syncControlCageGeometry();
        this._syncManipulatorToSelection(false, false);
        this.human.inspector?.redrawOverlay?.();
        this._updateLiveReadout();
        this._commitDebouncedJogUndo();
        return true;
      }
  _getControlPlaneSpecs(r, c, side) {
        const THREE = this.human?.THREE;
        const parentJoint = this._getActiveParentJoint();
        const surf = this._getActiveSurface();
        if (!THREE || !parentJoint || !surf) return [];

        parentJoint.updateMatrixWorld(true);
        const qParent = new THREE.Quaternion();
        parentJoint.getWorldQuaternion(qParent);

        const basis = surf.getFrameBasis(THREE, r, c, side);
        const role = basis.role;
        const uW = basis.uHat.clone().applyQuaternion(qParent).normalize();
        const vW = basis.vHat.clone().applyQuaternion(qParent).normalize();
        const nW = basis.nHat.clone().applyQuaternion(qParent).normalize();

        const isCenterline = role.cSeam === 0 || role.cSeam === 6;
        const parallel = this.parallelTangents !== false;

        let allowTangent = { u: true, v: true, n: true, rot: false, bias: 0.45, minAlign: 0.18 };
        let allowRing = { u: true, v: true, n: true, rot: false, bias: 0.06, minAlign: 0.22 };
        let allowProfile = { u: true, v: true, n: true, rot: false, bias: 0.0, minAlign: 0.22 };

        if (this.selectionMode === 'row') {
          allowRing = { u: true, v: true, n: true, rot: false, bias: 0.35, minAlign: 0.20 };
          allowTangent = { u: true, v: true, n: true, rot: false, bias: 0.10, minAlign: 0.22 };
          allowProfile = { u: true, v: true, n: true, rot: false, bias: 0.0, minAlign: 0.22 };
        } else if (this.selectionMode === 'col') {
          if (c === 0 || c === 6) {
            allowProfile = { u: true, v: true, n: false, rot: false, bias: 0.24, minAlign: 0.22 };
            allowTangent = { u: false, v: true, n: true, rot: false, bias: 0.18, minAlign: 0.20 };
            allowRing = { u: false, v: true, n: true, rot: false, bias: 0.04, minAlign: 0.22 };
          }
        } else if (role.kind === 'pole') {
          allowProfile = { u: true, v: true, n: false, rot: false, bias: 0.24, minAlign: 0.22 };
          allowTangent = { u: false, v: true, n: true, rot: false, bias: 0.18, minAlign: 0.20 };
          allowRing = { u: false, v: true, n: true, rot: false, bias: 0.04, minAlign: 0.22 };
        } else if (role.kind === 'poleRing') {
          const freeX = !isCenterline || role.sc !== 0;
          const canRotRing = !isCenterline && c === 3;
          allowRing = { u: freeX, v: true, n: true, rot: canRotRing, bias: 0.55, minAlign: 0.18 };
          allowTangent = { u: freeX, v: true, n: true, rot: false, bias: 0.08, minAlign: 0.22 };
          allowProfile = { u: true, v: true, n: freeX, rot: false, bias: 0.04, minAlign: 0.22 };
        } else if (isCenterline) {
          if (role.kind === 'middle') {
            allowProfile = { u: true, v: true, n: false, rot: true, bias: 0.22, minAlign: 0.24 };
            allowTangent = { u: false, v: true, n: true, rot: false, bias: 0.26, minAlign: 0.20 };
            allowRing = { u: false, v: true, n: true, rot: false, bias: 0.04, minAlign: 0.22 };
          } else if (role.kind === 'vertSide') {
            allowProfile = { u: true, v: true, n: false, rot: false, bias: 0.22, minAlign: 0.24 };
            allowTangent = { u: false, v: true, n: true, rot: false, bias: 0.26, minAlign: 0.20 };
            allowRing = { u: false, v: true, n: true, rot: false, bias: 0.04, minAlign: 0.22 };
          } else {
            allowRing = { u: true, v: true, n: true, rot: false, bias: 0.22, minAlign: 0.22 };
            allowTangent = { u: true, v: true, n: true, rot: false, bias: 0.20, minAlign: 0.22 };
            allowProfile = { u: true, v: true, n: true, rot: false, bias: 0.0, minAlign: 0.22 };
          }
        } else {
          const isEdgeMid = role.kind === 'vertSide' || role.kind === 'horizSide';
          const rotMain = role.kind === 'middle' || (parallel && isEdgeMid);
          const rotSec = role.kind === 'middle';
          allowTangent = {
            u: true,
            v: true,
            n: true,
            rot: rotMain,
            bias: isEdgeMid ? 0.72 : 0.52,
            minAlign: 0.18
          };
          allowRing = { u: true, v: true, n: true, rot: rotSec, bias: 0.06, minAlign: 0.24 };
          allowProfile = { u: true, v: true, n: true, rot: rotSec, bias: 0.0, minAlign: 0.24 };
        }

        return [
          {
            key: 'tangent',
            label: 'MAIN (Surface)',
            colorHex: 0x00e5ff,
            colorCss: '#00e5ff',
            normal: nW,
            uAxis: uW,
            vAxis: vW,
            uColor: 0x2684ff,
            vColor: 0x1ee87a,
            allowU: allowTangent.u,
            allowV: allowTangent.v,
            allowNormal: allowTangent.n,
            allowRotate: allowTangent.rot,
            taskBias: allowTangent.bias,
            minViewAlign: allowTangent.minAlign
          },
          {
            key: 'ring',
            label: 'RING (Horiz)',
            colorHex: 0x1ee87a,
            colorCss: '#22e584',
            normal: vW,
            uAxis: nW,
            vAxis: uW,
            uColor: 0xff334b,
            vColor: 0x2684ff,
            allowU: allowRing.u,
            allowV: allowRing.v,
            allowNormal: allowRing.n,
            allowRotate: allowRing.rot,
            taskBias: allowRing.bias,
            minViewAlign: allowRing.minAlign
          },
          {
            key: 'profile',
            label: 'PROFILE (Vert)',
            colorHex: 0xff334b,
            colorCss: '#ff4d63',
            normal: uW,
            uAxis: vW,
            vAxis: nW,
            uColor: 0x1ee87a,
            vColor: 0xff334b,
            allowU: allowProfile.u,
            allowV: allowProfile.v,
            allowNormal: allowProfile.n,
            allowRotate: allowProfile.rot,
            taskBias: allowProfile.bias,
            minViewAlign: allowProfile.minAlign
          }
        ];
      }
  deselectControl() {
      if (!this.selected) return;
      this.selected = null;
      this._dragCtx = null;
      this._manipDragActive = false;
      if (this.human.loader?.controls) this.human.loader.controls.enabled = true;
      this._syncControlCageGeometry();
      this._syncManipulatorToSelection(false, false);
      this._refreshUI();
    }

  _getActiveSurface() {
      if (this.activePart === 'head') return this.human?.bezierHeadSurface || null;
      return this.human?.bezierTorsoSurface || null;
    }

  _getActiveMesh() {
      if (this.activePart === 'head') {
        return this.human?.segmentMeshes?.find((m) => m.name === 'head_sculpted') || null;
      }
      return this.human?.unifiedTorsoMesh || null;
    }

  _getActiveParentJoint() {
      if (this.activePart === 'head') return this.human?.joints?.head || null;
      return this.human?.joints?.pelvis || null;
    }

  setActivePart(part = 'torso') {
      const next = part === 'head' ? 'head' : 'torso';
      if (this.activePart === next && this._getActiveSurface()) return;
      this.activePart = next;
      this.selected = null;
      this._dragCtx = null;
      this._manipDragActive = false;
      const h = this.human;
      const THREE = h?.THREE;
      if (next === 'head') {
        this.showHead = true;
        if (THREE && !h.bezierHeadSurface && typeof TorsoBezierSurface !== 'undefined') {
          h.bezierHeadSurface = TorsoBezierSurface.fromHeadMesh(THREE, h);
        }
        if (h.rootGroup) {
          h._buildSkeleton();
          h.applyPose();
        }
      } else if (THREE && !h.bezierTorsoSurface && typeof TorsoBezierSurface !== 'undefined') {
        h.bezierTorsoSurface = TorsoBezierSurface.createDefault();
      }
      this._applyPartVisibility();
      this._syncWireOverlay();
      this._syncTorsoMaterialBias();
      this._buildControlCage();
      this._syncManipulatorToSelection(false, false);
      this._refreshUI();
    }

  flattenFrames() {
      const surf = this._getActiveSurface();
      if (!surf) return false;
      this.human.history?.pushSnapshot();
      this._pushUndo();
      surf.flattenAllFrames();
      this._rebuildMeshFromSurface();
      if (this.ui.status) {
        this.ui.status.textContent = '✓ Flattened all 9-point frames to best-fit planes with straight edges!';
      }
      return true;
    }
}

globalThis.TorsoBezierEditor = TorsoBezierEditor;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = TorsoBezierEditor;
}