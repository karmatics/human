/**
 * GeometryInspector
 * Reusable 3D surface inspection, row/column control-grid labeling (A1, C5, ...),
 * wireframe/isolation shading, and single/multi-view clipboard screenshot utility.
 * Designed with zero app-specific dependencies so it can be promoted to Library/.
 */
class GeometryInspector {

  constructor(opts = {}) {
      this.loader = opts.loader || null;
      this.THREE = opts.THREE || this.loader?.THREE || globalThis.THREE || null;
      this.scene = opts.scene || this.loader?.scene || null;
      this.camera = opts.camera || this.loader?.camera || null;
      this.renderer = opts.renderer || this.loader?.renderer || null;
      this.controls = opts.controls || this.loader?.controls || null;
      this.domElement = opts.domElement || this.renderer?.domElement || null;

      this.targetRoot = opts.targetRoot || this.scene;
      this.meshFilter = typeof opts.meshFilter === 'function' ? opts.meshFilter : null;
      this.canPickAt = typeof opts.canPickAt === 'function' ? opts.canPickAt : null;
      this.onOpenChange = typeof opts.onOpenChange === 'function' ? opts.onOpenChange : null;

      this.isOpen = false;
      this.pickPointsEnabled = true;
      this.autoSwitchMesh = true;
      this.isolateTarget = false;
      this.shadingMode = 'solidWire'; // 'solid' | 'solidWire' | 'wireOnly' | 'xray' | 'flat'
      this.showGridPoints = true;
      this.showLabels = true;
      this.showBackLabels = false;
      this.rowOrder = 'top-to-bottom';
      this.rowCount = 10;
      this.colCount = 12;
      this.sheetNote = '';

      this.inspectedMesh = null;
      this.inspectedMeshName = opts.defaultMeshName || null;
      this.selectedPoint = null;
      this.pinnedPoints = new Map(); // id -> { id, note, rowIdx, colIdx, ringIdx, segIdx }

      this._savedVisibility = new Map();
      this._savedMaterials = new Map();
      this._wireOverlays = new Map();
      this._highlightGroup = null;
      this._rowLine = null;
      this._colLine = null;

      this._hudCanvas = null;
      this._hudCtx = null;
      this._resizeObserver = null;
      this._raycaster = null;
      this._pointerDown = null;
      this._hookedLoader = false;
      this._rafId = null;

      this.dialog = null;
      this.ui = {};
    }
  static rowLabel(idx) {
    let n = Math.max(0, Math.floor(idx));
    let s = '';
    do {
      s = String.fromCharCode(65 + (n % 26)) + s;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return s;
  }

  static _el(tag, attrsOrChild, ...children) {
      const el = tag.startsWith('svg:')
        ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4))
        : document.createElement(tag);
      let allChildren = children;
      if (
        attrsOrChild !== undefined &&
        attrsOrChild !== null &&
        typeof attrsOrChild === 'object' &&
        !(attrsOrChild instanceof Node) &&
        !Array.isArray(attrsOrChild)
      ) {
        for (const [k, v] of Object.entries(attrsOrChild)) {
          if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
          else if (k === 'className' || k === 'class') el.setAttribute('class', v);
          else if (k === 'textContent') el.textContent = v;
          else if (k === 'innerHTML') el.innerHTML = v;
          else if (k.startsWith('on') && typeof v === 'function') {
            el.addEventListener(k.slice(2).toLowerCase(), v);
          } else if (typeof v === 'boolean') {
            if (v) el.setAttribute(k, '');
            else el.removeAttribute(k);
          } else if (v !== undefined && v !== null) {
            el.setAttribute(k, String(v));
          }
        }
      } else if (attrsOrChild !== undefined && attrsOrChild !== null) {
        allChildren = [attrsOrChild, ...children];
      }
      allChildren.flat().forEach((c) => {
        if (typeof c === 'string' || typeof c === 'number') el.appendChild(document.createTextNode(String(c)));
        else if (c instanceof Node) el.appendChild(c);
      });
      return el;
    }
  _syncRefsFromLoader() {
    if (!this.loader) return;
    if (!this.THREE) this.THREE = this.loader.THREE;
    if (!this.scene) this.scene = this.loader.scene;
    if (!this.camera) this.camera = this.loader.camera;
    if (!this.renderer) this.renderer = this.loader.renderer;
    if (!this.controls) this.controls = this.loader.controls;
    if (!this.domElement) this.domElement = this.renderer?.domElement || null;
    if (!this.targetRoot) this.targetRoot = this.scene;
  }

  isPickingPoints() {
    return this.isOpen && this.pickPointsEnabled;
  }

  open(meshOrName = null) {
    this._syncRefsFromLoader();
    this._ensureInitialized();
    this.isOpen = true;

    if (meshOrName) {
      const meshes = this.getAvailableMeshes();
      const target = typeof meshOrName === 'string'
        ? meshes.find((m) => m.name === meshOrName)
        : meshOrName;
      if (target) this.setInspectedMesh(target);
    }
    if (!this.inspectedMesh) {
      const meshes = this.getAvailableMeshes();
      const preferred = this.inspectedMeshName
        ? meshes.find((m) => m.name === this.inspectedMeshName)
        : (meshes.find((m) => m.name === 'torso_unified') || meshes[0]);
      if (preferred) this.setInspectedMesh(preferred);
    }

    if (this._hudCanvas) this._hudCanvas.style.display = 'block';
    if (this._highlightGroup) this._highlightGroup.visible = true;
    this._applyVisualStates();

    if (!this.dialog) {
      this._buildDialog();
    } else if (this.dialog.element) {
      this.dialog.element.style.display = 'flex';
      this.dialog.bringToFront?.();
    }

    this._refreshUI();
    this.redrawOverlay();
    this.onOpenChange?.(true);
  }

  close() {
    this.isOpen = false;
    this._restoreAllVisualStates();
    if (this._hudCanvas) {
      this._hudCanvas.style.display = 'none';
      if (this._hudCtx) {
        this._hudCtx.clearRect(0, 0, this._hudCanvas.width, this._hudCanvas.height);
      }
    }
    if (this._highlightGroup) this._highlightGroup.visible = false;
    if (this.dialog?.element) {
      this.dialog.element.style.display = 'none';
    }
    this.onOpenChange?.(false);
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  _ensureInitialized() {
    const THREE = this.THREE;
    if (!THREE || !this.domElement) return;
    if (!this._raycaster) this._raycaster = new THREE.Raycaster();

    if (!this._hudCanvas) {
      const parent = this.domElement.parentElement || document.body;
      const c = document.createElement('canvas');
      c.className = 'gi-hud-canvas';
      Object.assign(c.style, {
        position: 'absolute',
        inset: '0',
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: '5',
        display: 'none',
      });
      parent.appendChild(c);
      this._hudCanvas = c;
      this._hudCtx = c.getContext('2d');
      this._syncHudSize();

      if (typeof ResizeObserver !== 'undefined') {
        this._resizeObserver = new ResizeObserver(() => this._syncHudSize());
        this._resizeObserver.observe(parent);
      }
      this._bindCanvasPicking(parent);
    }

    if (this.scene && !this._highlightGroup) {
      this._highlightGroup = new THREE.Group();
      this._highlightGroup.name = 'GeometryInspectorHighlights';
      this._highlightGroup.userData.isInspectorHelper = true;

      const rowGeo = new THREE.BufferGeometry();
      const rowMat = new THREE.LineBasicMaterial({ color: 0x00e5ff, depthTest: false, transparent: true, opacity: 0.95 });
      this._rowLine = new THREE.Line(rowGeo, rowMat);
      this._rowLine.renderOrder = 20;
      this._rowLine.visible = false;
      this._rowLine.userData.isInspectorHelper = true;

      const colGeo = new THREE.BufferGeometry();
      const colMat = new THREE.LineBasicMaterial({ color: 0xffab40, depthTest: false, transparent: true, opacity: 0.95 });
      this._colLine = new THREE.Line(colGeo, colMat);
      this._colLine.renderOrder = 20;
      this._colLine.visible = false;
      this._colLine.userData.isInspectorHelper = true;

      this._highlightGroup.add(this._rowLine, this._colLine);
      this.scene.add(this._highlightGroup);
    }

    if (this.loader && !this._hookedLoader) {
      this._hookedLoader = true;
      const prev = this.loader.onUpdateCallback;
      this.loader.onUpdateCallback = () => {
        if (prev) prev();
        if (this.isOpen) this.redrawOverlay();
      };
    } else if (!this.loader && !this._rafId) {
      const tick = () => {
        this._rafId = requestAnimationFrame(tick);
        if (this.isOpen) this.redrawOverlay();
      };
      this._rafId = requestAnimationFrame(tick);
    }
  }

  _syncHudSize() {
    if (!this._hudCanvas || !this.domElement) return;
    const rect = this.domElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this._hudCanvas.width !== w || this._hudCanvas.height !== h) {
      this._hudCanvas.width = w;
      this._hudCanvas.height = h;
    }
  }

  getAvailableMeshes() {
    const root = this.targetRoot || this.scene;
    if (!root) return [];
    const out = [];
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      if (obj.userData?.isWireCage || obj.userData?.isInspectorHelper || obj.userData?.isInspectorOverlay) return;
      if (this.meshFilter && !this.meshFilter(obj)) return;
      out.push(obj);
    });
    return out;
  }

  _resolveActiveMesh() {
    if (this.inspectedMesh && this.inspectedMesh.parent) {
      return this.inspectedMesh;
    }
    const meshes = this.getAvailableMeshes();
    if (this.inspectedMeshName) {
      const match = meshes.find((m) => m.name === this.inspectedMeshName);
      if (match) {
        this.inspectedMesh = match;
        this._applyVisualStates();
        return match;
      }
    }
    return null;
  }

  setInspectedMesh(mesh) {
    if (this.inspectedMesh === mesh) return;
    this._restoreAllVisualStates();
    this.inspectedMesh = mesh || null;
    this.inspectedMeshName = mesh?.name || null;
    this.selectedPoint = null;
    this.pinnedPoints.clear();
    if (this.isOpen) {
      this._applyVisualStates();
      this._refreshUI();
      this.redrawOverlay();
    }
  }

  _restoreAllVisualStates() {
    for (const [mesh, wasVis] of this._savedVisibility.entries()) {
      if (mesh) mesh.visible = wasVis;
    }
    this._savedVisibility.clear();

    for (const [mesh, origMat] of this._savedMaterials.entries()) {
      if (mesh) mesh.material = origMat;
    }
    this._savedMaterials.clear();

    for (const [mesh, overlay] of this._wireOverlays.entries()) {
      if (overlay.parent) overlay.parent.remove(overlay);
      overlay.material?.dispose();
    }
    this._wireOverlays.clear();

    if (this._rowLine) this._rowLine.visible = false;
    if (this._colLine) this._colLine.visible = false;
  }

  _applyVisualStates() {
    if (!this.isOpen) return;
    const THREE = this.THREE;
    const target = this._resolveActiveMesh();
    const all = this.getAvailableMeshes();

    // Restore old states first so switched targets/modes don't leak
    this._restoreAllVisualStates();
    if (!target || !THREE) return;

    // 1. Isolation
    if (this.isolateTarget) {
      for (const m of all) {
        this._savedVisibility.set(m, m.visible);
        m.visible = m === target;
      }
    }

    // 2. Shading mode on inspected mesh
    const origMat = target.material;
    if (origMat) {
      if (this.shadingMode === 'wireOnly') {
        this._savedMaterials.set(target, origMat);
        target.material = new THREE.MeshBasicMaterial({
          color: 0x58a6ff,
          wireframe: true,
          transparent: true,
          opacity: 0.85,
        });
      } else if (this.shadingMode === 'xray') {
        this._savedMaterials.set(target, origMat);
        const clone = origMat.clone();
        clone.transparent = true;
        clone.opacity = 0.32;
        clone.depthWrite = false;
        target.material = clone;
      } else if (this.shadingMode === 'flat') {
        this._savedMaterials.set(target, origMat);
        const clone = origMat.clone();
        clone.flatShading = true;
        clone.needsUpdate = true;
        target.material = clone;
      }
    }

    // 3. Wireframe overlay for solidWire / xray / flat
    if (this.shadingMode === 'solidWire' || this.shadingMode === 'xray' || this.shadingMode === 'flat') {
      const wireMat = new THREE.MeshBasicMaterial({
        color: 0x79c0ff,
        wireframe: true,
        transparent: true,
        opacity: this.shadingMode === 'xray' ? 0.55 : 0.34,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const overlay = new THREE.Mesh(target.geometry, wireMat);
      overlay.userData.isInspectorOverlay = true;
      overlay.renderOrder = 4;
      target.add(overlay);
      this._wireOverlays.set(target, overlay);
    }

    this._updateRowColLines();
  }

  getSurfaceInfo(mesh) {
    if (!mesh || !mesh.geometry) return null;
    const pos = mesh.geometry.attributes.position;
    const grid = mesh.geometry.userData?.inspectorGrid || mesh.userData?.inspectorGrid || null;
    if (grid && grid.numRings && grid.radialSegments) {
      return {
        structured: true,
        numRings: grid.numRings,
        radialSegments: grid.radialSegments,
        colOffset: grid.colOffset || 0,
        vertexCount: pos ? pos.count : 0,
      };
    }
    return {
      structured: false,
      vertexCount: pos ? pos.count : 0,
    };
  }

  getGridPoints(mesh) {
    const THREE = this.THREE;
    if (!mesh || !mesh.geometry || !THREE) return [];
    const geo = mesh.geometry;
    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    if (!posAttr) return [];

    mesh.updateMatrixWorld(true);
    const normalMat = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const info = this.getSurfaceInfo(mesh);
    const pts = [];

    if (info && info.structured) {
      const { numRings, radialSegments, colOffset } = info;
      const ringStride = radialSegments + 1;
      const rows = Math.max(2, Math.min(numRings - 2, this.rowCount));
      const cols = Math.max(3, Math.min(radialSegments, this.colCount));

      for (let r = 0; r < rows; r++) {
        const t = rows === 1 ? 0.5 : r / (rows - 1);
        const ringIdx = this.rowOrder === 'top-to-bottom'
          ? Math.round((numRings - 2) - t * (numRings - 3))
          : Math.round(1 + t * (numRings - 3));
        const rLabel = GeometryInspector.rowLabel(r);

        for (let c = 0; c < cols; c++) {
          const segIdx = (colOffset + Math.round((c / cols) * radialSegments)) % radialSegments;
          const vertIdx = ringIdx * ringStride + segIdx;
          if (vertIdx >= posAttr.count) continue;

          const localPos = new THREE.Vector3().fromBufferAttribute(posAttr, vertIdx);
          const worldPos = localPos.clone().applyMatrix4(mesh.matrixWorld);
          const worldNormal = normAttr
            ? new THREE.Vector3().fromBufferAttribute(normAttr, vertIdx).applyMatrix3(normalMat).normalize()
            : new THREE.Vector3(0, 0, 1);

          pts.push({
            id: `${rLabel}${c + 1}`,
            row: rLabel,
            rowIdx: r,
            col: c + 1,
            colIdx: c,
            ringIdx,
            segIdx,
            vertIdx,
            localPos,
            worldPos,
            worldNormal,
          });
        }
      }
      return pts;
    }

    // Fallback for unstructured meshes: evenly stride vertices
    const targetCount = Math.min(posAttr.count, this.rowCount * this.colCount);
    const step = Math.max(1, Math.floor(posAttr.count / targetCount));
    let k = 0;
    for (let i = 0; i < posAttr.count; i += step) {
      const rIdx = Math.floor(k / this.colCount);
      const cIdx = k % this.colCount;
      const rLabel = GeometryInspector.rowLabel(rIdx);
      const localPos = new THREE.Vector3().fromBufferAttribute(posAttr, i);
      const worldPos = localPos.clone().applyMatrix4(mesh.matrixWorld);
      const worldNormal = normAttr
        ? new THREE.Vector3().fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize()
        : new THREE.Vector3(0, 0, 1);
      pts.push({
        id: `${rLabel}${cIdx + 1}`,
        row: rLabel,
        rowIdx: rIdx,
        col: cIdx + 1,
        colIdx: cIdx,
        ringIdx: null,
        segIdx: null,
        vertIdx: i,
        localPos,
        worldPos,
        worldNormal,
      });
      k++;
    }
    return pts;
  }

  _updateRowColLines() {
    if (!this._rowLine || !this._colLine) return;
    const THREE = this.THREE;
    const mesh = this._resolveActiveMesh();
    const sel = this.selectedPoint;
    if (!this.isOpen || !mesh || !sel || sel.ringIdx === null || sel.segIdx === null) {
      this._rowLine.visible = false;
      this._colLine.visible = false;
      return;
    }

    const info = this.getSurfaceInfo(mesh);
    if (!info || !info.structured) {
      this._rowLine.visible = false;
      this._colLine.visible = false;
      return;
    }

    mesh.updateMatrixWorld(true);
    const posAttr = mesh.geometry.attributes.position;
    const { numRings, radialSegments } = info;
    const stride = radialSegments + 1;

    // Row ring loop
    const rowPts = [];
    for (let s = 0; s <= radialSegments; s++) {
      const idx = sel.ringIdx * stride + s;
      rowPts.push(new THREE.Vector3().fromBufferAttribute(posAttr, idx).applyMatrix4(mesh.matrixWorld));
    }
    this._rowLine.geometry.dispose();
    this._rowLine.geometry = new THREE.BufferGeometry().setFromPoints(rowPts);
    this._rowLine.visible = true;

    // Column meridian line
    const colPts = [];
    for (let r = 0; r < numRings; r++) {
      const idx = r * stride + sel.segIdx;
      colPts.push(new THREE.Vector3().fromBufferAttribute(posAttr, idx).applyMatrix4(mesh.matrixWorld));
    }
    this._colLine.geometry.dispose();
    this._colLine.geometry = new THREE.BufferGeometry().setFromPoints(colPts);
    this._colLine.visible = true;
  }

  _bindCanvasPicking(container) {
      container.addEventListener('pointerdown', (e) => {
        if (!this.isOpen || !this.pickPointsEnabled || e.button !== 0) return;
        if (this.canPickAt && !this.canPickAt(e.clientX, e.clientY)) return;
        this._pointerDown = { x: e.clientX, y: e.clientY };
      }, { capture: true });

      container.addEventListener('pointerup', (e) => {
        if (!this.isOpen || !this.pickPointsEnabled || !this._pointerDown) return;
        const dx = e.clientX - this._pointerDown.x;
        const dy = e.clientY - this._pointerDown.y;
        this._pointerDown = null;
        if (dx * dx + dy * dy > 25) return;
        if (this.canPickAt && !this.canPickAt(e.clientX, e.clientY)) return;
        if (!this.domElement || !this.camera || !this._raycaster) return;

        const rect = this.domElement.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;

        const ndc = {
          x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
          y: -((e.clientY - rect.top) / rect.height) * 2 + 1,
        };
        this._raycaster.setFromCamera(ndc, this.camera);

        const active = this._resolveActiveMesh();
        const targets = this.autoSwitchMesh ? this.getAvailableMeshes().filter((m) => m.visible) : (active ? [active] : []);
        if (targets.length === 0) return;

        const hits = this._raycaster.intersectObjects(targets, false);
        if (hits.length === 0) return;

        e.stopImmediatePropagation();
        const hit = hits[0];
        if (hit.object !== active) {
          this.setInspectedMesh(hit.object);
        }

        const pts = this.getGridPoints(hit.object);
        let best = null;
        let bestDist = Infinity;
        for (const pt of pts) {
          const d2 = pt.worldPos.distanceToSquared(hit.point);
          if (d2 < bestDist) {
            bestDist = d2;
            best = pt;
          }
        }

        if (best) {
          this.selectedPoint = best;
          if (e.shiftKey) {
            this.togglePin(best);
          }
          this._updateRowColLines();
          this._refreshUI();
          this.redrawOverlay();
        }
      }, { capture: true });
    }
  togglePin(pt = null) {
    const target = pt || this.selectedPoint;
    if (!target) return;
    if (this.pinnedPoints.has(target.id)) {
      this.pinnedPoints.delete(target.id);
    } else {
      this.pinnedPoints.set(target.id, {
        id: target.id,
        rowIdx: target.rowIdx,
        colIdx: target.colIdx,
        ringIdx: target.ringIdx,
        segIdx: target.segIdx,
        note: '',
      });
    }
    this._refreshUI();
    this.redrawOverlay();
  }

  _drawOverlayForCamera(ctx, width, height, cam, cropRect = null, opts = {}) {
    const THREE = this.THREE;
    const mesh = this._resolveActiveMesh();
    if (!mesh || !cam || !THREE || !this.showGridPoints) return;

    this._updateRowColLines();
    const pts = this.getGridPoints(mesh);
    const camPos = cam.position;
    const toCam = new THREE.Vector3();
    const ndc = new THREE.Vector3();

    const domW = this.domElement ? this.domElement.clientWidth || width : width;
    const domH = this.domElement ? this.domElement.clientHeight || height : height;

    const projectToTarget = (wp) => {
      ndc.copy(wp).project(cam);
      if (ndc.z < -1 || ndc.z > 1) return null;
      if (cropRect) {
        const px = (ndc.x * 0.5 + 0.5) * domW;
        const py = (-ndc.y * 0.5 + 0.5) * domH;
        const tx = cropRect.dx + ((px - cropRect.sx) / cropRect.sw) * cropRect.dw;
        const ty = cropRect.dy + ((py - cropRect.sy) / cropRect.sh) * cropRect.dh;
        if (tx < cropRect.dx + 4 || tx > cropRect.dx + cropRect.dw - 4 || ty < cropRect.dy + 4 || ty > cropRect.dy + cropRect.dh - 4) {
          return null;
        }
        return { x: tx, y: ty };
      }
      return {
        x: (ndc.x * 0.5 + 0.5) * width,
        y: (-ndc.y * 0.5 + 0.5) * height,
      };
    };

    const placedLabels = [];
    const minSep2 = (opts.minSepPx || 24) ** 2;
    const showAllFrontLabels = opts.showLabels !== undefined ? opts.showLabels : this.showLabels;
    const scale = opts.dpr || 1;

    ctx.save();
    ctx.font = `600 ${Math.round(10 * scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    // Draw regular grid dots first, then labels, then selected/pinned on top
    const projected = [];
    for (const pt of pts) {
      toCam.subVectors(camPos, pt.worldPos).normalize();
      const facing = pt.worldNormal.dot(toCam);
      const isSelected = this.selectedPoint && this.selectedPoint.id === pt.id;
      const isPinned = this.pinnedPoints.has(pt.id);

      if (!isSelected && !isPinned && !this.showBackLabels && facing < 0.08) {
        continue;
      }

      const sp = projectToTarget(pt.worldPos);
      if (!sp) continue;

      projected.push({ pt, sp, facing, isSelected, isPinned });
    }

    // Sort so pinned & selected draw last (on top) and frontmost labels win spacing
    projected.sort((a, b) => {
      const pa = (a.isSelected ? 2 : 0) + (a.isPinned ? 1 : 0);
      const pb = (b.isSelected ? 2 : 0) + (b.isPinned ? 1 : 0);
      if (pa !== pb) return pa - pb;
      return a.facing - b.facing;
    });

    const regularQueue = [];
    const priorityQueue = [];
    for (const item of projected) {
      if (item.isSelected || item.isPinned) priorityQueue.push(item);
      else regularQueue.push(item);
    }

    // Draw dots for regular points
    for (const { sp, facing } of regularQueue) {
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 2.6 * scale, 0, Math.PI * 2);
      ctx.fillStyle = facing >= 0.08 ? 'rgba(121, 192, 255, 0.88)' : 'rgba(121, 192, 255, 0.25)';
      ctx.fill();
    }

    const drawBadge = (sp, text, bg, fg, border) => {
      const w = Math.max(18 * scale, ctx.measureText(text).width + 8 * scale);
      const h = 14 * scale;
      const bx = sp.x - w * 0.5;
      const by = sp.y - h - 5 * scale;
      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.2 * scale;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, w, h, 3 * scale);
      else ctx.rect(bx, by, w, h);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.fillText(text, sp.x, by + h * 0.5 + 0.5 * scale);
    };

    if (showAllFrontLabels) {
      // Iterate frontmost first for non-overlapping label placement
      for (let i = regularQueue.length - 1; i >= 0; i--) {
        const { pt, sp, facing } = regularQueue[i];
        if (facing < 0.14 && !this.showBackLabels) continue;
        let collides = false;
        for (const p of placedLabels) {
          const dx = p.x - sp.x;
          const dy = p.y - sp.y;
          if (dx * dx + dy * dy < minSep2 * scale * scale) {
            collides = true;
            break;
          }
        }
        if (collides) continue;
        placedLabels.push(sp);
        const onRow = this.selectedPoint && pt.row === this.selectedPoint.row;
        const onCol = this.selectedPoint && pt.col === this.selectedPoint.col;
        const border = onRow ? '#00e5ff' : onCol ? '#ffab40' : 'rgba(88,166,255,0.55)';
        const fg = onRow ? '#80f3ff' : onCol ? '#ffd180' : '#dce8f7';
        drawBadge(sp, pt.id, 'rgba(13, 17, 23, 0.82)', fg, border);
      }
    }

    // Priority dots & badges (pinned + selected)
    for (const { pt, sp, isSelected, isPinned } of priorityQueue) {
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, (isSelected ? 5.2 : 4.2) * scale, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? '#ffd33d' : '#ff6b81';
      ctx.fill();
      ctx.lineWidth = 1.6 * scale;
      ctx.strokeStyle = '#0d1117';
      ctx.stroke();

      drawBadge(
        sp,
        pt.id,
        isSelected ? 'rgba(42, 34, 6, 0.94)' : 'rgba(46, 14, 22, 0.92)',
        isSelected ? '#ffe57f' : '#ff9eb0',
        isSelected ? '#ffd33d' : '#ff6b81'
      );
    }

    ctx.restore();
  }

  redrawOverlay() {
    if (!this._hudCanvas || !this._hudCtx) return;
    this._syncHudSize();
    const w = this._hudCanvas.width;
    const h = this._hudCanvas.height;
    this._hudCtx.clearRect(0, 0, w, h);
    if (!this.isOpen || !this.camera) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this._drawOverlayForCamera(this._hudCtx, w, h, this.camera, null, { dpr, minSepPx: 26 });
  }

  async _copyOrPreviewCanvas(canvas, label) {
    const dataUrl = canvas.toDataURL('image/png');
    if (this.ui.previewImg) {
      this.ui.previewImg.src = dataUrl;
      this.ui.previewImg.style.display = 'block';
    }
    this._lastCaptureCanvas = canvas;
    if (this.ui.downloadBtn) this.ui.downloadBtn.disabled = false;

    try {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob && navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        this._setStatus(`✓ Copied ${label} to clipboard! Paste directly into chat.`);
        return true;
      }
    } catch (err) {
      this._setStatus(`Captured ${label} (clipboard blocked: ${err.message}). Use Download PNG or right-click preview.`);
      return false;
    }
    this._setStatus(`Captured ${label}. Click Download PNG or right-click preview to copy.`);
    return false;
  }

  async captureCurrentView() {
    this._syncRefsFromLoader();
    if (!this.renderer || !this.scene || !this.camera) return;

    const dom = this.domElement;
    const w = dom.width || dom.clientWidth || 1024;
    const h = dom.height || dom.clientHeight || 768;
    const footerH = 72;

    const out = document.createElement('canvas');
    out.width = w;
    out.height = h + footerH;
    const ctx = out.getContext('2d');

    ctx.fillStyle = '#121720';
    ctx.fillRect(0, 0, out.width, out.height);

    this.renderer.render(this.scene, this.camera);
    ctx.drawImage(dom, 0, 0, w, h);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this._drawOverlayForCamera(ctx, w, h, this.camera, null, { dpr, minSepPx: 26 });
    this._drawFooterBanner(ctx, 0, h, out.width, footerH);

    await this._copyOrPreviewCanvas(out, 'Current View');
  }

  async captureMultiViewSheet() {
    this._syncRefsFromLoader();
    const THREE = this.THREE;
    if (!THREE || !this.renderer || !this.scene || !this.camera) return;

    const mesh = this._resolveActiveMesh();
    const frameTarget = mesh || this.targetRoot || this.scene;
    frameTarget.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(frameTarget);
    const center = box.isEmpty() ? new THREE.Vector3(0, 0.9, 0) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? new THREE.Vector3(0.5, 0.7, 0.4) : box.getSize(new THREE.Vector3());
    const maxSpan = Math.max(size.x, size.y, size.z, 0.14);

    const dom = this.domElement;
    const domW = dom.clientWidth || 1024;
    const domH = dom.clientHeight || 768;
    const aspect = domW / Math.max(1, domH);

    const fov = 34;
    const tanHalf = Math.tan((fov * Math.PI) / 360);
    // Fit comfortably inside the centered square crop regardless of window aspect
    const dist = (maxSpan * 0.5) / (tanHalf * 0.70);

    const tileSize = 620;
    const pad = 8;
    const footerH = 132;
    const out = document.createElement('canvas');
    out.width = tileSize * 2 + pad * 3;
    out.height = tileSize * 2 + pad * 3 + footerH;
    const ctx = out.getContext('2d');

    ctx.fillStyle = '#0c1017';
    ctx.fillRect(0, 0, out.width, out.height);

    const views = [
      { title: 'FRONT (+Z)', dir: new THREE.Vector3(0, 0.06, 1).normalize(), col: 0, row: 0 },
      { title: 'RIGHT SIDE (-X)', dir: new THREE.Vector3(-1, 0.06, 0).normalize(), col: 1, row: 0 },
      { title: 'BACK (-Z)', dir: new THREE.Vector3(0, 0.06, -1).normalize(), col: 0, row: 1 },
      { title: '3/4 PERSPECTIVE', dir: new THREE.Vector3(0.62, 0.24, 0.75).normalize(), col: 1, row: 1 },
    ];

    const cropS = Math.min(domW, domH);
    const sxCss = (domW - cropS) * 0.5;
    const syCss = (domH - cropS) * 0.5;
    const rawS = Math.min(dom.width, dom.height);
    const rawSx = (dom.width - rawS) * 0.5;
    const rawSy = (dom.height - rawS) * 0.5;

    const tempCam = new THREE.PerspectiveCamera(fov, aspect, 0.02, 100);

    try {
      for (const v of views) {
        tempCam.position.copy(center).addScaledVector(v.dir, dist);
        tempCam.lookAt(center);
        tempCam.updateMatrixWorld(true);

        const dx = pad + v.col * (tileSize + pad);
        const dy = pad + v.row * (tileSize + pad);

        ctx.fillStyle = '#151b26';
        ctx.fillRect(dx, dy, tileSize, tileSize);

        this.renderer.render(this.scene, tempCam);
        ctx.drawImage(dom, rawSx, rawSy, rawS, rawS, dx, dy, tileSize, tileSize);

        this._drawOverlayForCamera(
          ctx,
          out.width,
          out.height,
          tempCam,
          { sx: sxCss, sy: syCss, sw: cropS, sh: cropS, dx, dy, dw: tileSize, dh: tileSize },
          { dpr: 1.0, minSepPx: 26 }
        );

        // Tile border & view label
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        ctx.strokeRect(dx, dy, tileSize, tileSize);

        ctx.fillStyle = 'rgba(13, 17, 23, 0.84)';
        ctx.fillRect(dx + 8, dy + 8, 152, 24);
        ctx.strokeStyle = 'rgba(88, 166, 255, 0.45)';
        ctx.strokeRect(dx + 8, dy + 8, 152, 24);
        ctx.fillStyle = '#e6edf3';
        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(v.title, dx + 16, dy + 20);
      }
    } finally {
      this.renderer.render(this.scene, this.camera);
      this._updateRowColLines();
    }

    this._drawFooterBanner(ctx, pad, tileSize * 2 + pad * 2 + 4, out.width - pad * 2, footerH - 8);
    await this._copyOrPreviewCanvas(out, '4-View Diagnostic Sheet');
  }

  _drawFooterBanner(ctx, x, y, w, h) {
    const mesh = this._resolveActiveMesh();
    const info = this.getSurfaceInfo(mesh);
    const pts = mesh ? this.getGridPoints(mesh) : [];

    ctx.save();
    ctx.fillStyle = '#131923';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(88,166,255,0.28)';
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = '#79c0ff';
    ctx.font = 'bold 13px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const name = mesh?.name || '(no mesh)';
    const gridTxt = info?.structured
      ? `Raw: ${info.numRings} rings × ${info.radialSegments} cols | Sampled: ${this.rowCount} rows (A..${GeometryInspector.rowLabel(this.rowCount - 1)}, ${this.rowOrder}) × ${this.colCount} cols (1=Front CCW)`
      : `Vertices: ${info?.vertexCount || 0}`;
    ctx.fillText(`SURFACE: ${name}   |   ${gridTxt}`, x + 12, y + 10);

    ctx.fillStyle = '#d5dde7';
    ctx.font = '12px ui-monospace, monospace';
    let lineY = y + 32;

    if (this.selectedPoint) {
      const sp = this.selectedPoint;
      ctx.fillStyle = '#ffe57f';
      ctx.fillText(
        `ACTIVE: ${sp.id} (ring ${sp.ringIdx ?? '-'}, seg ${sp.segIdx ?? '-'})  Local=(${sp.localPos.x.toFixed(3)}, ${sp.localPos.y.toFixed(3)}, ${sp.localPos.z.toFixed(3)})`,
        x + 12,
        lineY
      );
      lineY += 20;
    }

    if (this.pinnedPoints.size > 0) {
      const pinStrs = [];
      for (const pin of this.pinnedPoints.values()) {
        const pt = pts.find((p) => p.id === pin.id);
        const xyz = pt ? `(${pt.localPos.x.toFixed(3)},${pt.localPos.y.toFixed(3)},${pt.localPos.z.toFixed(3)})` : '';
        pinStrs.push(`${pin.id}${xyz}${pin.note ? `[${pin.note}]` : ''}`);
      }
      ctx.fillStyle = '#ff9eb0';
      ctx.fillText(`PINNED: ${pinStrs.join('   ')}`.slice(0, 145), x + 12, lineY);
      lineY += 20;
    }

    if (this.sheetNote) {
      ctx.fillStyle = '#a5d6ff';
      ctx.fillText(`NOTE: ${this.sheetNote}`.slice(0, 145), x + 12, lineY);
    }
    ctx.restore();
  }

  buildReportObject() {
    const mesh = this._resolveActiveMesh();
    const info = this.getSurfaceInfo(mesh);
    const pts = mesh ? this.getGridPoints(mesh) : [];
    const pins = [];
    for (const pin of this.pinnedPoints.values()) {
      const pt = pts.find((p) => p.id === pin.id);
      pins.push({
        id: pin.id,
        rowIdx: pin.rowIdx,
        colIdx: pin.colIdx,
        ringIdx: pin.ringIdx,
        segIdx: pin.segIdx,
        note: pin.note || undefined,
        local: pt ? { x: +pt.localPos.x.toFixed(4), y: +pt.localPos.y.toFixed(4), z: +pt.localPos.z.toFixed(4) } : undefined,
      });
    }
    return {
      surface: mesh?.name || null,
      grid: info,
      sampledGrid: { rows: this.rowCount, cols: this.colCount, rowOrder: this.rowOrder },
      selectedPoint: this.selectedPoint ? {
        id: this.selectedPoint.id,
        ringIdx: this.selectedPoint.ringIdx,
        segIdx: this.selectedPoint.segIdx,
        local: {
          x: +this.selectedPoint.localPos.x.toFixed(4),
          y: +this.selectedPoint.localPos.y.toFixed(4),
          z: +this.selectedPoint.localPos.z.toFixed(4),
        },
      } : null,
      pinnedPoints: pins,
      note: this.sheetNote || undefined,
    };
  }

  async copyReportJSON() {
    const text = JSON.stringify(this.buildReportObject(), null, 2);
    try {
      await navigator.clipboard.writeText(text);
      this._setStatus('✓ Copied Geometry Report JSON to clipboard.');
    } catch (_) {
      this._setStatus('Report generated (see console).');
      console.log('[GeometryInspector Report]', text);
    }
  }

  downloadLastCapture() {
    if (!this._lastCaptureCanvas) return;
    const a = document.createElement('a');
    a.download = `${this.inspectedMeshName || 'surface'}_inspect.png`;
    a.href = this._lastCaptureCanvas.toDataURL('image/png');
    a.click();
  }

  _setStatus(msg) {
    if (this.ui.statusEl) this.ui.statusEl.textContent = msg;
  }

  _buildDialog() {
    const el = GeometryInspector._el;
    const root = el('div', {
      style: { display: 'flex', flexDirection: 'column', gap: '9px', fontSize: '12px', color: '#d5dde7' },
    });

    const meshSelect = el('select', {
      className: 'hu-select',
      onChange: (e) => {
        const m = this.getAvailableMeshes().find((x) => x.name === e.target.value);
        if (m) this.setInspectedMesh(m);
      },
    });
    this.ui.meshSelect = meshSelect;

    const btnRefreshMeshes = el('button', {
      className: 'hu-btn',
      title: 'Refresh surface list',
      onClick: () => this._refreshUI(),
    }, '↻');

    root.appendChild(el('div', { style: { display: 'flex', gap: '5px' } }, meshSelect, btnRefreshMeshes));

    // Shading & Isolation bar
    const shadeRow = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } });
    this.ui.shadeBtns = {};
    [
      ['solidWire', 'Solid+Wire'],
      ['wireOnly', 'Wireframe'],
      ['xray', 'X-Ray'],
      ['flat', 'Flat Facets'],
      ['solid', 'Solid'],
    ].forEach(([mode, label]) => {
      const b = el('button', {
        className: `hu-btn${this.shadingMode === mode ? ' active' : ''}`,
        onClick: () => {
          this.shadingMode = mode;
          this._applyVisualStates();
          this._refreshUI();
        },
      }, label);
      this.ui.shadeBtns[mode] = b;
      shadeRow.appendChild(b);
    });
    root.appendChild(shadeRow);

    const makeCheck = (label, checked, onChange) => {
      const cb = el('input', { type: 'checkbox', checked, onChange: (e) => onChange(e.target.checked) });
      return { cb, row: el('label', { className: 'hu-check-row' }, cb, el('span', label)) };
    };

    const chkIsolate = makeCheck('Isolate Selected Surface', this.isolateTarget, (v) => {
      this.isolateTarget = v;
      this._applyVisualStates();
    });
    const chkPick = makeCheck('Click Surface to Pick Control Point', this.pickPointsEnabled, (v) => {
      this.pickPointsEnabled = v;
    });
    const chkLabels = makeCheck('Show Grid Labels (A1, C5...)', this.showLabels, (v) => {
      this.showLabels = v;
      this.redrawOverlay();
    });
    const chkBack = makeCheck('Show Back-Facing Labels', this.showBackLabels, (v) => {
      this.showBackLabels = v;
      this.redrawOverlay();
    });

    root.appendChild(el('div', { className: 'hu-card' },
      chkIsolate.row, chkPick.row, chkLabels.row, chkBack.row
    ));

    // Grid Density controls
    const rowVal = el('span', { className: 'hu-val' }, String(this.rowCount));
    const colVal = el('span', { className: 'hu-val' }, String(this.colCount));
    const rowSlider = el('input', {
      type: 'range', className: 'hu-slider', min: '4', max: '20', step: '1', value: String(this.rowCount),
      onInput: (e) => {
        this.rowCount = parseInt(e.target.value, 10);
        rowVal.textContent = String(this.rowCount);
        this.redrawOverlay();
      },
    });
    const colSlider = el('input', {
      type: 'range', className: 'hu-slider', min: '4', max: '24', step: '1', value: String(this.colCount),
      onInput: (e) => {
        this.colCount = parseInt(e.target.value, 10);
        colVal.textContent = String(this.colCount);
        this.redrawOverlay();
      },
    });
    const rowOrderSel = el('select', {
      className: 'hu-select',
      onChange: (e) => {
        this.rowOrder = e.target.value;
        this.selectedPoint = null;
        this._updateRowColLines();
        this._refreshUI();
        this.redrawOverlay();
      },
    },
      el('option', { value: 'top-to-bottom', selected: this.rowOrder === 'top-to-bottom' }, 'Rows A..Z: Top → Bottom'),
      el('option', { value: 'bottom-to-top', selected: this.rowOrder === 'bottom-to-top' }, 'Rows A..Z: Bottom → Top')
    );

    const surfaceMetaEl = el('div', { className: 'hu-hint' }, 'No surface selected');
    this.ui.surfaceMetaEl = surfaceMetaEl;

    root.appendChild(el('div', { className: 'hu-card' },
      surfaceMetaEl,
      el('div', { className: 'hu-row' }, el('div', { className: 'hu-row-head' }, el('span', 'Sampled Rows (A, B, C...)'), rowVal), rowSlider),
      el('div', { className: 'hu-row' }, el('div', { className: 'hu-row-head' }, el('span', 'Sampled Cols (1, 2, 3...)'), colVal), colSlider),
      rowOrderSel
    ));

    // Active Point & Pinned Points
    const pointReadout = el('div', {
      style: { fontFamily: 'monospace', fontSize: '11px', color: '#ffe57f', lineHeight: '1.45' },
    }, 'Click any point on the mesh (Shift+Click to pin).');
    this.ui.pointReadout = pointReadout;

    const btnPin = el('button', { className: 'hu-btn', onClick: () => this.togglePin() }, 'Pin / Unpin Point');
    const btnClearPins = el('button', {
      className: 'hu-btn',
      onClick: () => {
        this.pinnedPoints.clear();
        this._refreshUI();
        this.redrawOverlay();
      },
    }, 'Clear Pins');

    const pinsBox = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } });
    this.ui.pinsBox = pinsBox;

    const noteInput = el('input', {
      type: 'text',
      placeholder: 'Sheet note (e.g. "butt crease near G7")',
      style: {
        width: '100%', padding: '5px 7px', borderRadius: '6px', background: '#0d1117',
        color: '#e6edf3', border: '1px solid rgba(255,255,255,0.14)', fontSize: '11px',
      },
      onInput: (e) => { this.sheetNote = e.target.value; },
    });

    root.appendChild(el('div', { className: 'hu-card' },
      pointReadout,
      el('div', { style: { display: 'flex', gap: '5px' } }, btnPin, btnClearPins),
      pinsBox,
      noteInput
    ));

    // Capture & Export actions
    const downloadBtn = el('button', {
      className: 'hu-btn',
      disabled: true,
      onClick: () => this.downloadLastCapture(),
    }, '⬇ PNG');
    this.ui.downloadBtn = downloadBtn;

    const statusEl = el('div', { className: 'hu-hint', style: { color: '#79c0ff' } }, '');
    this.ui.statusEl = statusEl;

    const previewImg = el('img', {
      style: {
        display: 'none', width: '100%', maxHeight: '170px', objectFit: 'contain',
        borderRadius: '6px', border: '1px solid rgba(255,255,255,0.12)', background: '#0c1017',
      },
    });
    this.ui.previewImg = previewImg;

    root.appendChild(el('div', { className: 'hu-card' },
      el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '5px' } },
        el('button', {
          className: 'hu-btn active',
          onClick: () => this.captureMultiViewSheet(),
        }, '📋 Copy 4-View Sheet'),
        el('button', {
          className: 'hu-btn',
          onClick: () => this.captureCurrentView(),
        }, '📋 Copy View'),
        el('button', {
          className: 'hu-btn',
          onClick: () => this.copyReportJSON(),
        }, '📄 Copy JSON'),
        downloadBtn
      ),
      statusEl,
      previewImg
    ));

    if (typeof UITools !== 'undefined') {
      this.dialog = UITools.makeDialog({
        title: 'Geometry Inspector',
        content: root,
        width: '340px',
        height: '640px',
        position: [Math.max(390, window.innerWidth - 365), 18],
        allowMaximize: false,
        allowTransparency: true,
        stateId: 'luno_geometry_inspector',
        onClose: () => {
          this.dialog = null;
          this.close();
        },
      });
    }
  }

  _refreshUI() {
    if (!this.dialog) return;
    if (this.ui.meshSelect) {
      const meshes = this.getAvailableMeshes();
      const active = this._resolveActiveMesh();
      this.ui.meshSelect.innerHTML = '';
      for (const m of meshes) {
        const opt = document.createElement('option');
        opt.value = m.name || '(unnamed)';
        opt.textContent = m.name || '(unnamed mesh)';
        if (m === active) opt.selected = true;
        this.ui.meshSelect.appendChild(opt);
      }
    }

    if (this.ui.shadeBtns) {
      for (const [mode, b] of Object.entries(this.ui.shadeBtns)) {
        b.classList.toggle('active', this.shadingMode === mode);
      }
    }

    const active = this._resolveActiveMesh();
    const info = this.getSurfaceInfo(active);
    if (this.ui.surfaceMetaEl) {
      if (!active || !info) {
        this.ui.surfaceMetaEl.textContent = 'No surface selected.';
      } else if (info.structured) {
        this.ui.surfaceMetaEl.textContent = `${active.name}: ${info.numRings} rows (rings) × ${info.radialSegments} cols (${info.vertexCount} verts)`;
      } else {
        this.ui.surfaceMetaEl.textContent = `${active.name}: ${info.vertexCount} vertices (unstructured)`;
      }
    }

    if (this.ui.pointReadout) {
      const sp = this.selectedPoint;
      if (!sp) {
        this.ui.pointReadout.textContent = 'Click any point on the mesh (Shift+Click to pin).';
      } else {
        this.ui.pointReadout.textContent =
          `Selected ${sp.id} (Row ${sp.row}, Col ${sp.col} | ring ${sp.ringIdx ?? '-'}, seg ${sp.segIdx ?? '-'})\n` +
          `Local: (${sp.localPos.x.toFixed(3)}, ${sp.localPos.y.toFixed(3)}, ${sp.localPos.z.toFixed(3)}) m`;
      }
    }

    if (this.ui.pinsBox) {
      this.ui.pinsBox.innerHTML = '';
      for (const pin of this.pinnedPoints.values()) {
        const row = GeometryInspector._el('div', {
          style: { display: 'flex', alignItems: 'center', gap: '4px' },
        },
          GeometryInspector._el('span', {
            style: { fontFamily: 'monospace', color: '#ff9eb0', minWidth: '30px', fontWeight: '700' },
          }, pin.id),
          GeometryInspector._el('input', {
            type: 'text',
            value: pin.note || '',
            placeholder: 'note...',
            style: {
              flex: '1', padding: '3px 5px', borderRadius: '4px', background: '#0d1117',
              color: '#dce4ee', border: '1px solid rgba(255,255,255,0.12)', fontSize: '10.5px',
            },
            onInput: (e) => { pin.note = e.target.value; },
          }),
          GeometryInspector._el('button', {
            className: 'hu-btn',
            style: { padding: '2px 6px' },
            onClick: () => {
              this.pinnedPoints.delete(pin.id);
              this._refreshUI();
              this.redrawOverlay();
            },
          }, '✕')
        );
        this.ui.pinsBox.appendChild(row);
      }
    }
  }

  destroy() {
    this.close();
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._hudCanvas?.parentElement) {
      this._hudCanvas.parentElement.removeChild(this._hudCanvas);
    }
    if (this._highlightGroup?.parent) {
      this._highlightGroup.parent.remove(this._highlightGroup);
    }
    this.dialog?.close?.();
    this.dialog = null;
  }
}

globalThis.GeometryInspector = GeometryInspector;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = GeometryInspector;
}