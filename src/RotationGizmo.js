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
      this.activeAxisKey = null;
      this.axisVisuals = [];
      this.hitTargets = [];
      this.dragGuideLine = null;
      this.dragState = null;
      this._raycaster = null;
      this._pointerDown = null;
      this._canvasWrap = null;
      this.hudEl = null;
      this.hudParent = null;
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
      this.refresh();
      this.human.ui?.syncAxisPills?.();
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
    this.axisVisuals = [];
    this.hitTargets = [];
    this.dragGuideLine = null;
  }

  refresh() {
          if (!this.group || !this.THREE) return;
          this._clearGroup();

          const jointName = this.human.selectedJoint;
          const show =
            this.human.shapeOptions.showGizmo !== false &&
            Boolean(jointName) &&
            !this.human.isAccuDrawDrawingActive?.();
          this.group.visible = show;
          this.group.userData.isPickable = false;
          if (!show) return;

          const meta = HumanPresets.JOINT_LIMITS[jointName];
          const joint = this.human.joints[jointName];
          if (!meta || !joint) return;

          if (!this.activeAxisKey || !meta.axes.some((a) => a.key === this.activeAxisKey)) {
            this.activeAxisKey = meta.axes[0].key;
          }

          const THREE = this.THREE;
          const D2R = Math.PI / 180;
          const rootScale = Math.max(0.25, this.human.rootGroup?.scale?.y || 1);
          const sphere = this.human.jointSpheres[jointName];
          const baseR = (sphere ? sphere.geometry.parameters.radius : 0.04) * rootScale;
          const isTorso = ['pelvis', 'lumbar', 'thorax'].includes(jointName);
          const ringR = isTorso ? 0.21 * rootScale : Math.max(0.06, baseR * 3.1);

          const worldPos = new THREE.Vector3();
          this.human.rootGroup.updateMatrixWorld(true);
          if (typeof this.human.getJointGizmoWorldPosition === 'function') {
            this.human.getJointGizmoWorldPosition(jointName, worldPos);
          } else {
            joint.getWorldPosition(worldPos);
          }
          this.group.position.copy(worldPos);

          meta.axes.forEach((axis, idx) => {
            const frame = this.getWorldAxisFrame(jointName, axis.key);
            if (!frame) return;

            const isActive = axis.key === this.activeAxisKey;
            const color = RotationGizmo.AXIS_COLORS[axis.key] || 0x58a6ff;
            const r = ringR + idx * 0.013 * rootScale;

            const axisGroup = new THREE.Group();
            axisGroup.userData.isPickable = false;
            axisGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), frame.worldAxis);

            const torusGeo = new THREE.TorusGeometry(r, (isActive ? 0.0052 : 0.0024) * rootScale, 12, 56);
            const torusMat = new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: isActive ? 0.98 : 0.42,
              depthTest: false,
            });
            const torus = new THREE.Mesh(torusGeo, torusMat);
            torus.renderOrder = 10;
            torus.userData.isPickable = false;
            axisGroup.add(torus);

            const hitTorusGeo = new THREE.TorusGeometry(r, 0.018 * rootScale, 8, 32);
            const hitMat = new THREE.MeshBasicMaterial({
              transparent: true,
              opacity: 0,
              depthWrite: false,
            });
            const hitTorus = new THREE.Mesh(hitTorusGeo, hitMat);
            hitTorus.userData.gizmoAxisKey = axis.key;
            hitTorus.userData.isPickable = false;
            axisGroup.add(hitTorus);
            this.hitTargets.push(hitTorus);

            const invQ = axisGroup.quaternion.clone().invert();
            const localRad = frame.worldRadial.clone().applyQuaternion(invQ);
            const tabAngle = Math.atan2(localRad.y, localRad.x);
            const cosA = Math.cos(tabAngle);
            const sinA = Math.sin(tabAngle);

            const dialGroup = new THREE.Group();
            dialGroup.userData.isPickable = false;
            const curDeg = this.human.pose[jointName]?.[axis.key] || 0;
            dialGroup.rotation.z = curDeg * D2R * frame.sign;
            axisGroup.add(dialGroup);

            if (isActive) {
              const tickPts = [];
              for (let k = 0; k < 12; k++) {
                const a = tabAngle + (k * Math.PI) / 6;
                const ca = Math.cos(a);
                const sa = Math.sin(a);
                const isMajor = k % 3 === 0;
                const rIn = r - (isMajor ? 0.012 : 0.007) * rootScale;
                const rOut = r + (isMajor ? 0.008 : 0.005) * rootScale;
                tickPts.push(
                  new THREE.Vector3(ca * rIn, sa * rIn, 0),
                  new THREE.Vector3(ca * rOut, sa * rOut, 0)
                );
              }
              const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts);
              const tickMat = new THREE.LineBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.48,
                depthTest: false,
              });
              const ticks = new THREE.LineSegments(tickGeo, tickMat);
              ticks.renderOrder = 11;
              ticks.userData.isPickable = false;
              dialGroup.add(ticks);
            }

            const tabDist = r + (isActive ? 0.042 : 0.028) * rootScale;
            const stemGeo = new THREE.CylinderGeometry(0.0024 * rootScale, 0.0024 * rootScale, tabDist - r, 8);
            const stemMat = new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: isActive ? 0.95 : 0.55,
              depthTest: false,
            });
            const stem = new THREE.Mesh(stemGeo, stemMat);
            stem.position.set(cosA * (r + (tabDist - r) * 0.5), sinA * (r + (tabDist - r) * 0.5), 0);
            stem.rotation.z = tabAngle - Math.PI / 2;
            stem.renderOrder = 11;
            stem.userData.isPickable = false;
            dialGroup.add(stem);

            const knobR = (isActive ? 0.017 : 0.011) * rootScale;
            const knobGeo = new THREE.SphereGeometry(knobR, 16, 14);
            const knobMat = new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: isActive ? 1.0 : 0.72,
              depthTest: false,
            });
            const knob = new THREE.Mesh(knobGeo, knobMat);
            knob.position.set(cosA * tabDist, sinA * tabDist, 0);
            knob.renderOrder = 12;
            knob.userData.gizmoAxisKey = axis.key;
            knob.userData.isPickable = false;
            dialGroup.add(knob);
            this.hitTargets.push(knob);

            let startMarker = null;
            let sweepMesh = null;

            if (isActive) {
              const coreGeo = new THREE.SphereGeometry(0.007 * rootScale, 12, 10);
              const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false });
              const core = new THREE.Mesh(coreGeo, coreMat);
              core.position.copy(knob.position);
              core.renderOrder = 13;
              core.userData.isPickable = false;
              dialGroup.add(core);

              const discGeo = new THREE.CircleGeometry(r * 0.98, 52);
              const discMat = new THREE.MeshBasicMaterial({
                color,
                transparent: true,
                opacity: 0.14,
                side: THREE.DoubleSide,
                depthWrite: false,
                depthTest: false,
              });
              const disc = new THREE.Mesh(discGeo, discMat);
              disc.renderOrder = 9;
              disc.userData.gizmoAxisKey = axis.key;
              disc.userData.isGizmoPlane = true;
              disc.userData.isPickable = false;
              axisGroup.add(disc);
              this.hitTargets.push(disc);

              const smGeo = new THREE.SphereGeometry(0.006 * rootScale, 10, 8);
              const smMat = new THREE.MeshBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.75,
                depthTest: false,
              });
              startMarker = new THREE.Mesh(smGeo, smMat);
              startMarker.renderOrder = 12;
              startMarker.visible = false;
              startMarker.userData.isPickable = false;
              axisGroup.add(startMarker);

              const sweepGeo = new THREE.RingGeometry(r * 0.25, r * 0.96, 12, 1, 0, 0.05);
              const sweepMat = new THREE.MeshBasicMaterial({
                color,
                transparent: true,
                opacity: 0.28,
                side: THREE.DoubleSide,
                depthWrite: false,
                depthTest: false,
              });
              sweepMesh = new THREE.Mesh(sweepGeo, sweepMat);
              sweepMesh.renderOrder = 9;
              sweepMesh.visible = false;
              sweepMesh.userData.isPickable = false;
              axisGroup.add(sweepMesh);
            }

            this.group.add(axisGroup);
            this.axisVisuals.push({
              axisKey: axis.key,
              axisGroup,
              dialGroup,
              tabAngle,
              radius: r,
              startMarker,
              sweepMesh,
            });
          });

          const lineGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0, 0, 0),
          ]);
          const lineMat = new THREE.LineBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.92,
            depthTest: false,
          });
          this.dragGuideLine = new THREE.Line(lineGeo, lineMat);
          this.dragGuideLine.visible = false;
          this.dragGuideLine.renderOrder = 15;
          this.dragGuideLine.userData.isPickable = false;
          this.group.add(this.dragGuideLine);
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

        const onPointerDown = (e) => {
          if (!this.group || !this.group.parent || !this.human.loader?.camera) return;
          if (this.human.isAccuDrawDrawingActive?.()) return;
          if (e.button !== 0) return;
          const ndc = this._getNdc(canvasWrap, e.clientX, e.clientY);
          this._raycaster.setFromCamera(ndc, this.human.loader.camera);

          if (this.group && this.group.visible && this.hitTargets.length > 0) {
            const gHits = this._raycaster.intersectObjects(this.hitTargets, false);
            if (gHits.length > 0) {
              const preferred = gHits.find((h) => !h.object.userData.isGizmoPlane) || gHits[0];
              const axisKey = preferred.object.userData.gizmoAxisKey;
              if (axisKey) {
                const wasActive = axisKey === this.activeAxisKey;
                if (!wasActive && !e.shiftKey) {
                  this.setActiveAxis(axisKey);
                }
                this._beginPlaneDrag(canvasWrap, e, e.shiftKey ? this.activeAxisKey : axisKey, preferred.point, wasActive || e.shiftKey);
                canvasWrap.style.cursor = 'grabbing';
                e.stopImmediatePropagation();
                e.stopPropagation();
                return;
              }
            }
          }

          if (this.human.inspector?.isPickingPoints()) return;

          const mHits = this._raycaster.intersectObjects(getMeshTargets(), false);
          const hitJoint = mHits.length > 0 ? this._resolveHitJoint(mHits[0]) : null;
          if (hitJoint) {
            const hitPoint = mHits[0].point;
            if (hitJoint === this.human.selectedJoint && !e.shiftKey) {
              if (!this.activeAxisKey) this.selectBestPlaneForCamera(hitJoint);
              this._beginPlaneDrag(canvasWrap, e, this.activeAxisKey, hitPoint, true);
              canvasWrap.style.cursor = 'grabbing';
              e.stopImmediatePropagation();
              e.stopPropagation();
              return;
            }
            this._pointerDown = { x: e.clientX, y: e.clientY, hitJoint, shiftKey: e.shiftKey };
          } else {
            this._pointerDown = { x: e.clientX, y: e.clientY, hitJoint: null, shiftKey: e.shiftKey };
          }
        };

        const onPointerMove = (e) => {
          if (!this.group || !this.group.parent) return;
          if (this.human.isAccuDrawDrawingActive?.() && !this.dragState) return;
          if (this.dragState) {
            e.stopImmediatePropagation();
            e.stopPropagation();
            this._updatePlaneDrag(canvasWrap, e);
            return;
          }
          if (this.human.loader?.camera) {
            const now = performance.now();
            if (now - lastHoverCheck < 45) return;
            lastHoverCheck = now;

            const ndc = this._getNdc(canvasWrap, e.clientX, e.clientY);
            this._raycaster.setFromCamera(ndc, this.human.loader.camera);
            const gHits = (this.group && this.group.visible && this.hitTargets.length > 0)
              ? this._raycaster.intersectObjects(this.hitTargets, false)
              : [];
            if (gHits.length > 0) {
              canvasWrap.style.cursor = 'grab';
            } else if (this.human.inspector?.isPickingPoints()) {
              canvasWrap.style.cursor = 'crosshair';
            } else {
              const mHits = this._raycaster.intersectObjects(getMeshTargets(), false);
              const hitJ = mHits.length > 0 ? this._resolveHitJoint(mHits[0]) : null;
              if (hitJ && hitJ === this.human.selectedJoint) {
                canvasWrap.style.cursor = 'grab';
              } else if (hitJ) {
                canvasWrap.style.cursor = 'pointer';
              } else {
                canvasWrap.style.cursor = 'default';
              }
            }
          }
        };

        const endDrag = (e) => {
          if (!this.group || !this.group.parent) return;
          if (this.human.isAccuDrawDrawingActive?.() && !this.dragState) return;
          canvasWrap.style.cursor = this.human.inspector?.isPickingPoints() ? 'crosshair' : 'default';
          this._hideHudBadge();

          if (this.dragState) {
            const ds = this.dragState;
            this.dragState = null;
            if (this.dragGuideLine) this.dragGuideLine.visible = false;
            if (this.human.loader?.controls) {
              this.human.loader.controls.enabled = true;
            }

            const dx = e.clientX - ds.startX;
            const dy = e.clientY - ds.startY;
            const isClick = dx * dx + dy * dy <= 25 && !ds.hasDragged;

            if (isClick) {
              if (this.human.pose[ds.jointName]) {
                this.human.pose[ds.jointName][ds.axisKey] = ds.preDragDeg;
                this.human.applyPose();
                this.human.ui?.syncValues();
              }

              if (e.shiftKey) {
                const nextJoint = this._pickNextItemAt(canvasWrap, e.clientX, e.clientY, ds.jointName);
                if (nextJoint && nextJoint !== ds.jointName) {
                  this.human.selectJoint(nextJoint);
                  return;
                }
                this.cycleAxis(-1);
                return;
              }

              if (ds.cycleOnClick) {
                const meta = HumanPresets.JOINT_LIMITS[ds.jointName];
                if (meta && meta.axes.length > 1) {
                  this.cycleAxis(1);
                } else {
                  const nextJoint = this._pickNextItemAt(canvasWrap, e.clientX, e.clientY, ds.jointName);
                  if (nextJoint && nextJoint !== ds.jointName) {
                    this.human.selectJoint(nextJoint);
                  } else {
                    this.refresh();
                  }
                }
                return;
              }
              this.refresh();
              return;
            }

            if (ds.didRotate && ds.preDragSnapshot) {
              this.human.history?.pushSnapshot(ds.preDragSnapshot);
            }
            this.refresh();
            return;
          }

          if (this._pointerDown) {
            const dx = e.clientX - this._pointerDown.x;
            const dy = e.clientY - this._pointerDown.y;
            const hitJoint = this._pointerDown.hitJoint;
            const wasShift = Boolean(e.shiftKey || this._pointerDown.shiftKey);
            this._pointerDown = null;
            if (this.human.inspector?.isPickingPoints()) return;
            if (dx * dx + dy * dy <= 25) {
              if (hitJoint) {
                if (wasShift) {
                  const alt = this._pickNextItemAt(canvasWrap, e.clientX, e.clientY, hitJoint);
                  this.human.selectJoint(alt || hitJoint);
                } else {
                  this.human.selectJoint(hitJoint);
                }
              } else {
                this.human.deselectJoint();
              }
            }
          }
        };

        canvasWrap.addEventListener('pointerdown', onPointerDown, { capture: true });
        canvasWrap.addEventListener('pointermove', onPointerMove, { capture: true });
        window.addEventListener('pointerup', endDrag, { capture: true });
        window.addEventListener('pointercancel', endDrag, { capture: true });

        this._boundEvents = { canvasWrap, onPointerDown, onPointerMove, endDrag };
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
      if (hitPoint) {
        prevVec = new THREE.Vector3().subVectors(hitPoint, planeOrigin);
      } else {
        const ndc = this._getNdc(canvasWrap, e.clientX, e.clientY);
        prevVec = this._projectOntoPlane(ndc, plane, planeOrigin, frame.worldRadial);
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
      if (!dom || !cam || !this._raycaster || !this.group?.visible || this.hitTargets.length === 0) {
        return false;
      }
      const ndc = this._getNdc(dom, clientX, clientY);
      this._raycaster.setFromCamera(ndc, cam);
      return this._raycaster.intersectObjects(this.hitTargets, false).length > 0;
    }

  destroy() {
      if (this._boundEvents) {
        const { canvasWrap, onPointerDown, onPointerMove, endDrag } = this._boundEvents;
        canvasWrap?.removeEventListener('pointerdown', onPointerDown, { capture: true });
        canvasWrap?.removeEventListener('pointermove', onPointerMove, { capture: true });
        window.removeEventListener('pointerup', endDrag, { capture: true });
        window.removeEventListener('pointercancel', endDrag, { capture: true });
        this._boundEvents = null;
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

        if (this.dragGuideLine && curVec) {
          const relOrigin = ds.planeOrigin.clone().sub(ds.worldPos);
          const relTip = relOrigin.clone().add(curVec);
          const posAttr = this.dragGuideLine.geometry.attributes.position;
          posAttr.setXYZ(0, relOrigin.x, relOrigin.y, relOrigin.z);
          posAttr.setXYZ(1, relTip.x, relTip.y, relTip.z);
          posAttr.needsUpdate = true;
          this.dragGuideLine.visible = true;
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
}

globalThis.RotationGizmo = RotationGizmo;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = RotationGizmo;
}