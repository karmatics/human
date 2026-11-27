/**
 * FBXExplorer
 * Loads an FBX file (via HTTP or drag-and-drop), animates it alongside Human,
 * and exposes live bone hierarchy, mesh breakdown, animation track ranges,
 * skeleton overlay, and JSON analysis export.
 */
class FBXExplorer {

  constructor(human) {
      this.human = human;
      this.isOpen = false;
      this.dialog = null;
      this.ui = {};

      this.containerGroup = null;
      this._cachedModels = new Map();
      this.activeModelKey = null;
      this._animDriverKey = null;
      this.fbxRoot = null;
      this.skeletonHelper = null;
      this.boneMarker = null;

      this.mixer = null;
      this.clips = [];
      this.activeClipIdx = 0;
      this.activeAction = null;
      this.isPlaying = true;
      this.speed = 1.0;

      this.fileName = null;
      this.rawBounds = null;
      this.autoScale = 1.0;
      this.userScale = 1.0;
      this.offsetX = 0.0;
      this.offsetZ = 0.0;
      this.baseFloorOffsetY = 0.0;

      this.showSkeleton = false;
      this.wireframe = false;
      this.xray = false;
      this.hideHuman = false;
      this.hideFBX = false;
      this.isolatedMeshName = null;
      this.isolatedPartBone = null;
      this.explodeAmount = 0.0;
      this.selectedBoneName = null;

      this.controlMode = 'poseRobot';
      this.displayBody = 'robot';
      this.driveHuman = false;
      this.followRootMotion = true;
      this.retargetFingers = true;
      this._savedHumanState = null;
      this._mixamoBindWorldQuats = new Map();
      this._mixamoBindLocalPos = new Map();
      this._mixamoBindLocalQuats = new Map();
      this._mixamoBindHipWorldPos = null;
      this._humanTposeWorldQuats = null;
      this._fingerBoneCache = {};
      this._pickProxies = [];

      this.meshes = [];
      this.bones = [];
      this.trackSummaries = [];
      this.partStats = [];
      this._partMeshes = [];
      this.boneFilter = '';
      this.activeTab = 'anim';

      this._savedMaterials = new Map();
      this._wireOverlays = new Map();
      this._hookedLoop = false;
      this._clock = null;
      this._lastLiveUpdate = 0;
    }
  static _el(tag, attrsOrChild, ...children) {
      const el = document.createElement(tag);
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
  _ensureUpdateHook() {
    const loader = this.human?.loader;
    const THREE = this.human?.THREE || loader?.THREE;
    if (!loader || !THREE) return;
    if (!this._clock) this._clock = new THREE.Clock();
    if (this._hookedLoop) return;
    this._hookedLoop = true;

    const prev = loader.onUpdateCallback;
    loader.onUpdateCallback = () => {
      if (prev) prev();
      this._onFrame();
    };
  }

  _onFrame() {
      if (!this._clock) return;
      const dt = Math.min(0.05, this._clock.getDelta());

      const driverRec = (this._animDriverKey && this._cachedModels.get(this._animDriverKey)) || null;
      const activeMixer = (this.controlMode === 'dance' && driverRec?.mixer) ? driverRec.mixer : this.mixer;

      if (this.controlMode !== 'poseRobot' && activeMixer && this.isPlaying) {
        activeMixer.update(dt * this.speed);
      }

      if (this.controlMode === 'dance') {
        const srcRec = driverRec || this._cachedModels.get(this.activeModelKey);
        if (srcRec?.fbxRoot) {
          this.retargetToHuman(srcRec);
          if (srcRec.key !== this.activeModelKey && this.displayBody === 'robot' && this.fbxRoot) {
            // Keep containerGroup X/Z synced with root sway while cross-driving another robot
            if (this.containerGroup && this.human?.transformOptions?.position) {
              this.containerGroup.position.x = this.human.transformOptions.position.x || 0;
              this.containerGroup.position.z = this.human.transformOptions.position.z || 0;
            }
            this.syncFBXFromHuman();
          }
        }
      }

      if (this._partMeshes.length > 0 && (this.explodeAmount > 0.001 || this.isolatedPartBone)) {
        this._updateExplodedParts();
      }

      if (this.fbxRoot && this.boneMarker && this.selectedBoneName) {
        const bone = this.bones.find((b) => b.name === this.selectedBoneName)?.obj;
        if (bone) {
          const THREE = this.human.THREE;
          const wp = new THREE.Vector3();
          const wq = new THREE.Quaternion();
          bone.updateMatrixWorld(true);
          bone.getWorldPosition(wp);
          bone.getWorldQuaternion(wq);
          this.boneMarker.position.copy(wp);
          this.boneMarker.quaternion.copy(wq);
          this.boneMarker.visible = true;
        } else {
          this.boneMarker.visible = false;
        }
      } else if (this.boneMarker) {
        this.boneMarker.visible = false;
      }

      if (this.isOpen) {
        const now = performance.now();
        if (now - this._lastLiveUpdate > 80) {
          this._lastLiveUpdate = now;
          this._syncTimeReadout();
          if (this.activeTab === 'live') {
            this._renderLiveBones();
          }
        }
      }
    }
  open(autoLoadDefault = true) {
      this.isOpen = true;
      this._ensureUpdateHook();

      if (!this.dialog) {
        this._buildDialog();
      } else if (this.dialog.element) {
        this.dialog.element.style.display = 'flex';
        this.dialog.bringToFront?.();
      }

      if (this.containerGroup) this.containerGroup.visible = !this.hideFBX;
      this.human._hideParametricBody = this.hideHuman;
      this.human._refreshSelectedVisuals?.();
      this.human.ui?.syncFBXButton?.(true);

      if (autoLoadDefault && !this.fbxRoot) {
        this.loadDefaultSamba();
      }
    }

  close() {
      this.isOpen = false;
      if (this.dialog?.element) {
        this.dialog.element.style.display = 'none';
      }
      this.human.ui?.syncFBXButton?.(false);
    }
  toggle(autoLoadDefault = true) {
    if (this.isOpen) this.close();
    else this.open(autoLoadDefault);
  }

  async loadDefaultSamba() {
      return this.loadModelFromUrls(
        ['./SambaDancing.fbx', '/human/SambaDancing.fbx', 'SambaDancing.fbx'],
        'SambaDancing.fbx',
        'maleBot'
      );
    }
  async loadFromFile(file) {
    if (!file) return false;
    this._setStatus(`Reading ${file.name}...`);
    const buf = await file.arrayBuffer();
    return this.loadFromArrayBuffer(buf, file.name, '');
  }

  async loadFromArrayBuffer(arrayBuffer, fileName = 'model.fbx', basePath = '', cacheKey = null) {
      const loader = this.human?.loader;
      const THREE = this.human?.THREE || loader?.THREE;
      if (!loader || !THREE) {
        this._setStatus('ThreeJSLoader not initialized.');
        return false;
      }

      try {
        this._ensureUpdateHook();
        const lower = fileName.toLowerCase();
        const hdr = new Uint8Array(arrayBuffer.slice(0, 4));
        const isGlbMagic = hdr[0] === 0x67 && hdr[1] === 0x6c && hdr[2] === 0x54 && hdr[3] === 0x46;
        const isGltf = isGlbMagic || lower.endsWith('.glb') || lower.endsWith('.gltf');

        let parsed;
        if (isGltf) {
          this._setStatus(`Parsing ${fileName} with GLTFLoader...`);
          const gltfLoader = loader.loaders?.gltf || new (loader.modules.GLTFLoader || globalThis.GLTFLoader)();
          const gltf = await new Promise((resolve, reject) => {
            gltfLoader.parse(arrayBuffer, basePath, resolve, reject);
          });
          parsed = gltf.scene;
          parsed.animations = gltf.animations || [];
          if (parsed.getObjectByName('Humanbot_Highpoly')) {
            this._setStatus('Assembling symmetrical 17-joint Highpoly Robot rig...');
            parsed = this._assembleHighpolyRobot(parsed);
          }
        } else {
          this._setStatus(`Loading FBXLoader & parsing ${fileName}...`);
          const FBXLoader = await loader.loadFBXLoader();
          const fbxLoader = new FBXLoader();
          parsed = fbxLoader.parse(arrayBuffer, basePath);
        }

        const key = cacheKey || fileName;
        this._setupLoadedModel(parsed, fileName, key);
        this._setStatus(`✓ Loaded ${fileName}: ${this.meshes.length} meshes, ${this.partStats.length} parts, ${this.clips.length} clips.`);
        return true;
      } catch (err) {
        console.error('[FBXExplorer] Failed to load model:', err);
        this._setStatus(`Error loading ${fileName}: ${err.message}`);
        return false;
      }
    }
  _clearLoadedModel(clearCache = true) {
      this._restoreShadingStates();
      if (clearCache) {
        for (const rec of this._cachedModels.values()) {
          if (rec.mixer) {
            rec.mixer.stopAllAction();
            if (rec.fbxRoot) rec.mixer.uncacheRoot(rec.fbxRoot);
          }
          for (const pm of (rec.partMeshes || [])) {
            if (pm.mesh.parent) pm.mesh.parent.remove(pm.mesh);
            pm.mesh.geometry?.dispose?.();
          }
          if (rec.skeletonHelper) {
            if (rec.skeletonHelper.parent) rec.skeletonHelper.parent.remove(rec.skeletonHelper);
            rec.skeletonHelper.dispose?.();
          }
          if (rec.modelGroup) {
            rec.modelGroup.traverse((o) => {
              if (o.geometry) o.geometry.dispose?.();
              if (o.material) {
                if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose?.());
                else o.material.dispose?.();
              }
            });
            if (rec.modelGroup.parent) rec.modelGroup.parent.remove(rec.modelGroup);
          }
        }
        this._cachedModels.clear();
        this.activeModelKey = null;
      }

      this.mixer = null;
      this.activeAction = null;
      this.clips = [];
      this.meshes = [];
      this.bones = [];
      this.trackSummaries = [];
      this.partStats = [];
      this._partMeshes = [];
      this._fingerBoneCache = {};
      this._mixamoBindWorldQuats.clear();
      this._mixamoBindLocalPos.clear();
      this._mixamoBindLocalQuats.clear();
      this._mixamoBindHipWorldPos = null;
      this.selectedBoneName = null;
      this.isolatedMeshName = null;
      this.isolatedPartBone = null;

      if (clearCache && this.boneMarker) {
        if (this.boneMarker.parent) this.boneMarker.parent.remove(this.boneMarker);
        this.boneMarker = null;
      }
      this.skeletonHelper = null;
      this.fbxRoot = null;
    }

  _setupLoadedModel(parsed, fileName, cacheKey = null) {
      const THREE = this.human.THREE;
      const scene = this.human.loader.scene;
      const key = cacheKey || fileName;

      if (!this.containerGroup) {
        this.containerGroup = new THREE.Group();
        this.containerGroup.name = 'FBXExplorerContainer';
        scene.add(this.containerGroup);
      }
      this.containerGroup.visible = true;

      const oldRec = this._cachedModels.get(key);
      if (oldRec) {
        if (oldRec.mixer) {
          oldRec.mixer.stopAllAction();
          if (oldRec.fbxRoot) oldRec.mixer.uncacheRoot(oldRec.fbxRoot);
        }
        if (oldRec.skeletonHelper?.parent) oldRec.skeletonHelper.parent.remove(oldRec.skeletonHelper);
        if (oldRec.modelGroup?.parent) oldRec.modelGroup.parent.remove(oldRec.modelGroup);
        this._cachedModels.delete(key);
      }

      const modelGroup = new THREE.Group();
      modelGroup.name = `FBXModel_${key}`;
      modelGroup.add(parsed);
      this.containerGroup.add(modelGroup);

      this.fileName = fileName;
      this.fbxRoot = parsed;

      this.fbxRoot.updateMatrixWorld(true);
      const rawBox = new THREE.Box3();
      let hasBones = false;
      this.fbxRoot.traverse((obj) => {
        if (obj.isBone) hasBones = true;
        if (obj.isMesh && !obj.userData?.isPickProxy) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.frustumCulled = false;
          obj.userData.pickJointFn = (hit) => this._resolveJointFromSkinnedHit(hit);
          if (obj.isSkinnedMesh && typeof obj.computeBoundingBox === 'function') {
            obj.computeBoundingBox();
          }
          rawBox.expandByObject(obj);
        }
      });
      if (rawBox.isEmpty()) rawBox.setFromObject(this.fbxRoot);

      const rawSize = rawBox.getSize(new THREE.Vector3());
      const rawCenter = rawBox.getCenter(new THREE.Vector3());
      this.rawBounds = {
        min: [+rawBox.min.x.toFixed(4), +rawBox.min.y.toFixed(4), +rawBox.min.z.toFixed(4)],
        max: [+rawBox.max.x.toFixed(4), +rawBox.max.y.toFixed(4), +rawBox.max.z.toFixed(4)],
        size: [+rawSize.x.toFixed(4), +rawSize.y.toFixed(4), +rawSize.z.toFixed(4)],
      };

      const h = Math.max(1e-4, rawSize.y);
      this.autoScale = 1.72 / h;

      this.fbxRoot.position.x -= rawCenter.x;
      this.fbxRoot.position.z -= rawCenter.z;
      this.fbxRoot.position.y -= rawBox.min.y;
      this.baseFloorOffsetY = 0;

      let skelHelper = null;
      if (hasBones) {
        skelHelper = new THREE.SkeletonHelper(this.fbxRoot);
        skelHelper.material.linewidth = 2;
        skelHelper.visible = this.showSkeleton;
        skelHelper.userData.isPickable = false;
        scene.add(skelHelper);
      }

      if (!this.boneMarker) {
        const markerGrp = new THREE.Group();
        markerGrp.userData.isPickable = false;
        const mSphere = new THREE.Mesh(
          new THREE.SphereGeometry(0.025, 14, 12),
          new THREE.MeshBasicMaterial({ color: 0xffd33d, depthTest: false, transparent: true, opacity: 0.9 })
        );
        mSphere.renderOrder = 30;
        const mAxes = new THREE.AxesHelper(0.14);
        mAxes.material.depthTest = false;
        mAxes.renderOrder = 30;
        markerGrp.add(mSphere, mAxes);
        markerGrp.visible = false;
        scene.add(markerGrp);
        this.boneMarker = markerGrp;
      }

      this._extractStructure();
      this._captureMixamoBindPose();
      this._analyzePartsByBone();
      this._setupAnimation(parsed.animations || []);

