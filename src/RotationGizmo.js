/**
 * RotationGizmo
 * Interactive 3D joint rotation rings, sticking-out axis tabs, and active flat
 * rotation-plane disc with cursor-to-plane raycast projection for dragging limbs in 3D.
 */
class RotationGizmo {

  constructor(human) {
      this.human = human;
      this.THREE = null;
      this.group = null;
      this._ringsScaleGroup = null;
      this._builtZoomScale = 1.0;
      this._lastCameraScale = 1.0;
      this.activeAxisKey = null;
      this.axisVisuals = [];
      this.hitTargets = [];
      this.dragGuideLine = null;
      this.dragCursorDot = null;
      this.dragOriginDot = null;
      this.dragAxisStem = null;
      this.offsetPlaneGroup = null;
      this.offsetPlaneRing = null;
      this.offsetPlaneDisc = null;
      this.dragState = null;

      this.fingerGroup = null;
      this.fingerHitTargets = [];
      this.fingerDots = {};
      this.fingerArcLine = null;
      this.fingerDragState = null;

      this.jointManipulator = null;
      this.ikManipulator = null;
      this._jointManipIsIK = null;
      this._jointManipName = null;
      this._jointDragCtx = null;
      this._manipDragActive = false;

      this._raycaster = null;
      this._pointerDown = null;
      this._canvasWrap = null;
      this.hudEl = null;
      this.hudParent = null;
      this._hookedCameraLoop = false;
      this._lastFrameTime = 0;
    }
  static get AXIS_COLORS() {
    return {
      x: 0xff5f56,
      flex: 0xff5f56,
      y: 0x3fb950,
      twist: 0x3fb950,
      z: 0x58a6ff,
      abduct: 0x58a6ff,
      roll: 0x58a6ff,
      deviate: 0x58a6ff,
    };
  }

  init(THREE, scene, canvasWrap) {
      this.THREE = THREE;
      this._raycaster = new THREE.Raycaster();
      this._canvasWrap = canvasWrap;
      this.group = new THREE.Group();
      this.group.name = 'HumanRotationGizmo';
      scene.add(this.group);

      this._createHud(canvasWrap);
      this._bindEvents(canvasWrap);

      const loader = this.human?.loader;
      if (loader && !this._hookedCameraLoop) {
        this._hookedCameraLoop = true;
        const prev = loader.onUpdateCallback;
        loader.onUpdateCallback = () => {
          if (prev) prev();
          this.updateForCamera();
        };
      }

      this.refresh();
    }
  _getEulerMapping(jointName, axisKey) {
      const xSign = jointName.startsWith('right') ? -1 : 1;
      if (['pelvis', 'lumbar', 'thorax', 'neck', 'head'].includes(jointName)) {
        return { order: 'YXZ', comp: axisKey, sign: 1, xSign: 1 };
      }
      if (jointName.endsWith('Shoulder') || jointName.endsWith('Hip')) {
        const comp = axisKey === 'flex' ? 'x' : axisKey === 'twist' ? 'y' : 'z';
        const sign = axisKey === 'flex' ? -1 : xSign;
        return { order: 'ZXY', comp, sign, xSign };
      }
      if (jointName.endsWith('Elbow')) {
        const comp = axisKey === 'flex' ? 'x' : 'y';
        const sign = axisKey === 'flex' ? -1 : xSign;
        return { order: 'XYZ', comp, sign, xSign };
      }
      if (jointName.endsWith('Wrist')) {
        const comp = axisKey === 'flex' ? 'x' : axisKey === 'twist' ? 'y' : 'z';
        const sign = axisKey === 'flex' ? -1 : xSign;
        return { order: 'YXZ', comp, sign, xSign };
      }
      if (jointName.endsWith('Knee')) {
        return { order: 'XYZ', comp: 'x', sign: 1, xSign };
      }
      if (jointName.endsWith('Ankle')) {
        const comp = axisKey === 'flex' ? 'x' : axisKey === 'twist' ? 'y' : 'z';
        const sign = axisKey === 'flex' ? -1 : xSign;
        return { order: 'YXZ', comp, sign, xSign };
      }
      return { order: 'YXZ', comp: 'x', sign: 1, xSign: 1 };
    }
  _basisVector(comp) {
    const THREE = this.THREE;
    if (comp === 'x') return new THREE.Vector3(1, 0, 0);
    if (comp === 'y') return new THREE.Vector3(0, 1, 0);
    return new THREE.Vector3(0, 0, 1);
  }

  getWorldAxisFrame(jointName, axisKey) {
      const THREE = this.THREE;
      const joint = this.human.joints[jointName];
      if (!joint) return null;

      this.human.rootGroup.updateMatrixWorld(true);
      const map = this._getEulerMapping(jointName, axisKey);
      const qParent = new THREE.Quaternion();
      if (joint.parent) {
        joint.parent.getWorldQuaternion(qParent);
      }

      const order = map.order;
      const e = joint.rotation;
      const idx = order.indexOf(map.comp.toUpperCase());

      const qStep = qParent.clone();
      for (let k = 0; k < idx; k++) {
        const ch = order[k].toLowerCase();
        const angle = e[ch] || 0;
        const localBasis = this._basisVector(ch);
        const qRot = new THREE.Quaternion().setFromAxisAngle(localBasis, angle);
        qStep.multiply(qRot);
      }

      const worldAxis = this._basisVector(map.comp).applyQuaternion(qStep).normalize();

      let localRadial;
      if (map.comp === 'z') {
        localRadial = new THREE.Vector3(map.xSign, 0, 0);
      } else if (map.comp === 'x') {
        localRadial = new THREE.Vector3(0, 0, 1);
      } else {
        localRadial = new THREE.Vector3(0, 0, 1);
      }
      const worldRadial = localRadial.applyQuaternion(qStep).normalize();

      const worldPos = new THREE.Vector3();
      if (typeof this.human.getJointGizmoWorldPosition === 'function') {
        this.human.getJointGizmoWorldPosition(jointName, worldPos);
      } else {
        joint.getWorldPosition(worldPos);
      }

      return {
        worldPos,
        worldAxis,
        worldRadial,
        sign: map.sign,
      };
    }

  setActiveAxis(axisKey) {
      const meta = this.human ? HumanPresets.JOINT_LIMITS[this.human.selectedJoint] : null;
      if (!meta) return;
      if (meta.axes.some((a) => a.key === axisKey)) {
        this.activeAxisKey = axisKey;
        if (this.jointManipulator && !this._jointManipIsIK) {
          this.jointManipulator.planeFlipper.activePlane = axisKey;
          this.jointManipulator.planeFlipper.isPinned = true;
          this.jointManipulator.frame.setPreferredPlane(axisKey, this.human.loader?.camera, this.jointManipulator._anchorWorld);
          this.jointManipulator.planeFlipper._syncOrientationToFrame();
        }
        this.refresh();
        this.human.ui?.syncAxisPills?.();
        this.human._onGizmoAxisChanged?.(axisKey);
      }
    }
  cycleAxis(step = 1) {
      const meta = HumanPresets.JOINT_LIMITS[this.human.selectedJoint];
      if (!meta || meta.axes.length === 0) return;
      const idx = meta.axes.findIndex((a) => a.key === this.activeAxisKey);
      const len = meta.axes.length;
      const nextIdx = (((idx < 0 ? 0 : idx) + step) % len + len) % len;
      this.setActiveAxis(meta.axes[nextIdx].key);
    }

  _clearGroup() {
      if (!this.group) return;
      while (this.group.children.length > 0) {
        const ch = this.group.children[0];
        ch.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
        this.group.remove(ch);
      }
      this._ringsScaleGroup = null;
      this.axisVisuals = [];
      this.hitTargets = [];
      this.dragGuideLine = null;
      this.dragCursorDot = null;
      this.dragOriginDot = null;
      this.dragAxisStem = null;
      this.offsetPlaneGroup = null;
      this.offsetPlaneRing = null;
      this.offsetPlaneDisc = null;
      this.fingerGroup = null;
      this.fingerHitTargets = [];
      this.fingerDots = {};
      this.fingerArcLine = null;
    }