      const record = {
        key,
        fileName,
        modelGroup,
        fbxRoot: parsed,
        skeletonHelper: skelHelper,
        rawBounds: this.rawBounds,
        autoScale: this.autoScale,
        meshes: this.meshes,
        bones: this.bones,
        boneMap: this.boneMap,
        reverseBoneMap: this._reverseBoneMap,
        fingerBoneCache: this._fingerBoneCache,
        pickProxies: parsed.userData?.pickProxies || [],
        mixamoBindWorldQuats: new Map(this._mixamoBindWorldQuats),
        mixamoBindLocalPos: new Map(this._mixamoBindLocalPos),
        mixamoBindLocalQuats: new Map(this._mixamoBindLocalQuats),
        mixamoBindHipWorldPos: this._mixamoBindHipWorldPos ? this._mixamoBindHipWorldPos.clone() : null,
        refAbductDeg: { ...this._refAbductDeg },
        partStats: this.partStats,
        partMeshes: [],
        clips: this.clips,
        mixer: this.mixer,
        activeClipIdx: this.activeClipIdx,
        activeAction: this.activeAction,
        trackSummaries: this.trackSummaries,
      };

      this._cachedModels.set(key, record);
      this._activateRecord(record);
    }
  _applyPlacement() {
      if (!this.containerGroup) return;
      const h = this.human;
      const hScale = h?.transformOptions?.scale || 1;
      const s = this.autoScale * this.userScale * hScale;
      this.containerGroup.scale.setScalar(s);

      const hp = h?.transformOptions?.position || { x: 0, y: 0, z: 0 };
      if (this.displayBody === 'robot') {
        this.containerGroup.position.set(hp.x || 0, (hp.y || 0) + this.baseFloorOffsetY, hp.z || 0);
        if (h?.rootGroup) {
          this.containerGroup.quaternion.copy(h.rootGroup.quaternion);
        }
      } else {
        this.containerGroup.position.set((hp.x || 0) + this.offsetX, (hp.y || 0) + this.baseFloorOffsetY, (hp.z || 0) + this.offsetZ);
        this.containerGroup.quaternion.identity();
      }
      this.containerGroup.updateMatrixWorld(true);
    }

  _extractStructure() {
      const THREE = this.human.THREE;
      const R2D = 180 / Math.PI;
      this.meshes = [];
      this.bones = [];

      if (!this.fbxRoot) return;
      this.fbxRoot.updateMatrixWorld(true);

      const traverseDepth = (obj, depth) => {
        if (obj.isBone || obj.type === 'Bone' || (this.fbxRoot.userData?.isAssembledHighpoly && obj.name.startsWith('mixamorig'))) {
          const eul = new THREE.Euler().setFromQuaternion(obj.quaternion, 'XYZ');
          const wp = new THREE.Vector3();
          obj.getWorldPosition(wp);
          let childDist = 0;
          const firstBoneChild = obj.children.find((c) => c.isBone || c.name.startsWith('mixamorig'));
          if (firstBoneChild) {
            childDist = firstBoneChild.position.length();
          }
          this.bones.push({
            obj,
            name: obj.name || '(unnamed_bone)',
            parentName: obj.parent ? (obj.parent.name || obj.parent.type) : null,
            depth,
            restLocalPos: [+obj.position.x.toFixed(4), +obj.position.y.toFixed(4), +obj.position.z.toFixed(4)],
            restLocalEulerDeg: [+(eul.x * R2D).toFixed(2), +(eul.y * R2D).toFixed(2), +(eul.z * R2D).toFixed(2)],
            restWorldPos: [+wp.x.toFixed(4), +wp.y.toFixed(4), +wp.z.toFixed(4)],
            childDist: +childDist.toFixed(4),
          });
        }

        if (obj.isMesh && !obj.userData?.isPickProxy && obj.geometry) {
          const pos = obj.geometry.attributes.position;
          const idx = obj.geometry.index;
          const vCount = pos ? pos.count : 0;
          const tCount = idx ? Math.floor(idx.count / 3) : Math.floor(vCount / 3);
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const matSummary = mats.filter(Boolean).map((m) => ({
            name: m.name || '(mat)',
            type: m.type,
            color: m.color ? `#${m.color.getHexString()}` : null,
            hasMap: Boolean(m.map),
          }));
          const b = obj.geometry.boundingBox;
          this.meshes.push({
            obj,
            name: obj.name || '(unnamed_mesh)',
            type: obj.type,
            isSkinned: Boolean(obj.isSkinnedMesh),
            boneCount: obj.skeleton?.bones?.length || 0,
            vertices: vCount,
            triangles: tCount,
            materials: matSummary,
            localBounds: b ? {
              min: [+b.min.x.toFixed(3), +b.min.y.toFixed(3), +b.min.z.toFixed(3)],
              max: [+b.max.x.toFixed(3), +b.max.y.toFixed(3), +b.max.z.toFixed(3)],
            } : null,
          });
        }

        for (const ch of obj.children) {
          traverseDepth(ch, depth + 1);
        }
      };

      traverseDepth(this.fbxRoot, 0);
    }
  _setupAnimation(clips) {
    const THREE = this.human.THREE;
    this.clips = clips || [];
    this.activeClipIdx = 0;

    if (this.clips.length === 0 || !this.fbxRoot) {
      this.trackSummaries = [];
      return;
    }

    this.mixer = new THREE.AnimationMixer(this.fbxRoot);
    this._selectClip(0);
  }

  _selectClip(idx) {
      const THREE = this.human.THREE;
      if (!this.mixer || !this.clips[idx]) return;
      this.activeClipIdx = idx;
      if (this.activeAction) this.activeAction.stop();

      const clip = this.clips[idx];
      this.activeAction = this.mixer.clipAction(clip);
      this.activeAction.reset();
      this.activeAction.setLoop(THREE.LoopRepeat, Infinity);
      this.activeAction.play();
      this.mixer.setTime(0);

      this._analyzeClipTracks(clip);
    }
  _analyzeClipTracks(clip) {
    const THREE = this.human.THREE;
    const R2D = 180 / Math.PI;
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();

    this.trackSummaries = (clip?.tracks || []).map((tr) => {
      const dot = tr.name.lastIndexOf('.');
      const nodeName = dot >= 0 ? tr.name.slice(0, dot) : tr.name;
      const property = dot >= 0 ? tr.name.slice(dot + 1) : '';
      const valSize = tr.getValueSize();
      const count = tr.times.length;

      const summary = {
        trackName: tr.name,
        nodeName,
        property,
        keyframes: count,
      };

      if (property === 'quaternion' && valSize === 4 && count > 0) {
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        const step = Math.max(1, Math.floor(count / 120));
        for (let i = 0; i < count; i += step) {
          const k = i * 4;
          q.set(tr.values[k], tr.values[k + 1], tr.values[k + 2], tr.values[k + 3]).normalize();
          e.setFromQuaternion(q, 'XYZ');
          const dx = e.x * R2D;
          const dy = e.y * R2D;
          const dz = e.z * R2D;
          if (dx < minX) minX = dx; if (dx > maxX) maxX = dx;
          if (dy < minY) minY = dy; if (dy > maxY) maxY = dy;
          if (dz < minZ) minZ = dz; if (dz > maxZ) maxZ = dz;
        }
        summary.eulerRangeDeg = {
          x: [+minX.toFixed(1), +maxX.toFixed(1)],
          y: [+minY.toFixed(1), +maxY.toFixed(1)],
          z: [+minZ.toFixed(1), +maxZ.toFixed(1)],
        };
        summary.spanDeg = +Math.max(maxX - minX, maxY - minY, maxZ - minZ).toFixed(1);
      } else if (property === 'position' && valSize === 3 && count > 0) {
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < count; i++) {
          const k = i * 3;
          const x = tr.values[k], y = tr.values[k + 1], z = tr.values[k + 2];
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
        summary.posRange = {
          x: [+minX.toFixed(3), +maxX.toFixed(3)],
          y: [+minY.toFixed(3), +maxY.toFixed(3)],
          z: [+minZ.toFixed(3), +maxZ.toFixed(3)],
        };
      }
      return summary;
    });
  }

  _restoreShadingStates() {
    for (const [m, orig] of this._savedMaterials.entries()) {
      if (m) m.material = orig;
    }
    this._savedMaterials.clear();

    for (const [, ov] of this._wireOverlays.entries()) {
      if (ov.parent) ov.parent.remove(ov);
      ov.material?.dispose?.();
    }
    this._wireOverlays.clear();
  }

  _applyShadingStates() {
      const THREE = this.human.THREE;
      this._restoreShadingStates();
      if (!this.fbxRoot || !THREE) return;

      const rec = this._cachedModels.get(this.activeModelKey);
      if (rec?.modelGroup) rec.modelGroup.visible = !this.hideFBX;

      const hasSkinned = this.meshes.some((e) => e.isSkinned);
      const useSkinnedParts = hasSkinned && (Boolean(this.isolatedPartBone) || this.explodeAmount > 0.001);
      if (useSkinnedParts) {
        this._ensurePartMeshesBuilt();
        if (rec) rec.partMeshes = this._partMeshes;
      }

      const activeRenderMeshes = [];
      for (const entry of this.meshes) {
        const m = entry.obj;
        const staticPartMatch = hasSkinned || !this.isolatedPartBone || entry.name === this.isolatedPartBone;
        const showOrig = !this.hideFBX && !useSkinnedParts && staticPartMatch && (!this.isolatedMeshName || entry.name === this.isolatedMeshName);
        m.visible = showOrig;
        if (showOrig) activeRenderMeshes.push({ mesh: m, skeleton: m.skeleton, bindMatrix: m.bindMatrix });
      }

      for (const pm of this._partMeshes) {
        const matchMesh = !this.isolatedMeshName || pm.origMeshName === this.isolatedMeshName;
        const matchBone = !this.isolatedPartBone || pm.boneName === this.isolatedPartBone;
        const vis = !this.hideFBX && useSkinnedParts && matchMesh && matchBone;
        pm.mesh.visible = vis;
        if (vis) activeRenderMeshes.push({ mesh: pm.mesh, skeleton: pm.origMesh.skeleton, bindMatrix: pm.mesh.bindMatrix });
      }

      for (const item of activeRenderMeshes) {
        const m = item.mesh;
        if (this.xray && m.material) {
          this._savedMaterials.set(m, m.material);
          const cloneOne = (mat) => {
            const c = mat.clone();
            c.transparent = true;
            c.opacity = 0.35;
            c.depthWrite = false;
            return c;
          };
          m.material = Array.isArray(m.material) ? m.material.map(cloneOne) : cloneOne(m.material);
        }

        if (this.wireframe) {
          const wMat = new THREE.MeshBasicMaterial({
            color: 0x00f2fe,
            wireframe: true,
            transparent: true,
            opacity: 0.45,
            depthWrite: false,
          });
          const ov = m.isSkinnedMesh
            ? new THREE.SkinnedMesh(m.geometry, wMat)
            : new THREE.Mesh(m.geometry, wMat);
          if (m.isSkinnedMesh && item.skeleton) {
            ov.bindMode = m.bindMode;
            ov.bind(item.skeleton, item.bindMatrix);
          }
          ov.renderOrder = 6;
          m.parent.add(ov);
          this._wireOverlays.set(m, ov);
        }
      }

      if (useSkinnedParts || (!hasSkinned && this.explodeAmount >= 0)) {
        this._updateExplodedParts();
      }

      if (this.skeletonHelper) {
        this.skeletonHelper.visible = Boolean(this.showSkeleton) && !this.hideFBX;
      }
    }
  _applyHideHuman() {
    if (!this.human?.rootGroup) return;
    if (this.hideHuman) {
      this._savedHumanVisible = this.human.rootGroup.visible;
      this.human.rootGroup.visible = false;
    } else {
      this.human.rootGroup.visible = true;
    }
  }

  buildAnalysisReport() {
      const THREE = this.human.THREE;
      const R2D = 180 / Math.PI;
      const clip = this.clips[this.activeClipIdx];

      const liveBones = this.bones.map((b) => {
        const eul = new THREE.Euler().setFromQuaternion(b.obj.quaternion, 'XYZ');
        return {
          name: b.name,
          parent: b.parentName,
          depth: b.depth,
          restLocalPos: b.restLocalPos,
          liveLocalEulerDeg: [+(eul.x * R2D).toFixed(1), +(eul.y * R2D).toFixed(1), +(eul.z * R2D).toFixed(1)],
        };
      });

      return {
        type: 'fbx-analysis',
        fileName: this.fileName,
        rawBounds: this.rawBounds,
        autoScaleTo172m: +this.autoScale.toFixed(6),
        detectedBindAbductDeg: this._refAbductDeg,
        autoBoneMap: this.boneMap,
        meshCount: this.meshes.length,
        boneCount: this.bones.length,
        meshes: this.meshes.map(({ obj, ...rest }) => rest),
        partsByBone: this.partStats.map(({ boneObj, bindCenterRaw, ...rest }) => rest),
        clips: this.clips.map((c, i) => ({
          index: i,
          name: c.name,
          duration: +c.duration.toFixed(3),
          trackCount: c.tracks.length,
        })),
        activeClipTime: clip ? +(this.activeAction?.time % clip.duration || 0).toFixed(3) : 0,
        bones: liveBones,
        activeTracks: this.trackSummaries,
      };
    }
  async copyAnalysisJSON() {
    const json = JSON.stringify(this.buildAnalysisReport(), null, 2);
    try {
      await navigator.clipboard.writeText(json);
      this._setStatus(`✓ Copied FBX Analysis JSON (${Math.round(json.length / 1024)} KB) to clipboard!`);
    } catch (err) {
      console.log('[FBXExplorer Analysis JSON]', json);
      this._setStatus('Clipboard blocked; logged full JSON to console.');
    }
  }

  _setStatus(msg) {
    if (this.ui.statusEl) this.ui.statusEl.textContent = msg;
  }

  _syncTimeReadout() {
    const clip = this.clips[this.activeClipIdx];
    if (!clip || !this.activeAction) return;
    const dur = Math.max(1e-4, clip.duration);
    const cur = ((this.activeAction.time % dur) + dur) % dur;
    if (this.ui.timeSlider) this.ui.timeSlider.value = String(cur);
    if (this.ui.timeVal) this.ui.timeVal.textContent = `${cur.toFixed(2)} / ${dur.toFixed(2)}s`;
  }

  _buildDialog() {
      this.human?.ui?.injectStyles?.();
      const el = FBXExplorer._el;
      const root = el('div', {
        className: 'hu-panel',
        style: { display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', color: '#e2e8f0' },
      });

      const fileInput = el('input', {
        type: 'file',
        accept: '.fbx,.glb,.gltf',
        style: { display: 'none' },
        onChange: (e) => {
          const f = e.target.files?.[0];
          if (f) this.loadFromFile(f);
        },
      });

      const topBtns = el('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
        el('button', { className: 'hu-btn', title: 'Load SambaDancing.fbx (Alpha Bot)', onClick: () => this.loadDefaultSamba() }, '↻ Samba'),
        el('button', { className: 'hu-btn', title: 'Load Xbot.glb (Female Mixamo Bot)', onClick: () => this.loadDefaultXbot() }, '🤖 Xbot.glb'),
        el('button', { className: 'hu-btn', title: 'Load robot.glb', onClick: () => this.loadDefaultRobot() }, '🤖 robot.glb'),
        el('button', { className: 'hu-btn', onClick: () => fileInput.click() }, '📂 File'),
        el('button', { className: 'hu-btn', title: 'Export clean meter-scale .glb (no animation)', onClick: () => this.exportAsGLB(false) }, '💾 .glb'),
        el('button', { className: 'hu-btn', title: 'Export model + animation as .glb', onClick: () => this.exportAsGLB(true) }, '💾 +Anim'),
        el('button', { className: 'hu-btn', onClick: () => this.copyAnalysisJSON() }, '📋 JSON'),
        fileInput
      );

      const statusEl = el('div', { className: 'hu-hint', style: { color: '#7cc4ff' } }, 'Ready. Drop any .fbx/.glb onto viewport or click Load.');
      this.ui.statusEl = statusEl;

      const modeRow = el('div', { className: 'hu-seg' });
      this.ui.modeBtns = {};
      [
        ['poseRobot', '🤖 Pose Robot'],
        ['dance', '💃 Anim → Human'],
        ['raw', '🔍 Raw Anim'],
      ].forEach(([mKey, mLabel]) => {
        const b = el('button', {
          className: `hu-seg-btn${this.controlMode === mKey ? ' active' : ''}`,
          onClick: () => this.setControlMode(mKey),
        }, mLabel);
        this.ui.modeBtns[mKey] = b;
        modeRow.appendChild(b);
      });

      const bodyRow = el('div', { className: 'hu-seg' });
      this.ui.bodyBtns = {};
      [
        ['both', 'Side-by-Side'],
        ['robot', 'Robot Only'],
        ['human', 'Human Only'],
      ].forEach(([bKey, bLabel]) => {
        const b = el('button', {
          className: `hu-seg-btn${this.displayBody === bKey ? ' active' : ''}`,
          onClick: () => this.setDisplayBody(bKey),
        }, bLabel);
        this.ui.bodyBtns[bKey] = b;
        bodyRow.appendChild(b);
      });

      root.append(topBtns, modeRow, bodyRow, statusEl);

      const tabBar = el('div', { className: 'hu-tabs' });
      this.ui.tabBtns = {};
      this.ui.tabPanels = {};
      [
        ['anim', 'Control'],
        ['parts', 'Parts'],
        ['meshes', 'Meshes'],
        ['bones', 'Bones'],
        ['tracks', 'Tracks'],
        ['live', 'Angles'],
      ].forEach(([k, label]) => {
        const b = el('button', {
          className: `hu-tab${k === this.activeTab ? ' active' : ''}`,
          onClick: () => {
            this.activeTab = k;
            for (const [tk, tb] of Object.entries(this.ui.tabBtns)) tb.classList.toggle('active', tk === k);
            for (const [tk, tp] of Object.entries(this.ui.tabPanels)) tp.style.display = tk === k ? 'flex' : 'none';
            if (k === 'live') this._renderLiveBones();
          },
        }, label);
        this.ui.tabBtns[k] = b;
        tabBar.appendChild(b);
      });
      root.appendChild(tabBar);

      const animPanel = el('div', { className: 'hu-section' });

      const clipSelect = el('select', {
        className: 'hu-select',
        onChange: (e) => {
          const idx = parseInt(e.target.value, 10);
          this._selectClip(idx);
          if (this.controlMode === 'poseRobot') {
            this.setControlMode('dance');
          } else {
            this._refreshUI();
          }
        },
      });
      this.ui.clipSelect = clipSelect;

      const playBtn = el('button', {
        className: 'hu-btn active',
        onClick: () => {
          this.isPlaying = !this.isPlaying;
          playBtn.textContent = this.isPlaying ? '⏸ Pause' : '▶ Play';
          playBtn.classList.toggle('active', this.isPlaying);
        },
      }, '⏸ Pause');
      const restartBtn = el('button', {
        className: 'hu-btn',
        onClick: () => {
          if (this.mixer) this.mixer.setTime(0);
          if (this.controlMode === 'dance') this.retargetToHuman();
          this._syncTimeReadout();
        },
      }, '⏮ 0.0s');
      const stepBtn = el('button', {
        className: 'hu-btn',
        title: 'Step +1/30s',
        onClick: () => {
          this.isPlaying = false;
          playBtn.textContent = '▶ Play';
          playBtn.classList.remove('active');
          if (this.mixer) this.mixer.update(1 / 30);
          if (this.controlMode === 'dance') this.retargetToHuman();
          this._syncTimeReadout();
          if (this.activeTab === 'live') this._renderLiveBones();
        },
      }, 'Step +1f');

      const timeVal = el('span', { className: 'hu-val' }, '0.00 / 0.00s');
      const timeSlider = el('input', {
        type: 'range', className: 'hu-slider', min: '0', max: '1', step: '0.01', value: '0',
        onInput: (e) => {
          const t = parseFloat(e.target.value);
          if (this.controlMode === 'poseRobot') this.setControlMode('dance');
          if (this.mixer) this.mixer.setTime(t);
          if (this.controlMode === 'dance') this.retargetToHuman();
          this._syncTimeReadout();
          if (this.activeTab === 'live') this._renderLiveBones();
        },
      });
      this.ui.timeVal = timeVal;
      this.ui.timeSlider = timeSlider;

      const speedVal = el('span', { className: 'hu-val' }, '1.00x');
      const speedSlider = el('input', {
        type: 'range', className: 'hu-slider', min: '0.05', max: '2.0', step: '0.05', value: '1.0',
        onInput: (e) => {
          this.speed = parseFloat(e.target.value);
          speedVal.textContent = `${this.speed.toFixed(2)}x`;
        },
      });

      const offXVal = el('span', { className: 'hu-val' }, `${this.offsetX.toFixed(2)} m`);
      const offXSlider = el('input', {
        type: 'range', className: 'hu-slider', min: '-1.5', max: '1.5', step: '0.05', value: String(this.offsetX),
        onInput: (e) => {
          this.offsetX = parseFloat(e.target.value);
          offXVal.textContent = `${this.offsetX.toFixed(2)} m`;
          this._applyPlacement();
        },
      });

      const scaleVal = el('span', { className: 'hu-val' }, '1.00x');
      const scaleSlider = el('input', {
        type: 'range', className: 'hu-slider', min: '0.4', max: '1.8', step: '0.02', value: '1.0',
        onInput: (e) => {
          this.userScale = parseFloat(e.target.value);
          scaleVal.textContent = `${this.userScale.toFixed(2)}x`;
          this._applyPlacement();
        },
      });

      const mkCheck = (label, checked, fn) => {
        const cb = el('input', { type: 'checkbox', checked, onChange: (e) => fn(e.target.checked) });
        return { cb, row: el('label', { className: 'hu-check-row' }, cb, el('span', {}, label)) };
      };

      const chkRoot = mkCheck('Follow Root Hip Sway & Spin (Anim)', this.followRootMotion, (v) => {
        this.followRootMotion = v;
        if (!v && this._savedHumanState) {
          this.human.setTransform({ position: this._savedHumanState.position });
        }
        if (this.controlMode === 'dance') this.retargetToHuman();
      });
      const chkFingers = mkCheck('Sync 5-Finger Hand Poses', this.retargetFingers, (v) => {
        this.retargetFingers = v;
        if (this.controlMode === 'dance') this.retargetToHuman();
        else if (this.controlMode === 'poseRobot') this.syncFBXFromHuman();
      });

      const btnCapturePose = el('button', {
        className: 'hu-btn',
        title: 'Freeze current animation frame into Human.pose & switch to Pose Robot mode',
        onClick: () => {
          if (this.controlMode !== 'poseRobot') this.retargetToHuman();
          this.setControlMode('poseRobot');
          this.human.history?.pushSnapshot();
          this._setStatus('✓ Froze current frame! Now pose with gizmo/sliders.');
        },
      }, '📸 Freeze Frame → Pose');

      const rawMeta = el('div', { className: 'hu-hint', style: { fontFamily: 'monospace' } }, 'No FBX/GLB loaded.');
      this.ui.rawMeta = rawMeta;

      animPanel.append(
        el('div', { className: 'hu-card' },
          el('div', { className: 'hu-hint' }, 'In Pose Robot mode, click any limb on the robot & use our 3D Gizmo, Presets, Sliders, and Hand controls!'),
          chkRoot.row,
          chkFingers.row,
          btnCapturePose
        ),
        el('div', { className: 'hu-card' },
          clipSelect,
          el('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
            playBtn, restartBtn, stepBtn,
            el('button', {
              className: 'hu-btn',
              onClick: () => { this.offsetX = 0; offXSlider.value = '0'; offXVal.textContent = '0.00 m'; this._applyPlacement(); },
            }, 'Overlay (X=0)')
          ),
          el('div', { className: 'hu-row' }, el('div', { className: 'hu-row-head' }, el('span', {}, 'Scrub Time'), timeVal), timeSlider),
          el('div', { className: 'hu-row' }, el('div', { className: 'hu-row-head' }, el('span', {}, 'Playback Speed'), speedVal), speedSlider)
        ),
        el('div', { className: 'hu-card' },
          el('div', { className: 'hu-row' }, el('div', { className: 'hu-row-head' }, el('span', {}, 'Side-by-Side X Offset'), offXVal), offXSlider),
          el('div', { className: 'hu-row' }, el('div', { className: 'hu-row-head' }, el('span', {}, 'Robot Fine Scale'), scaleVal), scaleSlider),
          mkCheck('Show SkeletonHelper', this.showSkeleton, (v) => { this.showSkeleton = v; this._applyShadingStates(); }).row,
          mkCheck('Wireframe Overlay', this.wireframe, (v) => { this.wireframe = v; this._applyShadingStates(); }).row,
          mkCheck('X-Ray / Translucent', this.xray, (v) => { this.xray = v; this._applyShadingStates(); }).row
        ),
        rawMeta
      );

      const partsPanel = el('div', { className: 'hu-section', style: { display: 'none' } });
      const meshesPanel = el('div', { className: 'hu-section', style: { display: 'none' } });
      const bonesPanel = el('div', { className: 'hu-section', style: { display: 'none' } });
      const tracksPanel = el('div', { className: 'hu-section', style: { display: 'none' } });
      const livePanel = el('div', { className: 'hu-section', style: { display: 'none' } });

      this.ui.tabPanels = {
        anim: animPanel,
        parts: partsPanel,
        meshes: meshesPanel,
        bones: bonesPanel,
        tracks: tracksPanel,
        live: livePanel,
      };
      root.append(animPanel, partsPanel, meshesPanel, bonesPanel, tracksPanel, livePanel);

      if (typeof UITools !== 'undefined') {
        this.dialog = UITools.makeDialog({
          title: 'FBX / GLB Explorer & Unified Rig',
          content: root,
          width: '390px',
          height: '650px',
          position: [Math.max(390, window.innerWidth - 415), 18],
          allowMaximize: false,
          allowTransparency: true,
          stateId: 'human_fbx_explorer',
          onClose: () => {
            this.dialog = null;
            this.close();
          },
        });
      }
      this._refreshUI();
    }
  _refreshUI() {
      if (!this.dialog) return;
      const el = FBXExplorer._el;

      if (this.ui.modeBtns) {
        for (const [k, b] of Object.entries(this.ui.modeBtns)) {
          b.classList.toggle('active', k === this.controlMode);
        }
      }
      if (this.ui.bodyBtns) {
        for (const [k, b] of Object.entries(this.ui.bodyBtns)) {
          b.classList.toggle('active', k === this.displayBody);
        }
      }

      if (this.ui.clipSelect) {
        this.ui.clipSelect.innerHTML = '';
        if (this.clips.length === 0) {
          this.ui.clipSelect.appendChild(el('option', { value: '-1' }, '(No animation clips in file)'));
          this.ui.clipSelect.disabled = true;
        } else {
          this.ui.clipSelect.disabled = false;
          this.clips.forEach((c, idx) => {
            const label = `${c.name || `Clip ${idx + 1}`} (${c.duration.toFixed(2)}s, ${c.tracks.length} tracks)`;
            const opt = el('option', { value: String(idx), selected: idx === this.activeClipIdx }, label);
            this.ui.clipSelect.appendChild(opt);
          });
        }
      }

      const clip = this.clips[this.activeClipIdx];
      if (this.ui.timeSlider && clip) {
        this.ui.timeSlider.max = String(Math.max(0.01, clip.duration));
      }
      this._syncTimeReadout();

      if (this.ui.rawMeta) {
        if (!this.fbxRoot) {
          this.ui.rawMeta.textContent = 'No FBX/GLB loaded.';
        } else {
          const s = this.rawBounds?.size || [0, 0, 0];
          this.ui.rawMeta.textContent =
            `File: ${this.fileName} | Raw Size: (${s[0]}, ${s[1]}, ${s[2]}) | AutoScale: ${this.autoScale.toFixed(4)} | ` +
            `Meshes: ${this.meshes.length} | Parts: ${this.partStats.length} | Clips: ${this.clips.length}`;
        }
      }

      const pp = this.ui.tabPanels?.parts;
      if (pp) {
        pp.innerHTML = '';
        const expVal = el('span', { className: 'hu-val' }, `${this.explodeAmount.toFixed(2)} m`);
        const expSlider = el('input', {
          type: 'range', className: 'hu-slider', min: '0', max: '0.80', step: '0.02', value: String(this.explodeAmount),
          onInput: (e) => {
            this.explodeAmount = parseFloat(e.target.value);
            expVal.textContent = `${this.explodeAmount.toFixed(2)} m`;
            this._applyShadingStates();
          },
        });
        pp.appendChild(el('div', { className: 'hu-card', style: { gap: '5px' } },
          el('div', { className: 'hu-hint' }, 'Splits skinned surfaces by dominant bone weight. Click any part to isolate it in 3D.'),
          el('div', { className: 'hu-row' }, el('div', { className: 'hu-row-head' }, el('span', {}, 'Explode Parts'), expVal), expSlider),
          this.isolatedPartBone ? el('button', {
            className: 'hu-btn active',
            onClick: () => {
              this.isolatedPartBone = null;
              this.selectedBoneName = null;
              this._applyShadingStates();
              this._refreshUI();
            },
          }, `Isolated: ${this.isolatedPartBone} — Show All Parts`) : null
        ));

        const pList = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '360px', overflow: 'auto' } });
        for (const ps of this.partStats) {
          const isIso = this.isolatedPartBone === ps.boneName;
          pList.appendChild(el('div', {
            className: 'hu-card',
            style: {
              gap: '2px', padding: '5px 7px', cursor: 'pointer',
              borderColor: isIso ? '#ffd33d' : undefined,
              background: isIso ? 'rgba(255,211,61,0.12)' : undefined,
            },
            onClick: () => {
              this.isolatedPartBone = isIso ? null : ps.boneName;
              this.selectedBoneName = isIso ? null : ps.boneName;
              this._applyShadingStates();
              this._refreshUI();
            },
          },
            el('div', { style: { display: 'flex', justifyContent: 'space-between', fontFamily: 'monospace', fontSize: '10.5px' } },
              el('span', { style: { color: isIso ? '#ffe57f' : '#79c0ff', fontWeight: '600' } }, ps.boneName),
              el('span', { className: 'hu-val' }, `${ps.rigidPct}% rigid`)
            ),
            el('div', { style: { fontFamily: 'monospace', fontSize: '10px', color: '#aeb9c7' } },
              `Surf: ${ps.surfaceTris}Δ | Joints: ${ps.jointTris}Δ | Size(m): ${ps.sizeMeters.join(' × ')}`
            )
          ));
        }
        pp.appendChild(pList);
      }

      const mp = this.ui.tabPanels?.meshes;
      if (mp) {
        mp.innerHTML = '';
        if (this.isolatedMeshName) {
          mp.appendChild(el('button', {
            className: 'hu-btn active',
            onClick: () => { this.isolatedMeshName = null; this._applyShadingStates(); this._refreshUI(); },
          }, `Showing Only "${this.isolatedMeshName}" — Click to Show All`));
        }
        for (const m of this.meshes) {
          const isIso = this.isolatedMeshName === m.name;
          const matTxt = m.materials.map((x) => `${x.type}${x.color ? `(${x.color})` : ''}`).join(', ');
          mp.appendChild(el('div', {
            className: 'hu-card',
            style: { gap: '4px', cursor: 'pointer', borderColor: isIso ? '#58a6ff' : undefined },
            onClick: () => {
              this.isolatedMeshName = isIso ? null : m.name;
              this._applyShadingStates();
              this._refreshUI();
            },
          },
            el('div', { style: { display: 'flex', justifyContent: 'space-between', fontWeight: '600', color: '#e6edf3' } },
              el('span', m.name),
              el('span', { className: 'hu-val' }, m.isSkinned ? `Skinned (${m.boneCount} bones)` : m.type)
            ),
            el('div', { className: 'hu-hint', style: { fontFamily: 'monospace' } },
              `Verts: ${m.vertices} | Tris: ${m.triangles} | Mat: ${matTxt || 'none'}`
            )
          ));
        }
      }

      const bp = this.ui.tabPanels?.bones;
      if (bp) {
        bp.innerHTML = '';
        const filterInput = el('input', {
          type: 'text',
          value: this.boneFilter,
          placeholder: 'Filter bones (e.g. Arm, Leg, Spine, Hand)...',
          style: {
            width: '100%', padding: '5px 7px', borderRadius: '6px', background: '#0d1117',
            color: '#e6edf3', border: '1px solid rgba(255,255,255,0.14)', fontSize: '11px',
          },
          onInput: (e) => { this.boneFilter = e.target.value; this._refreshUI(); },
        });
        bp.appendChild(filterInput);

        const list = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px', maxHeight: '360px', overflow: 'auto' } });
        const q = this.boneFilter.trim().toLowerCase();
        for (const b of this.bones) {
          if (q && !b.name.toLowerCase().includes(q)) continue;
          const sel = this.selectedBoneName === b.name;
          const indent = Math.min(8, b.depth) * 8;
          list.appendChild(el('div', {
            style: {
              padding: `4px 6px 4px ${6 + indent}px`,
              borderRadius: '5px',
              cursor: 'pointer',
              fontFamily: 'monospace',
              fontSize: '10.5px',
              background: sel ? 'rgba(255,211,61,0.16)' : 'rgba(255,255,255,0.03)',
              border: `1px solid ${sel ? '#ffd33d' : 'rgba(255,255,255,0.07)'}`,
              color: sel ? '#ffe57f' : '#cdd6e0',
            },
            onClick: () => {
              this.selectedBoneName = sel ? null : b.name;
              this._refreshUI();
            },
          }, `${b.name}  pos:(${b.restLocalPos.join(',')})`));
        }
        bp.appendChild(list);
      }

      const tp = this.ui.tabPanels?.tracks;
      if (tp) {
        tp.innerHTML = '';
        const list = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '400px', overflow: 'auto' } });
        const sorted = [...this.trackSummaries].sort((a, b) => (b.spanDeg || 0) - (a.spanDeg || 0));
        for (const tr of sorted) {
          const rangeTxt = tr.eulerRangeDeg
            ? `X[${tr.eulerRangeDeg.x.join('..')}] Y[${tr.eulerRangeDeg.y.join('..')}] Z[${tr.eulerRangeDeg.z.join('..')}]°`
            : tr.posRange
              ? `Pos X[${tr.posRange.x.join('..')}] Y[${tr.posRange.y.join('..')}] Z[${tr.posRange.z.join('..')}]`
              : `${tr.property}`;
          list.appendChild(el('div', {
            className: 'hu-card',
            style: { gap: '2px', padding: '5px 7px' },
          },
            el('div', { style: { display: 'flex', justifyContent: 'space-between', fontFamily: 'monospace', fontSize: '10.5px' } },
              el('span', { style: { color: '#79c0ff', fontWeight: '600' } }, `${tr.nodeName}.${tr.property}`),
              el('span', { className: 'hu-val' }, `${tr.keyframes} kf${tr.spanDeg !== undefined ? ` • Δ${tr.spanDeg}°` : ''}`)
            ),
            el('div', { style: { fontFamily: 'monospace', fontSize: '10px', color: '#aeb9c7' } }, rangeTxt)
          ));
        }
        tp.appendChild(list);
      }

      this._renderLiveBones();
    }
  _renderLiveBones() {
    const lp = this.ui.tabPanels?.live;
    if (!lp || !this.human?.THREE) return;
    const THREE = this.human.THREE;
    const R2D = 180 / Math.PI;
    const eul = new THREE.Euler();

    const rows = [];
    for (const b of this.bones) {
      if (b.name.toLowerCase().includes('finger') || b.name.toLowerCase().includes('thumb') || b.name.toLowerCase().includes('index') || b.name.toLowerCase().includes('middle') || b.name.toLowerCase().includes('ring') || b.name.toLowerCase().includes('pinky')) {
        if (this.selectedBoneName !== b.name) continue;
      }
      eul.setFromQuaternion(b.obj.quaternion, 'XYZ');
      const dx = (eul.x * R2D).toFixed(1).padStart(6, ' ');
      const dy = (eul.y * R2D).toFixed(1).padStart(6, ' ');
      const dz = (eul.z * R2D).toFixed(1).padStart(6, ' ');
      rows.push(`${b.name.padEnd(24, ' ')} X:${dx}° Y:${dy}° Z:${dz}°`);
    }

    lp.innerHTML = '';
    lp.appendChild(FBXExplorer._el('pre', {
      style: {
        margin: '0', padding: '8px', background: '#0d1117', border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: '7px', fontFamily: 'monospace', fontSize: '10.5px', color: '#a5d6ff',
        maxHeight: '390px', overflow: 'auto', lineHeight: '1.45',
      },
    }, rows.join('\n') || 'No bones loaded.'));
  }

  destroy() {
      this.close();
      this._clearLoadedModel();
      if (this.containerGroup?.parent) {
        this.containerGroup.parent.remove(this.containerGroup);
      }
      this.containerGroup = null;
      this.dialog?.close?.();
      this.dialog = null;
    }
  _clearPartMeshes() {
      for (const entry of this._partMeshes) {
        const m = entry.mesh;
        if (m.parent) m.parent.remove(m);
        m.geometry?.dispose?.();
      }
      this._partMeshes = [];
    }

  _captureMixamoBindPose() {
      const THREE = this.human.THREE;
      this._mixamoBindWorldQuats.clear();
      this._mixamoBindLocalPos.clear();
      this._mixamoBindLocalQuats.clear();
      this._mixamoBindHipWorldPos = null;
      this._humanTposeWorldQuats = null;
      this._refAbductDeg = { left: 90, right: 90 };
      if (!this.fbxRoot || !THREE) return;

      this._autoMapRigBones();
      this._fingerBoneCache = this._buildFingerCache();
      this.fbxRoot.updateMatrixWorld(true);
      const rootQInv = new THREE.Quaternion();
      this.fbxRoot.getWorldQuaternion(rootQInv);
      rootQInv.invert();

      const namesToCapture = new Set(Object.values(this.boneMap).filter(Boolean));
      for (const b of this.bones) namesToCapture.add(b.name);
      for (const fNode of Object.values(this._fingerBoneCache)) {
        if (fNode?.name) namesToCapture.add(fNode.name);
      }

      for (const bName of namesToCapture) {
        const node = this.fbxRoot.getObjectByName(bName);
        if (!node) continue;
        const wq = new THREE.Quaternion();
        node.getWorldQuaternion(wq);
        this._mixamoBindWorldQuats.set(bName, rootQInv.clone().multiply(wq).normalize());
        this._mixamoBindLocalPos.set(bName, node.position.clone());
        this._mixamoBindLocalQuats.set(bName, node.quaternion.clone());
      }

      const detectAbduct = (shName, elName, xSign) => {
        const nSh = shName ? this.fbxRoot.getObjectByName(shName) : null;
        const nEl = elName ? this.fbxRoot.getObjectByName(elName) : null;
        if (!nSh || !nEl) return 90;
        const pSh = new THREE.Vector3();
        const pEl = new THREE.Vector3();
        nSh.getWorldPosition(pSh);
        nEl.getWorldPosition(pEl);
        const dir = pEl.sub(pSh);
        if (dir.lengthSq() < 1e-6) return 90;
        dir.normalize();
        return Math.max(-10, Math.min(110, (Math.atan2(xSign * dir.x, -dir.y) * 180) / Math.PI));
      };
      this._refAbductDeg.left = detectAbduct(this.boneMap.leftShoulder, this.boneMap.leftElbow, 1);
      this._refAbductDeg.right = detectAbduct(this.boneMap.rightShoulder, this.boneMap.rightElbow, -1);

      const hipNode = this.boneMap.pelvis ? this.fbxRoot.getObjectByName(this.boneMap.pelvis) : null;
      if (hipNode) {
        const wp = new THREE.Vector3();
        hipNode.getWorldPosition(wp);
        if (this.containerGroup) wp.sub(this.containerGroup.position);
        this._mixamoBindHipWorldPos = wp;
      }
    }

  _getHumanTposeWorldQuats() {
      if (!this._humanTposeWorldQuats) {
        this._humanTposeWorldQuats = this._computeTposeWorldQuats(this._refAbductDeg);
      }
      return this._humanTposeWorldQuats;
    }
  setDriveHuman(enabled) {
      const want = Boolean(enabled);
      if (this.driveHuman === want) return;
      this.driveHuman = want;

      if (want) {
        this._savedHumanState = {
          pose: HumanPresets.clonePose(this.human.pose),
          position: { ...this.human.transformOptions.position },
          handOptions: typeof HandBuilder !== 'undefined' && HandBuilder.cloneHandOptions
            ? HandBuilder.cloneHandOptions(this.human.handOptions)
            : null,
        };
        this.retargetToHuman();
      } else if (this._savedHumanState) {
        this.human.pose = HumanPresets.clonePose(this._savedHumanState.pose);
        this.human.setTransform({ position: this._savedHumanState.position });
        if (this._savedHumanState.handOptions) {
          this.human.handOptions = this._savedHumanState.handOptions;
        }
        this.human.applyPose();
        this.human.ui?.syncValues?.();
        this._savedHumanState = null;
      }

      if (this.ui.chkDriveHuman) this.ui.chkDriveHuman.checked = want;
      if (this.ui.btnDriveTop) {
        this.ui.btnDriveTop.classList.toggle('active', want);
        this.ui.btnDriveTop.textContent = want ? '🕺 Driving Human (ON)' : '🕺 Drive Our Human';
      }
    }

  retargetToHuman(driverRecord = null) {
      const THREE = this.human?.THREE;
      const h = this.human;
      const src = driverRecord || this;
      const srcRoot = src.fbxRoot;
      if (!THREE || !h || !srcRoot || !h.joints?.pelvis) return;

      const bm = src.boneMap || {};
      const fc = src.fingerBoneCache || this._fingerBoneCache || {};
      const bindQuats = src.mixamoBindWorldQuats || this._mixamoBindWorldQuats;
      const bindHipPos = src.mixamoBindHipWorldPos !== undefined ? src.mixamoBindHipWorldPos : this._mixamoBindHipWorldPos;
      const refAbduct = src.refAbductDeg || this._refAbductDeg;

      const R2D = 180 / Math.PI;
      const D2R = Math.PI / 180;
      const tposeQ = this._computeTposeWorldQuats(refAbduct);

      srcRoot.updateMatrixWorld(true);
      const fbxRootQInv = new THREE.Quaternion();
      srcRoot.getWorldQuaternion(fbxRootQInv);
      fbxRootQInv.invert();

      const getMixamoDelta = (boneName) => {
        if (!boneName) return null;
        const node = srcRoot.getObjectByName(boneName);
        const qBind = bindQuats.get(boneName);
        if (!node || !qBind) return null;
        const wq = new THREE.Quaternion();
        node.getWorldQuaternion(wq);
        const qLive = fbxRootQInv.clone().multiply(wq).normalize();
        return qLive.multiply(qBind.clone().invert()).normalize();
      };

      const humanWorldQ = {};

      const solveYXZ = (jointName, parentName, boneName, zeroOutYaw = false) => {
        const dq = getMixamoDelta(boneName);
        const qParent = parentName ? humanWorldQ[parentName] : new THREE.Quaternion();
        if (!dq) {
          humanWorldQ[jointName] = qParent.clone();
          return;
        }
        const qTarget = dq.multiply(tposeQ[jointName]);
        const qLocal = qParent.clone().invert().multiply(qTarget).normalize();
        const e = new THREE.Euler().setFromQuaternion(qLocal, 'YXZ');
        if (zeroOutYaw) e.y = 0;
        if (h.pose[jointName]) {
          h.pose[jointName].x = e.x * R2D;
          h.pose[jointName].y = e.y * R2D;
          h.pose[jointName].z = e.z * R2D;
        }
        const qApplied = new THREE.Quaternion().setFromEuler(e);
        humanWorldQ[jointName] = qParent.clone().multiply(qApplied).normalize();
      };

      const solveBall = (jointName, parentName, boneName, xSign, eulerOrder = 'ZXY') => {
        const dq = getMixamoDelta(boneName);
        const qParent = humanWorldQ[parentName];
        if (!dq || !qParent) {
          humanWorldQ[jointName] = qParent ? qParent.clone() : new THREE.Quaternion();
          return;
        }
        const qTarget = dq.multiply(tposeQ[jointName]);
        const qLocal = qParent.clone().invert().multiply(qTarget).normalize();
        const e = new THREE.Euler().setFromQuaternion(qLocal, eulerOrder);
        if (h.pose[jointName]) {
          h.pose[jointName].flex = -e.x * R2D;
          h.pose[jointName].twist = xSign * (e.y * R2D);
          h.pose[jointName].abduct = xSign * (e.z * R2D);
        }
        humanWorldQ[jointName] = qParent.clone().multiply(qLocal).normalize();
      };

      const solveArmChain = (side, xSign) => {
        const shName = `${side}Shoulder`;
        const elName = `${side}Elbow`;
        const wrName = `${side}Wrist`;

        solveBall(shName, 'thorax', bm[shName], xSign, 'ZXY');

        const qSh = humanWorldQ[shName];
        const dqEl = getMixamoDelta(bm[elName]);
        let elbowTwist = 0;
        if (dqEl) {
          const qTargetEl = dqEl.multiply(tposeQ[elName]);
          const qLocalEl = qSh.clone().invert().multiply(qTargetEl).normalize();
          const eEl = new THREE.Euler().setFromQuaternion(qLocalEl, 'XYZ');
          const flexDeg = Math.max(0, Math.min(145, -eEl.x * R2D));
          elbowTwist = xSign * (eEl.y * R2D);
          if (h.pose[elName]) {
            h.pose[elName].flex = flexDeg;
            h.pose[elName].twist = elbowTwist;
          }
          const qElActual = new THREE.Quaternion().setFromEuler(new THREE.Euler(-flexDeg * D2R, 0, 0, 'XYZ'));
          humanWorldQ[elName] = qSh.clone().multiply(qElActual).normalize();
        } else {
          humanWorldQ[elName] = qSh.clone();
        }

        const qEl = humanWorldQ[elName];
        const dqWr = getMixamoDelta(bm[wrName]);
        if (dqWr) {
          const qTargetWr = dqWr.multiply(tposeQ[wrName]);
          const qLocalWr = qEl.clone().invert().multiply(qTargetWr).normalize();
          const eWr = new THREE.Euler().setFromQuaternion(qLocalWr, 'YXZ');
          const totalTwist = xSign * (eWr.y * R2D);
          if (h.pose[wrName]) {
            h.pose[wrName].flex = -eWr.x * R2D;
            h.pose[wrName].twist = totalTwist - elbowTwist;
            h.pose[wrName].deviate = xSign * (eWr.z * R2D);
          }
          humanWorldQ[wrName] = qEl.clone().multiply(qLocalWr).normalize();
        } else {
          humanWorldQ[wrName] = qEl.clone();
        }
      };

      const solveLegChain = (side, xSign) => {
        const hipName = `${side}Hip`;
        const kneeName = `${side}Knee`;
        const ankleName = `${side}Ankle`;

        solveBall(hipName, 'pelvis', bm[hipName], xSign, 'XZY');

        const qHip = humanWorldQ[hipName];
        const dqKn = getMixamoDelta(bm[kneeName]);
        if (dqKn) {
          const qTargetKn = dqKn.multiply(tposeQ[kneeName]);
          const qLocalKn = qHip.clone().invert().multiply(qTargetKn).normalize();
          const eKn = new THREE.Euler().setFromQuaternion(qLocalKn, 'XYZ');
          const flexDeg = Math.max(0, Math.min(145, eKn.x * R2D));
          if (h.pose[kneeName]) {
            h.pose[kneeName].flex = flexDeg;
          }
          const qKnActual = new THREE.Quaternion().setFromEuler(new THREE.Euler(flexDeg * D2R, 0, 0, 'XYZ'));
          humanWorldQ[kneeName] = qHip.clone().multiply(qKnActual).normalize();
        } else {
          humanWorldQ[kneeName] = qHip.clone();
        }

        const qKn = humanWorldQ[kneeName];
        const dqAn = getMixamoDelta(bm[ankleName]);
        if (dqAn) {
          const qTargetAn = dqAn.multiply(tposeQ[ankleName]);
          const qLocalAn = qKn.clone().invert().multiply(qTargetAn).normalize();
          const eAn = new THREE.Euler().setFromQuaternion(qLocalAn, 'YXZ');
          if (h.pose[ankleName]) {
            h.pose[ankleName].flex = -eAn.x * R2D;
            h.pose[ankleName].twist = xSign * (eAn.y * R2D);
            h.pose[ankleName].roll = xSign * (eAn.z * R2D);
          }
          humanWorldQ[ankleName] = qKn.clone().multiply(qLocalAn).normalize();
        } else {
          humanWorldQ[ankleName] = qKn.clone();
        }
      };

      solveYXZ('pelvis', null, bm.pelvis, !this.followRootMotion);
      solveYXZ('lumbar', 'pelvis', bm.lumbar, false);
      solveYXZ('thorax', 'lumbar', bm.thorax, false);
      solveYXZ('neck', 'thorax', bm.neck, false);
      solveYXZ('head', 'neck', bm.head, false);

      solveArmChain('left', 1);
      solveArmChain('right', -1);
      solveLegChain('left', 1);
      solveLegChain('right', -1);

      h._isRetargetingFromFBX = true;
      try {
        if (this.followRootMotion && bindHipPos && bm.pelvis) {
          const hipNode = srcRoot.getObjectByName(bm.pelvis);
          if (hipNode) {
            const wp = new THREE.Vector3();
            hipNode.getWorldPosition(wp);
            if (this.containerGroup) wp.sub(this.containerGroup.position);
            const basePos = this._savedHumanState?.position || { x: 0, y: 0, z: 0 };
            h.setTransform({
              position: {
                x: basePos.x + (wp.x - bindHipPos.x),
                y: basePos.y,
                z: basePos.z + (wp.z - bindHipPos.z),
              },
            });
          }
        }
        h.applyPose();
      } finally {
        h._isRetargetingFromFBX = false;
      }

      if (this.retargetFingers && h.handRigs) {
        const eul = new THREE.Euler();
        for (const [side] of [['left', 1], ['right', -1]]) {
          const rig = h.handRigs[side];
          if (!rig || !rig.fingers) continue;
          const cap = side[0].toUpperCase() + side.slice(1);
          for (const [fKey, fCap] of [['index', 'Index'], ['middle', 'Middle'], ['ring', 'Ring'], ['pinky', 'Pinky']]) {
            const fRig = rig.fingers[fKey];
            if (!fRig) continue;
            const n1 = fc[`${cap}${fCap}1`];
            const n2 = fc[`${cap}${fCap}2`];
            const n3 = fc[`${cap}${fCap}3`];
            if (n1) {
              eul.setFromQuaternion(n1.quaternion, 'XYZ');
              fRig.proximal.rotation.set(0, 0, eul.z, 'XZY');
            }
            if (n2) {
              eul.setFromQuaternion(n2.quaternion, 'XYZ');
              fRig.middle.rotation.set(0, 0, eul.z, 'XYZ');
            }
            if (n3) {
              eul.setFromQuaternion(n3.quaternion, 'XYZ');
              fRig.distal.rotation.set(0, 0, eul.z, 'XYZ');
            }
          }
        }
      }

      h.ui?.syncValues?.();
    }
  _analyzePartsByBone() {
      const THREE = this.human.THREE;
      this.partStats = [];
      if (!this.fbxRoot || !THREE) return;

      this.fbxRoot.updateMatrixWorld(true);
      const hasAnySkinned = this.meshes.some((e) => e.isSkinned);

      if (!hasAnySkinned) {
        const box = new THREE.Box3();
        const wholeBox = new THREE.Box3();
        for (const entry of this.meshes) {
          if (entry.obj) wholeBox.expandByObject(entry.obj);
        }
        const wholeCenter = wholeBox.isEmpty() ? new THREE.Vector3(0, 0.86, 0) : wholeBox.getCenter(new THREE.Vector3());

        this.partStats = this.meshes.map((entry) => {
          const m = entry.obj;
          box.makeEmpty();
          box.setFromObject(m);
          const sz = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3()).multiplyScalar(this.autoScale);
          const ctr = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
          const dir = ctr.clone().sub(wholeCenter);
          if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
          dir.normalize();
          m.userData._fbxRestPos = m.position.clone();
          m.userData._fbxExplodeDir = dir;

          return {
            boneName: entry.name,
            boneObj: m,
            isStaticMesh: true,
            surfaceTris: entry.triangles,
            jointTris: 0,
            totalTris: entry.triangles,
            rigidPct: 100,
            sizeMeters: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
            bindCenterRaw: ctr,
          };
        }).sort((a, b) => b.totalTris - a.totalTris);
        return;
      }

      const map = new Map();
      const ensureEntry = (boneName, boneObj) => {
        if (!map.has(boneName)) {
          map.set(boneName, {
            boneName,
            boneObj,
            surfaceTris: 0,
            jointTris: 0,
            rigidCount: 0,
            totalVerts: 0,
            box: new THREE.Box3(),
            worldScaleY: 1,
          });
        }
        return map.get(boneName);
      };

      const v = new THREE.Vector3();
      const wScale = new THREE.Vector3();
      for (const entry of this.meshes) {
        const m = entry.obj;
        if (!m.isSkinnedMesh || !m.skeleton || !m.geometry) continue;
        const geo = m.geometry;
        const pos = geo.attributes.position;
        const si = geo.attributes.skinIndex;
        const sw = geo.attributes.skinWeight;
        if (!pos || !si || !sw) continue;

        m.getWorldScale(wScale);
        const meshScale = Math.abs(wScale.y) > 1e-6 ? Math.abs(wScale.y) : this.autoScale;

        const idx = geo.index;
        const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
        const bones = m.skeleton.bones;
        const isJointMesh = entry.name.toLowerCase().includes('joint');

        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

          const wArr = [sw.getX(i0), sw.getY(i0), sw.getZ(i0), sw.getW(i0)];
          const bArr = [si.getX(i0), si.getY(i0), si.getZ(i0), si.getW(i0)];
          let bestK = 0;
          for (let k = 1; k < 4; k++) {
            if (wArr[k] > wArr[bestK]) bestK = k;
          }
          const boneObj = bones[Math.round(bArr[bestK])];
          if (!boneObj) continue;

          const st = ensureEntry(boneObj.name, boneObj);
          st.worldScaleY = meshScale;
          if (isJointMesh) st.jointTris += 1;
          else st.surfaceTris += 1;
          st.totalVerts += 3;
          if (wArr[bestK] >= 0.98) st.rigidCount += 3;

          for (const vi of [i0, i1, i2]) {
            v.fromBufferAttribute(pos, vi);
            st.box.expandByPoint(v);
          }
        }
      }

      this.partStats = Array.from(map.values())
        .map((st) => {
          const sz = st.box.isEmpty() ? new THREE.Vector3() : st.box.getSize(new THREE.Vector3()).multiplyScalar(st.worldScaleY);
          const ctr = st.box.isEmpty() ? new THREE.Vector3() : st.box.getCenter(new THREE.Vector3());
          return {
            boneName: st.boneName,
            boneObj: st.boneObj,
            surfaceTris: st.surfaceTris,
            jointTris: st.jointTris,
            totalTris: st.surfaceTris + st.jointTris,
            rigidPct: st.totalVerts > 0 ? Math.round((st.rigidCount / st.totalVerts) * 100) : 0,
            sizeMeters: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
            bindCenterRaw: ctr,
          };
        })
        .sort((a, b) => b.totalTris - a.totalTris);
    }
  _ensurePartMeshesBuilt() {
      if (this._partMeshes.length > 0 || !this.fbxRoot) return;
      const THREE = this.human.THREE;
      const ctrByBone = new Map(this.partStats.map((p) => [p.boneName, p.bindCenterRaw]));

      for (const entry of this.meshes) {
        const origMesh = entry.obj;
        if (!origMesh.isSkinnedMesh || !origMesh.skeleton || !origMesh.geometry) continue;
        const geo = origMesh.geometry;
        const pos = geo.attributes.position;
        const norm = geo.attributes.normal;
        const uv = geo.attributes.uv;
        const si = geo.attributes.skinIndex;
        const sw = geo.attributes.skinWeight;
        if (!pos || !si || !sw) continue;

        const idx = geo.index;
        const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
        const bones = origMesh.skeleton.bones;
        const buckets = new Map();

        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

          const wArr = [sw.getX(i0), sw.getY(i0), sw.getZ(i0), sw.getW(i0)];
          const bArr = [si.getX(i0), si.getY(i0), si.getZ(i0), si.getW(i0)];
          let bestK = 0;
          for (let k = 1; k < 4; k++) {
            if (wArr[k] > wArr[bestK]) bestK = k;
          }
          const boneObj = bones[Math.round(bArr[bestK])];
          if (!boneObj) continue;

          let b = buckets.get(boneObj.name);
          if (!b) {
            b = { pos: [], norm: [], uv: [], si: [], sw: [] };
            buckets.set(boneObj.name, b);
          }
          for (const vi of [i0, i1, i2]) {
            b.pos.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
            if (norm) b.norm.push(norm.getX(vi), norm.getY(vi), norm.getZ(vi));
            if (uv) b.uv.push(uv.getX(vi), uv.getY(vi));
            b.si.push(si.getX(vi), si.getY(vi), si.getZ(vi), si.getW(vi));
            b.sw.push(sw.getX(vi), sw.getY(vi), sw.getZ(vi), sw.getW(vi));
          }
        }

        for (const [boneName, b] of buckets.entries()) {
          const subGeo = new THREE.BufferGeometry();
          subGeo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
          if (b.norm.length > 0) subGeo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
          if (b.uv.length > 0) subGeo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
          subGeo.setAttribute('skinIndex', new THREE.Float32BufferAttribute(b.si, 4));
          subGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(b.sw, 4));

          const subMesh = new THREE.SkinnedMesh(subGeo, origMesh.material);
          subMesh.name = `${entry.name}_${boneName}`;
          subMesh.castShadow = true;
          subMesh.receiveShadow = true;
          subMesh.frustumCulled = false;
          subMesh.bindMode = 'detached';
          subMesh.bind(origMesh.skeleton, origMesh.bindMatrix);
          origMesh.parent.add(subMesh);

          const ctr = ctrByBone.get(boneName) || new THREE.Vector3(0, 95, 0);
          const dir = new THREE.Vector3(ctr.x, ctr.y - 95, ctr.z);
          if (dir.lengthSq() < 1e-4) dir.set(0, 1, 0);
          dir.normalize();

          this._partMeshes.push({
            mesh: subMesh,
            origMesh,
            origMeshName: entry.name,
            boneName,
            explodeDir: dir,
          });
        }
      }
    }

  _updateExplodedParts() {
      const THREE = this.human.THREE;
      const wScale = new THREE.Vector3();

      if (this._partMeshes.length > 0) {
        for (const pm of this._partMeshes) {
          pm.origMesh.updateMatrixWorld(true);
          pm.origMesh.getWorldScale(wScale);
          const scaleY = Math.max(1e-5, Math.abs(wScale.y));
          const rawDist = this.explodeAmount / scaleY;
          pm.mesh.bindMatrix.copy(pm.origMesh.matrixWorld);
          pm.mesh.bindMatrixInverse.copy(pm.origMesh.matrixWorld).invert();
          pm.mesh.position.copy(pm.explodeDir).multiplyScalar(rawDist);
        }
      }

      for (const entry of this.meshes) {
        const m = entry.obj;
        if (m.isSkinnedMesh || !m.userData._fbxRestPos || !m.userData._fbxExplodeDir) continue;
        m.parent.getWorldScale(wScale);
        const scaleY = Math.max(1e-5, Math.abs(wScale.y));
        const rawDist = this.explodeAmount / scaleY;
        m.position.copy(m.userData._fbxRestPos).addScaledVector(m.userData._fbxExplodeDir, rawDist);
      }
    }
  isSyncingFromHuman() {
      return Boolean(this.fbxRoot && this.controlMode === 'poseRobot');
    }

  setControlMode(mode) {
      if (!['poseRobot', 'dance', 'raw'].includes(mode)) return;
      this.controlMode = mode;
      this.resetModelPoseAndOffsets();

      if (mode === 'poseRobot') {
        this.driveHuman = false;
        this._savedHumanState = null;
        this._animDriverKey = null;
        this._applyPlacement();
        this.syncFBXFromHuman();
      } else if (mode === 'dance') {
        this._savedHumanState = {
          pose: HumanPresets.clonePose(this.human.pose),
          position: { ...this.human.transformOptions.position },
          handOptions: typeof HandBuilder !== 'undefined' && HandBuilder.cloneHandOptions
            ? HandBuilder.cloneHandOptions(this.human.handOptions)
            : null,
        };
        this.driveHuman = true;
        this.isPlaying = true;
        const driverRec = (this._animDriverKey && this._cachedModels.get(this._animDriverKey)) || this._cachedModels.get(this.activeModelKey);
        if (driverRec?.mixer && driverRec?.activeAction) {
          driverRec.activeAction.reset().play();
          this.retargetToHuman(driverRec);
          if (driverRec.key !== this.activeModelKey && this.displayBody === 'robot' && this.fbxRoot) {
            this.syncFBXFromHuman();
          }
        }
      } else {
        if (this.driveHuman && this._savedHumanState) {
          this.human.pose = HumanPresets.clonePose(this._savedHumanState.pose);
          this.human.setTransform({ position: this._savedHumanState.position });
          if (this._savedHumanState.handOptions) {
            this.human.handOptions = this._savedHumanState.handOptions;
          }
          this.human.applyPose();
          this.human.ui?.syncValues?.();
        }
        this.driveHuman = false;
        this._savedHumanState = null;
        this.isPlaying = true;
        if (this.mixer && this.activeAction) {
          this.activeAction.reset().play();
        }
      }

      this._applyPlacement();
      this._applyShadingStates();
      this._refreshUI();
    }
  setDisplayBody(bodyMode) {
      if (!['both', 'robot', 'human'].includes(bodyMode)) return;
      this.displayBody = bodyMode;
      this.hideFBX = bodyMode === 'human';
      this.hideHuman = bodyMode === 'robot';

      this.human._hideParametricBody = this.hideHuman;
      this.human._refreshSelectedVisuals?.();

      this._applyPlacement();
      this._applyShadingStates();
      if (this.controlMode === 'poseRobot') {
        this.syncFBXFromHuman();
      }
      this.human.gizmo?.refresh?.();
      this._refreshUI();
    }

  syncFBXFromHuman() {
      const THREE = this.human?.THREE;
      const h = this.human;
      if (!THREE || !h || !this.fbxRoot || !h.joints?.pelvis) return;

      const bm = this.boneMap || {};
      const fc = this._fingerBoneCache || {};

      for (const [bName, pos] of this._mixamoBindLocalPos.entries()) {
        const node = this.fbxRoot.getObjectByName(bName);
        if (node) node.position.copy(pos);
      }
      for (const [bName, q] of this._mixamoBindLocalQuats.entries()) {
        const node = this.fbxRoot.getObjectByName(bName);
        if (node) node.quaternion.copy(q);
      }

      h.rootGroup.updateMatrixWorld(true);
      const hRootQInv = new THREE.Quaternion();
      h.rootGroup.getWorldQuaternion(hRootQInv);
      hRootQInv.invert();

      const tposeQ = this._getHumanTposeWorldQuats();
      const getHumanDelta = (jointName) => {
        const j = h.joints[jointName];
        const qT = tposeQ[jointName];
        if (!j || !qT) return new THREE.Quaternion();
        const wq = new THREE.Quaternion();
        j.getWorldQuaternion(wq);
        const qLive = hRootQInv.clone().multiply(wq).normalize();
        return qLive.multiply(qT.clone().invert()).normalize();
      };

      const dqPelvis = getHumanDelta('pelvis');
      const dqLumbar = getHumanDelta('lumbar');
      const dqThorax = getHumanDelta('thorax');
      const dqSpine1 = dqLumbar.clone().slerp(dqThorax, 0.45);
      const dqNeck = getHumanDelta('neck');
      const dqHead = getHumanDelta('head');

      const dqLSh = getHumanDelta('leftShoulder');
      const dqLEl = getHumanDelta('leftElbow');
      const dqLWr = getHumanDelta('leftWrist');
      const dqRSh = getHumanDelta('rightShoulder');
      const dqREl = getHumanDelta('rightElbow');
      const dqRWr = getHumanDelta('rightWrist');

      const dqLHip = getHumanDelta('leftHip');
      const dqLKn = getHumanDelta('leftKnee');
      const dqLAn = getHumanDelta('leftAnkle');
      const dqRHip = getHumanDelta('rightHip');
      const dqRKn = getHumanDelta('rightKnee');
      const dqRAn = getHumanDelta('rightAnkle');

      this.fbxRoot.updateMatrixWorld(true);
      const fbxRootQInv = new THREE.Quaternion();
      this.fbxRoot.getWorldQuaternion(fbxRootQInv);
      fbxRootQInv.invert();

      const fbxWorldQ = {};

      const applyBone = (boneName, parentKey, dq) => {
        if (!boneName) return;
        const node = this.fbxRoot.getObjectByName(boneName);
        const qBind = this._mixamoBindWorldQuats.get(boneName);
        if (!node || !qBind) return;

        let qParent;
        if (parentKey && fbxWorldQ[parentKey]) {
          qParent = fbxWorldQ[parentKey];
        } else if (node.parent) {
          const pwq = new THREE.Quaternion();
          node.parent.getWorldQuaternion(pwq);
          qParent = fbxRootQInv.clone().multiply(pwq).normalize();
        } else {
          qParent = new THREE.Quaternion();
        }

        const qTargetWorld = dq.clone().multiply(qBind).normalize();
        const qLocal = qParent.clone().invert().multiply(qTargetWorld).normalize();
        node.quaternion.copy(qLocal);
        fbxWorldQ[boneName] = qTargetWorld;
      };

      applyBone(bm.pelvis, null, dqPelvis);
      applyBone(bm.lumbar, bm.pelvis, dqLumbar);
      if (bm.spine1 && bm.spine1 !== bm.thorax && bm.spine1 !== bm.lumbar) {
        applyBone(bm.spine1, bm.lumbar, dqSpine1);
        applyBone(bm.thorax, bm.spine1, dqThorax);
      } else if (bm.thorax && bm.thorax !== bm.lumbar) {
        applyBone(bm.thorax, bm.lumbar, dqThorax);
      }
      applyBone(bm.neck, bm.thorax || bm.lumbar, dqNeck);
      applyBone(bm.head, bm.neck || bm.thorax, dqHead);

      const D2R = Math.PI / 180;
      const applyForearmAndHand = (side, xSign, dqEl, dqWr) => {
        const elBone = bm[`${side}Elbow`];
        const shBone = bm[`${side}Shoulder`];
        const wrBone = bm[`${side}Wrist`];
        const elP = h.pose[`${side}Elbow`] || {};
        const wrP = h.pose[`${side}Wrist`] || {};
        const twistDeg = (elP.twist || 0) + (wrP.twist || 0);
        const elNode = h.joints[`${side}Elbow`];
        let dqForearm = dqEl.clone();
        if (elNode && Math.abs(twistDeg) > 0.05) {
          const wq = new THREE.Quaternion();
          elNode.getWorldQuaternion(wq);
          const hElWorld = hRootQInv.clone().multiply(wq).normalize();
          const forearmAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(hElWorld).normalize();
          const qTwist = new THREE.Quaternion().setFromAxisAngle(forearmAxis, xSign * twistDeg * 0.6 * D2R);
          dqForearm = qTwist.multiply(dqForearm).normalize();
        }
        applyBone(elBone, shBone, dqForearm);
        applyBone(wrBone, elBone, dqWr);
      };

      const lShrug = Math.max(0, ((h.pose.leftShoulder?.abduct || 0) - 70) * 0.25) * D2R;
      if (bm.leftClavicle && bm.leftClavicle !== bm.leftShoulder) {
        const dqLClav = dqThorax.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), lShrug));
        applyBone(bm.leftClavicle, bm.thorax, dqLClav);
        applyBone(bm.leftShoulder, bm.leftClavicle, dqLSh);
      } else {
        applyBone(bm.leftShoulder, bm.thorax, dqLSh);
      }
      applyForearmAndHand('left', 1, dqLEl, dqLWr);

      const rShrug = Math.max(0, ((h.pose.rightShoulder?.abduct || 0) - 70) * 0.25) * D2R;
      if (bm.rightClavicle && bm.rightClavicle !== bm.rightShoulder) {
        const dqRClav = dqThorax.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -rShrug));
        applyBone(bm.rightClavicle, bm.thorax, dqRClav);
        applyBone(bm.rightShoulder, bm.rightClavicle, dqRSh);
      } else {
        applyBone(bm.rightShoulder, bm.thorax, dqRSh);
      }
      applyForearmAndHand('right', -1, dqREl, dqRWr);

      applyBone(bm.leftHip, bm.pelvis, dqLHip);
      applyBone(bm.leftKnee, bm.leftHip, dqLKn);
      applyBone(bm.leftAnkle, bm.leftKnee, dqLAn);

      applyBone(bm.rightHip, bm.pelvis, dqRHip);
      applyBone(bm.rightKnee, bm.rightHip, dqRKn);
      applyBone(bm.rightAnkle, bm.rightKnee, dqRAn);

      if (this.retargetFingers && h.handRigs) {
        for (const [side, xSign] of [['left', 1], ['right', -1]]) {
          const rig = h.handRigs[side];
          if (!rig || !rig.fingers) continue;
          const cap = side[0].toUpperCase() + side.slice(1);
          for (const [fKey, fCap] of [['index', 'Index'], ['middle', 'Middle'], ['ring', 'Ring'], ['pinky', 'Pinky']]) {
            const fRig = rig.fingers[fKey];
            if (!fRig) continue;
            const n1 = fc[`${cap}${fCap}1`];
            const n2 = fc[`${cap}${fCap}2`];
            const n3 = fc[`${cap}${fCap}3`];
            const b1 = n1 ? this._mixamoBindLocalQuats.get(n1.name) : null;
            const b2 = n2 ? this._mixamoBindLocalQuats.get(n2.name) : null;
            const b3 = n3 ? this._mixamoBindLocalQuats.get(n3.name) : null;
            if (n1 && b1) {
              const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -xSign * fRig.proximal.rotation.x * 0.7, fRig.proximal.rotation.z, 'YXZ'));
              n1.quaternion.copy(b1).multiply(q);
            }
            if (n2 && b2) {
              const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, fRig.middle.rotation.z, 'XYZ'));
              n2.quaternion.copy(b2).multiply(q);
            }
            if (n3 && b3) {
              const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, fRig.distal.rotation.z, 'XYZ'));
              n3.quaternion.copy(b3).multiply(q);
            }
          }
          const effHand = typeof HandBuilder !== 'undefined' && HandBuilder.getSideHandOptions
            ? HandBuilder.getSideHandOptions(h.handOptions, side)
            : h.handOptions;
          const tCurl = effHand.fingerCurls?.thumb ?? effHand.thumbCurl ?? 0.28;
          const tOpp = effHand.thumbOpposition ?? 0.32;
          const t1 = fc[`${cap}Thumb1`];
          const t2 = fc[`${cap}Thumb2`];
          const t3 = fc[`${cap}Thumb3`];
          const bt1 = t1 ? this._mixamoBindLocalQuats.get(t1.name) : null;
          const bt2 = t2 ? this._mixamoBindLocalQuats.get(t2.name) : null;
          const bt3 = t3 ? this._mixamoBindLocalQuats.get(t3.name) : null;
          if (t1 && bt1) t1.quaternion.copy(bt1).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, xSign * (0.35 * tOpp), -xSign * (0.25 * tOpp), 'XYZ')));
          if (t2 && bt2) t2.quaternion.copy(bt2).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, xSign * (0.75 * tCurl), 0, 'XYZ')));
          if (t3 && bt3) t3.quaternion.copy(bt3).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, xSign * (0.95 * tCurl), 0, 'XYZ')));
        }
      }

      this.containerGroup.position.y = h.transformOptions.position.y || 0;
      this.containerGroup.updateMatrixWorld(true);

      if (h.shapeOptions.groundSnap) {
        const feetNames = [
          bm.leftToe, bm.rightToe,
          bm.leftAnkle, bm.rightAnkle,
          'mixamorigLeftToe_End', 'mixamorigRightToe_End',
        ].filter(Boolean);
        let minY = Infinity;
        const wp = new THREE.Vector3();
        const heelExtra = 0.095 * (h.transformOptions.scale || 1);
        for (const fn of feetNames) {
          const node = this.fbxRoot.getObjectByName(fn);
          if (!node) continue;
          node.getWorldPosition(wp);
          const yCheck = (fn === bm.leftAnkle || fn === bm.rightAnkle) ? wp.y - heelExtra : wp.y;
          if (yCheck < minY) minY = yCheck;
        }
        if (isFinite(minY)) {
          this.containerGroup.position.y += (h.transformOptions.position.y || 0) - minY;
          this.containerGroup.updateMatrixWorld(true);
        }
      }
    }
  _resolveJointFromSkinnedHit(hit) {
      if (!hit || !hit.object) return null;
      const rev = this._reverseBoneMap || {};
      const mapBoneToJoint = (boneName) => {
        if (!boneName) return null;
        if (rev[boneName]) return rev[boneName];
        const low = boneName.toLowerCase();
        if (low.includes('lefthand')) return 'leftWrist';
        if (low.includes('righthand')) return 'rightWrist';
        return null;
      };

      const pm = this._partMeshes.find((p) => p.mesh === hit.object);
      if (pm) return mapBoneToJoint(pm.boneName);

      const m = hit.object;
      if (m.isSkinnedMesh && m.skeleton && hit.face && m.geometry?.attributes?.skinIndex && m.geometry?.attributes?.skinWeight) {
        const vi = hit.face.a;
        const si = m.geometry.attributes.skinIndex;
        const sw = m.geometry.attributes.skinWeight;
        const wArr = [sw.getX(vi), sw.getY(vi), sw.getZ(vi), sw.getW(vi)];
        const bArr = [si.getX(vi), si.getY(vi), si.getZ(vi), si.getW(vi)];
        let bestK = 0;
        for (let k = 1; k < 4; k++) {
          if (wArr[k] > wArr[bestK]) bestK = k;
        }
        const bone = m.skeleton.bones[Math.round(bArr[bestK])];
        if (bone) return mapBoneToJoint(bone.name);
      }

      // Rigid (non-skinned) robot mesh fallback: walk up parent chain to find mapped joint node
      let cur = m;
      while (cur && cur !== this.containerGroup) {
        const mapped = mapBoneToJoint(cur.name);
        if (mapped) return mapped;
        cur = cur.parent;
      }
      return null;
    }

  getPickableMeshes() {
      if (!this.fbxRoot || !this.containerGroup?.visible || this.hideFBX) return [];
      if (this._pickProxies && this._pickProxies.length > 0) {
        return this._pickProxies.filter((p) => p && p.visible);
      }
      const out = [];
      for (const entry of this.meshes) {
        if (entry.obj && entry.obj.visible) out.push(entry.obj);
      }
      for (const pm of this._partMeshes) {
        if (pm.mesh && pm.mesh.visible) out.push(pm.mesh);
      }
      return out;
    }
  getRobotJointWorldPosition(jointName, outVec) {
      if (!this.fbxRoot || this.hideFBX) return false;
      const boneName = this.boneMap?.[jointName];
      if (!boneName) return false;
      const node = this.fbxRoot.getObjectByName(boneName);
      if (!node) return false;
      this.containerGroup?.updateMatrixWorld(true);
      node.getWorldPosition(outVec);
      return true;
    }
  async exportAsGLB(includeAnimation = false) {
      const loader = this.human?.loader;
      const THREE = this.human?.THREE;
      if (!loader || !THREE || !this.fbxRoot) return false;

      try {
        this._setStatus('Loading GLTFExporter & packing .glb...');
        const GLTFExporter = await loader.loadGLTFExporter();
        const exporter = new GLTFExporter();

        // Restore clean bind pose & meter-scale wrapper for export
        for (const [bName, pos] of this._mixamoBindLocalPos.entries()) {
          const node = this.fbxRoot.getObjectByName(bName);
          if (node) node.position.copy(pos);
        }
        for (const [bName, q] of this._mixamoBindLocalQuats.entries()) {
          const node = this.fbxRoot.getObjectByName(bName);
          if (node) node.quaternion.copy(q);
        }

        const savedPos = this.fbxRoot.position.clone();
        const savedScale = this.fbxRoot.scale.clone();
        this.fbxRoot.position.multiplyScalar(this.autoScale);
        this.fbxRoot.scale.multiplyScalar(this.autoScale);
        this.fbxRoot.updateMatrixWorld(true);

        const opts = {
          binary: true,
          onlyVisible: false,
          animations: includeAnimation ? this.clips : [],
        };

        const buffer = await new Promise((resolve, reject) => {
          exporter.parse(this.fbxRoot, resolve, reject, opts);
        });

        this.fbxRoot.position.copy(savedPos);
        this.fbxRoot.scale.copy(savedScale);
        this.fbxRoot.updateMatrixWorld(true);
        if (this.controlMode === 'poseRobot') this.syncFBXFromHuman();

        const blob = new Blob([buffer], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = includeAnimation ? 'AlphaBot_Samba.glb' : 'AlphaBot.glb';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);

        this._setStatus(`✓ Exported ${a.download} (${Math.round(blob.size / 1024)} KB)!`);
        return true;
      } catch (err) {
        console.error('[FBXExplorer] GLB export failed:', err);
        this._setStatus(`GLB Export error: ${err.message}`);
        return false;
      }
    }

  _autoMapRigBones() {
      this.boneMap = {};
      this._reverseBoneMap = {};
      if (!this.fbxRoot) return this.boneMap;

      const candidates = [];
      const seen = new Set();
      const collect = (list) => {
        for (const item of list) {
          if (!item.name || seen.has(item.name)) continue;
          seen.add(item.name);
          candidates.push(item.name);
        }
      };
      collect(this.bones);

      // Fallback for non-skinned rigid robot rigs whose joints are Group/Object3D nodes
      if (candidates.length === 0) {
        this.fbxRoot.traverse((o) => {
          if (o !== this.fbxRoot && o.name && !seen.has(o.name)) {
            seen.add(o.name);
            candidates.push(o.name);
          }
        });
      }

      const norm = (s) => s
        .toLowerCase()
        .replace(/^mixamorig[:_]?/, '')
        .replace(/^(armature|rootnode|character\d+|bip\d+|def-|org-|mch-|jnt_|bone_)/, '')
        .replace(/[^a-z0-9]/g, '');

      const findMatch = (exactList, sideHint = null, keywordGroups = []) => {
        for (const ex of exactList) {
          const hit = candidates.find((c) => c === ex || norm(c) === norm(ex));
          if (hit) return hit;
        }
        for (const c of candidates) {
          const n = norm(c);
          if (sideHint === 'left' && !(n.includes('left') || n.endsWith('l') || n.startsWith('l'))) continue;
          if (sideHint === 'right' && !(n.includes('right') || n.endsWith('r') || n.startsWith('r'))) continue;
          for (const kw of keywordGroups) {
            if (n.includes(kw)) return c;
          }
        }
        return null;
      };

      const map = {
        pelvis: findMatch(['mixamorigHips', 'Hips', 'Pelvis'], null, ['hips', 'pelvis', 'rootjoint']),
        lumbar: findMatch(['mixamorigSpine', 'Spine', 'Spine0'], null, ['spine']),
        spine1: findMatch(['mixamorigSpine1', 'Spine1'], null, ['spine1']),
        thorax: findMatch(['mixamorigSpine2', 'Spine2', 'Chest', 'UpperChest'], null, ['upperchest', 'chest', 'spine2', 'thorax']),
        neck: findMatch(['mixamorigNeck', 'Neck'], null, ['neck']),
        head: findMatch(['mixamorigHead', 'Head'], null, ['head']),
        leftClavicle: findMatch(['mixamorigLeftShoulder', 'LeftShoulder', 'Clavicle_L'], 'left', ['clavicle', 'collar', 'shoulder']),
        leftShoulder: findMatch(['mixamorigLeftArm', 'LeftUpperArm', 'UpperArm_L'], 'left', ['upperarm', 'arm']),
        leftElbow: findMatch(['mixamorigLeftForeArm', 'LeftLowerArm', 'Forearm_L'], 'left', ['forearm', 'lowerarm', 'elbow']),
        leftWrist: findMatch(['mixamorigLeftHand', 'LeftHand', 'Hand_L'], 'left', ['hand', 'wrist']),
        rightClavicle: findMatch(['mixamorigRightShoulder', 'RightShoulder', 'Clavicle_R'], 'right', ['clavicle', 'collar', 'shoulder']),
        rightShoulder: findMatch(['mixamorigRightArm', 'RightUpperArm', 'UpperArm_R'], 'right', ['upperarm', 'arm']),
        rightElbow: findMatch(['mixamorigRightForeArm', 'RightLowerArm', 'Forearm_R'], 'right', ['forearm', 'lowerarm', 'elbow']),
        rightWrist: findMatch(['mixamorigRightHand', 'RightHand', 'Hand_R'], 'right', ['hand', 'wrist']),
        leftHip: findMatch(['mixamorigLeftUpLeg', 'LeftUpperLeg', 'Thigh_L'], 'left', ['upleg', 'upperleg', 'thigh', 'hip']),
        leftKnee: findMatch(['mixamorigLeftLeg', 'LeftLowerLeg', 'Shin_L', 'Calf_L'], 'left', ['lowerleg', 'calf', 'shin', 'knee', 'leg']),
        leftAnkle: findMatch(['mixamorigLeftFoot', 'LeftFoot', 'Foot_L'], 'left', ['foot', 'ankle']),
        leftToe: findMatch(['mixamorigLeftToeBase', 'LeftToes', 'Toe_L'], 'left', ['toe']),
        rightHip: findMatch(['mixamorigRightUpLeg', 'RightUpperLeg', 'Thigh_R'], 'right', ['upleg', 'upperleg', 'thigh', 'hip']),
        rightKnee: findMatch(['mixamorigRightLeg', 'RightLowerLeg', 'Shin_R', 'Calf_R'], 'right', ['lowerleg', 'calf', 'shin', 'knee', 'leg']),
        rightAnkle: findMatch(['mixamorigRightFoot', 'RightFoot', 'Foot_R'], 'right', ['foot', 'ankle']),
        rightToe: findMatch(['mixamorigRightToeBase', 'RightToes', 'Toe_R'], 'right', ['toe']),
      };

      if (!map.thorax && map.spine1) map.thorax = map.spine1;
      if (!map.thorax && map.lumbar) map.thorax = map.lumbar;

      this.boneMap = map;
      for (const [hKey, bName] of Object.entries(map)) {
        if (!bName) continue;
        const canonical = hKey === 'spine1' ? 'thorax'
          : hKey === 'leftClavicle' ? 'leftShoulder'
          : hKey === 'rightClavicle' ? 'rightShoulder'
          : hKey === 'leftToe' ? 'leftAnkle'
          : hKey === 'rightToe' ? 'rightAnkle'
          : hKey;
        if (!this._reverseBoneMap[bName]) this._reverseBoneMap[bName] = canonical;
      }
      return map;
    }

  async loadModelFromUrls(candidates, displayName, cacheKey = null) {
      const key = cacheKey || displayName;
      if (this._cachedModels.has(key)) {
        this._activateRecord(this._cachedModels.get(key));
        this._setStatus(`✓ Switched to cached ${displayName}.`);
        return true;
      }
      this._setStatus(`Loading ${displayName}...`);
      for (const url of candidates) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          const buf = await res.arrayBuffer();
          const basePath = url.slice(0, url.lastIndexOf('/') + 1);
          await this.loadFromArrayBuffer(buf, displayName, basePath, key);
          return true;
        } catch (_) {}
      }
      this._setStatus(`Could not fetch ${displayName}. Use 📂 File or drop file onto viewport.`);
      return false;
    }

  async loadDefaultXbot() {
      return this.loadModelFromUrls(
        ['./Xbot.glb', '/human/Xbot.glb', 'Xbot.glb'],
        'Xbot.glb',
        'femaleBot'
      );
    }

  _buildFingerCache() {
      const cache = {};
      if (!this.fbxRoot) return cache;
      for (const side of ['Left', 'Right']) {
        for (const fCap of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
          for (let n = 1; n <= 3; n++) {
            const key = `${side}${fCap}${n}`;
            const candidates = [
              `mixamorig${side}Hand${fCap}${n}`,
              `mixamorig:${side}Hand${fCap}${n}`,
              `${side}Hand${fCap}${n}`,
            ];
            for (const c of candidates) {
              const node = this.fbxRoot.getObjectByName(c);
              if (node) {
                cache[key] = node;
                break;
              }
            }
          }
        }
      }
      return cache;
    }

  _activateRecord(record) {
      if (!record) return;
      this._restoreShadingStates();

      for (const r of this._cachedModels.values()) {
        const isAct = r === record;
        if (r.modelGroup) r.modelGroup.visible = isAct && !this.hideFBX;
        if (r.skeletonHelper) r.skeletonHelper.visible = isAct && Boolean(this.showSkeleton) && !this.hideFBX;
      }

      this.activeModelKey = record.key;
      this.fileName = record.fileName;
      this.fbxRoot = record.fbxRoot;
      this.skeletonHelper = record.skeletonHelper;
      this.rawBounds = record.rawBounds;
      this.autoScale = record.autoScale;
      this.meshes = record.meshes;
      this.bones = record.bones;
      this.boneMap = record.boneMap;
      this._reverseBoneMap = record.reverseBoneMap;
      this._fingerBoneCache = record.fingerBoneCache;
      this._pickProxies = record.pickProxies || [];
      this._mixamoBindWorldQuats = record.mixamoBindWorldQuats;
      this._mixamoBindLocalPos = record.mixamoBindLocalPos;
      this._mixamoBindLocalQuats = record.mixamoBindLocalQuats;
      this._mixamoBindHipWorldPos = record.mixamoBindHipWorldPos;
      this._refAbductDeg = record.refAbductDeg;
      this.partStats = record.partStats;
      this._partMeshes = record.partMeshes;
      this.clips = record.clips;
      this.mixer = record.mixer;
      this.activeClipIdx = record.activeClipIdx;
      this.activeAction = record.activeAction;
      this.trackSummaries = record.trackSummaries;
      this._humanTposeWorldQuats = null;
      this.isolatedMeshName = null;
      this.isolatedPartBone = null;
      this.selectedBoneName = null;

      this._applyPlacement();
      if (this.controlMode === 'poseRobot') {
        this.syncFBXFromHuman();
      }
      this._applyShadingStates();
      this.human.gizmo?.refresh?.();
      this.human.ui?.syncFigureBar?.();
      this._refreshUI();
    }

  async switchFigure(figureKey) {
      this._ensureUpdateHook();
      if (figureKey === 'sculpted') {
        this.human.figureModel = 'sculpted';
        if (this.controlMode === 'dance') {
          this.setControlMode('poseRobot');
        }
        this.setDisplayBody('human');
        this.human.ui?.syncFigureBar?.();
        return true;
      }

      let ok = false;
      if (figureKey === 'femaleBot') ok = await this.loadDefaultXbot();
      else if (figureKey === 'highpolyBot') ok = await this.loadDefaultRobot();
      else ok = await this.loadDefaultSamba();
      if (!ok) return false;

      this.human.figureModel = figureKey;
      this.offsetX = 0;
      this.offsetZ = 0;
      this.setDisplayBody('robot');

      if (this.controlMode === 'dance') {
        if (this.clips.length > 0) {
          this._animDriverKey = this.activeModelKey;
          this.retargetToHuman(this._cachedModels.get(this.activeModelKey));
        } else {
          // Keep Samba driver running invisibly for static rigs like Highpoly robot.glb
          await this.setDanceActive(true);
        }
      } else {
        this.setControlMode('poseRobot');
      }
      this.human.ui?.syncFigureBar?.();
      return true;
    }

  async setDanceActive(enabled) {
      this._ensureUpdateHook();
      const want = Boolean(enabled);
      if (!want) {
        this._animDriverKey = null;
        if (this.controlMode === 'dance') {
          this.controlMode = 'poseRobot';
          this.driveHuman = false;
          this._savedHumanState = null;
          if (this.human.figureModel === 'sculpted') {
            this.setDisplayBody('human');
          } else {
            this.syncFBXFromHuman();
          }
        }
        this.human.ui?.syncFigureBar?.();
        this._refreshUI();
        return;
      }

      const activeFig = this.human.figureModel || 'sculpted';
      if (activeFig === 'sculpted') {
        if (!this._cachedModels.has('maleBot')) {
          const prevKey = this.activeModelKey;
          await this.loadDefaultSamba();
          if (prevKey && this._cachedModels.has(prevKey)) {
            this._activateRecord(this._cachedModels.get(prevKey));
          }
        }
        this._animDriverKey = 'maleBot';
        this.hideFBX = true;
        this.hideHuman = false;
        this.displayBody = 'human';
        this.human._hideParametricBody = false;
        this.human._refreshSelectedVisuals?.();
        if (this.containerGroup) this.containerGroup.visible = false;
      } else {
        const activeRec = this._cachedModels.get(this.activeModelKey);
        if (activeRec && activeRec.clips.length > 0) {
          this._animDriverKey = activeRec.key;
        } else {
          // Active robot (e.g. Highpoly robot.glb) has no clips — load SambaDancing.fbx invisibly as dance driver
          const keepKey = this.activeModelKey;
          if (!this._cachedModels.has('maleBot')) {
            await this.loadDefaultSamba();
            if (keepKey && this._cachedModels.has(keepKey)) {
              this._activateRecord(this._cachedModels.get(keepKey));
            }
          }
          this._animDriverKey = 'maleBot';
        }
        this.setDisplayBody('robot');
      }

      this.setControlMode('dance');
      this.human.ui?.syncFigureBar?.();
    }
  async loadDefaultRobot() {
      return this.loadModelFromUrls(
        ['./robot.glb', '/human/robot.glb', 'robot.glb'],
        'robot.glb',
        'highpolyBot'
      );
    }
  _mirrorGeometryX(srcGeo) {
      const geo = srcGeo.clone();
      const pos = geo.attributes.position;
      if (pos) {
        for (let i = 0; i < pos.count; i++) pos.setX(i, -pos.getX(i));
        pos.needsUpdate = true;
      }
      const norm = geo.attributes.normal;
      if (norm) {
        for (let i = 0; i < norm.count; i++) norm.setX(i, -norm.getX(i));
        norm.needsUpdate = true;
      }
      if (geo.attributes.tangent) {
        geo.deleteAttribute('tangent');
      }
      const idx = geo.index;
      if (idx) {
        const arr = idx.array;
        for (let i = 0; i < arr.length; i += 3) {
          const tmp = arr[i + 1];
          arr[i + 1] = arr[i + 2];
          arr[i + 2] = tmp;
        }
        idx.needsUpdate = true;
      } else if (pos) {
        for (let i = 0; i < pos.count; i += 3) {
          const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
          pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
          pos.setXYZ(i + 2, x1, y1, z1);
          if (norm) {
            const nx1 = norm.getX(i + 1), ny1 = norm.getY(i + 1), nz1 = norm.getZ(i + 1);
            norm.setXYZ(i + 1, norm.getX(i + 2), norm.getY(i + 2), norm.getZ(i + 2));
            norm.setXYZ(i + 2, nx1, ny1, nz1);
          }
        }
        pos.needsUpdate = true;
        if (norm) norm.needsUpdate = true;
      }
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      return geo;
    }

  _assembleHighpolyRobot(parsed) {
      const THREE = this.human.THREE;
      const hb = parsed.getObjectByName('Humanbot_Highpoly');
      if (!hb || !THREE) return parsed;

      parsed.updateMatrixWorld(true);

      // Discard incomplete/detached right-side group8 so we can mirror the intact armored left side cleanly
      const brokenRight = parsed.getObjectByName('group8');
      if (brokenRight && brokenRight.parent) {
        brokenRight.traverse((o) => {
          if (o.geometry) o.geometry.dispose?.();
        });
        brokenRight.parent.remove(brokenRight);
      }

      const P = {
        pelvis:     [0, 96.0, -1.0],
        lumbar:     [0, 108.0, -1.0],
        thorax:     [0, 126.0, -2.0],
        neck:       [0, 158.0, -4.5],
        head:       [0, 166.0, -2.0],
        leftArm:    [19.5, 146.5, -5.5],
        leftElb:    [40.0, 125.0, -8.5],
        leftWr:     [61.5, 102.0, -9.0],
        rightArm:   [-19.5, 146.5, -5.5],
        rightElb:   [-40.0, 125.0, -8.5],
        rightWr:    [-61.5, 102.0, -9.0],
        leftHip:    [13.0, 96.0, -1.0],
        leftKnee:   [13.0, 51.0, -3.0],
        leftAnkle:  [13.0, 10.0, -5.0],
        rightHip:   [-13.0, 96.0, -1.0],
        rightKnee:  [-13.0, 51.0, -3.0],
        rightAnkle: [-13.0, 10.0, -5.0],
      };

      const rigRoot = new THREE.Group();
      rigRoot.name = 'HighpolyRobot_Rigged';

      const mkJoint = (name, pos, parentPos) => {
        const g = new THREE.Group();
        g.name = name;
        g.position.set(pos[0] - parentPos[0], pos[1] - parentPos[1], pos[2] - parentPos[2]);
        return g;
      };

      const jHips = mkJoint('mixamorigHips', P.pelvis, [0, 0, 0]);
      const jSpine = mkJoint('mixamorigSpine', P.lumbar, P.pelvis);
      const jThorax = mkJoint('mixamorigSpine2', P.thorax, P.lumbar);
      const jNeck = mkJoint('mixamorigNeck', P.neck, P.thorax);
      const jHead = mkJoint('mixamorigHead', P.head, P.neck);

      const jLArm = mkJoint('mixamorigLeftArm', P.leftArm, P.thorax);
      const jLElb = mkJoint('mixamorigLeftForeArm', P.leftElb, P.leftArm);
      const jLWr = mkJoint('mixamorigLeftHand', P.leftWr, P.leftElb);

      const jRArm = mkJoint('mixamorigRightArm', P.rightArm, P.thorax);
      const jRElb = mkJoint('mixamorigRightForeArm', P.rightElb, P.rightArm);
      const jRWr = mkJoint('mixamorigRightHand', P.rightWr, P.rightElb);

      const jLHip = mkJoint('mixamorigLeftUpLeg', P.leftHip, P.pelvis);
      const jLKn = mkJoint('mixamorigLeftLeg', P.leftKnee, P.leftHip);
      const jLAn = mkJoint('mixamorigLeftFoot', P.leftAnkle, P.leftKnee);

      const jRHip = mkJoint('mixamorigRightUpLeg', P.rightHip, P.pelvis);
      const jRKn = mkJoint('mixamorigRightLeg', P.rightKnee, P.rightHip);
      const jRAn = mkJoint('mixamorigRightFoot', P.rightAnkle, P.rightKnee);

      rigRoot.add(jHips);
      jHips.add(jSpine, jLHip, jRHip);
      jSpine.add(jThorax);
      jThorax.add(jNeck, jLArm, jRArm);
      jNeck.add(jHead);
      jLArm.add(jLElb); jLElb.add(jLWr);
      jRArm.add(jRElb); jRElb.add(jRWr);
      jLHip.add(jLKn); jLKn.add(jLAn);
      jRHip.add(jRKn); jRKn.add(jRAn);

      const attachGroupMeshes = (srcNames, targetGroup, pivotCm, mirrorGroup = null, mirrorPivotCm = null) => {
        for (const sName of srcNames) {
          const grp = parsed.getObjectByName(sName);
          if (!grp) continue;
          const collected = [];
          grp.traverse((o) => { if (o.isMesh) collected.push(o); });
          for (const m of collected) {
            m.position.set(-pivotCm[0], -pivotCm[1], -pivotCm[2]);
            targetGroup.add(m);
            if (mirrorGroup && mirrorPivotCm) {
              const mGeo = this._mirrorGeometryX(m.geometry);
              const mMesh = new THREE.Mesh(mGeo, m.material);
              mMesh.name = `${m.name}_R`;
              mMesh.castShadow = true;
              mMesh.receiveShadow = true;
              mMesh.position.set(-mirrorPivotCm[0], -mirrorPivotCm[1], -mirrorPivotCm[2]);
              mirrorGroup.add(mMesh);
            }
          }
        }
      };

      attachGroupMeshes(['M_Pelvis_Hi', 'SK_Pelvis_Hi'], jHips, P.pelvis);
      attachGroupMeshes(['M_Torso_Hi', 'SK_Torso_Hi'], jSpine, P.lumbar);
      attachGroupMeshes(['M_Chest_Hi', 'SK_Chest_Hi'], jThorax, P.thorax);
      attachGroupMeshes(['SK_Head_Neck_Hi'], jNeck, P.neck);
      attachGroupMeshes(['M_Mask_Hi', 'M_Head_Hi', 'SK_Head_Hi'], jHead, P.head);

      attachGroupMeshes(['M_Arm_Upper_Hi', 'SK_Arm_Upper_Hi'], jLArm, P.leftArm, jRArm, P.rightArm);
      attachGroupMeshes(['M_Arm_Lower_Hi', 'SK_Arm_Lower_Hi'], jLElb, P.leftElb, jRElb, P.rightElb);
      attachGroupMeshes(['SK_Hand_Hi'], jLWr, P.leftWr, jRWr, P.rightWr);

      attachGroupMeshes(['SK_Leg_Upper_Hi', 'M_Leg_Upper_Hi2'], jLHip, P.leftHip, jRHip, P.rightHip);
      attachGroupMeshes(['M_Leg_Lower_Hi', 'SK_Leg_Lower_Hi'], jLKn, P.leftKnee, jRKn, P.rightKnee);
      attachGroupMeshes(['SK_Foot_Hi'], jLAn, P.leftAnkle, jRAn, P.rightAnkle);

      // Lightweight invisible proxy boxes for instant 0.1ms 3D raycast limb picking
      const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
      const pickProxies = [];
      const addProxy = (grp, humanJoint, sx, sy, sz, ox, oy, oz) => {
        const pm = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), proxyMat);
        pm.position.set(ox, oy, oz);
        pm.userData.isPickProxy = true;
        pm.userData.jointName = humanJoint;
        pm.userData.pickJointFn = () => humanJoint;
        grp.add(pm);
        pickProxies.push(pm);
      };

      addProxy(jHips, 'pelvis', 30, 22, 26, 0, 0, 0);
      addProxy(jSpine, 'lumbar', 26, 20, 24, 0, 8, 0);
      addProxy(jThorax, 'thorax', 40, 34, 34, 0, 18, -2);
      addProxy(jNeck, 'neck', 12, 14, 14, 0, 4, 0);
      addProxy(jHead, 'head', 20, 24, 22, 0, 10, 0);

      addProxy(jLArm, 'leftShoulder', 26, 28, 18, 10, -11, -2);
      addProxy(jLElb, 'leftElbow', 26, 28, 16, 11, -11, 0);
      addProxy(jLWr, 'leftWrist', 16, 20, 16, 4, -7, 0);

      addProxy(jRArm, 'rightShoulder', 26, 28, 18, -10, -11, -2);
      addProxy(jRElb, 'rightElbow', 26, 28, 16, -11, -11, 0);
      addProxy(jRWr, 'rightWrist', 16, 20, 16, -4, -7, 0);

      addProxy(jLHip, 'leftHip', 18, 46, 22, 0, -23, 0);
      addProxy(jLKn, 'leftKnee', 16, 42, 18, 0, -21, -2);
      addProxy(jLAn, 'leftAnkle', 14, 14, 28, 0, -5, 0);

      addProxy(jRHip, 'rightHip', 18, 46, 22, 0, -23, 0);
      addProxy(jRKn, 'rightKnee', 16, 42, 18, 0, -21, -2);
      addProxy(jRAn, 'rightAnkle', 14, 14, 28, 0, -5, 0);

      rigRoot.userData.pickProxies = pickProxies;
      rigRoot.userData.isAssembledHighpoly = true;
      rigRoot.animations = parsed.animations || [];
      return rigRoot;
    }

  _computeTposeWorldQuats(refAbduct = null) {
      const THREE = this.human.THREE;
      const D2R = Math.PI / 180;
      const lDeg = refAbduct?.left ?? this._refAbductDeg?.left ?? 90;
      const rDeg = refAbduct?.right ?? this._refAbductDeg?.right ?? 90;
      const qId = new THREE.Quaternion();
      const qL = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, lDeg * D2R, 'ZXY'));
      const qR = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -rDeg * D2R, 'ZXY'));

      return {
        pelvis: qId.clone(),
        lumbar: qId.clone(),
        thorax: qId.clone(),
        neck: qId.clone(),
        head: qId.clone(),
        leftShoulder: qL.clone(),
        leftElbow: qL.clone(),
        leftWrist: qL.clone(),
        rightShoulder: qR.clone(),
        rightElbow: qR.clone(),
        rightWrist: qR.clone(),
        leftHip: qId.clone(),
        leftKnee: qId.clone(),
        leftAnkle: qId.clone(),
        rightHip: qId.clone(),
        rightKnee: qId.clone(),
        rightAnkle: qId.clone(),
      };
    }

  resetModelPoseAndOffsets() {
      this.explodeAmount = 0;
      this.isolatedPartBone = null;
      this.isolatedMeshName = null;

      for (const rec of this._cachedModels.values()) {
        if (rec.activeAction) {
          rec.activeAction.stop();
        }
        if (rec.fbxRoot && rec.mixamoBindLocalPos) {
          for (const [bName, pos] of rec.mixamoBindLocalPos.entries()) {
            const node = rec.fbxRoot.getObjectByName(bName);
            if (node) node.position.copy(pos);
          }
        }
        if (rec.fbxRoot && rec.mixamoBindLocalQuats) {
          for (const [bName, q] of rec.mixamoBindLocalQuats.entries()) {
            const node = rec.fbxRoot.getObjectByName(bName);
            if (node) node.quaternion.copy(q);
          }
        }
        for (const entry of (rec.meshes || [])) {
          const m = entry.obj;
          if (m && !m.isSkinnedMesh && m.userData?._fbxRestPos) {
            m.position.copy(m.userData._fbxRestPos);
          }
        }
      }
    }
}

globalThis.FBXExplorer = FBXExplorer;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = FBXExplorer;
}