  refresh() {
      if (!this.group || !this.THREE) return;

      if (this.jointManipulator?.isDragging?.() || this._manipDragActive) {
        this.refreshFingerHandles();
        return;
      }

      this._clearGroup();

      const jointName = this.human.selectedJoint;
      const show =
        this.human.shapeOptions.showGizmo !== false &&
        Boolean(jointName) &&
        !this.human.isAccuDrawDrawingActive?.();
      this.group.visible = show;
      this.group.userData.isPickable = false;

      if (!show) {
        this._lockedJointVisualScale = null;
        if (this.jointManipulator) this.jointManipulator.setVisible(false);
        return;
      }

      const meta = HumanPresets.JOINT_LIMITS[jointName];
      const joint = this.human.joints[jointName];
      if (!meta || !joint) {
        if (this.jointManipulator) this.jointManipulator.setVisible(false);
        return;
      }

      if (!this.activeAxisKey || !meta.axes.some((a) => a.key === this.activeAxisKey)) {
        this.activeAxisKey = meta.axes[0].key;
      }

      const THREE = this.THREE;
      const rootScale = Math.max(0.25, this.human.rootGroup?.scale?.y || 1);
      const isIKActiveHere = Boolean(this.human.ikEnabled !== false && this._isIKJoint(jointName));

      const worldPos = new THREE.Vector3();
      this.human.rootGroup.updateMatrixWorld(true);
      if (typeof this.human.getJointGizmoWorldPosition === 'function') {
        this.human.getJointGizmoWorldPosition(jointName, worldPos);
      } else {
        joint.getWorldPosition(worldPos);
      }
      this.group.position.copy(worldPos);

      const cam = this.human.loader?.camera;
      const camDist = cam ? cam.position.distanceTo(worldPos) : 1.85;
      const zoomScale = Math.max(0.48, Math.min(1.15, camDist / 1.85));
      this._builtZoomScale = zoomScale;
      this._lastCameraScale = 1.0;

      this._buildLimbChainIndicators(jointName, rootScale, zoomScale);

      if (jointName.startsWith('left') && (jointName.endsWith('Shoulder') || jointName.endsWith('Elbow') || jointName.endsWith('Wrist'))) {
        this._buildFingerHandles('left');
      } else if (jointName.startsWith('right') && (jointName.endsWith('Shoulder') || jointName.endsWith('Elbow') || jointName.endsWith('Wrist'))) {
        this._buildFingerHandles('right');
      }

      this._syncJointManipulator(jointName, worldPos, rootScale * zoomScale, isIKActiveHere);
    }
  _getNdc(canvasWrap, clientX, clientY) {
    const rect = canvasWrap.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: -((clientY - rect.top) / rect.height) * 2 + 1,
    };
  }

  _projectOntoPlane(ndc, plane, worldPos, fallbackDir) {
    const THREE = this.THREE;
    this._raycaster.setFromCamera(ndc, this.human.loader.camera);
    const ray = this._raycaster.ray;
    const denom = Math.abs(ray.direction.dot(plane.normal));

    const hit = new THREE.Vector3();
    if (denom > 0.08 && ray.intersectPlane(plane, hit)) {
      return hit.sub(worldPos);
    }

    // Edge-on fallback: project camera-plane offset around joint
    const camDist = worldPos.distanceTo(this.human.loader.camera.position);
    const pt = new THREE.Vector3();
    ray.at(camDist, pt);
    pt.sub(worldPos);
    pt.addScaledVector(plane.normal, -pt.dot(plane.normal));
    return pt.lengthSq() > 1e-8 ? pt : fallbackDir.clone();
  }

  _bindEvents(canvasWrap) {
        let lastHoverCheck = 0;

        const getMeshTargets = () => {
          if (typeof this.human.getPickableTargets === 'function') {
            return this.human.getPickableTargets();
          }
          return [
            ...Object.values(this.human.jointSpheres || {}),
            ...(this.human.fingerJointSpheres || []),
            ...(this.human.segmentMeshes || []),
          ];
        };

        const isSceneMeshInFront = (humanDist) => {
          const scene = this.group?.parent;
          if (!scene) return false;
          const humanTargets = new Set(getMeshTargets());
          const hits = this._raycaster.intersectObjects(scene.children, true);
          for (const h of hits) {
            const o = h.object;
            if (!o || !o.isMesh) continue;
            let vis = true;
            let skip = false;
            let cur = o;
            while (cur) {
              if (!cur.visible) { vis = false; break; }
              if (
                cur.userData?.isAccuDrawManipulator ||
                cur.userData?.isPivotMarker ||
                cur.userData?.isGlass ||
                cur.userData?.isInspectorHelper ||
                cur.userData?.isInspectorOverlay ||
                cur.userData?.isCompassPart ||
                cur.userData?.isDjActivityRing ||
                cur.userData?.isPickable === false ||
                cur.name === 'HumanRotationGizmo' ||
                cur.name === 'AccuDrawManipulatorRoot'
              ) {
                skip = true;
                break;
              }
              cur = cur.parent;
            }
            if (!vis || skip) continue;
            if (humanTargets.has(o)) return false;
            return h.distance < humanDist - 0.005;
          }
          return false;
        };

        const endActiveManip = () => {
          this._manipDragActive = false;
          this.jointManipulator?.endDrag();
          if (this.human.loader?.controls) {
            this.human.loader.controls.enabled = true;
          }
          canvasWrap.style.cursor = this.human.inspector?.isPickingPoints() ? 'crosshair' : 'default';
          this._hideHudBadge();
        };

        const onPointerDown = (e) => {
          if (!this.group || !this.group.parent || !this.human.loader?.camera) return;
          if (this.human.isAccuDrawDrawingActive?.()) return;
          if (e.button !== 0 || e.altKey) return;

          const ndc = this._getNdc(canvasWrap, e.clientX, e.clientY);
          this._raycaster.setFromCamera(ndc, this.human.loader.camera);

          if (this.group && this.group.visible && this.fingerHitTargets?.length > 0) {
            const fHits = this._raycaster.intersectObjects(this.fingerHitTargets, false);
            if (fHits.length > 0) {
              const fh = fHits[0].object.userData;
              this._beginFingerDrag(canvasWrap, e, fh);
              canvasWrap.style.cursor = 'grabbing';
              e.stopImmediatePropagation();
              e.stopPropagation();
              return;
            }
          }

          if (this.jointManipulator && this.jointManipulator.group.visible) {
            const mHits = this._raycaster.intersectObjects(this.jointManipulator.getHitTargets(), false);
            if (mHits.length > 0) {
              const hitObj = mHits[0].object;
              if (this.human.loader?.controls) {
                this.human.loader.controls.enabled = false;
              }
              this._manipDragActive = true;
              this.jointManipulator.beginDrag(e, mHits[0].point, {
                fromDisc: Boolean(hitObj.userData?.isPlaneDisc),
                fromRim: Boolean(hitObj.userData?.isPlaneRim),
                fromArrow: Boolean(hitObj.userData?.isPlaneArrow),
                hitObject: hitObj
              });
              canvasWrap.style.cursor = 'grabbing';
              e.stopImmediatePropagation();
              e.stopPropagation();
              return;
            }
          }

          if (this.human.inspector?.isPickingPoints()) return;

          const bodyHits = this._raycaster.intersectObjects(getMeshTargets(), false);
          const occluded = bodyHits.length > 0 && isSceneMeshInFront(bodyHits[0].distance);
          const hitObj = (!occluded && bodyHits.length > 0) ? bodyHits[0].object : null;
          const hitJoint = (!occluded && bodyHits.length > 0) ? this._resolveHitJoint(bodyHits[0]) : null;
          const hitFingerKey = hitObj?.userData?.fingerKey || null;
          const hitHandSide = hitObj?.userData?.handSide || null;

          if (hitJoint) {
            if (hitJoint === this.human.selectedJoint && !e.shiftKey && this.jointManipulator?.group?.visible) {
              if (this.human.loader?.controls) {
                this.human.loader.controls.enabled = false;
              }
              this._manipDragActive = true;
              this.jointManipulator.beginDrag(e, bodyHits[0].point, {
                fromDisc: false,
                fromRim: false,
                fromBody: true,
                hitObject: hitObj
              });
              canvasWrap.style.cursor = 'grabbing';
              e.stopImmediatePropagation();
              e.stopPropagation();
              return;
            }
            this._pointerDown = { x: e.clientX, y: e.clientY, hitJoint, hitFingerKey, hitHandSide, shiftKey: e.shiftKey };
          } else {
            this._pointerDown = { x: e.clientX, y: e.clientY, hitJoint: null, hitFingerKey: null, hitHandSide: null, shiftKey: e.shiftKey };
          }
        };

        const onPointerMove = (e) => {
          if (!this.group || !this.group.parent) return;
          if (this.human.isAccuDrawDrawingActive?.() && !this._manipDragActive && !this.fingerDragState) return;

          if (this._manipDragActive && this.jointManipulator) {
            if (e.buttons !== undefined && (e.buttons & 1) === 0) {
              endActiveManip();
              return;
            }
            e.stopImmediatePropagation();
            e.stopPropagation();
            this.jointManipulator.updateDrag(e);
            return;
          }

          if (this.fingerDragState) {
            if (e.buttons !== undefined && (e.buttons & 1) === 0) {
              const fds = this.fingerDragState;
              this.fingerDragState = null;
              if (this.human.loader?.controls) this.human.loader.controls.enabled = true;
              if (fds.didChange && fds.preDragSnapshot) this.human.history?.pushSnapshot(fds.preDragSnapshot);
              this.refresh();
              return;
            }
            e.stopImmediatePropagation();
            e.stopPropagation();
            this._updateFingerDrag(e);
            return;
          }

          if (this.human.loader?.camera) {
            const now = performance.now();
            if (now - lastHoverCheck < 35) return;
            lastHoverCheck = now;

            const ndc = this._getNdc(canvasWrap, e.clientX, e.clientY);
            this._raycaster.setFromCamera(ndc, this.human.loader.camera);
            const fHits = (this.group && this.group.visible && this.fingerHitTargets?.length > 0)
              ? this._raycaster.intersectObjects(this.fingerHitTargets, false)
              : [];
            const mHits = (this.jointManipulator && this.jointManipulator.group.visible)
              ? this._raycaster.intersectObjects(this.jointManipulator.getHitTargets(), false)
              : [];
            if (fHits.length > 0) {
              canvasWrap.style.cursor = 'grab';
            } else if (mHits.length > 0) {
              const ho = mHits[0].object;
              const pf = this.jointManipulator.planeFlipper;
              const cam = this.human.loader.camera;
              if (ho.userData?.isPlaneArrow) {
                const ax = ho.userData.planeAxis || 'u';
                const sign = ho.userData.planeSign || 1;
                pf?.setHoverZone('arrow', { axis: ax, sign });
                const spec = this.jointManipulator.frame.getPlaneSpec(pf.activePlane);
                const dir = ax === 'v' ? spec.vAxis : spec.uAxis;
                const colHex = ax === 'v' ? (spec.vColor || spec.colorHex) : (spec.uColor || spec.colorHex);
                const rect = canvasWrap.getBoundingClientRect();
                const p0 = this.jointManipulator._anchorWorld.clone().project(cam);
                const p1 = this.jointManipulator._anchorWorld.clone().addScaledVector(dir, 0.1).project(cam);
                const deg = (Math.atan2(-(p1.y - p0.y) * rect.height, (p1.x - p0.x) * rect.width) * 180) / Math.PI;
                canvasWrap.style.cursor = globalThis.AccuDrawManipulator?.getCursorForZone?.('arrow', {
                  screenAngleDeg: deg,
                  colorCss: '#' + new this.THREE.Color(colHex).getHexString()
                }) || 'move';
              } else if (ho.userData?.isPlaneRim) {
                const spec = this.jointManipulator.frame.getPlaneSpec(pf.activePlane);
                const rel = mHits[0].point.clone().sub(this.jointManipulator._anchorWorld);
                const rimAngle = Math.atan2(rel.dot(spec.vAxis), rel.dot(spec.uAxis));
                pf?.setHoverZone('rim', { rimAngle });
                canvasWrap.style.cursor = globalThis.AccuDrawManipulator?.getCursorForZone?.('rim') || 'grab';
              } else {
                pf?.setHoverZone('disc');
                canvasWrap.style.cursor = globalThis.AccuDrawManipulator?.getCursorForZone?.('disc', {
                  allowTranslate: pf?.allowTranslate,
                  canRotate: pf?._isRimRotateAllowedForPlane?.()
                }) || (pf?.allowTranslate ? 'move' : 'grab');
              }
            } else {
              this.jointManipulator?.planeFlipper?.setHoverZone(null);
              if (this.human.inspector?.isPickingPoints()) {
                canvasWrap.style.cursor = 'crosshair';
              } else {
                const bHits = this._raycaster.intersectObjects(getMeshTargets(), false);
                const occ = bHits.length > 0 && isSceneMeshInFront(bHits[0].distance);
                const hitJ = (!occ && bHits.length > 0) ? this._resolveHitJoint(bHits[0]) : null;
                if (hitJ && hitJ === this.human.selectedJoint) {
                  canvasWrap.style.cursor = 'grab';
                } else if (hitJ) {
                  canvasWrap.style.cursor = 'pointer';
                } else {
                  canvasWrap.style.cursor = 'default';
                }
              }
            }
          }
        };

        const endDrag = (e) => {
          if (!this.group || !this.group.parent) return;
          if (this.human.isAccuDrawDrawingActive?.() && !this._manipDragActive && !this.fingerDragState) return;
          canvasWrap.style.cursor = this.human.inspector?.isPickingPoints() ? 'crosshair' : 'default';
          this._hideHudBadge();

          if (this._manipDragActive && this.jointManipulator) {
            endActiveManip();
            return;
          }

          if (this.fingerDragState) {
            const fds = this.fingerDragState;
            this.fingerDragState = null;
            if (this.human.loader?.controls) {
              this.human.loader.controls.enabled = true;
            }
            if (fds.didChange && fds.preDragSnapshot) {
              this.human.history?.pushSnapshot(fds.preDragSnapshot);
            }
            this.refresh();
            return;
          }

          if (this._pointerDown) {
            const dx = e.clientX - this._pointerDown.x;
            const dy = e.clientY - this._pointerDown.y;
            const hitJoint = this._pointerDown.hitJoint;
            const hitFingerKey = this._pointerDown.hitFingerKey;
            const hitHandSide = this._pointerDown.hitHandSide;
            const wasShift = Boolean(e.shiftKey || this._pointerDown.shiftKey);
            this._pointerDown = null;
            if (this.human.inspector?.isPickingPoints()) return;
            if (dx * dx + dy * dy <= 25) {
              if (hitJoint) {
                if (hitFingerKey && hitHandSide) {
                  this.human.selectedFinger = { side: hitHandSide, key: hitFingerKey };
                } else {
                  this.human.selectedFinger = null;
                }
                if (wasShift) {
                  const alt = this._pickNextItemAt(canvasWrap, e.clientX, e.clientY, hitJoint);
                  this.human.selectJoint(alt || hitJoint);
                } else {
                  this.human.selectJoint(hitJoint);
                }
              } else {
                this.human.selectedFinger = null;
                this.human.deselectJoint();
              }
            }
          }
        };

        const onBlur = () => {
          if (this._manipDragActive) endActiveManip();
          if (this.fingerDragState) {
            this.fingerDragState = null;
            if (this.human.loader?.controls) this.human.loader.controls.enabled = true;
          }
        };

        canvasWrap.addEventListener('pointerdown', onPointerDown, { capture: true });
        canvasWrap.addEventListener('pointermove', onPointerMove, { capture: true });
        window.addEventListener('pointerup', endDrag, { capture: true });
        window.addEventListener('pointercancel', endDrag, { capture: true });
        window.addEventListener('blur', onBlur);

        this._boundEvents = { canvasWrap, onPointerDown, onPointerMove, endDrag, onBlur };
      }
  _beginPlaneDrag(canvasWrap, e, axisKey, hitPoint = null, cycleOnClick = false) {
        const THREE = this.THREE;
        const jointName = this.human.selectedJoint;
        const meta = HumanPresets.JOINT_LIMITS[jointName];
        const axisMeta = meta?.axes.find((a) => a.key === axisKey);
        const frame = this.getWorldAxisFrame(jointName, axisKey);
        if (!axisMeta || !frame) return;

        if (this.human.loader?.controls) {
          this.human.loader.controls.enabled = false;
        }

        const coplanarPt = hitPoint ? hitPoint.clone() : frame.worldPos.clone();
        const axisOffset = new THREE.Vector3()
          .subVectors(coplanarPt, frame.worldPos)
          .dot(frame.worldAxis);
        const planeOrigin = frame.worldPos.clone().addScaledVector(frame.worldAxis, axisOffset);
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(frame.worldAxis, planeOrigin);

        let prevVec;
        let grabRadius = 0;
        if (hitPoint) {
          prevVec = new THREE.Vector3().subVectors(hitPoint, planeOrigin);
          grabRadius = prevVec.length();
        } else {
          const ndc = this._getNdc(canvasWrap, e.clientX, e.clientY);
          prevVec = this._projectOntoPlane(ndc, plane, planeOrigin, frame.worldRadial);
          grabRadius = prevVec.length();
        }

        if (prevVec.lengthSq() < 1e-5) {
          prevVec.copy(frame.worldRadial);
        } else {
          prevVec.normalize();
        }

        const curDeg = this.human.pose[jointName]?.[axisKey] || 0;
        this.dragState = {
          jointName,
          axisKey,
          axisMeta,
          sign: frame.sign,
          worldAxis: frame.worldAxis.clone(),
          worldPos: frame.worldPos.clone(),
          axisOffset,
          grabRadius,
          planeOrigin,
          plane,
          prevVec,
          preDragDeg: curDeg,
          unclampedDeg: curDeg,
          startX: e.clientX,
          startY: e.clientY,
          cycleOnClick,
          hasDragged: false,
          didRotate: false,
          preDragSnapshot: this.human.history?.captureSnapshot() || null,
        };
      }
  _updatePlaneDrag(canvasWrap, e) {
        const THREE = this.THREE;
        const ds = this.dragState;
        if (!ds) return;

        if (!ds.hasDragged) {
          const dx = e.clientX - ds.startX;
          const dy = e.clientY - ds.startY;
          if (dx * dx + dy * dy <= 9) return;
          ds.hasDragged = true;
        }

        const joint = this.human.joints[ds.jointName];
        if (joint) {
          this.human.rootGroup.updateMatrixWorld(true);
          if (typeof this.human.getJointGizmoWorldPosition === 'function') {
            this.human.getJointGizmoWorldPosition(ds.jointName, ds.worldPos);
          } else {
            joint.getWorldPosition(ds.worldPos);
          }
          ds.planeOrigin.copy(ds.worldPos).addScaledVector(ds.worldAxis, ds.axisOffset);
          ds.plane.setFromNormalAndCoplanarPoint(ds.worldAxis, ds.planeOrigin);
        }

        const ndc = this._getNdc(canvasWrap, e.clientX, e.clientY);
        const curVec = this._projectOntoPlane(ndc, ds.plane, ds.planeOrigin, ds.prevVec);
        const curLen = curVec.length();
        if (curLen < 0.008) return;

        const curDir = curVec.clone().divideScalar(curLen);
        const cross = new THREE.Vector3().crossVectors(ds.prevVec, curDir);
        const sinA = cross.dot(ds.worldAxis);
        const cosA = Math.max(-1, Math.min(1, ds.prevVec.dot(curDir)));
        const deltaRad = Math.atan2(sinA, cosA);

        ds.prevVec.copy(curDir);
        ds.unclampedDeg += (deltaRad * 180 / Math.PI) * ds.sign;

        const snapActive = Boolean(e.shiftKey);
        const targetDeg = snapActive ? Math.round(ds.unclampedDeg / 15) * 15 : ds.unclampedDeg;
        const clamped = Math.max(ds.axisMeta.min, Math.min(ds.axisMeta.max, targetDeg));

        if (Math.abs(clamped - (this.human.pose[ds.jointName][ds.axisKey] || 0)) > 1e-4) {
          ds.didRotate = true;
        }
        this.human.pose[ds.jointName][ds.axisKey] = clamped;
        this.human.applyPose();
        this.human.ui?.syncValues();
        this.human.inspector?.redrawOverlay?.();

        this._updateDragVisuals(curVec, clamped, snapActive);
      }
  selectBestPlaneForCamera(jointName = null) {
      const jName = jointName || this.human.selectedJoint;
      const meta = HumanPresets.JOINT_LIMITS[jName];
      const cam = this.human.loader?.camera;
      if (!meta || !meta.axes.length || !cam || !this.THREE) return;

      let bestKey = meta.axes[0].key;
      let bestScore = -1;
      const camToJoint = new this.THREE.Vector3();

      for (const axis of meta.axes) {
        const frame = this.getWorldAxisFrame(jName, axis.key);
        if (!frame) continue;
        camToJoint.subVectors(frame.worldPos, cam.position);
        if (camToJoint.lengthSq() > 1e-8) {
          camToJoint.normalize();
          // Plane most face-on to the camera has worldAxis most aligned with camToJoint
          const score = Math.abs(frame.worldAxis.dot(camToJoint));
          if (score > bestScore) {
            bestScore = score;
            bestKey = axis.key;
          }
        }
      }

      this.activeAxisKey = bestKey;
    }

  onJointSelected(jointName) {
      this.selectBestPlaneForCamera(jointName);
      this.refresh();
      this.human.ui?.syncAxisPills?.();
    }

  isPointerOverGizmo(clientX, clientY) {
      const dom = this.human?.loader?.renderer?.domElement;
      const cam = this.human?.loader?.camera;
      if (!dom || !cam || !this._raycaster || !this.group?.visible) {
        return false;
      }
      const ndc = this._getNdc(dom, clientX, clientY);
      this._raycaster.setFromCamera(ndc, cam);
      if (this.fingerHitTargets?.length > 0 && this._raycaster.intersectObjects(this.fingerHitTargets, false).length > 0) {
        return true;
      }
      if (this.jointManipulator && this.jointManipulator.group.visible && this._raycaster.intersectObjects(this.jointManipulator.getHitTargets(), false).length > 0) {
        return true;
      }
      return false;
    }

  destroy() {
      if (this._boundEvents) {
        const { canvasWrap, onPointerDown, onPointerMove, endDrag, onBlur } = this._boundEvents;
        canvasWrap?.removeEventListener('pointerdown', onPointerDown, { capture: true });
        canvasWrap?.removeEventListener('pointermove', onPointerMove, { capture: true });
        window.removeEventListener('pointerup', endDrag, { capture: true });
        window.removeEventListener('pointercancel', endDrag, { capture: true });
        window.removeEventListener('blur', onBlur);
        this._boundEvents = null;
      }
      if (this.jointManipulator) {
        this.jointManipulator.dispose();
        this.jointManipulator = null;
        this.ikManipulator = null;
      }
      if (this.hudEl && this.hudEl.parentElement) {
        this.hudEl.parentElement.removeChild(this.hudEl);
      }
      this.hudEl = null;
      this.hudParent = null;
      this._clearGroup();
      if (this.group && this.group.parent) {
        this.group.parent.remove(this.group);
      }
      this.group = null;
      this.dragState = null;
      this._jointDragCtx = null;
      this._manipDragActive = false;
    }
  _createHud(canvasWrap) {
      if (!canvasWrap || typeof document === 'undefined') return;
      const parent = canvasWrap.tagName === 'CANVAS' ? canvasWrap.parentElement : canvasWrap;
      if (!parent) return;
      this.hudParent = parent;

      const hud = document.createElement('div');
      hud.className = 'hu-gizmo-hud';
      Object.assign(hud.style, {
        position: 'absolute',
        pointerEvents: 'none',
        zIndex: '45',
        display: 'none',
        padding: '4px 9px',
        borderRadius: '8px',
        background: 'rgba(13, 17, 23, 0.90)',
        border: '1px solid rgba(88, 166, 255, 0.65)',
        color: '#f0f6fc',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '11px',
        lineHeight: '1.35',
        boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
        whiteSpace: 'nowrap',
        transform: 'translate(-50%, -100%)',
        backdropFilter: 'blur(6px)',
      });
      parent.appendChild(hud);
      this.hudEl = hud;
    }

  _updateHudBadge(worldPos, text, colorHex = 0x58a6ff) {
      if (!this.hudEl || !this.hudParent || !this._canvasWrap || !this.human.loader?.camera || !this.THREE) return;
      const cam = this.human.loader.camera;
      const ndc = worldPos.clone().project(cam);
      if (ndc.z < -1 || ndc.z > 1) {
        this.hudEl.style.display = 'none';
        return;
      }

      const cRect = this._canvasWrap.getBoundingClientRect();
      const pRect = this.hudParent.getBoundingClientRect();
      const px = (cRect.left - pRect.left) + (ndc.x * 0.5 + 0.5) * cRect.width;
      const py = (cRect.top - pRect.top) + (-ndc.y * 0.5 + 0.5) * cRect.height - 44;

      const clampedX = Math.max(70, Math.min(pRect.width - 70, px));
      const clampedY = Math.max(46, Math.min(pRect.height - 12, py));
      const cssColor = `#${colorHex.toString(16).padStart(6, '0')}`;

      this.hudEl.style.left = `${clampedX}px`;
      this.hudEl.style.top = `${clampedY}px`;
      this.hudEl.style.borderColor = cssColor;
      this.hudEl.textContent = text;
      this.hudEl.style.display = 'block';
    }

  _hideHudBadge() {
      if (this.hudEl) this.hudEl.style.display = 'none';
    }

  _resolveHitJoint(hit) {
      if (!hit || !hit.object) return null;
      if (typeof hit.object.userData.pickJointFn === 'function') {
        return hit.object.userData.pickJointFn(hit);
      }
      return hit.object.userData.jointName || null;
    }

  _getHitJointsAt(canvasWrap, clientX, clientY) {
        if (!this.human.loader?.camera || !this._raycaster) return [];
        const ndc = this._getNdc(canvasWrap, clientX, clientY);
        this._raycaster.setFromCamera(ndc, this.human.loader.camera);
        const targets = typeof this.human.getPickableTargets === 'function'
          ? this.human.getPickableTargets()
          : [
              ...Object.values(this.human.jointSpheres || {}),
              ...(this.human.fingerJointSpheres || []),
              ...(this.human.segmentMeshes || []),
            ];
        const mHits = this._raycaster.intersectObjects(targets, false);
        const seen = [];
        for (const h of mHits) {
          const j = this._resolveHitJoint(h);
          if (j && this.human.joints[j] && !seen.includes(j)) {
            seen.push(j);
          }
        }
        return seen;
      }
  _pickNextItemAt(canvasWrap, clientX, clientY, currentJoint) {
      const hitJoints = this._getHitJointsAt(canvasWrap, clientX, clientY);
      if (hitJoints.length > 1) {
        const idx = hitJoints.indexOf(currentJoint);
        return hitJoints[(idx + 1) % hitJoints.length];
      }

      const chains = [
        ['leftWrist', 'leftElbow', 'leftShoulder'],
        ['rightWrist', 'rightElbow', 'rightShoulder'],
        ['leftAnkle', 'leftKnee', 'leftHip'],
        ['rightAnkle', 'rightKnee', 'rightHip'],
        ['head', 'neck', 'thorax', 'lumbar', 'pelvis'],
      ];
      for (const chain of chains) {
        const idx = chain.indexOf(currentJoint);
        if (idx !== -1) {
          const next = chain[(idx + 1) % chain.length];
          if (this.human.joints[next]) return next;
        }
      }
      return hitJoints[0] || null;
    }

  _updateDragVisuals(curVec, clampedDeg, snapActive = false) {
      const THREE = this.THREE;
      const ds = this.dragState;
      if (!ds || !THREE) return;
      const D2R = Math.PI / 180;

      this.human.rootGroup.updateMatrixWorld(true);
      const joint = this.human.joints[ds.jointName];
      if (joint) {
        if (typeof this.human.getJointGizmoWorldPosition === 'function') {
          this.human.getJointGizmoWorldPosition(ds.jointName, ds.worldPos);
        } else {
          joint.getWorldPosition(ds.worldPos);
        }
      }
      this.group.position.copy(ds.worldPos);

      const activeAv = this.axisVisuals.find((a) => a.axisKey === ds.axisKey);
      for (const av of this.axisVisuals) {
        const frame = this.getWorldAxisFrame(ds.jointName, av.axisKey);
        if (frame) {
          av.axisGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), frame.worldAxis);
        }
        if (av.dialGroup) {
          const deg = this.human.pose[ds.jointName]?.[av.axisKey] || 0;
          const sgn = frame ? frame.sign : ds.sign;
          av.dialGroup.rotation.z = deg * D2R * sgn;
        }

        if (av.axisKey === ds.axisKey) {
          if (av.discMat) av.discMat.opacity = 0.15;
          const startAngle = av.tabAngle + ds.preDragDeg * D2R * ds.sign;
          const deltaRad = (clampedDeg - ds.preDragDeg) * D2R * ds.sign;

          if (av.startMarker) {
            av.startMarker.position.set(
              Math.cos(startAngle) * av.radius,
              Math.sin(startAngle) * av.radius,
              0
            );
            av.startMarker.visible = true;
          }

          if (av.sweepMesh) {
            if (Math.abs(deltaRad) > 0.012) {
              const segs = Math.max(8, Math.ceil(Math.abs(deltaRad) * 24));
              const thetaStart = deltaRad >= 0 ? startAngle : startAngle + deltaRad;
              av.sweepMesh.geometry.dispose();
              av.sweepMesh.geometry = new THREE.RingGeometry(
                av.radius * 0.22,
                av.radius * 0.96,
                segs,
                1,
                thetaStart,
                Math.abs(deltaRad)
              );
              av.sweepMesh.visible = true;
            } else {
              av.sweepMesh.visible = false;
            }
          }
        }
      }

      const rootScale = Math.max(0.25, this.human.rootGroup?.scale?.y || 1);
      const ringScale = Math.max(0.1, this._ringsScaleGroup?.scale?.x || 1);
      const invRingScale = 1 / ringScale;

      if (curVec) {
        const relOrigin = ds.planeOrigin.clone().sub(ds.worldPos).multiplyScalar(invRingScale);
        const relTip = relOrigin.clone().addScaledVector(curVec, invRingScale);

        if (this.dragGuideLine) {
          const posAttr = this.dragGuideLine.geometry.attributes.position;
          posAttr.setXYZ(0, relOrigin.x, relOrigin.y, relOrigin.z);
          posAttr.setXYZ(1, relTip.x, relTip.y, relTip.z);
          posAttr.needsUpdate = true;
          this.dragGuideLine.visible = true;
        }

        if (this.dragCursorDot) {
          this.dragCursorDot.position.copy(relTip);
          this.dragCursorDot.visible = true;
        }

        const isOffPlane = Math.abs(ds.axisOffset) > 0.012 * rootScale;
        if (this.dragOriginDot) {
          this.dragOriginDot.position.copy(relOrigin);
          this.dragOriginDot.visible = isOffPlane;
        }
        if (this.dragAxisStem) {
          if (isOffPlane) {
            const sPos = this.dragAxisStem.geometry.attributes.position;
            sPos.setXYZ(0, 0, 0, 0);
            sPos.setXYZ(1, relOrigin.x, relOrigin.y, relOrigin.z);
            sPos.needsUpdate = true;
            this.dragAxisStem.visible = true;
          } else {
            this.dragAxisStem.visible = false;
          }
        }
        if (this.offsetPlaneGroup) {
          if (isOffPlane) {
            const fallbackR = (activeAv ? activeAv.radius * 0.78 : 0.08 * rootScale);
            const planeR = Math.max(0.03 * rootScale, ds.grabRadius > 0.01 ? ds.grabRadius * invRingScale : fallbackR);
            this.offsetPlaneGroup.position.copy(relOrigin);
            this.offsetPlaneGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ds.worldAxis);
            this.offsetPlaneGroup.scale.setScalar(planeR);
            this.offsetPlaneGroup.visible = true;
          } else {
            this.offsetPlaneGroup.visible = false;
          }
        }
      }

      if (ds.jointName.endsWith('Wrist') || ds.jointName.endsWith('Elbow') || ds.jointName.endsWith('Shoulder')) {
        this.refreshFingerHandles();
      }

      const meta = HumanPresets.JOINT_LIMITS[ds.jointName];
      const jLabel = meta?.label || ds.jointName;
      const aLabel = ds.axisMeta?.label?.split(' ')[0] || ds.axisKey;
      const deltaDeg = Math.round(clampedDeg - ds.preDragDeg);
      const signStr = deltaDeg >= 0 ? `+${deltaDeg}` : `${deltaDeg}`;
      const snapTag = snapActive ? ' • SNAP 15°' : '';
      const colorHex = RotationGizmo.AXIS_COLORS[ds.axisKey] || 0x58a6ff;
      this._updateHudBadge(
        ds.worldPos,
        `${jLabel} • ${aLabel}: ${Math.round(clampedDeg)}° (${signStr}°)${snapTag}`,
        colorHex
      );
    }
  _getFingerHandlePositions(side) {
          const THREE = this.THREE;
          const h = this.human;
          if (!THREE || !h) return null;

          const isRobot = Boolean(h._hideParametricBody && h.fbxExplorer?.fbxRoot);

          const out = {};
          const rig = h.handRigs?.[side];
          const wrist = h.joints?.[`${side}Wrist`];
          if (!wrist) return null;

          h.rootGroup?.updateMatrixWorld(true);
          const xSign = side === 'right' ? -1 : 1;
          const wq = new THREE.Quaternion();
          wrist.getWorldQuaternion(wq);
          const palmNormal = new THREE.Vector3(-xSign, 0, 0).applyQuaternion(wq).normalize();

          if (isRobot && h.fbxExplorer?._fingerBoneCache) {
            const fc = h.fbxExplorer._fingerBoneCache;
            const cap = side === 'right' ? 'Right' : 'Left';
            h.fbxExplorer.fbxRoot.updateMatrixWorld(true);
            const knuckles = [];
            for (const [fKey, fCap] of [['thumb', 'Thumb'], ['index', 'Index'], ['middle', 'Middle'], ['ring', 'Ring'], ['pinky', 'Pinky']]) {
              const n1 = fc[`${cap}${fCap}1`];
              const n2 = fc[`${cap}${fCap}2`];
              const n3 = fc[`${cap}${fCap}3`];
              if (!n3) continue;
              const p3 = new THREE.Vector3();
              const p2 = new THREE.Vector3();
              n3.getWorldPosition(p3);
              (n2 || n1 || n3).getWorldPosition(p2);
              const tip = p3.clone().addScaledVector(p3.clone().sub(p2), 0.75);
              out[fKey] = tip;
              if (fKey !== 'thumb' && n2) {
                knuckles.push(p2);
              }
            }
            if (knuckles.length > 0 && Object.keys(out).length >= 4) {
              const midK = new THREE.Vector3();
              knuckles.forEach((k) => midK.add(k));
              midK.divideScalar(knuckles.length);
              const rootScale = Math.max(0.25, h.rootGroup?.scale?.y || 1);
              out.four = midK.addScaledVector(palmNormal, -0.022 * rootScale);
              return out;
            }
          }

          if (!rig || !rig.fingers || !rig.thumb) return null;
          const knuckles = [];
          for (const fKey of ['index', 'middle', 'ring', 'pinky']) {
            const fRig = rig.fingers[fKey];
            if (!fRig?.distal) continue;
            const tipY = fRig.tipOffsetY !== undefined ? fRig.tipOffsetY : -0.018;
            out[fKey] = new THREE.Vector3(0, tipY, 0).applyMatrix4(fRig.distal.matrixWorld);
            if (fRig.middle) {
              knuckles.push(new THREE.Vector3().setFromMatrixPosition(fRig.middle.matrixWorld));
            }
          }
          if (rig.thumb?.distal) {
            const tTipY = rig.thumb.tipOffsetY !== undefined ? rig.thumb.tipOffsetY : -0.02;
            out.thumb = new THREE.Vector3(0, tTipY, 0).applyMatrix4(rig.thumb.distal.matrixWorld);
          }
          if (knuckles.length > 0) {
            const midK = new THREE.Vector3();
            knuckles.forEach((k) => midK.add(k));
            midK.divideScalar(knuckles.length);
            const rootScale = Math.max(0.25, h.rootGroup?.scale?.y || 1);
            out.four = midK.addScaledVector(palmNormal, -0.022 * rootScale);
          }
          return out;
        }

  _buildFingerHandles(side) {
      const THREE = this.THREE;
      if (!this.group || !THREE) return;

      const positions = this._getFingerHandlePositions(side);
      if (!positions) return;

      const rootScale = Math.max(0.25, this.human.rootGroup?.scale?.y || 1);
      const zoomScale = Math.max(0.48, Math.min(1.05, this._builtZoomScale || 1.0));
      this.fingerGroup = new THREE.Group();
      this.fingerGroup.userData.isPickable = false;
      this.fingerHitTargets = [];
      this.fingerDots = {};

      const selFinger = this.human.selectedFinger?.side === side ? this.human.selectedFinger.key : null;

      const addDot = (key, color, radiusScale = 1.0) => {
        const wp = positions[key];
        if (!wp) return;
        const isSel = selFinger === key;
        const dotR = (key === 'four' ? 0.0092 : 0.0065) * radiusScale * (isSel ? 1.25 : 1.0) * rootScale * zoomScale;
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(dotR, 12, 10),
          new THREE.MeshBasicMaterial({
            color: isSel ? 0xffffff : color,
            transparent: true,
            opacity: 0.92,
            depthTest: false,
          })
        );
        mesh.position.copy(wp).sub(this.group.position);
        mesh.renderOrder = 18;
        mesh.userData.isFingerHandle = true;
        mesh.userData.fingerSide = side;
        mesh.userData.fingerKey = key;
        mesh.userData.isPickable = false;
        this.fingerGroup.add(mesh);
        this.fingerDots[key] = mesh;

        const hitMesh = new THREE.Mesh(
          new THREE.SphereGeometry(Math.max(dotR * 2.0, 0.014 * rootScale), 10, 8),
          new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
        );
        hitMesh.position.copy(mesh.position);
        hitMesh.userData.isFingerHandle = true;
        hitMesh.userData.fingerSide = side;
        hitMesh.userData.fingerKey = key;
        hitMesh.userData.isPickable = false;
        this.fingerGroup.add(hitMesh);
        this.fingerHitTargets.push(hitMesh);
        mesh.userData.hitMesh = hitMesh;
      };

      addDot('four', 0x00f2fe, 1.0);
      addDot('thumb', 0xf472b6, 1.08);
      addDot('index', 0x00f2fe, 0.92);
      addDot('middle', 0x00f2fe, 0.92);
      addDot('ring', 0x00f2fe, 0.92);
      addDot('pinky', 0x00f2fe, 0.92);

      const arcPts = ['index', 'middle', 'ring', 'pinky']
        .map((k) => positions[k] ? positions[k].clone().sub(this.group.position) : null)
        .filter(Boolean);
      if (arcPts.length >= 2) {
        this.fingerArcLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(arcPts),
          new THREE.LineBasicMaterial({ color: 0x00f2fe, transparent: true, opacity: 0.65, depthTest: false })
        );
        this.fingerArcLine.renderOrder = 17;
        this.fingerArcLine.userData.isPickable = false;
        this.fingerGroup.add(this.fingerArcLine);
      }

      this.group.add(this.fingerGroup);
    }

  refreshFingerHandles() {
      const jointName = this.human?.selectedJoint;
      if (!this.fingerGroup || !jointName) return;
      const isArm = jointName.endsWith('Wrist') || jointName.endsWith('Elbow') || jointName.endsWith('Shoulder');
      if (!isArm) return;
      const side = jointName.startsWith('right') ? 'right' : 'left';
      const positions = this._getFingerHandlePositions(side);
      if (!positions) return;

      for (const [key, mesh] of Object.entries(this.fingerDots)) {
        const wp = positions[key];
        if (!wp || !mesh) continue;
        mesh.position.copy(wp).sub(this.group.position);
        if (mesh.userData.hitMesh) {
          mesh.userData.hitMesh.position.copy(mesh.position);
        }
      }
      if (this.fingerArcLine) {
        const arcPts = ['index', 'middle', 'ring', 'pinky']
          .map((k) => positions[k] ? positions[k].clone().sub(this.group.position) : null)
          .filter(Boolean);
        if (arcPts.length >= 2) {
          this.fingerArcLine.geometry.dispose();
          this.fingerArcLine.geometry = new this.THREE.BufferGeometry().setFromPoints(arcPts);
        }
      }
    }
  _beginFingerDrag(canvasWrap, e, handleMeta) {
        const THREE = this.THREE;
        const cam = this.human.loader?.camera;
        if (!THREE || !cam) return;

        const side = handleMeta.fingerSide;
        const fingerKey = handleMeta.fingerKey;
        const wrist = this.human.joints?.[`${side}Wrist`];
        if (!wrist) return;

        if (this.human.loader?.controls) {
          this.human.loader.controls.enabled = false;
        }

        this.human.rootGroup?.updateMatrixWorld(true);
        const xSign = side === 'right' ? -1 : 1;
        const wq = new THREE.Quaternion();
        wrist.getWorldQuaternion(wq);
        const wp = new THREE.Vector3();
        wrist.getWorldPosition(wp);

        const palmAxis = new THREE.Vector3(-xSign, 0, 0).applyQuaternion(wq).normalize();
        const spanAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(wq).normalize();

        const cRect = canvasWrap.getBoundingClientRect();
        const proj = (pt) => {
          const p = pt.clone().project(cam);
          return {
            x: (p.x * 0.5 + 0.5) * cRect.width,
            y: (-p.y * 0.5 + 0.5) * cRect.height,
          };
        };
        const o2d = proj(wp);
        const p2d = proj(wp.clone().addScaledVector(palmAxis, 0.10));
        const s2d = proj(wp.clone().addScaledVector(spanAxis, 0.10));

        const palmScreen = { x: p2d.x - o2d.x, y: p2d.y - o2d.y };
        const pLen = Math.hypot(palmScreen.x, palmScreen.y) || 1;
        palmScreen.x /= pLen; palmScreen.y /= pLen;

        const spanScreen = { x: s2d.x - o2d.x, y: s2d.y - o2d.y };
        const sLen = Math.hypot(spanScreen.x, spanScreen.y) || 1;
        spanScreen.x /= sLen; spanScreen.y /= sLen;

        const eff = typeof HandBuilder !== 'undefined' && HandBuilder.getSideHandOptions
          ? HandBuilder.getSideHandOptions(this.human.handOptions, side)
          : this.human.handOptions;
        const curls = eff.fingerCurls || {};

        this.fingerDragState = {
          side,
          fingerKey,
          wristWorldPos: wp,
          palmScreen,
          spanScreen,
          startX: e.clientX,
          startY: e.clientY,
          hasDragged: false,
          didChange: false,
          startCurl: fingerKey === 'thumb'
            ? (curls.thumb ?? eff.thumbCurl ?? 0.28)
            : fingerKey === 'four'
              ? (eff.fingerCurl ?? 0.34)
              : (curls[fingerKey] ?? eff.fingerCurl ?? 0.34),
          startSpread: eff.fingerSpread ?? 0.14,
          startOpp: eff.thumbOpposition ?? 0.32,
          preDragSnapshot: this.human.history?.captureSnapshot() || null,
        };

        this.human.selectedFinger = { side, key: fingerKey };
        this.human.ui?.syncValues?.();
      }

  _updateFingerDrag(e) {
        const fds = this.fingerDragState;
        if (!fds) return;

        const dx = e.clientX - fds.startX;
        const dy = e.clientY - fds.startY;
        if (!fds.hasDragged) {
          if (dx * dx + dy * dy <= 9) return;
          fds.hasDragged = true;
        }

        const dCurlPx = dx * fds.palmScreen.x + dy * fds.palmScreen.y;
        const dSpanPx = dx * fds.spanScreen.x + dy * fds.spanScreen.y;
        const clamp01 = (v) => Math.max(0, Math.min(1, v));

        const sideLabel = fds.side === 'left' ? 'Left Hand' : 'Right Hand';
        let hudTxt = '';

        if (fds.fingerKey === 'four') {
          const nextCurl = clamp01(fds.startCurl + dCurlPx / 120);
          const nextSpread = clamp01(fds.startSpread - dSpanPx / 130);
          this.human.setHandOptions({
            fingerCurl: nextCurl,
            fingerSpread: nextSpread,
            fingerCurls: { index: null, middle: null, ring: null, pinky: null },
          }, fds.side);
          hudTxt = `${sideLabel} • 4 Fingers: Curl ${nextCurl.toFixed(2)} • Spread ${nextSpread.toFixed(2)}`;
        } else if (fds.fingerKey === 'thumb') {
          const nextCurl = clamp01(fds.startCurl + dCurlPx / 110);
          const nextOpp = clamp01(fds.startOpp - dSpanPx / 110);
          this.human.setHandOptions({
            thumbCurl: nextCurl,
            thumbOpposition: nextOpp,
            fingerCurls: { thumb: null },
          }, fds.side);
          hudTxt = `${sideLabel} • Thumb: Curl ${nextCurl.toFixed(2)} • Opp ${nextOpp.toFixed(2)}`;
        } else {
          const nextCurl = clamp01(fds.startCurl + dCurlPx / 115);
          this.human.setHandOptions({
            fingerCurls: { [fds.fingerKey]: nextCurl },
          }, fds.side);
          const fName = fds.fingerKey[0].toUpperCase() + fds.fingerKey.slice(1);
          hudTxt = `${sideLabel} • ${fName}: Curl ${nextCurl.toFixed(2)}`;
        }

        fds.didChange = true;
        this.refreshFingerHandles();
        const dot = this.fingerDots[fds.fingerKey];
        const badgePos = dot ? dot.position.clone().add(this.group.position) : fds.wristWorldPos;
        const colHex = fds.fingerKey === 'four' ? 0x3fb950 : fds.fingerKey === 'thumb' ? 0xffb74d : 0x00e5ff;
        this._updateHudBadge(badgePos, hudTxt, colHex);
      }

  updateForCamera() {
      const now = performance.now();
      const dtSec = this._lastFrameTime ? Math.min(0.1, (now - this._lastFrameTime) / 1000) : 0.016;
      this._lastFrameTime = now;

      if (this.jointManipulator && this.jointManipulator.group.visible) {
        this.jointManipulator.update(dtSec);
      }
    }
  _buildLimbChainIndicators(jointName, rootScale = 1.0, zoomScale = 1.0) {
      const THREE = this.THREE;
      if (!this.group || !THREE || !jointName) return;

      let chain = null;
      if (jointName.startsWith('left') && (jointName.endsWith('Shoulder') || jointName.endsWith('Elbow') || jointName.endsWith('Wrist'))) {
        chain = [
          { name: 'leftShoulder', color: 0xff5f56 },
          { name: 'leftElbow',    color: 0xfbbf24 },
          { name: 'leftWrist',    color: 0x3fb950 },
        ];
      } else if (jointName.startsWith('right') && (jointName.endsWith('Shoulder') || jointName.endsWith('Elbow') || jointName.endsWith('Wrist'))) {
        chain = [
          { name: 'rightShoulder', color: 0xff5f56 },
          { name: 'rightElbow',    color: 0xfbbf24 },
          { name: 'rightWrist',    color: 0x3fb950 },
        ];
      } else if (jointName.startsWith('left') && (jointName.endsWith('Hip') || jointName.endsWith('Knee') || jointName.endsWith('Ankle'))) {
        chain = [
          { name: 'leftHip',   color: 0xff5f56 },
          { name: 'leftKnee',  color: 0xfbbf24 },
          { name: 'leftAnkle', color: 0x3fb950 },
        ];
      } else if (jointName.startsWith('right') && (jointName.endsWith('Hip') || jointName.endsWith('Knee') || jointName.endsWith('Ankle'))) {
        chain = [
          { name: 'rightHip',   color: 0xff5f56 },
          { name: 'rightKnee',  color: 0xfbbf24 },
          { name: 'rightAnkle', color: 0x3fb950 },
        ];
      }

      if (!chain) return;

      const chainGrp = new THREE.Group();
      chainGrp.userData.isPickable = false;
      const cam = this.human.loader?.camera;
      const sibPos = new THREE.Vector3();

      for (const item of chain) {
        const jNode = this.human.joints?.[item.name];
        if (!jNode) continue;
        if (typeof this.human.getJointGizmoWorldPosition === 'function') {
          this.human.getJointGizmoWorldPosition(item.name, sibPos);
        } else {
          jNode.getWorldPosition(sibPos);
        }
        const relPos = sibPos.clone().sub(this.group.position);
        const isSelected = item.name === jointName;
        const haloR = (isSelected ? 0.032 : 0.044) * rootScale * zoomScale;

        const badgeGrp = new THREE.Group();
        badgeGrp.position.copy(relPos);
        badgeGrp.userData.isPickable = false;

        // Subtle glowing core at each limb joint matching the MIDI controller color
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.011 * rootScale * zoomScale, 12, 10),
          new THREE.MeshBasicMaterial({
            color: item.color,
            transparent: true,
            opacity: isSelected ? 0.92 : 0.72,
            depthTest: false,
          })
        );
        dot.renderOrder = 16;
        dot.userData.isPickable = false;
        badgeGrp.add(dot);

        // Camera-facing crisp color collar around each sibling joint in the arm/leg
        if (!isSelected) {
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(haloR, 0.0028 * rootScale * zoomScale, 10, 36),
            new THREE.MeshBasicMaterial({
              color: item.color,
              transparent: true,
              opacity: 0.78,
              depthTest: false,
            })
          );
          if (cam) {
            ring.lookAt(cam.position.clone().sub(sibPos));
          }
          ring.renderOrder = 15;
          ring.userData.isPickable = false;
          badgeGrp.add(ring);
        }

        chainGrp.add(badgeGrp);
      }

      this.group.add(chainGrp);
    }

  _isIKJoint(jointName) {
      return jointName === 'leftWrist' || jointName === 'rightWrist' || jointName === 'leftAnkle' || jointName === 'rightAnkle';
    }

  _ensureIKManipulator() {
      if (this.ikManipulator || !this.THREE || !this.group || typeof globalThis.AccuDrawManipulator === 'undefined') {
        return this.ikManipulator;
      }
      const THREE = this.THREE;
      const scene = this.group.parent;
      const cam = this.human.loader?.camera || null;
      const dom = this._canvasWrap || this.human.loader?.renderer?.domElement || null;
      if (!scene || !dom) return null;

      this.ikManipulator = new globalThis.AccuDrawManipulator(THREE, {
        scene,
        camera: cam,
        domElement: dom,
        autoAttach: true,
        mode: this.human.ikDragMode || 'planeFlip',
        discRadius: 0.10,
        triadLength: 0.11,
        snapStep: 0.025,
        onDragMove: (info) => {
          const jName = this.ikDragState?.jointName || this.human.selectedJoint;
          if (!jName || typeof globalThis.TwoBoneIKSolver3D === 'undefined') return;
          const res = globalThis.TwoBoneIKSolver3D.solveHumanLimb({
            THREE,
            human: this.human,
            jointName: jName,
            targetWorldPos: info.worldPos,
          });
          if (res) {
            this.ikDragState.didMove = true;
            this.human.applyPose();
            this.human.ui?.syncValues?.();
            this.human.inspector?.redrawOverlay?.();
            this._syncGizmoToJointWorldPos(jName);
            this.refreshFingerHandles();

            const endPos = new THREE.Vector3();
            this.human.getJointGizmoWorldPosition(jName, endPos);
            this.ikManipulator?.setAnchorPosition(endPos);

            const labelRoot = res.rootName.replace('left', 'L ').replace('right', 'R ');
            const labelMid = res.midName.replace('left', 'L ').replace('right', 'R ');
            const planeTag = info.planeKey ? ` [${this.ikManipulator.frame.getPlaneSpec(info.planeKey).label}]` : (info.axisKey ? ` [${info.axisKey.toUpperCase()}]` : '');
            this._updateHudBadge(
              endPos,
              `🧲 IK${planeTag} • ${labelRoot} ${Math.round(res.rootPose.flex)}° / ${labelMid} ${Math.round(res.midFlexDeg)}°`,
              0x00f2fe
            );
          }
        },
        onPlaneChanged: (planeKey, spec) => {
          const jName = this.human.selectedJoint;
          if (jName) {
            const wp = new THREE.Vector3();
            this.human.getJointGizmoWorldPosition(jName, wp);
            this._updateHudBadge(wp, `📐 IK Primary Plane → ${spec.label}★`, spec.colorHex);
            setTimeout(() => { if (!this.ikDragState) this._hideHudBadge(); }, 1100);
          }
        },
      });
      this.ikManipulator.setVisible(false);
      return this.ikManipulator;
    }

  _syncGizmoToJointWorldPos(jointName) {
      if (!this.group || !this.THREE || !jointName) return;
      const wp = new this.THREE.Vector3();
      this.human.rootGroup?.updateMatrixWorld(true);
      if (typeof this.human.getJointGizmoWorldPosition === 'function') {
        this.human.getJointGizmoWorldPosition(jointName, wp);
      } else if (this.human.joints[jointName]) {
        this.human.joints[jointName].getWorldPosition(wp);
      }
      this.group.position.copy(wp);
    }

  _getJointPlaneSpecs(jointName) {
      const meta = HumanPresets.JOINT_LIMITS[jointName];
      if (!meta || !meta.axes || !this.THREE) return [];
      const THREE = this.THREE;
      return meta.axes.map((ax) => {
        const frame = this.getWorldAxisFrame(jointName, ax.key);
        const colorHex = RotationGizmo.AXIS_COLORS[ax.key] || 0x58a6ff;
        const normal = frame ? frame.worldAxis : new THREE.Vector3(0, 0, 1);
        const uAxis = frame ? frame.worldRadial : new THREE.Vector3(1, 0, 0);
        return {
          key: ax.key,
          label: ax.label,
          colorHex,
          colorCss: `#${colorHex.toString(16).padStart(6, '0')}`,
          normal,
          uAxis,
          meta: { axis: ax, sign: frame ? frame.sign : 1 }
        };
      });
    }

  _applyWorldAxisDeltaToEndJoint(jointName, worldAxis, deltaRad) {
      const THREE = this.THREE;
      const h = this.human;
      const j = h?.joints?.[jointName];
      if (!THREE || !j || !worldAxis || !Math.abs(deltaRad)) return;

      h.rootGroup?.updateMatrixWorld(true);
      const qParent = new THREE.Quaternion();
      if (j.parent) j.parent.getWorldQuaternion(qParent);
      const qWorld = new THREE.Quaternion();
      j.getWorldQuaternion(qWorld);

      const qDelta = new THREE.Quaternion().setFromAxisAngle(worldAxis.clone().normalize(), deltaRad);
      const qNewWorld = qDelta.multiply(qWorld).normalize();
      const qNewLocal = qParent.clone().invert().multiply(qNewWorld).normalize();

      const R2D = 180 / Math.PI;
      const e = new THREE.Euler().setFromQuaternion(qNewLocal, 'YXZ');
      const xSign = jointName.startsWith('right') ? -1 : 1;
      const lims = HumanPresets.JOINT_LIMITS[jointName]?.axes || [];
      const clampKey = (k, deg) => {
        const ax = lims.find((a) => a.key === k);
        return ax ? Math.max(ax.min, Math.min(ax.max, deg)) : deg;
      };

      const pose = h.pose[jointName];
      if (!pose) return;
      pose.flex = clampKey('flex', -e.x * R2D);

      if (jointName.endsWith('Wrist')) {
        const side = jointName.startsWith('right') ? 'right' : 'left';
        const elTwist = h.pose[`${side}Elbow`]?.twist || 0;
        pose.twist = clampKey('twist', xSign * (e.y * R2D) - elTwist);
        pose.deviate = clampKey('deviate', xSign * (e.z * R2D));
      } else {
        pose.twist = clampKey('twist', xSign * (e.y * R2D));
        pose.roll = clampKey('roll', xSign * (e.z * R2D));
      }
    }

  _syncJointManipulator(jointName, worldPos, scaleUnit, isIKActiveHere) {
        if (!this.THREE || !this.group || typeof globalThis.AccuDrawManipulator === 'undefined') {
          return null;
        }
        const THREE = this.THREE;
        const scene = this.group.parent;
        const cam = this.human.loader?.camera || null;
        const controls = this.human.loader?.controls || null;
        const dom = this._canvasWrap || this.human.loader?.renderer?.domElement || null;
        if (!scene || !dom) return null;

        if (!this.jointManipulator) {
          this.jointManipulator = new globalThis.AccuDrawManipulator(THREE, {
            scene,
            camera: cam,
            domElement: dom,
            autoAttach: true,
            mode: 'planeFlip',
            discRadius: 0.095,
            triadLength: 0.11,
            viewRadiusFraction: 0.072,
            minVisualScale: 0.22,
            maxVisualScale: 2.2,
            snapStep: 0.025,
            snapDeg: 15,
            cycleAllOnTap: false,
            allowRimRotate: true,
            allowTranslate: isIKActiveHere,
            onDragStart: (info) => {
              const jName = this.human.selectedJoint;
              const isIK = Boolean(this.human.ikEnabled !== false && this._isIKJoint(jName));
              const planeKey = info.planeKey || this.activeAxisKey;
              const frame = (!isIK && planeKey) ? this.getWorldAxisFrame(jName, planeKey) : null;
              this._jointDragCtx = {
                jointName: jName,
                isIK,
                planeKey,
                startDeg: this.human.pose[jName]?.[planeKey] || 0,
                startSign: frame ? frame.sign : 1,
                didMove: false,
                preDragSnapshot: this.human.history?.captureSnapshot() || null
              };
              if (!isIK && planeKey) {
                this.activeAxisKey = planeKey;
                this.human.ui?.syncAxisPills?.();
              }
            },
            onDragMove: (info) => {
              const ctx = this._jointDragCtx;
              if (!ctx || !ctx.jointName) return;
              const jName = ctx.jointName;

              if (ctx.isIK && info.worldPos && info.subMode !== 'rotate') {
                if (typeof globalThis.TwoBoneIKSolver3D === 'undefined') return;
                const res = globalThis.TwoBoneIKSolver3D.solveHumanLimb({
                  THREE,
                  human: this.human,
                  jointName: jName,
                  targetWorldPos: info.worldPos
                });
                if (res) {
                  ctx.didMove = true;
                  this.human.applyPose();
                  this.human.ui?.syncValues?.();
                  this.human.inspector?.redrawOverlay?.();
                  this._syncGizmoToJointWorldPos(jName);
                  this.refreshFingerHandles();

                  const endPos = new THREE.Vector3();
                  this.human.getJointGizmoWorldPosition(jName, endPos);
                  this.jointManipulator?.setAnchorPosition(endPos);

                  const labelRoot = res.rootName.replace('left', 'L ').replace('right', 'R ');
                  const labelMid = res.midName.replace('left', 'L ').replace('right', 'R ');
                  const planeTag = info.planeKey ? ` [${this.jointManipulator.frame.getPlaneSpec(info.planeKey).label}]` : '';
                  this._updateHudBadge(
                    endPos,
                    `🧲 IK${planeTag} • ${labelRoot} ${Math.round(res.rootPose.flex)}° / ${labelMid} ${Math.round(res.midFlexDeg)}°`,
                    0x00f2fe
                  );
                }
                return;
              }

              if (ctx.isIK && info.worldAxis) {
                ctx.didMove = true;
                this._applyWorldAxisDeltaToEndJoint(jName, info.worldAxis, info.deltaAngleRad || 0);
                this.human.applyPose();
                this.human.ui?.syncValues?.();
                this.human.inspector?.redrawOverlay?.();
                this._syncGizmoToJointWorldPos(jName);
                this.refreshFingerHandles();

                const endPos = new THREE.Vector3();
                this.human.getJointGizmoWorldPosition(jName, endPos);
                const meta = HumanPresets.JOINT_LIMITS[jName];
                this._updateHudBadge(
                  endPos,
                  `↻ ${meta?.label || jName} • ${Math.round(info.angleDeg || 0)}°${info.snapped ? ' (Snap)' : ''}`,
                  info.spec?.colorHex || 0x3fb950
                );
                return;
              }

              const axKey = info.planeKey || ctx.planeKey || this.activeAxisKey;
              const meta = HumanPresets.JOINT_LIMITS[jName];
              const axMeta = meta?.axes.find((a) => a.key === axKey);
              if (!axMeta || !this.human.pose[jName]) return;

              const targetDeg = ctx.startDeg + (info.angleDeg || 0) * ctx.startSign;
              const clamped = Math.max(axMeta.min, Math.min(axMeta.max, targetDeg));
              if (Math.abs(clamped - (this.human.pose[jName][axKey] || 0)) > 1e-4) {
                ctx.didMove = true;
              }
              this.human.pose[jName][axKey] = clamped;
              this.human.applyPose();
              this.human.ui?.syncValues?.();
              this.human.inspector?.redrawOverlay?.();
              this._syncGizmoToJointWorldPos(jName);
              this.refreshFingerHandles();

              const wp = new THREE.Vector3();
              this.human.getJointGizmoWorldPosition(jName, wp);
              this.jointManipulator?.setAnchorPosition(wp);
              const deltaDeg = Math.round(clamped - ctx.startDeg);
              const signStr = deltaDeg >= 0 ? `+${deltaDeg}` : `${deltaDeg}`;
              const colorHex = RotationGizmo.AXIS_COLORS[axKey] || 0x58a6ff;
              this._updateHudBadge(
                wp,
                `${meta.label} • ${axMeta.label.split(' ')[0]}: ${Math.round(clamped)}° (${signStr}°)${info.snapped ? ' • SNAP 15°' : ''}`,
                colorHex
              );
            },
            onDragEnd: () => {
              const ctx = this._jointDragCtx;
              this._jointDragCtx = null;
              this._hideHudBadge();
              if (this.human.loader?.controls) {
                this.human.loader.controls.enabled = true;
              }
              if (ctx?.didMove) {
                if (ctx.preDragSnapshot) this.human.history?.pushSnapshot(ctx.preDragSnapshot);
                const endPos = new THREE.Vector3();
                this.human.getJointGizmoWorldPosition(ctx.jointName, endPos);
                this.jointManipulator?._applyViewDepth?.(endPos);
              }
              this.refresh();
            },
            onPlaneChanged: (planeKey, spec) => {
              const jName = this.human.selectedJoint;
              if (!jName) return;
              const isIK = Boolean(this.human.ikEnabled !== false && this._isIKJoint(jName));
              if (!isIK) {
                this.activeAxisKey = planeKey;
                this.human.ui?.syncAxisPills?.();
                this.human._onGizmoAxisChanged?.(planeKey);
              }
              const wp = new THREE.Vector3();
              this.human.getJointGizmoWorldPosition(jName, wp);
              const prefix = isIK ? '📐 IK SmartPlane' : '📐 Joint Plane';
              this._updateHudBadge(wp, `${prefix} → ${spec.label}`, spec.colorHex);
              setTimeout(() => { if (!this._jointDragCtx) this._hideHudBadge(); }, 1100);
            }
          });
          this.jointManipulator._attachedControls = controls;
          this.jointManipulator._attachedTarget = controls?.target || null;
          this.ikManipulator = this.jointManipulator;
        }

        const manip = this.jointManipulator;
        manip._attachedControls = controls;
        manip._attachedTarget = controls?.target || null;
        const modeChanged = this._jointManipIsIK !== isIKActiveHere || this._jointManipName !== jointName;
        this._jointManipIsIK = isIKActiveHere;
        this._jointManipName = jointName;

        if (isIKActiveHere) {
          const refObj = jointName.endsWith('Wrist') ? this.human.joints.thorax : this.human.joints.pelvis;
          manip.frame.setPlaneProvider(null);
          manip.setReferenceObject(refObj || this.human.rootGroup);
          manip.planeFlipper.cycleAllOnTap = false;
          manip.planeFlipper.setAllowTranslate(true);
          if (modeChanged) {
            manip.frame.clearPreferredPlane();
            manip.planeFlipper.isPinned = false;
          }
        } else {
          manip.frame.setPlaneProvider(() => this._getJointPlaneSpecs(this.human.selectedJoint));
          manip.setReferenceObject(null);
          manip.planeFlipper.cycleAllOnTap = false;
          manip.planeFlipper.setAllowTranslate(false);
          if (modeChanged) {
            manip.frame.clearPreferredPlane();
            manip.planeFlipper.isPinned = false;
            const ranked = manip.frame.getEffectiveRankedPlanes(cam, worldPos);
            const initAxis = ranked[0] || this.activeAxisKey;
            if (initAxis) {
              this.activeAxisKey = initAxis;
              manip.planeFlipper.activePlane = initAxis;
              this.human.ui?.syncAxisPills?.();
            }
          } else if (this.activeAxisKey) {
            manip.planeFlipper.activePlane = this.activeAxisKey;
          }
        }

        manip.setMode('planeFlip');
        manip.setAnchorPosition(worldPos);
        manip.setVisualScale(1.0);
        manip.lockCameraScale();
        manip.setVisible(true);

        if (modeChanged) {
          manip._applyViewDepth(worldPos);
        }
        return manip;
      }
}

globalThis.RotationGizmo = RotationGizmo;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = RotationGizmo;
}