/**
 * Human
 * Parametric articulated 3D human rig with sphere-and-squircle joints,
 * pose presets, and both standalone viewer (Human.run) and drop-in (buildInto) modes.
 */
class Human {
  static get DEFAULT_PROPORTIONS() { return HumanPresets.DEFAULT_PROPORTIONS; }
  static get JOINT_LIMITS() { return HumanPresets.JOINT_LIMITS; }
  static get POSE_PRESETS() { return HumanPresets.POSE_PRESETS; }
  static get MATERIAL_PRESETS() { return HumanPresets.MATERIAL_PRESETS; }
  static get DEFAULT_SECTION_PROFILES() { return HumanPresets.DEFAULT_SECTION_PROFILES; }

  constructor(containerOrOpts = null) {
          const isOptsObj =
            containerOrOpts &&
            typeof containerOrOpts === 'object' &&
            !(containerOrOpts instanceof Element) &&
            typeof containerOrOpts.containerId !== 'string' &&
            !containerOrOpts.container &&
            !containerOrOpts.element;

          const opts = isOptsObj ? containerOrOpts : {};
          this.container = isOptsObj ? (opts.container || null) : containerOrOpts;
          this.loader = null;
          this._ownsLoader = false;
          this._editorAttached = false;
          this._keydownHandler = null;
          this.THREE = opts.THREE || null;

          this.proportions = { ...HumanPresets.DEFAULT_PROPORTIONS, ...(opts.proportions || {}) };
          this.sectionProfiles = HumanPresets.cloneSectionProfiles(
            opts.sectionProfiles || HumanPresets.DEFAULT_SECTION_PROFILES
          );
          this.headOptions = {
            ...(typeof HeadBuilder !== 'undefined' ? HeadBuilder.DEFAULT_HEAD_OPTIONS : {}),
            ...(opts.headOptions || {}),
          };
          this.torsoOptions = {
            ...(typeof TorsoBuilder !== 'undefined' ? TorsoBuilder.DEFAULT_TORSO_OPTIONS : {}),
            ...(opts.torsoOptions || {}),
          };
          if (typeof TorsoBezierSurface !== 'undefined') {
            if (opts.bezierTorso) {
              this.bezierTorsoSurface = opts.bezierTorso instanceof TorsoBezierSurface
                ? opts.bezierTorso
                : TorsoBezierSurface.fromCompactJSON(opts.bezierTorso);
            } else if (opts.bezierTorso !== false && !opts.torsoOptions) {
              this.bezierTorsoSurface = TorsoBezierSurface.createDefault();
            } else {
              this.bezierTorsoSurface = null;
            }
            if (opts.bezierHead) {
              this.bezierHeadSurface = opts.bezierHead instanceof TorsoBezierSurface
                ? opts.bezierHead
                : TorsoBezierSurface.fromCompactJSON(opts.bezierHead);
              if (this.bezierHeadSurface) this.bezierHeadSurface.meta.part = 'head';
            } else {
              this.bezierHeadSurface = null;
            }
          } else {
            this.bezierTorsoSurface = null;
            this.bezierHeadSurface = null;
          }
          this.handOptions = typeof HandBuilder !== 'undefined' && typeof HandBuilder.cloneHandOptions === 'function'
            ? HandBuilder.cloneHandOptions(opts.handOptions || {})
            : {
                ...(typeof HandBuilder !== 'undefined' ? HandBuilder.DEFAULT_HAND_OPTIONS : {}),
                ...(opts.handOptions || {}),
              };
          this.footOptions = {
            ...(typeof FootBuilder !== 'undefined' ? FootBuilder.DEFAULT_FOOT_OPTIONS : {}),
            ...(opts.footOptions || {}),
          };

          const initialPose = typeof opts.pose === 'string'
            ? (HumanPresets.POSE_PRESETS[opts.pose]?.joints || HumanPresets.POSE_PRESETS.contrapposto.joints)
            : (opts.pose || HumanPresets.POSE_PRESETS.contrapposto.joints);
          this.pose = HumanPresets.clonePose(initialPose);

          this.transformOptions = {
            position: { x: 0, y: 0, z: 0, ...(opts.position || {}) },
            orientation: { x: 0, y: 0, z: 0, ...(opts.orientation || {}) },
            scale: opts.scale !== undefined ? opts.scale : 1.0,
          };

          this.shapeOptions = {
            squareness: 0.30,
            jointScale: 0.86,
            unifiedTorso: true,
            showGizmo: true,
            highlightSelectedLimb: opts.viewerMode ? false : true,
            showJointSpheres: true,
            materialPreset: 'bronze',
            distinctJoints: true,
            showAxes: false,
            groundSnap: true,
            wireframeCage: false,
            wireframe: false,
            ...(opts.shapeOptions || {}),
          };

          this.ikEnabled = opts.ikEnabled !== undefined ? Boolean(opts.ikEnabled) : true;
          this.ikDragMode = opts.ikDragMode === 'axisGesture' ? 'axisGesture' : 'planeFlip';

          this.rootGroup = null;
          this.joints = {};
          this.jointSpheres = {};
          this.fingerJointSpheres = [];
          this.handRigs = {};
          this.jointAxes = {};
          this.segmentMeshes = [];
          this.unifiedTorsoMesh = null;
          this.wireCageMeshes = [];
          this.segmentGroups = {};
          this._explicitSelectedJoint = opts.selectedJoint;
          this.selectedJoint = opts.selectedJoint !== undefined ? opts.selectedJoint : (opts.viewerMode ? null : 'rightShoulder');
          this.selectedSection = 'upperArm';
          this.selectedDirection = 'outer';

          this.limbMaterial = null;
          this.selectedLimbMaterial = null;
          this.jointMaterial = null;
          this.highlightMaterial = null;
          this.wireCageMaterial = null;

          this.history = typeof HumanHistory !== 'undefined' ? new HumanHistory(this) : null;
          this.gizmo = null;
          this.inspector = null;
          this.torsoTweaker = null;
          this.ui = null;
          this.dialog = null;
          this._pointerDownPos = null;
          this._raycaster = null;
        }
  static async run(container) {
    const app = new Human(container);
    await app.start();
    return app;
  }

  async run(container) {
    if (container) this.container = container;
    await this.start();
    return this;
  }

  _clonePose(poseObj) {
    return HumanPresets.clonePose(poseObj);
  }

  _cloneSectionProfiles(src) {
    return HumanPresets.cloneSectionProfiles(src);
  }

  buildInto(THREE, parentObj) {
        this.THREE = THREE;
        if (!this.loader && !this._editorAttached && this._explicitSelectedJoint === undefined) {
          this.selectedJoint = null;
        }
        if (!this.rootGroup) {
          this.rootGroup = new THREE.Group();
          this.rootGroup.name = 'HumanRoot';
        }
        this.rootGroup.userData.humanInstance = this;
        if (parentObj && this.rootGroup.parent !== parentObj) {
          parentObj.add(this.rootGroup);
        }
        this._createMaterials();
        this._buildSkeleton();
        this.setTransform(this.transformOptions);
        this.applyPose();
        return this.rootGroup;
      }

  async start() {
        if (typeof DomBasics !== 'undefined' && typeof globalThis.makeElement === 'undefined') {
          DomBasics.run();
        }

        let host = this.container;
        if (typeof host === 'string') {
          host = document.getElementById(host);
        } else if (host && typeof host === 'object' && !(host instanceof Element)) {
          if (typeof host.containerId === 'string') {
            host = document.getElementById(host.containerId);
          } else if (host.container instanceof Element) {
            host = host.container;
          } else if (host.element instanceof Element) {
            host = host.element;
          }
        }

        if (!host || !host.style) {
          host = document.getElementById('app-container') || document.body;
        }
        this.container = host;

        host.innerHTML = '';
        host.style.position = 'relative';
        host.style.width = '100%';
        host.style.height = '100%';
        host.style.overflow = 'hidden';

        const canvasWrap = document.createElement('div');
        canvasWrap.id = 'human-canvas-container';
        Object.assign(canvasWrap.style, {
          position: 'absolute',
          inset: '0',
          width: '100%',
          height: '100%',
          background: 'radial-gradient(circle at 54% 38%, #202836 0%, #121720 62%, #0b0e14 100%)',
        });
        host.appendChild(canvasWrap);

        this._ownsLoader = true;
        this.loader = new ThreeJSLoader('human-canvas-container', {
          cameraPos: { x: 0.88, y: 1.16, z: 2.58 },
          enableControls: true,
          environment: false,
          lighting: true,
          fov: 40,
        });

        await this.loader.init(canvasWrap);
        this.THREE = this.loader.THREE;
        this._raycaster = new this.THREE.Raycaster();

        this._setupSceneExtras();
        this._ensureCameraWobble();
        this.buildInto(this.THREE, this.loader.scene);
        this.history?.initBaseline();
        this._bindViewportPicking(canvasWrap);
        this._bindKeyboardShortcuts();

        if (typeof globalThis.ViewDepth3D !== 'undefined' && this.loader?.renderer?.domElement && this.loader?.camera && this.loader?.controls) {
          this._cursorZoomCleanup = globalThis.ViewDepth3D.attachCursorZoom(this.loader.renderer.domElement, {
            THREE: this.THREE,
            camera: this.loader.camera,
            controls: this.loader.controls,
            domElement: this.loader.renderer.domElement
          });
        }

        canvasWrap.addEventListener('dragover', (e) => {
          if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
        });
        canvasWrap.addEventListener('drop', async (e) => {
          const file = e.dataTransfer?.files?.[0];
          if (!file) return;
          const lower = file.name.toLowerCase();
          if (!lower.endsWith('.fbx') && !lower.endsWith('.glb') && !lower.endsWith('.gltf')) return;
          e.preventDefault();
          const exp = this.openFBXExplorer(false);
          if (exp) await exp.loadFromFile(file);
        });

        if (typeof HumanUI !== 'undefined') {
          this.ui = new HumanUI(this);
          this.dialog = this.ui.build();
          const bar = this.ui?.uiRefs?.btnInspect?.parentElement;
          if (bar && typeof TorsoTweaker !== 'undefined' && typeof makeElement === 'function') {
            bar.appendChild(makeElement('button', {
              className: 'hu-btn',
              title: 'Open Temporary Torso / Butt Tweaker',
              onClick: () => this.openTorsoTweaker(),
            }, '🛠'));
          }
        }

        return this;
      }
  _setupSceneExtras() {
        const THREE = this.THREE;
        const { scene, renderer, controls } = this.loader;

        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMappingExposure = 1.08;

        if (THREE.PMREMGenerator) {
          const envScene = new THREE.Scene();
          const domeGeo = new THREE.SphereGeometry(12, 24, 16);
          const domeMat = new THREE.MeshBasicMaterial({ color: 0x161c26, side: THREE.BackSide });
          envScene.add(new THREE.Mesh(domeGeo, domeMat));

          const addSoftbox = (w, h, color, pos, lookAt) => {
            const g = new THREE.PlaneGeometry(w, h);
            const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
            const panel = new THREE.Mesh(g, m);
            panel.position.set(pos[0], pos[1], pos[2]);
            panel.lookAt(lookAt[0], lookAt[1], lookAt[2]);
            envScene.add(panel);
          };

          addSoftbox(8, 8, new THREE.Color(2.8, 2.7, 2.55), [0, 7.5, 0.5], [0, 0, 0]);
          addSoftbox(4.5, 6.0, new THREE.Color(2.6, 2.35, 2.05), [6.2, 3.2, 4.5], [0, 1, 0]);
          addSoftbox(4.0, 6.5, new THREE.Color(1.3, 1.7, 2.35), [-6.5, 2.8, 2.5], [0, 1, 0]);
          addSoftbox(5.0, 5.0, new THREE.Color(2.0, 2.2, 2.6), [-2.0, 4.0, -6.5], [0, 1, 0]);

          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileEquirectangularShader();
          const envRT = pmrem.fromScene(envScene, 0.038);
          scene.environment = envRT.texture;
          this.loader._envTexture = envRT.texture;

          envScene.traverse((obj) => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) obj.material.dispose();
          });
          pmrem.dispose();
        }

        if (controls) {
          controls.target.set(0, 0.92, 0);
          controls.minDistance = 0.45;
          controls.maxDistance = 8.0;
          controls.maxPolarAngle = Math.PI * 0.52;
          controls.update();
        }

        const shadowKey = new THREE.DirectionalLight(0xfff6e8, 0.95);
        shadowKey.position.set(2.2, 4.2, 2.8);
        shadowKey.castShadow = true;
        shadowKey.shadow.mapSize.width = 1024;
        shadowKey.shadow.mapSize.height = 1024;
        shadowKey.shadow.camera.near = 0.5;
        shadowKey.shadow.camera.far = 12;
        const d = 1.6;
        shadowKey.shadow.camera.left = -d;
        shadowKey.shadow.camera.right = d;
        shadowKey.shadow.camera.top = d;
        shadowKey.shadow.camera.bottom = -d;
        shadowKey.shadow.bias = -0.0005;
        scene.add(shadowKey);

        const rimLight = new THREE.DirectionalLight(0xa8ccf5, 0.65);
        rimLight.position.set(-2.2, 2.8, -2.6);
        scene.add(rimLight);

        const floorGeo = new THREE.CircleGeometry(3.2, 64);
        const floorMat = new THREE.ShadowMaterial({ opacity: 0.38 });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        floor.userData.isPickable = false;
        scene.add(floor);

        const plinthGeo = new THREE.RingGeometry(0.48, 0.50, 64);
        const plinthMat = new THREE.MeshBasicMaterial({
          color: 0x4b5c73,
          transparent: true,
          opacity: 0.32,
          side: THREE.DoubleSide,
        });
        const plinth = new THREE.Mesh(plinthGeo, plinthMat);
        plinth.rotation.x = -Math.PI / 2;
        plinth.position.y = 0.0015;
        plinth.userData.isPickable = false;
        scene.add(plinth);

        const grid = new THREE.PolarGridHelper(2.2, 12, 6, 64, 0x354252, 0x1e2631);
        grid.position.y = 0.001;
        grid.userData.isPickable = false;
        scene.add(grid);

        this.rootGroup = new THREE.Group();
        this.rootGroup.name = 'HumanRoot';
        scene.add(this.rootGroup);
      }
  _createMaterials() {
        const THREE = this.THREE;
        const preset = HumanPresets.MATERIAL_PRESETS[this.shapeOptions.materialPreset] || HumanPresets.MATERIAL_PRESETS.mannequin;
        const distinct = this.shapeOptions.distinctJoints;

        this.limbMaterial = new THREE.MeshPhysicalMaterial();
        this._applyMaterialConfig(this.limbMaterial, {
          color: preset.limbColor,
          roughness: preset.limbRoughness,
          metalness: preset.limbMetalness,
          clearcoat: preset.limbClearcoat,
          clearcoatRoughness: preset.limbClearcoatRoughness,
          sheen: preset.limbSheen,
          sheenColor: preset.limbSheenColor,
          envMapIntensity: preset.envMapIntensity,
        });

        const limbTint = new THREE.Color(preset.limbColor).lerp(new THREE.Color(0x58a6ff), 0.28);
        this.selectedLimbMaterial = new THREE.MeshPhysicalMaterial({
          color: limbTint,
          emissive: 0x1a4980,
          emissiveIntensity: 0.24,
          roughness: Math.max(0.15, preset.limbRoughness - 0.08),
          metalness: preset.limbMetalness,
          clearcoat: Math.min(1, preset.limbClearcoat + 0.12),
          clearcoatRoughness: 0.20,
          envMapIntensity: preset.envMapIntensity || 1.0,
          wireframe: this.shapeOptions.wireframe,
        });

        this.jointMaterial = new THREE.MeshPhysicalMaterial();
        this._applyMaterialConfig(this.jointMaterial, {
          color: distinct ? preset.jointColor : preset.limbColor,
          roughness: distinct ? preset.jointRoughness : preset.limbRoughness,
          metalness: distinct ? preset.jointMetalness : preset.limbMetalness,
          clearcoat: distinct ? 0.24 : preset.limbClearcoat,
          clearcoatRoughness: 0.22,
          sheen: distinct ? 0 : preset.limbSheen,
          sheenColor: preset.limbSheenColor,
          envMapIntensity: preset.envMapIntensity,
        });

        this.highlightMaterial = new THREE.MeshPhysicalMaterial({
          color: 0x58a6ff,
          emissive: 0x1a4d8f,
          emissiveIntensity: 0.55,
          roughness: 0.22,
          metalness: 0.35,
          wireframe: this.shapeOptions.wireframe,
        });

        this.wireCageMaterial = new THREE.MeshBasicMaterial({
          color: 0x79c0ff,
          wireframe: true,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
      }

  _updateMaterials() {
        const THREE = this.THREE;
        const preset = HumanPresets.MATERIAL_PRESETS[this.shapeOptions.materialPreset] || HumanPresets.MATERIAL_PRESETS.mannequin;
        const distinct = this.shapeOptions.distinctJoints;

        this._applyMaterialConfig(this.limbMaterial, {
          color: preset.limbColor,
          roughness: preset.limbRoughness,
          metalness: preset.limbMetalness,
          clearcoat: preset.limbClearcoat,
          clearcoatRoughness: preset.limbClearcoatRoughness,
          sheen: preset.limbSheen,
          sheenColor: preset.limbSheenColor,
          envMapIntensity: preset.envMapIntensity,
        });

        if (this.selectedLimbMaterial) {
          const limbTint = new THREE.Color(preset.limbColor).lerp(new THREE.Color(0x58a6ff), 0.28);
          this.selectedLimbMaterial.color.copy(limbTint);
          this.selectedLimbMaterial.roughness = Math.max(0.15, preset.limbRoughness - 0.08);
          this.selectedLimbMaterial.metalness = preset.limbMetalness;
          this.selectedLimbMaterial.clearcoat = Math.min(1, preset.limbClearcoat + 0.12);
          this.selectedLimbMaterial.envMapIntensity = preset.envMapIntensity || 1.0;
          this.selectedLimbMaterial.wireframe = this.shapeOptions.wireframe;
          this.selectedLimbMaterial.needsUpdate = true;
        }

        this._applyMaterialConfig(this.jointMaterial, {
          color: distinct ? preset.jointColor : preset.limbColor,
          roughness: distinct ? preset.jointRoughness : preset.limbRoughness,
          metalness: distinct ? preset.jointMetalness : preset.limbMetalness,
          clearcoat: distinct ? 0.24 : preset.limbClearcoat,
          clearcoatRoughness: 0.22,
          sheen: distinct ? 0 : preset.limbSheen,
          sheenColor: preset.limbSheenColor,
          envMapIntensity: preset.envMapIntensity,
        });

        this.highlightMaterial.wireframe = this.shapeOptions.wireframe;
        this._syncWireframeOverlays();
      }
  _disposeObject(obj) {
    if (!obj) return;
    obj.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
    });
  }

  _makeJointPivot(name, sphereRadius) {
        const THREE = this.THREE;
        const group = new THREE.Group();
        group.name = `joint_${name}`;

        const r = Math.max(0.008, sphereRadius * this.shapeOptions.jointScale);
        const geo = new THREE.SphereGeometry(r, 24, 18);
        const sphere = new THREE.Mesh(geo, this.jointMaterial);
        sphere.castShadow = true;
        sphere.receiveShadow = true;
        sphere.visible = this.shapeOptions.showJointSpheres;
        sphere.userData.jointName = name;
        group.add(sphere);

        const axes = new THREE.AxesHelper(Math.max(0.09, r * 2.4));
        axes.visible = Boolean(this.shapeOptions.showAxes);
        axes.userData.isPickable = false;
        group.add(axes);

        this.joints[name] = group;
        this.jointSpheres[name] = sphere;
        this.jointAxes[name] = axes;

        return group;
      }

  _makeProfiledSegment(sectionKey, yJointTop, yJointBot, xSign = 1, jointName = null, geoOpts = {}) {
      const THREE = this.THREE;
      const sec = this.sectionProfiles[sectionKey];
      const d = sec.directions;

      const dirs = xSign >= 0
        ? { posX: d.outer, negX: d.inner, posZ: d.front, negZ: d.back }
        : { posX: d.inner, negX: d.outer, posZ: d.front, negZ: d.back };

      const sqOff = sec.squarenessOffset || 0;
      const effectiveSq = sqOff <= -0.95
        ? 0
        : Math.max(0, Math.min(1, this.shapeOptions.squareness + sqOff * 0.55));

      const geo = SquircleSurface.createProfiledSquircleGeometry(THREE, {
        yJointTop,
        yJointBot,
        sectionCfg: sec,
        directions: dirs,
        squareness: effectiveSq,
        radialSegments: geoOpts.radialSegments || 32,
        capSamples: geoOpts.capSamples || 8,
        shaftSamples: geoOpts.shaftSamples || 14,
      });

      const mesh = new THREE.Mesh(geo, this.limbMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (jointName) mesh.userData.jointName = jointName;
      this.segmentMeshes.push(mesh);
      return mesh;
    }
  _getSectionLengthForPreview(sectionKey) {
    const p = this.proportions;
    switch (sectionKey) {
      case 'upperArm': return p.upperArmLength;
      case 'forearm': return p.forearmLength;
      case 'hand': return p.handLength;
      case 'thigh': return p.thighLength;
      case 'shin': return p.shinLength;
      case 'foot': return p.footLength;
      case 'pelvis': return p.pelvisHeight * 0.7;
      case 'lumbar': return p.lumbarLength;
      case 'thorax': return p.thoraxLength;
      case 'neck': return p.neckLength;
      case 'head': return p.headHeight;
      default: return 0.30;
    }
  }

  _buildSkeleton() {
      const p = this.proportions;

      while (this.rootGroup.children.length > 0) {
        const child = this.rootGroup.children[0];
        this._disposeObject(child);
        this.rootGroup.remove(child);
      }
      this.joints = {};
      this.jointSpheres = {};
      this.fingerJointSpheres = [];
      this.handRigs = {};
      this.forearmMeshes = {};
      this.jointAxes = {};
      this.segmentMeshes = [];
      this.unifiedTorsoMesh = null;
      this.segmentGroups = {};

      const registerSeg = (mesh, jointName) => {
        mesh.userData.jointName = jointName;
        this.segmentMeshes.push(mesh);
        return mesh;
      };

      const pelvis = this._makeJointPivot('pelvis', p.spineRadius * 0.9);
      this.rootGroup.add(pelvis);

      const lumbar = this._makeJointPivot('lumbar', p.spineRadius * 0.9);
      lumbar.position.set(0, p.pelvisHeight * 0.55, 0);
      pelvis.add(lumbar);

      const thorax = this._makeJointPivot('thorax', p.spineRadius * 0.9);
      thorax.position.set(0, p.lumbarLength, 0);
      lumbar.add(thorax);

      const useUnifiedTorso =
        this.shapeOptions.unifiedTorso !== false &&
        typeof TorsoBuilder !== 'undefined' &&
        typeof TorsoBuilder.buildUnifiedTorso === 'function';

      if (useUnifiedTorso) {
        const torsoMesh = TorsoBuilder.buildUnifiedTorso(this.THREE, this);
        this.unifiedTorsoMesh = torsoMesh;
        this.segmentMeshes.push(torsoMesh);
        pelvis.add(torsoMesh);
      } else {
        const pelvisBlock = typeof TorsoBuilder !== 'undefined'
          ? registerSeg(TorsoBuilder.buildPelvisMesh(this.THREE, this), 'pelvis')
          : this._makeProfiledSegment('pelvis', p.pelvisHeight * 0.55, -p.pelvisHeight * 0.15, 1, 'pelvis');
        pelvis.add(pelvisBlock);

        const lumbarMesh = typeof TorsoBuilder !== 'undefined'
          ? registerSeg(TorsoBuilder.buildLumbarMesh(this.THREE, this), 'lumbar')
          : this._makeProfiledSegment('lumbar', p.lumbarLength, 0, 1, 'lumbar');
        lumbar.add(lumbarMesh);

        const thoraxMesh = typeof TorsoBuilder !== 'undefined'
          ? registerSeg(TorsoBuilder.buildThoraxMesh(this.THREE, this), 'thorax')
          : this._makeProfiledSegment('thorax', p.thoraxLength, 0, 1, 'thorax');
        thorax.add(thoraxMesh);
      }

      const neck = this._makeJointPivot('neck', p.neckRadius * 1.0);
      neck.position.set(0, p.thoraxLength, 0);
      thorax.add(neck);

      const neckLean = 0.08;
      const neckMesh = this._makeProfiledSegment('neck', p.neckLength, 0, 1, 'neck');
      neckMesh.rotation.x = neckLean;
      neck.add(neckMesh);

      const head = this._makeJointPivot('head', p.neckRadius * 0.9);
      head.position.set(0, p.neckLength * Math.cos(neckLean), p.neckLength * Math.sin(neckLean));
      neck.add(head);

      if (typeof HeadBuilder !== 'undefined') {
        const headMesh = registerSeg(HeadBuilder.buildHeadMesh(this.THREE, this), 'head');
        head.add(headMesh);
      } else {
        const headMesh = this._makeProfiledSegment('head', p.headHeight, 0, 1, 'head');
        headMesh.position.z = p.headDepth * 0.08;
        head.add(headMesh);
      }

      this._buildArm('right', -1, thorax);
      this._buildArm('left', 1, thorax);
      this._buildLeg('right', -1, pelvis);
      this._buildLeg('left', 1, pelvis);

      this.applySculptEdits();
      this._refreshSelectedVisuals();
    }

  _buildArm(side, xSign, parentThorax) {
      const p = this.proportions;

      const shoulderName = `${side}Shoulder`;
      const elbowName = `${side}Elbow`;
      const wristName = `${side}Wrist`;

      const shoulder = this._makeJointPivot(shoulderName, p.shoulderRadius);
      shoulder.position.set(xSign * (p.shoulderWidth * 0.5), p.thoraxLength, 0);
      parentThorax.add(shoulder);

      const upperArm = this._makeProfiledSegment('upperArm', 0, -p.upperArmLength, xSign, shoulderName);
      shoulder.add(upperArm);

      const elbow = this._makeJointPivot(elbowName, p.elbowRadius);
      elbow.position.set(0, -p.upperArmLength, 0);
      shoulder.add(elbow);

      const forearm = this._makeProfiledSegment('forearm', 0, -p.forearmLength, xSign, elbowName, { shaftSamples: 22 });
      forearm.userData.restPositions = new Float32Array(forearm.geometry.attributes.position.array);
      forearm.userData.forearmLength = p.forearmLength;
      forearm.userData.xSign = xSign;
      this.forearmMeshes = this.forearmMeshes || {};
      this.forearmMeshes[side] = forearm;
      elbow.add(forearm);

      const wrist = this._makeJointPivot(wristName, p.wristRadius);
      wrist.position.set(0, -p.forearmLength, 0);
      elbow.add(wrist);

      if (typeof HandBuilder !== 'undefined') {
        const hand = HandBuilder.buildHandMesh(this.THREE, this, xSign);
        if (hand.isMesh) {
          hand.userData.jointName = wristName;
          this.segmentMeshes.push(hand);
        } else {
          hand.traverse((obj) => {
            if (!obj.isMesh) return;
            if (obj.userData.isFingerJointSphere) {
              obj.userData.jointName = obj.userData.jointName || wristName;
              this.fingerJointSpheres.push(obj);
            } else if (!obj.userData.isWireCage) {
              obj.userData.jointName = obj.userData.jointName || wristName;
              this.segmentMeshes.push(obj);
            }
          });
          if (hand.userData?.handRig) {
            this.handRigs[side] = hand.userData.handRig;
          }
        }
        wrist.add(hand);
      } else {
        const hand = this._makeProfiledSegment('hand', 0, -p.handLength, xSign, wristName);
        wrist.add(hand);
      }
    }
  _buildLeg(side, xSign, parentPelvis) {
      const p = this.proportions;

      const hipName = `${side}Hip`;
      const kneeName = `${side}Knee`;
      const ankleName = `${side}Ankle`;

      const hip = this._makeJointPivot(hipName, p.hipRadius);
      hip.position.set(xSign * (p.pelvisWidth * 0.5), 0, 0);
      parentPelvis.add(hip);

      const thigh = this._makeProfiledSegment('thigh', 0, -p.thighLength, xSign, hipName);
      hip.add(thigh);

      const knee = this._makeJointPivot(kneeName, p.kneeRadius);
      knee.position.set(0, -p.thighLength, 0);
      hip.add(knee);

      const shin = this._makeProfiledSegment('shin', 0, -p.shinLength, xSign, kneeName);
      knee.add(shin);

      const ankle = this._makeJointPivot(ankleName, p.ankleRadius);
      ankle.position.set(0, -p.shinLength, 0);
      knee.add(ankle);

      if (typeof FootBuilder !== 'undefined') {
        const footMesh = FootBuilder.buildFootMesh(this.THREE, this, xSign);
        footMesh.userData.jointName = ankleName;
        this.segmentMeshes.push(footMesh);
        ankle.add(footMesh);
      } else {
        const footMesh = this._makeProfiledSegment('foot', p.footLength * 0.76, -p.footLength * 0.24, xSign, ankleName);
        footMesh.rotation.x = Math.PI / 2;
        footMesh.position.set(0, -p.footHeight * 0.54, 0);
        ankle.add(footMesh);
      }
    }

  _refreshSelectedVisuals() {
        const hideBody = Boolean(this._hideParametricBody);
        const highlightLimb = this.shapeOptions.highlightSelectedLimb !== false;
        const sel = this.selectedJoint;
        const isTorsoSel = sel ? ['pelvis', 'lumbar', 'thorax'].includes(sel) : false;
        const showAllAxes = Boolean(this.shapeOptions.showAxes);
        for (const [name, sphere] of Object.entries(this.jointSpheres)) {
          sphere.visible = !hideBody && this.shapeOptions.showJointSpheres;
          sphere.material = sel && name === sel ? this.highlightMaterial : this.jointMaterial;
          if (this.jointAxes[name]) {
            this.jointAxes[name].visible = !hideBody && showAllAxes;
          }
        }
        for (const sphere of (this.fingerJointSpheres || [])) {
          sphere.visible = !hideBody && this.shapeOptions.showJointSpheres;
          sphere.material = (sel && highlightLimb && sphere.userData.jointName === sel)
            ? this.highlightMaterial
            : this.jointMaterial;
        }
        for (const mesh of this.segmentMeshes) {
          mesh.visible = !hideBody;
          const isSelected = Boolean(sel) && highlightLimb && (
            mesh.userData.isUnifiedTorso ? isTorsoSel : mesh.userData.jointName === sel
          );
          mesh.material = isSelected && this.selectedLimbMaterial ? this.selectedLimbMaterial : this.limbMaterial;
        }
        this._syncWireframeOverlays();
      }

  applyPose() {
        const D2R = Math.PI / 180;
        const j = this.joints;
        const pose = this.pose;

        if (j.pelvis && pose.pelvis) {
          j.pelvis.rotation.set(pose.pelvis.x * D2R, pose.pelvis.y * D2R, pose.pelvis.z * D2R, 'YXZ');
        }
        if (j.lumbar && pose.lumbar) {
          j.lumbar.rotation.set(pose.lumbar.x * D2R, pose.lumbar.y * D2R, pose.lumbar.z * D2R, 'YXZ');
        }
        if (j.thorax && pose.thorax) {
          j.thorax.rotation.set(pose.thorax.x * D2R, pose.thorax.y * D2R, pose.thorax.z * D2R, 'YXZ');
        }
        if (j.neck && pose.neck) {
          j.neck.rotation.set(pose.neck.x * D2R, pose.neck.y * D2R, pose.neck.z * D2R, 'YXZ');
        }
        if (j.head && pose.head) {
          j.head.rotation.set(pose.head.x * D2R, pose.head.y * D2R, pose.head.z * D2R, 'YXZ');
        }

        const applyArm = (side, xSign) => {
          const sh = j[`${side}Shoulder`];
          const shP = pose[`${side}Shoulder`];
          if (sh && shP) {
            sh.rotation.set(-shP.flex * D2R, xSign * shP.twist * D2R, xSign * shP.abduct * D2R, 'ZXY');
          }
          const el = j[`${side}Elbow`];
          const elP = pose[`${side}Elbow`] || {};
          if (el) {
            el.rotation.set(-(elP.flex || 0) * D2R, 0, 0, 'XYZ');
          }
          this._updateForearmTwist(side);

          const wr = j[`${side}Wrist`];
          const wrP = pose[`${side}Wrist`] || {};
          if (wr) {
            const totalTwistDeg = (elP.twist || 0) + (wrP.twist || 0);
            wr.rotation.set(-(wrP.flex || 0) * D2R, xSign * totalTwistDeg * D2R, xSign * (wrP.deviate || 0) * D2R, 'YXZ');
          }
        };
        applyArm('right', -1);
        applyArm('left', 1);

        if (this.handRigs && typeof HandBuilder !== 'undefined' && typeof HandBuilder.applyHandPose === 'function') {
          for (const [side, rig] of Object.entries(this.handRigs)) {
            const effOpts = typeof HandBuilder.getSideHandOptions === 'function'
              ? HandBuilder.getSideHandOptions(this.handOptions, side)
              : this.handOptions;
            HandBuilder.applyHandPose(rig, effOpts);
          }
        }

        const applyLeg = (side, xSign) => {
          const hip = j[`${side}Hip`];
          const hipP = pose[`${side}Hip`];
          if (hip && hipP) {
            hip.rotation.set(-hipP.flex * D2R, xSign * hipP.twist * D2R, xSign * hipP.abduct * D2R, 'ZXY');
          }
          const knee = j[`${side}Knee`];
          const kneeP = pose[`${side}Knee`];
          if (knee && kneeP) {
            knee.rotation.set(kneeP.flex * D2R, 0, 0, 'XYZ');
          }
          const ankle = j[`${side}Ankle`];
          const ankleP = pose[`${side}Ankle`];
          if (ankle && ankleP) {
            ankle.rotation.set(-ankleP.flex * D2R, xSign * ankleP.twist * D2R, xSign * ankleP.roll * D2R, 'YXZ');
          }
        };
        applyLeg('right', -1);
        applyLeg('left', 1);

        if (this.unifiedTorsoMesh && typeof TorsoBuilder !== 'undefined') {
          TorsoBuilder.updateUnifiedTorsoPose(this.THREE, this);
        }

        this._snapToGround();
        if (this.fbxExplorer && !this._isRetargetingFromFBX && this.fbxExplorer.isSyncingFromHuman?.()) {
          this.fbxExplorer.syncFBXFromHuman();
        }
        if (this.gizmo && !this.gizmo.dragState) {
          this.gizmo.refresh();
        }
      }
  _snapToGround() {
        if (!this.joints.pelvis || !this.rootGroup) return;
        if (!this.shapeOptions.groundSnap) {
          this.joints.pelvis.position.set(0, this.proportions.thighLength + this.proportions.shinLength + this.proportions.footHeight, 0);
          return;
        }

        const THREE = this.THREE;
        this.joints.pelvis.position.set(0, 0, 0);

        // Compute ankle min.y purely in rootGroup-local space so tilted/rotated humans stay anchored at rootGroup.position
        const savedPos = this.rootGroup.position.clone();
        const savedQuat = this.rootGroup.quaternion.clone();
        const savedScale = this.rootGroup.scale.clone();

        this.rootGroup.position.set(0, 0, 0);
        this.rootGroup.quaternion.identity();
        this.rootGroup.scale.set(1, 1, 1);
        this.rootGroup.updateMatrixWorld(true);

        const box = new THREE.Box3();
        if (this.joints.rightAnkle) box.expandByObject(this.joints.rightAnkle);
        if (this.joints.leftAnkle) box.expandByObject(this.joints.leftAnkle);

        if (!box.isEmpty()) {
          this.joints.pelvis.position.y = -box.min.y;
        }

        this.rootGroup.position.copy(savedPos);
        this.rootGroup.quaternion.copy(savedQuat);
        this.rootGroup.scale.copy(savedScale);
        this.rootGroup.updateMatrixWorld(true);
      }
  setProportions(newProps = {}) {
      Object.assign(this.proportions, newProps);
      this._rebuildAndSync();
    }
  getProportions() {
    return { ...this.proportions };
  }

  setPosePreset(presetKey) {
      const preset = HumanPresets.POSE_PRESETS[presetKey];
      if (!preset) return;
      this.history?.pushSnapshot();
      this.pose = HumanPresets.clonePose(preset.joints);
      this.applyPose();
      this.ui?.syncValues();
    }

  selectJoint(jointName) {
      if (!jointName) {
        this.deselectJoint();
        return;
      }
      if (!this.joints[jointName]) return;
      this.selectedJoint = jointName;
      this._refreshSelectedVisuals();
      if (this.gizmo) {
        this.gizmo.onJointSelected(jointName);
      }
      this.ui?.syncValues();
    }
  _bindViewportPicking(canvasWrap) {
      if (typeof RotationGizmo !== 'undefined') {
        this.gizmo = new RotationGizmo(this);
        this.gizmo.init(this.THREE, this.loader.scene, canvasWrap);
        this.ui?.syncAxisPills?.();
        return;
      }

      canvasWrap.addEventListener('pointerdown', (e) => {
        this._pointerDownPos = { x: e.clientX, y: e.clientY };
      });

      canvasWrap.addEventListener('pointerup', (e) => {
        if (!this._pointerDownPos) return;
        const dx = e.clientX - this._pointerDownPos.x;
        const dy = e.clientY - this._pointerDownPos.y;
        this._pointerDownPos = null;
        if (dx * dx + dy * dy > 25) return;

        const rect = canvasWrap.getBoundingClientRect();
        const ndc = {
          x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
          y: -((e.clientY - rect.top) / rect.height) * 2 + 1,
        };
        this._raycaster.setFromCamera(ndc, this.loader.camera);
        const targets = [
          ...Object.values(this.jointSpheres),
          ...this.segmentMeshes,
        ];
        const hits = this._raycaster.intersectObjects(targets, false);
        if (hits.length > 0 && hits[0].object.userData.jointName) {
          this.selectJoint(hits[0].object.userData.jointName);
        }
      });
    }

  setHeadOptions(newOpts = {}) {
        this.bezierHeadSurface = null;
        Object.assign(this.headOptions, newOpts);
        this._rebuildAndSync();
      }
  setTorsoOptions(newOpts = {}) {
        this.bezierTorsoSurface = null;
        Object.assign(this.torsoOptions, newOpts);
        this._rebuildAndSync();
      }
  setHandOptions(newOpts = {}, side = 'both') {
        const poseKeys = new Set([
          'fingerCurl',
          'fingerSpread',
          'thumbSpread',
          'thumbCurl',
          'thumbOpposition',
          'fingerCurls',
        ]);
        const keys = Object.keys(newOpts);

        if (side === 'left' || side === 'right') {
          const prevOv = this.handOptions[side] || {};
          const nextOv = { ...prevOv };
          if (newOpts.fingerCurls) {
            const baseCurls = prevOv.fingerCurls || this.handOptions.fingerCurls || {};
            nextOv.fingerCurls = { ...baseCurls, ...newOpts.fingerCurls };
            const rest = { ...newOpts };
            delete rest.fingerCurls;
            Object.assign(nextOv, rest);
          } else {
            Object.assign(nextOv, newOpts);
          }
          this.handOptions[side] = nextOv;
        } else {
          const clearKeysFromSide = (s) => {
            const ov = this.handOptions[s];
            if (!ov) return;
            for (const k of keys) {
              if (k === 'fingerCurls' && ov.fingerCurls && newOpts.fingerCurls) {
                for (const fk of Object.keys(newOpts.fingerCurls)) {
                  delete ov.fingerCurls[fk];
                }
                if (Object.keys(ov.fingerCurls).length === 0) delete ov.fingerCurls;
              } else {
                delete ov[k];
              }
            }
            if (Object.keys(ov).length === 0) this.handOptions[s] = null;
          };
          clearKeysFromSide('left');
          clearKeysFromSide('right');

          if (newOpts.fingerCurls) {
            this.handOptions.fingerCurls = {
              ...(this.handOptions.fingerCurls || {}),
              ...newOpts.fingerCurls,
            };
            const rest = { ...newOpts };
            delete rest.fingerCurls;
            Object.assign(this.handOptions, rest);
          } else {
            Object.assign(this.handOptions, newOpts);
          }
        }

        const targetSides = (side === 'left' || side === 'right') ? [side] : ['left', 'right'];
        const isPoseOnly = keys.length > 0 && keys.every((k) => poseKeys.has(k));
        const allTargetAreFull = targetSides.every((s) => {
          const eff = typeof HandBuilder !== 'undefined' && typeof HandBuilder.getSideHandOptions === 'function'
            ? HandBuilder.getSideHandOptions(this.handOptions, s)
            : this.handOptions;
          return eff.handStyle !== 'mitten' && Boolean(this.handRigs?.[s]);
        });

        if (
          isPoseOnly &&
          allTargetAreFull &&
          typeof HandBuilder !== 'undefined' &&
          typeof HandBuilder.applyHandPose === 'function'
        ) {
          for (const s of targetSides) {
            const eff = HandBuilder.getSideHandOptions(this.handOptions, s);
            HandBuilder.applyHandPose(this.handRigs[s], eff);
          }
          if (this.fbxExplorer && !this._isRetargetingFromFBX && this.fbxExplorer.isSyncingFromHuman?.()) {
            this.fbxExplorer.syncFBXFromHuman();
          }
          this.gizmo?.refreshFingerHandles?.();
          this.inspector?.redrawOverlay?.();
          this.ui?.syncValues();
          return;
        }

        this._rebuildAndSync();
      }
  setFootOptions(newOpts = {}) {
      Object.assign(this.footOptions, newOpts);
      this._rebuildAndSync();
    }

  _bindKeyboardShortcuts() {
          if (this._kbBound) return;
          this._kbBound = true;
          this._keydownHandler = (e) => {
            if (!this._ownsLoader && !this._editorAttached) return;
            if (!this.rootGroup || !this.rootGroup.parent) return;
            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (e.key === 'Escape') {
              if (this.gizmo) this.deselectJoint();
              return;
            }
            if (!this.history) return;
            const mod = e.metaKey || e.ctrlKey;
            if (!mod) return;
            const key = e.key.toLowerCase();
            if (key === 'z' && !e.shiftKey) {
              e.preventDefault();
              this.history.undo();
            } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
              e.preventDefault();
              this.history.redo();
            } else if (key === 's') {
              e.preventDefault();
              this.history.saveCheckpoint();
            }
          };
          window.addEventListener('keydown', this._keydownHandler);
        }

  _syncWireframeOverlays() {
          const THREE = this.THREE;
          if (!THREE || !this.wireCageMaterial) return;
          const showCage = !this._hideParametricBody && Boolean(this.shapeOptions.wireframeCage) && !this.shapeOptions.wireframe;

          for (const mesh of this.segmentMeshes) {
            let cage = mesh.children.find((c) => c.userData && c.userData.isWireCage);
            if (showCage) {
              if (!cage) {
                cage = new THREE.Mesh(mesh.geometry, this.wireCageMaterial);
                cage.userData.isWireCage = true;
                cage.userData.isPickable = false;
                cage.renderOrder = 2;
                mesh.add(cage);
              }
              cage.visible = true;
            } else if (cage) {
              cage.visible = false;
            }
          }
        }
  _rebuildAndSync() {
      this._buildSkeleton();
      this.applyPose();
      this.ui?.syncValues();
    }

  deselectJoint() {
      this.selectedJoint = null;
      this._refreshSelectedVisuals();
      if (this.gizmo) {
        this.gizmo.refresh();
      }
      this.ui?.syncValues();
    }

  _applyMaterialConfig(mat, cfg) {
      if (!mat) return;
      mat.color.setHex(cfg.color);
      mat.roughness = cfg.roughness;
      mat.metalness = cfg.metalness;
      mat.clearcoat = cfg.clearcoat;
      mat.clearcoatRoughness = cfg.clearcoatRoughness !== undefined ? cfg.clearcoatRoughness : 0.22;
      mat.envMapIntensity = cfg.envMapIntensity !== undefined ? cfg.envMapIntensity : 1.0;
      if ('sheen' in mat) {
        mat.sheen = cfg.sheen || 0;
        mat.sheenRoughness = 0.78;
        if (mat.sheenColor && cfg.sheenColor !== undefined) {
          mat.sheenColor.setHex(cfg.sheenColor);
        }
      }
      mat.wireframe = this.shapeOptions.wireframe;
      mat.needsUpdate = true;
    }

  setCameraView(view = 'threeQuarter') {
        if (!this.loader?.camera || !this.loader?.controls || !this.THREE) return;
        const THREE = this.THREE;
        const cam = this.loader.camera;
        const ctrl = this.loader.controls;

        this.rootGroup?.updateMatrixWorld(true);
        const box = new THREE.Box3();
        if (this.rootGroup) box.setFromObject(this.rootGroup);
        const center = box.isEmpty() ? new THREE.Vector3(0, 0.92, 0) : box.getCenter(new THREE.Vector3());
        const size = box.isEmpty() ? new THREE.Vector3(0.5, 1.7, 0.4) : box.getSize(new THREE.Vector3());
        const span = Math.max(size.x, size.y, size.z, 0.45);
        const fullDist = Math.max(0.85, span * 1.55);
        const rootScale = this.rootGroup?.scale?.y || 1;

        const worldQuat = new THREE.Quaternion();
        this.rootGroup?.getWorldQuaternion(worldQuat);
        const localFront = new THREE.Vector3(0, 0, 1).applyQuaternion(worldQuat).normalize();
        const localRight = new THREE.Vector3(1, 0, 0).applyQuaternion(worldQuat).normalize();
        const localUp = new THREE.Vector3(0, 1, 0).applyQuaternion(worldQuat).normalize();

        if (view === 'head' && this.joints.head) {
          const hp = new THREE.Vector3();
          this.joints.head.getWorldPosition(hp);
          hp.addScaledVector(localUp, this.proportions.headHeight * 0.44 * rootScale);
          ctrl.target.copy(hp);
          cam.position.copy(hp)
            .addScaledVector(localRight, 0.22 * rootScale)
            .addScaledVector(localUp, 0.05 * rootScale)
            .addScaledVector(localFront, 0.60 * rootScale);
          ctrl.update();
          return;
        }

        if (view === 'rightHand' && this.joints.rightWrist) {
          const hp = new THREE.Vector3();
          this.joints.rightWrist.getWorldPosition(hp);
          hp.addScaledVector(localUp, -this.proportions.handLength * 0.45 * rootScale);
          ctrl.target.copy(hp);
          cam.position.copy(hp)
            .addScaledVector(localRight, -0.26 * rootScale)
            .addScaledVector(localUp, 0.06 * rootScale)
            .addScaledVector(localFront, 0.26 * rootScale);
          ctrl.update();
          return;
        }

        if ((view === 'hand' || view === 'hands' || view === 'leftHand') && this.joints.leftWrist) {
          const hp = new THREE.Vector3();
          this.joints.leftWrist.getWorldPosition(hp);
          hp.addScaledVector(localUp, -this.proportions.handLength * 0.45 * rootScale);
          ctrl.target.copy(hp);
          cam.position.copy(hp)
            .addScaledVector(localRight, 0.26 * rootScale)
            .addScaledVector(localUp, 0.06 * rootScale)
            .addScaledVector(localFront, 0.26 * rootScale);
          ctrl.update();
          return;
        }

        if (view === 'feet') {
          const fp = center.clone();
          if (this.joints.leftAnkle && this.joints.rightAnkle) {
            const lp = new THREE.Vector3();
            const rp = new THREE.Vector3();
            this.joints.leftAnkle.getWorldPosition(lp);
            this.joints.rightAnkle.getWorldPosition(rp);
            fp.copy(lp).add(rp).multiplyScalar(0.5);
            fp.addScaledVector(localUp, -0.04 * rootScale);
            fp.addScaledVector(localFront, 0.06 * rootScale);
          }
          ctrl.target.copy(fp);
          cam.position.copy(fp)
            .addScaledVector(localRight, 0.36 * rootScale)
            .addScaledVector(localUp, 0.20 * rootScale)
            .addScaledVector(localFront, 0.54 * rootScale);
          ctrl.update();
          return;
        }

        ctrl.target.copy(center);
        if (view === 'front') {
          cam.position.copy(center).addScaledVector(localFront, fullDist).addScaledVector(localUp, span * 0.05);
        } else if (view === 'side') {
          cam.position.copy(center).addScaledVector(localRight, fullDist).addScaledVector(localUp, span * 0.05);
        } else if (view === 'back') {
          cam.position.copy(center).addScaledVector(localFront, -fullDist).addScaledVector(localUp, span * 0.05);
        } else {
          cam.position.copy(center)
            .addScaledVector(localRight, fullDist * 0.34)
            .addScaledVector(localUp, span * 0.12)
            .addScaledVector(localFront, fullDist * 0.94);
        }
        ctrl.update();
      }
  setOrientation(xDeg = 0, yDeg = 0, zDeg = 0) {
      if (xDeg && typeof xDeg === 'object') {
        return this.setTransform({ orientation: xDeg });
      }
      return this.setTransform({ orientation: { x: xDeg, y: yDeg, z: zDeg } });
    }

  setTransform(cfg = {}) {
          if (cfg.position) Object.assign(this.transformOptions.position, cfg.position);
          if (cfg.orientation) Object.assign(this.transformOptions.orientation, cfg.orientation);
          if (cfg.scale !== undefined) this.transformOptions.scale = cfg.scale;

          if (this.rootGroup) {
            const D2R = Math.PI / 180;
            const p = this.transformOptions.position;
            const o = this.transformOptions.orientation;
            const s = this.transformOptions.scale;
            this.rootGroup.position.set(p.x || 0, p.y || 0, p.z || 0);
            this.rootGroup.rotation.set((o.x || 0) * D2R, (o.y || 0) * D2R, (o.z || 0) * D2R, 'YXZ');
            this.rootGroup.scale.setScalar(s || 1);
            this.rootGroup.updateMatrixWorld(true);
          }
          if (this.fbxExplorer && !this._isRetargetingFromFBX) {
            this.fbxExplorer._applyPlacement?.();
            if (this.fbxExplorer.isSyncingFromHuman?.()) {
              this.fbxExplorer.syncFBXFromHuman?.();
            }
          }
          return this.rootGroup;
        }

  exportConfig() {
          return {
            type: 'human-config',
            version: 1,
            transform: {
              position: { ...this.transformOptions.position },
              orientation: { ...this.transformOptions.orientation },
              scale: this.transformOptions.scale,
            },
            pose: HumanPresets.clonePose(this.pose),
            proportions: { ...this.proportions },
            headOptions: { ...this.headOptions },
            torsoOptions: { ...this.torsoOptions },
            bezierTorso: this.bezierTorsoSurface ? this.bezierTorsoSurface.toCompactJSON() : null,
            bezierHead: this.bezierHeadSurface ? this.bezierHeadSurface.toCompactJSON() : null,
            handOptions: typeof HandBuilder !== 'undefined' && typeof HandBuilder.cloneHandOptions === 'function'
              ? HandBuilder.cloneHandOptions(this.handOptions)
              : { ...this.handOptions },
            footOptions: { ...this.footOptions },
            sectionProfiles: HumanPresets.cloneSectionProfiles(this.sectionProfiles),
            shapeOptions: { ...this.shapeOptions },
          };
        }
  importConfig(cfgOrJson) {
      const data = typeof cfgOrJson === 'string' ? JSON.parse(cfgOrJson) : cfgOrJson;
      if (!data || typeof data !== 'object') return false;
      if (data.transform) this.setTransform(data.transform);
      return this.history ? this.history.applySnapshot(data) : false;
    }

  openInspector(meshOrName = null) {
          if (typeof GeometryInspector === 'undefined' || !this.loader) return null;
          if (!this.inspector) {
            this.inspector = new GeometryInspector({
              loader: this.loader,
              targetRoot: this.loader.scene,
              defaultScope: 'all',
              defaultMeshName: 'torso_unified',
              meshFilter: (obj) => {
                const activeMeshes = this.getActiveDisplayMeshes();
                return activeMeshes.includes(obj);
              },
              canPickAt: (clientX, clientY) => {
                if (this.isAccuDrawDrawingActive()) return false;
                if (this.gizmo?.dragState) return false;
                if (this.gizmo?.isPointerOverGizmo?.(clientX, clientY)) return false;
                return true;
              },
              onOpenChange: (isOpen) => {
                this.ui?.syncInspectorButton?.(isOpen);
              },
            });
          }
          if (meshOrName) this.inspector.open(meshOrName);
          else this.inspector.toggle();
          return this.inspector;
        }
  openTorsoTweaker() {
      if (typeof TorsoTweaker === 'undefined') return null;
      if (!this.torsoTweaker) this.torsoTweaker = new TorsoTweaker(this);
      this.torsoTweaker.toggle();
      return this.torsoTweaker;
    }

  attachEditor(hostCtx = {}) {
          const THREE = hostCtx.THREE || this.THREE || globalThis.THREE;
          if (!THREE) return null;
          this.THREE = THREE;
          this._hostYieldCheck = typeof hostCtx.activeCommandGuard === 'function' ? hostCtx.activeCommandGuard : null;

          if (!this.loader && (hostCtx.scene || hostCtx.camera || hostCtx.renderer)) {
            this.loader = {
              THREE,
              scene: hostCtx.scene || this.rootGroup?.parent || null,
              camera: hostCtx.camera || null,
              renderer: hostCtx.renderer || null,
              controls: hostCtx.controls || null,
              onUpdateCallback: hostCtx.onUpdateCallback || null,
            };
          }

          this._editorAttached = true;
          this.shapeOptions.highlightSelectedLimb = hostCtx.highlightSelectedLimb !== false;
          this.shapeOptions.showGizmo = hostCtx.showGizmo !== false;
          if (!this.selectedJoint) {
            this.selectedJoint = hostCtx.selectedJoint || 'rightShoulder';
          }
          if (!this._raycaster) {
            this._raycaster = new THREE.Raycaster();
          }
          if (this.history && !this.history.hasSavedCheckpoint()) {
            this.history.initBaseline();
          }

          const canvasWrap =
            hostCtx.domElement ||
            this.loader?.renderer?.domElement?.parentElement ||
            this.loader?.renderer?.domElement ||
            null;
          const scene = hostCtx.scene || this.loader?.scene || this.rootGroup?.parent || null;

          if (typeof RotationGizmo !== 'undefined' && scene && canvasWrap && !this.gizmo) {
            this.gizmo = new RotationGizmo(this);
            this.gizmo.init(THREE, scene, canvasWrap);
          } else if (this.gizmo) {
            this.gizmo.refresh();
          }
          this._refreshSelectedVisuals();

          if (hostCtx.openUI !== false && typeof HumanUI !== 'undefined') {
            if (!this.ui) {
              this.ui = new HumanUI(this);
              this.dialog = this.ui.build();
            } else if (this.dialog?.element) {
              this.dialog.element.style.display = 'flex';
              this.dialog.bringToFront?.();
            }
            this.ui.syncAxisPills?.();
            this.ui.syncValues?.();
          }

          this._bindKeyboardShortcuts();
          return this;
        }

  detachEditor() {
              this._editorAttached = false;
              this._hostYieldCheck = null;
              if (this.accuDrawSlice) {
                try { this.accuDrawSlice.destroy(); } catch (e) {}
                this.accuDrawSlice = null;
                this.accuDrawTool = 'orbit';
              }
              if (this.torsoEditor && typeof this.torsoEditor.destroy === 'function') {
                this.torsoEditor.destroy();
              }
              this.torsoEditor = null;
              if (this.midiPanel && typeof this.midiPanel.destroy === 'function') {
                this.midiPanel.destroy();
              }
              this.midiPanel = null;
              if (this.gizmo && typeof this.gizmo.destroy === 'function') {
                this.gizmo.destroy();
              }
              this.gizmo = null;
              if (this.inspector && typeof this.inspector.destroy === 'function') {
                this.inspector.destroy();
              }
              this.inspector = null;
              if (this.fbxExplorer && typeof this.fbxExplorer.destroy === 'function') {
                this.fbxExplorer.destroy();
              }
              this.fbxExplorer = null;
              if (this.torsoTweaker && typeof this.torsoTweaker.destroy === 'function') {
                this.torsoTweaker.destroy();
              }
              this.torsoTweaker = null;
              if (this.ui && typeof this.ui.destroy === 'function') {
                this.ui.destroy();
              } else if (this.dialog && typeof this.dialog.close === 'function') {
                this.dialog.close();
              }
              this.ui = null;
              this.dialog = null;
              this.selectedJoint = null;
              this._refreshSelectedVisuals();
            }
  destroy() {
        if (this._cursorZoomCleanup) {
          try { this._cursorZoomCleanup(); } catch (e) {}
          this._cursorZoomCleanup = null;
        }
        if (this._wobbleCleanup) {
          try { this._wobbleCleanup(); } catch (e) {}
          this._wobbleCleanup = null;
        }
        this.detachEditor();
        if (this._keydownHandler) {
          window.removeEventListener('keydown', this._keydownHandler);
          this._keydownHandler = null;
          this._kbBound = false;
        }
        if (this.rootGroup) {
          this._disposeObject(this.rootGroup);
          if (this.rootGroup.parent) {
            this.rootGroup.parent.remove(this.rootGroup);
          }
          this.rootGroup = null;
        }
        [
          this.limbMaterial,
          this.selectedLimbMaterial,
          this.jointMaterial,
          this.highlightMaterial,
          this.wireCageMaterial,
        ].forEach((m) => {
          if (m && typeof m.dispose === 'function') m.dispose();
        });
        if (this._ownsLoader && this.loader && typeof this.loader.destroy === 'function') {
          this.loader.destroy();
        }
        this.loader = null;
        this.joints = {};
        this.jointSpheres = {};
        this.jointAxes = {};
        this.segmentMeshes = [];
        this.unifiedTorsoMesh = null;
      }
  isAccuDrawDrawingActive() {
        if (this._hostYieldCheck && this._hostYieldCheck()) return true;
        if (this.torsoEditor && this.torsoEditor.isActive) return true;
        return Boolean(this.accuDrawSlice && this.accuDrawSlice.isActive?.() && this.accuDrawTool && this.accuDrawTool !== 'orbit');
      }
  async toggleAccuDraw(forceState = null) {
      if (!this.loader || typeof this.loader.loadAccuDraw !== 'function') return null;
      const wantOpen = forceState !== null ? Boolean(forceState) : !this.accuDrawSlice;

      if (!wantOpen) {
        if (this.accuDrawSlice) {
          try { this.accuDrawSlice.destroy(); } catch (e) {}
          this.accuDrawSlice = null;
        }
        this.accuDrawTool = 'orbit';
        this._accuDrawUiVisible = false;
        this.gizmo?.refresh?.();
        this.ui?.syncAccuDrawBar?.();
        return null;
      }

      if (this.accuDrawSlice) {
        this.ui?.syncAccuDrawBar?.();
        return this.accuDrawSlice;
      }

      const domParent = this.loader.renderer?.domElement?.parentElement || this.container;
      const extraContainers = this.ui?.dialog?.element ? [this.ui.dialog.element] : [];
      const human = this;
      const THREE = this.THREE;
      if (!Array.isArray(this.sculptEdits)) this.sculptEdits = [];

      this.accuDrawSlice = await this.loader.loadAccuDraw({
        size: 0.32,
        center: [
          human.transformOptions.position.x || 0,
          (human.transformOptions.position.y || 0) + 0.92,
          human.transformOptions.position.z || 0,
        ],
        active: true,
        showUi: false,
        keyboard: true,
        snapping: true,
        viewMode: 'modifiers',
        wheelZoomMode: 'always',
        keyboardContainer: domParent,
        extraContainers,
        onMotion: (delta, logic) => {
          this.ui?.updateAccuDrawReadout?.(delta, logic);
        },
        onActiveChange: () => {
          this.ui?.syncAccuDrawBar?.();
        },
        onToolChange: (cmd) => {
          if (!cmd || !this.accuDrawSlice?.adapter?.commands) return;
          const match = Object.keys(this.accuDrawSlice.adapter.commands)
            .find((k) => this.accuDrawSlice.adapter.commands[k] === cmd);
          if (match) {
            this.accuDrawTool = match;
            if (this.gizmo?.group) this.gizmo.group.visible = false;
            this.ui?.syncAccuDrawBar?.();
          }
        }
      });

      const PullCls = await globalThis.CadModules.loadToolSlice('pull');
      const pullCmd = new PullCls(this.accuDrawSlice.adapter, {
        influenceRadius: 0.09,
        mirrorX: true,
        autoAlignNormal: true,
        targetMeshesProvider: () => human.segmentMeshes,
        onBeforeCommit: () => human.history?.captureSnapshot() || null,
        onDeform: () => {
          human.inspector?.redrawOverlay?.();
        },
        onCommit: (editRecord, preSnap) => {
          if (preSnap) human.history?.pushSnapshot(preSnap);
          human.sculptEdits.push(editRecord);
          human.inspector?.redrawOverlay?.();
          human.ui?.syncAccuDrawBar?.();
        },
      });
      this.accuDrawSlice.registerCustomCommand('pull', pullCmd, { activate: false });

      this.accuDrawSlice.registerCustomCommand('moveHuman', {
        anchor: null,
        startPos: null,
        preSnap: null,
        hasPickableUnderPointer: () => false,
        isMidAction() { return Boolean(this.anchor); },
        onPoint(data) {
          if (!data || !data.point) return;
          if (data.mode === 'click') {
            if (data.event && data.event.button !== 0) return;
            if (!this.anchor) {
              this.anchor = data.point.slice();
              this.startPos = { ...human.transformOptions.position };
              this.preSnap = human.history?.captureSnapshot() || null;
              human.accuDrawSlice?.setOrigin(this.anchor);
            } else {
              const dx = data.point[0] - this.anchor[0];
              const dy = data.point[1] - this.anchor[1];
              const dz = data.point[2] - this.anchor[2];
              human.setTransform({
                position: {
                  x: this.startPos.x + dx,
                  y: this.startPos.y + dy,
                  z: this.startPos.z + dz,
                },
              });
              if (this.preSnap) human.history?.pushSnapshot(this.preSnap);
              this.anchor = null;
              this.startPos = null;
              this.preSnap = null;
              human.accuDrawSlice?.setOrigin(data.point.slice());
            }
          } else if (data.mode === 'hover' && this.anchor && this.startPos) {
            const dx = data.point[0] - this.anchor[0];
            const dy = data.point[1] - this.anchor[1];
            const dz = data.point[2] - this.anchor[2];
            human.setTransform({
              position: {
                x: this.startPos.x + dx,
                y: this.startPos.y + dy,
                z: this.startPos.z + dz,
              },
            });
          }
        },
        reset() {
          if (this.anchor && this.startPos) {
            human.setTransform({ position: this.startPos });
          }
          this.anchor = null;
          this.startPos = null;
          this.preSnap = null;
        }
      }, { activate: false });

      this.accuDrawSlice.registerCustomCommand('rotateHuman', {
        pivot: null,
        refPoint: null,
        startPos: null,
        startQuat: null,
        startOrient: null,
        preSnap: null,
        hasPickableUnderPointer: () => false,
        isMidAction() { return Boolean(this.pivot); },
        onPoint(data) {
          if (!data || !data.point || !human.rootGroup || !THREE) return;
          const rm = human.accuDrawSlice?.adapter?.rotationMatrix || [[1,0,0],[0,0,-1],[0,1,0]];
          const uAxis = new THREE.Vector3(...rm[0]).normalize();
          const vAxis = new THREE.Vector3(...rm[1]).normalize();
          const nAxis = new THREE.Vector3(...rm[2]).normalize();

          const applyRot = (pt) => {
            const pVec = new THREE.Vector3(...this.pivot);
            const sVec = new THREE.Vector3(...this.refPoint).sub(pVec);
            const eVec = new THREE.Vector3(...pt).sub(pVec);
            const a0 = Math.atan2(sVec.dot(vAxis), sVec.dot(uAxis));
            const a1 = Math.atan2(eVec.dot(vAxis), eVec.dot(uAxis));
            const theta = a1 - a0;

            const qRot = new THREE.Quaternion().setFromAxisAngle(nAxis, theta);
            const pos = new THREE.Vector3(this.startPos.x, this.startPos.y, this.startPos.z);
            pos.sub(pVec).applyQuaternion(qRot).add(pVec);
            const qFinal = this.startQuat.clone().premultiply(qRot).normalize();
            const eul = new THREE.Euler().setFromQuaternion(qFinal, 'YXZ');
            const R2D = 180 / Math.PI;
            human.setTransform({
              position: { x: pos.x, y: pos.y, z: pos.z },
              orientation: { x: eul.x * R2D, y: eul.y * R2D, z: eul.z * R2D },
            });
          };

          if (data.mode === 'click') {
            if (data.event && data.event.button !== 0) return;
            if (!this.pivot) {
              this.pivot = data.point.slice();
              this.startPos = { ...human.transformOptions.position };
              this.startOrient = { ...human.transformOptions.orientation };
              this.startQuat = human.rootGroup.quaternion.clone();
              this.preSnap = human.history?.captureSnapshot() || null;
              human.accuDrawSlice?.setOrigin(this.pivot);
              human.accuDrawSlice?.setMode('polar');
            } else if (!this.refPoint) {
              this.refPoint = data.point.slice();
            } else {
              applyRot(data.point);
              if (this.preSnap) human.history?.pushSnapshot(this.preSnap);
              this.pivot = null;
              this.refPoint = null;
              this.startPos = null;
              this.startQuat = null;
              this.startOrient = null;
              this.preSnap = null;
            }
          } else if (data.mode === 'hover' && this.pivot && this.refPoint) {
            applyRot(data.point);
          }
        },
        reset() {
          if (this.pivot && this.startPos && this.startOrient) {
            human.setTransform({ position: this.startPos, orientation: this.startOrient });
          }
          this.pivot = null;
          this.refPoint = null;
          this.startPos = null;
          this.startQuat = null;
          this.startOrient = null;
          this.preSnap = null;
        }
      }, { activate: false });

      await this.setAccuDrawTool('pull');
      return this.accuDrawSlice;
    }
  async setAccuDrawTool(toolName = 'orbit') {
      if (toolName !== 'orbit' && !this.accuDrawSlice) {
        await this.toggleAccuDraw(true);
      }
      this.accuDrawTool = toolName || 'orbit';
      if (this.accuDrawSlice) {
        await this.accuDrawSlice.setTool(this.accuDrawTool);
      }
      if (this.gizmo) {
        if (this.isAccuDrawDrawingActive()) {
          if (this.gizmo.group) this.gizmo.group.visible = false;
        } else {
          this.gizmo.refresh();
        }
      }
      this.ui?.syncAccuDrawBar?.();
    }

  applySculptEdits() {
      if (!Array.isArray(this.sculptEdits) || this.sculptEdits.length === 0) return;
      const PullCls = globalThis.PullSurfacePointCommand;
      if (!PullCls || typeof PullCls.applyDeformationToMesh !== 'function') return;

      for (const edit of this.sculptEdits) {
        const targetMesh = this.segmentMeshes.find((m) => m.name === edit.mesh) || this.unifiedTorsoMesh;
        if (targetMesh) {
          PullCls.applyDeformationToMesh(this.THREE, targetMesh, edit);
        }
      }
    }

  exportLLMSculptPatch() {
          return {
            type: 'human-sculpt-patch',
            targetFiles: ['human/src/TorsoBuilder.js', 'human/src/TorsoBezierSurface.js', 'human/src/HeadBuilder.js'],
            torsoOptions: { ...this.torsoOptions },
            torsoTweaks: this.torsoTweaks ? { ...this.torsoTweaks } : undefined,
            bezierTorso: this.bezierTorsoSurface ? this.bezierTorsoSurface.toCompactJSON() : undefined,
            bezierHead: this.bezierHeadSurface ? this.bezierHeadSurface.toCompactJSON() : undefined,
            sculptEdits: Array.isArray(this.sculptEdits) ? this.sculptEdits.map((e) => ({ ...e })) : [],
          };
        }
  static buildSkeletonPreview(THREE, opts = {}) {
      const p = { ...HumanPresets.DEFAULT_PROPORTIONS, ...(opts.proportions || {}) };
      const grp = new THREE.Group();
      grp.name = 'HumanSkeletonPreview';

      const legH = p.thighLength + p.shinLength + p.footHeight;
      const pelvisPos = new THREE.Vector3(0, legH, 0);
      const lumbarPos = new THREE.Vector3(0, legH + p.pelvisHeight * 0.55, 0);
      const thoraxPos = new THREE.Vector3(0, lumbarPos.y + p.lumbarLength, 0);
      const neckPos = new THREE.Vector3(0, thoraxPos.y + p.thoraxLength, 0);
      const headPos = new THREE.Vector3(0, neckPos.y + p.neckLength, 0.01);
      const crownPos = new THREE.Vector3(0, headPos.y + p.headHeight, 0.01);

      const shW = p.shoulderWidth * 0.5;
      const hipW = p.pelvisWidth * 0.5;

      const bones = [];
      const addBone = (a, b) => {
        bones.push(a.x, a.y, a.z, b.x, b.y, b.z);
      };

      // Spine & Head
      addBone(pelvisPos, lumbarPos);
      addBone(lumbarPos, thoraxPos);
      addBone(thoraxPos, neckPos);
      addBone(neckPos, headPos);
      addBone(headPos, crownPos);

      // Pelvis & Shoulder bars
      const rHip = new THREE.Vector3(-hipW, pelvisPos.y, 0);
      const lHip = new THREE.Vector3(hipW, pelvisPos.y, 0);
      addBone(rHip, lHip);

      const rSh = new THREE.Vector3(-shW, neckPos.y, 0);
      const lSh = new THREE.Vector3(shW, neckPos.y, 0);
      addBone(rSh, lSh);

      // Arms
      const rEl = new THREE.Vector3(-shW - 0.04, rSh.y - p.upperArmLength, 0.02);
      const rWr = new THREE.Vector3(-shW - 0.05, rEl.y - p.forearmLength, 0.06);
      const rHd = new THREE.Vector3(-shW - 0.05, rWr.y - p.handLength, 0.07);
      addBone(rSh, rEl); addBone(rEl, rWr); addBone(rWr, rHd);

      const lEl = new THREE.Vector3(shW + 0.04, lSh.y - p.upperArmLength, 0.02);
      const lWr = new THREE.Vector3(shW + 0.05, lEl.y - p.forearmLength, 0.06);
      const lHd = new THREE.Vector3(shW + 0.05, lWr.y - p.handLength, 0.07);
      addBone(lSh, lEl); addBone(lEl, lWr); addBone(lWr, lHd);

      // Legs & Feet
      const rKn = new THREE.Vector3(-hipW, pelvisPos.y - p.thighLength, 0.02);
      const rAn = new THREE.Vector3(-hipW, rKn.y - p.shinLength, 0);
      const rToe = new THREE.Vector3(-hipW, 0.02, p.footLength * 0.72);
      const rHeel = new THREE.Vector3(-hipW, 0.02, -p.footLength * 0.24);
      addBone(rHip, rKn); addBone(rKn, rAn); addBone(rHeel, rToe); addBone(rAn, rHeel);

      const lKn = new THREE.Vector3(hipW, pelvisPos.y - p.thighLength, 0.02);
      const lAn = new THREE.Vector3(hipW, lKn.y - p.shinLength, 0);
      const lToe = new THREE.Vector3(hipW, 0.02, p.footLength * 0.72);
      const lHeel = new THREE.Vector3(hipW, 0.02, -p.footLength * 0.24);
      addBone(lHip, lKn); addBone(lKn, lAn); addBone(lHeel, lToe); addBone(lAn, lHeel);

      const boneGeo = new THREE.BufferGeometry();
      boneGeo.setAttribute('position', new THREE.Float32BufferAttribute(bones, 3));
      const boneMat = new THREE.LineBasicMaterial({ color: 0x00f2fe, transparent: true, opacity: 0.92 });
      grp.add(new THREE.LineSegments(boneGeo, boneMat));

      // Joint spheres + head ring
      const jGeo = new THREE.SphereGeometry(0.026, 10, 8);
      const jMat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.85 });
      [pelvisPos, lumbarPos, neckPos, rSh, lSh, rEl, lEl, rWr, lWr, rHip, lHip, rKn, lKn, rAn, lAn].forEach((pt) => {
        const s = new THREE.Mesh(jGeo, jMat);
        s.position.copy(pt);
        grp.add(s);
      });

      const headGeo = new THREE.SphereGeometry(p.headWidth * 0.52, 12, 10);
      headGeo.scale(1, (p.headHeight * 0.5) / Math.max(0.04, p.headWidth * 0.52), p.headDepth / Math.max(0.04, p.headWidth));
      const headMesh = new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial({ color: 0x00f2fe, wireframe: true, transparent: true, opacity: 0.45 }));
      headMesh.position.set(0, headPos.y + p.headHeight * 0.5, headPos.z);
      grp.add(headMesh);

      return grp;
    }

  _updateForearmTwist(side) {
      const mesh = this.forearmMeshes?.[side];
      if (!mesh || !mesh.geometry || !mesh.userData.restPositions) return;

      const elP = this.pose[`${side}Elbow`] || {};
      const wrP = this.pose[`${side}Wrist`] || {};
      const totalDeg = (elP.twist || 0) + (wrP.twist || 0);
      const totalRad = (totalDeg * Math.PI) / 180;
      const xSign = mesh.userData.xSign || (side === 'right' ? -1 : 1);
      const L = Math.max(0.05, mesh.userData.forearmLength || this.proportions.forearmLength);

      const rest = mesh.userData.restPositions;
      const posAttr = mesh.geometry.attributes.position;
      const out = posAttr.array;
      const vertCount = rest.length / 3;

      for (let k = 0; k < vertCount; k++) {
        const i3 = k * 3;
        const rx = rest[i3];
        const ry = rest[i3 + 1];
        const rz = rest[i3 + 2];

        const frac = Math.max(0, Math.min(1, -ry / L));
        const w = SquircleSurface.smoothstep(0.05, 0.94, frac);
        const a = xSign * totalRad * w;

        if (Math.abs(a) < 1e-6) {
          out[i3] = rx;
          out[i3 + 1] = ry;
          out[i3 + 2] = rz;
        } else {
          const cosA = Math.cos(a);
          const sinA = Math.sin(a);
          out[i3] = rx * cosA + rz * sinA;
          out[i3 + 1] = ry;
          out[i3 + 2] = -rx * sinA + rz * cosA;
        }
      }

      posAttr.needsUpdate = true;
      mesh.geometry.computeVertexNormals();

      const grid = mesh.geometry.userData?.inspectorGrid;
      if (grid && grid.numRings && grid.radialSegments) {
        const normals = mesh.geometry.attributes.normal;
        const { numRings, radialSegments } = grid;
        const stride = radialSegments + 1;
        for (let i = 0; i < numRings; i++) {
          if (i === 0 || i === numRings - 1) {
            const ny = i === 0 ? -1 : 1;
            for (let j = 0; j <= radialSegments; j++) {
              normals.setXYZ(i * stride + j, 0, ny, 0);
            }
          } else {
            const idx0 = i * stride;
            const idxLast = i * stride + radialSegments;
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
    }

  getSnapPoints() {
        if (!this.THREE || !this.rootGroup) return [];
        this.rootGroup.updateMatrixWorld(true);
        const pts = [];
        const v = new this.THREE.Vector3();

        for (const [name, joint] of Object.entries(this.joints || {})) {
          if (!joint) continue;
          joint.getWorldPosition(v);
          pts.push({ point: [v.x, v.y, v.z], label: name, kind: 'joint' });
        }

        if (this.joints.head) {
          v.set(0, this.proportions.headHeight || 0.22, 0).applyMatrix4(this.joints.head.matrixWorld);
          pts.push({ point: [v.x, v.y, v.z], label: 'headCrown', kind: 'landmark' });
        }

        for (const side of ['left', 'right']) {
          const wr = this.joints[`${side}Wrist`];
          if (wr) {
            v.set(0, -(this.proportions.handLength || 0.17), 0).applyMatrix4(wr.matrixWorld);
            pts.push({ point: [v.x, v.y, v.z], label: `${side}HandTip`, kind: 'landmark' });
          }
          const an = this.joints[`${side}Ankle`];
          if (an) {
            const fh = this.proportions.footHeight || 0.074;
            const fl = this.proportions.footLength || 0.23;
            v.set(0, -fh * 0.9, fl * 0.72).applyMatrix4(an.matrixWorld);
            pts.push({ point: [v.x, v.y, v.z], label: `${side}Toe`, kind: 'landmark' });
            v.set(0, -fh * 0.9, -fl * 0.24).applyMatrix4(an.matrixWorld);
            pts.push({ point: [v.x, v.y, v.z], label: `${side}Heel`, kind: 'landmark' });
          }
        }

        return pts;
      }

  openFBXExplorer(autoLoadDefault = true) {
      if (typeof FBXExplorer === 'undefined' || !this.loader) return null;
      if (!this.fbxExplorer) {
        this.fbxExplorer = new FBXExplorer(this);
      }
      this.fbxExplorer.toggle(autoLoadDefault);
      return this.fbxExplorer;
    }

  getPickableTargets() {
      const out = [];
      for (const sp of Object.values(this.jointSpheres || {})) {
        if (sp && sp.visible) out.push(sp);
      }
      for (const sp of (this.fingerJointSpheres || [])) {
        if (sp && sp.visible) out.push(sp);
      }
      for (const m of (this.segmentMeshes || [])) {
        if (m && m.visible) out.push(m);
      }
      if (this.fbxExplorer && typeof this.fbxExplorer.getPickableMeshes === 'function') {
        for (const fm of this.fbxExplorer.getPickableMeshes()) {
          if (fm && fm.visible) out.push(fm);
        }
      }
      return out;
    }

  getJointGizmoWorldPosition(jointName, outVec) {
      const v = outVec || new this.THREE.Vector3();
      if (
        this._hideParametricBody &&
        this.fbxExplorer &&
        typeof this.fbxExplorer.getRobotJointWorldPosition === 'function'
      ) {
        if (this.fbxExplorer.getRobotJointWorldPosition(jointName, v)) {
          return v;
        }
      }
      const joint = this.joints[jointName];
      if (joint) {
        this.rootGroup?.updateMatrixWorld(true);
        joint.getWorldPosition(v);
      }
      return v;
    }

  exportLLMPoseBrief() {
      const THREE = this.THREE;
      const round3 = (n) => Math.round((n || 0) * 1000) / 1000;
      const round1 = (n) => Math.round((n || 0) * 10) / 10;

      const cleanPose = {};
      for (const [jKey, vals] of Object.entries(this.pose || {})) {
        cleanPose[jKey] = {};
        for (const [ak, av] of Object.entries(vals || {})) {
          cleanPose[jKey][ak] = round1(av);
        }
      }

      const landmarks = {};
      for (const pt of this.getSnapPoints()) {
        landmarks[pt.label] = pt.point.map(round3);
      }

      const sceneObjects = [];
      const scene = this.loader?.scene || this.rootGroup?.parent;
      if (scene && THREE) {
        const box = new THREE.Box3();
        for (const child of scene.children) {
          if (!child.visible) continue;
          if (child === this.rootGroup) continue;
          if (child === this.fbxExplorer?.containerGroup) continue;
          if (child === this.fbxExplorer?.skeletonHelper || child === this.fbxExplorer?.boneMarker) continue;
          if (child === this.gizmo?.group || child === this.inspector?._highlightGroup) continue;
          if (child.isLight || child.isCamera || child.userData?.isPickable === false) continue;

          box.makeEmpty();
          box.setFromObject(child);
          if (box.isEmpty()) continue;
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          sceneObjects.push({
            name: child.name || child.type || 'object',
            min: [round3(box.min.x), round3(box.min.y), round3(box.min.z)],
            max: [round3(box.max.x), round3(box.max.y), round3(box.max.z)],
            size: [round3(size.x), round3(size.y), round3(size.z)],
            center: [round3(center.x), round3(center.y), round3(center.z)],
          });
        }
      }

      const ho = this.handOptions || {};
      return {
        type: 'human-pose-brief',
        units: 'meters and degrees',
        axesConvention: '+Y up, +Z front, +X character-left',
        heightMeters: round3(1.72 * (this.transformOptions.scale || 1)),
        transform: {
          position: {
            x: round3(this.transformOptions.position.x),
            y: round3(this.transformOptions.position.y),
            z: round3(this.transformOptions.position.z),
          },
          orientation: {
            x: round1(this.transformOptions.orientation.x),
            y: round1(this.transformOptions.orientation.y),
            z: round1(this.transformOptions.orientation.z),
          },
          scale: round3(this.transformOptions.scale),
        },
        groundSnap: Boolean(this.shapeOptions.groundSnap),
        pose: cleanPose,
        handOptions: {
          fingerCurl: round3(ho.fingerCurl),
          fingerSpread: round3(ho.fingerSpread),
          thumbCurl: round3(ho.thumbCurl),
          thumbSpread: round3(ho.thumbSpread),
          thumbOpposition: round3(ho.thumbOpposition),
          fingerCurls: ho.fingerCurls,
          ...(ho.left ? { left: ho.left } : {}),
          ...(ho.right ? { right: ho.right } : {}),
        },
        landmarksWorldMeters: landmarks,
        sceneObjects,
      };
    }

  exportLLMPoseSpecText() {
      const lines = [
        '=== HUMAN POSE ANGLE SPECIFICATION (degrees, Euler local to parent) ===',
        'Axes: +Y = Up, +Z = Character Front, +X = Character Left.',
        'JSON shape: { "heightMeters": 1.72, "groundSnap": true, "transform": { "position": {x,y,z}, "orientation": {x,y,z} }, "pose": { ... } }',
        '',
        'JOINT SIGN CONVENTIONS & RANGES:',
        '- pelvis (root): x [-45..45] (+ lean forward, - lean back), y [-180..180] (+ turn left), z [-30..30] (+ drop left hip)',
        '- lumbar, thorax: x (+ flex forward, - arch back), y (+ twist left), z (+ bend right)',
        '- neck, head: x (+ nod down, - look up), y (+ turn left), z (+ tilt)',
        '- leftShoulder / rightShoulder: flex [-60..175] (+ raise arm forward, - swing back), abduct [-25..165] (+ raise arm out sideways), twist [-90..90] (+ external/internal roll)',
        '- leftElbow / rightElbow: flex [0..145] (0=straight, + bend forearm forward), twist [-90..90] (forearm pronation/supination)',
        '- leftWrist / rightWrist: flex [-75..75], twist [-105..105], deviate [-35..35]',
        '- leftHip / rightHip: flex [-35..125] (+ lift thigh forward/sitting, - extend leg back), abduct [-25..75] (+ spread leg out), twist [-55..55] (+ turn knee/toe out)',
        '- leftKnee / rightKnee: flex [0..145] (0=straight, + bend shin backward)',
        '- leftAnkle / rightAnkle: flex [-45..55] (+ toes up dorsiflex, - point toes down), roll [-25..25], twist [-35..35]',
        '',
        'REFERENCE PRESET ANGLES SHOWN IN POSE CHART:',
      ];
      for (const key of ['neutral', 'contrapposto', 'sit', 'stride', 'apose', 'crouch']) {
        const pr = HumanPresets.POSE_PRESETS[key];
        if (!pr) continue;
        lines.push(`\n[${key}] (${pr.name}):`);
        lines.push(JSON.stringify(pr.joints));
      }
      return lines.join('\n');
    }

  async capturePoseChart() {
      const THREE = this.THREE;
      const loader = this.loader;
      if (!THREE || !loader?.renderer || !loader?.scene || !loader?.camera) return null;

      const savedPose = HumanPresets.clonePose(this.pose);
      const savedPos = { ...this.transformOptions.position };
      const savedOrient = { ...this.transformOptions.orientation };
      const savedScale = this.transformOptions.scale;
      const savedGizmoVis = this.gizmo?.group?.visible;

      if (this.gizmo?.group) this.gizmo.group.visible = false;

      const tileW = 460;
      const tileH = 480;
      const cols = 3;
      const rows = 2;
      const pad = 10;
      const footerH = 112;

      const out = document.createElement('canvas');
      out.width = cols * tileW + (cols + 1) * pad;
      out.height = rows * tileH + (rows + 1) * pad + footerH;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#0c1017';
      ctx.fillRect(0, 0, out.width, out.height);

      const dom = loader.renderer.domElement;
      const domW = dom.clientWidth || 1024;
      const domH = dom.clientHeight || 768;
      const aspect = domW / Math.max(1, domH);
      const cropS = Math.min(domW, domH);
      const rawS = Math.min(dom.width, dom.height);
      const rawSx = (dom.width - rawS) * 0.5;
      const rawSy = (dom.height - rawS) * 0.5;

      const keys = ['neutral', 'contrapposto', 'sit', 'stride', 'apose', 'crouch'];
      const fov = 34;
      const tempCam = new THREE.PerspectiveCamera(fov, aspect, 0.05, 100);
      const box = new THREE.Box3();
      const viewDir = new THREE.Vector3(0.50, 0.18, 0.85).normalize();

      try {
        this.setTransform({ position: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0 } });

        for (let i = 0; i < keys.length; i++) {
          const key = keys[i];
          const preset = HumanPresets.POSE_PRESETS[key];
          if (!preset) continue;

          this.pose = HumanPresets.clonePose(preset.joints);
          this.applyPose();

          box.makeEmpty();
          if (this._hideParametricBody && this.fbxExplorer?.containerGroup?.visible) {
            this.fbxExplorer.containerGroup.updateMatrixWorld(true);
            box.setFromObject(this.fbxExplorer.containerGroup);
          } else if (this.rootGroup) {
            this.rootGroup.updateMatrixWorld(true);
            box.setFromObject(this.rootGroup);
          }
          const center = box.isEmpty() ? new THREE.Vector3(0, 0.85, 0) : box.getCenter(new THREE.Vector3());
          const size = box.isEmpty() ? new THREE.Vector3(0.6, 1.7, 0.5) : box.getSize(new THREE.Vector3());
          const span = Math.max(size.x, size.y, size.z, 0.5);
          const dist = (span * 0.5) / (Math.tan((fov * Math.PI) / 360) * 0.72);

          tempCam.position.copy(center).addScaledVector(viewDir, dist);
          tempCam.lookAt(center);
          tempCam.updateMatrixWorld(true);

          const col = i % cols;
          const row = Math.floor(i / cols);
          const dx = pad + col * (tileW + pad);
          const dy = pad + row * (tileH + pad);

          ctx.fillStyle = '#151b26';
          ctx.fillRect(dx, dy, tileW, tileH);

          loader.renderer.render(loader.scene, tempCam);
          ctx.drawImage(dom, rawSx, rawSy, rawS, rawS, dx, dy, tileW, tileW);

          ctx.strokeStyle = 'rgba(88, 166, 255, 0.25)';
          ctx.strokeRect(dx, dy, tileW, tileH);

          ctx.fillStyle = 'rgba(13, 17, 23, 0.86)';
          ctx.fillRect(dx + 8, dy + 8, 185, 24);
          ctx.fillStyle = '#79c0ff';
          ctx.font = 'bold 13px ui-monospace, monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${key.toUpperCase()} (${preset.name})`, dx + 14, dy + 20);

          const j = preset.joints;
          const cap1 = `pelvis(${j.pelvis.x},${j.pelvis.y},${j.pelvis.z}) lum(${j.lumbar.x}) lSh(${j.leftShoulder.flex},${j.leftShoulder.abduct}) lEl(${j.leftElbow.flex})`;
          const cap2 = `lHip(${j.leftHip.flex},${j.leftHip.abduct}) lKn(${j.leftKnee.flex}) rHip(${j.rightHip.flex},${j.rightHip.abduct}) rKn(${j.rightKnee.flex})`;
          ctx.fillStyle = '#0f141d';
          ctx.fillRect(dx, dy + tileW - 14, tileW, tileH - tileW + 14);
          ctx.fillStyle = '#d5dde7';
          ctx.font = '10.5px ui-monospace, monospace';
          ctx.fillText(cap1, dx + 8, dy + tileW - 2);
          ctx.fillText(cap2, dx + 8, dy + tileW + 14);
        }

        const fy = rows * tileH + (rows + 1) * pad;
        ctx.fillStyle = '#131923';
        ctx.fillRect(pad, fy, out.width - pad * 2, footerH - pad);
        ctx.strokeStyle = 'rgba(88,166,255,0.35)';
        ctx.strokeRect(pad, fy, out.width - pad * 2, footerH - pad);
        ctx.fillStyle = '#79c0ff';
        ctx.font = 'bold 13px ui-monospace, monospace';
        ctx.fillText('HUMAN POSE CALIBRATION CHART (+Y Up, +Z Front, +X Char-Left, Angles in Degrees)', pad + 12, fy + 20);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '11.5px ui-monospace, monospace';
        ctx.fillText('pelvis/lumbar/thorax/neck/head: {x: +fwd, y: +turnL, z: +tilt}  |  shoulder/hip: {flex: +fwd/up, abduct: +out, twist: +roll}', pad + 12, fy + 44);
        ctx.fillText('elbow: {flex: 0..145 +fwd, twist}  |  knee: {flex: 0..145 +back}  |  ankle: {flex: +toesUp/-down, roll, twist}', pad + 12, fy + 66);
        ctx.fillStyle = '#ffe57f';
        ctx.fillText('Paste this chart + Pose Spec / LLM Brief JSON to ask an LLM for modified poses (e.g. "sit on couch with legs crossed").', pad + 12, fy + 88);
      } finally {
        this.pose = savedPose;
        this.setTransform({ position: savedPos, orientation: savedOrient, scale: savedScale });
        this.applyPose();
        if (this.gizmo?.group && savedGizmoVis !== undefined) this.gizmo.group.visible = savedGizmoVis;
        loader.renderer.render(loader.scene, loader.camera);
      }

      let copied = false;
      try {
        const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
        if (blob && navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
          await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
          copied = true;
        }
      } catch (_) {}

      return {
        canvas: out,
        dataUrl: out.toDataURL('image/png'),
        copied,
        specText: this.exportLLMPoseSpecText(),
      };
    }

  async setFigureModel(figureKey = 'sculpted') {
      this.figureModel = figureKey;
      if (figureKey === 'sculpted' && !this.fbxExplorer) {
        this._hideParametricBody = false;
        this._refreshSelectedVisuals();
        this.ui?.syncFigureBar?.();
        return true;
      }
      if (!this.fbxExplorer && typeof FBXExplorer !== 'undefined') {
        this.fbxExplorer = new FBXExplorer(this);
      }
      if (this.fbxExplorer) {
        return await this.fbxExplorer.switchFigure(figureKey);
      }
      return false;
    }
  async toggleFigureDance(forceState = null) {
      if (!this.fbxExplorer && typeof FBXExplorer !== 'undefined') {
        this.fbxExplorer = new FBXExplorer(this);
      }
      if (!this.fbxExplorer) return false;
      const isPlayingAnim = this.fbxExplorer.controlMode === 'dance';
      const want = forceState !== null ? Boolean(forceState) : !isPlayingAnim;
      await this.fbxExplorer.setDanceActive(want);
      return want;
    }

  beginTouchPoseGesture() {
      this._touchPreSnap = this.history?.captureSnapshot() || null;
    }

  applyJointAxesStream(jointName, packet = {}) {
      const meta = HumanPresets.JOINT_LIMITS[jointName];
      const current = this.pose[jointName];
      if (!meta || !current) return false;

      for (const axis of meta.axes) {
        let nextVal = current[axis.key] || 0;
        if (packet.valuesDeg && packet.valuesDeg[axis.key] !== undefined) {
          nextVal = packet.valuesDeg[axis.key];
        } else if (packet.deltaDeg && packet.deltaDeg[axis.key] !== undefined) {
          nextVal += packet.deltaDeg[axis.key];
        }
        current[axis.key] = Math.max(axis.min, Math.min(axis.max, nextVal));
      }

      this.applyPose();
      this.ui?.syncValues?.();
      return true;
    }

  endTouchPoseGesture() {
      if (this._touchPreSnap) {
        this.history?.pushSnapshot(this._touchPreSnap);
        this._touchPreSnap = null;
      }
    }

  getActiveDisplayMeshes() {
        if (this._hideParametricBody && this.fbxExplorer?.fbxRoot) {
          return (this.fbxExplorer.meshes || []).map((e) => e.obj).filter((o) => o && o.visible);
        }
        return (this.segmentMeshes || []).filter((o) => o && o.visible);
      }

  async captureDiagnosticScreenshot(multiView = false) {
        const THREE = this.THREE;
        const loader = this.loader;
        if (!THREE || !loader?.renderer || !loader?.scene || !loader?.camera) return null;

        if (multiView) {
          const insp = this.openInspector();
          if (insp) {
            if (!insp.isOpen) insp.open();
            await insp.captureMultiViewSheet();
            return { multiView: true };
          }
        }

        const dom = loader.renderer.domElement;
        const w = dom.width || dom.clientWidth || 1024;
        const h = dom.height || dom.clientHeight || 768;
        const footerH = 56;

        const out = document.createElement('canvas');
        out.width = w;
        out.height = h + footerH;
        const ctx = out.getContext('2d');
        ctx.fillStyle = '#0d1117';
        ctx.fillRect(0, 0, out.width, out.height);

        loader.renderer.render(loader.scene, loader.camera);
        ctx.drawImage(dom, 0, 0, w, h);

        const figLabels = {
          sculpted: 'Sculpted Human',
          maleBot: 'Mixamo Male',
          femaleBot: 'Mixamo Female',
          highpolyBot: 'Detailed Robot',
        };
        const figKey = this.figureModel || 'sculpted';
        const exp = this.fbxExplorer;
        const isAnim = Boolean(exp && exp.controlMode === 'dance');
        let motionText = 'Pose';
        if (isAnim) {
          const cat = exp.getAnimationCatalog?.() || [];
          const entry = cat.find((a) => a.id === exp._activeAnimId);
          motionText = `Animation: ${entry?.label || 'Active'}`;
        }
        const camPos = loader.camera.position;
        const bannerText = `Model: ${figLabels[figKey] || figKey}  |  ${motionText}  |  Cam: (${camPos.x.toFixed(2)}, ${camPos.y.toFixed(2)}, ${camPos.z.toFixed(2)})`;

        ctx.fillStyle = '#131923';
        ctx.fillRect(0, h, out.width, footerH);
        ctx.strokeStyle = 'rgba(88,166,255,0.35)';
        ctx.strokeRect(0, h, out.width, footerH);
        ctx.fillStyle = '#79c0ff';
        ctx.font = 'bold 14px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(bannerText, 14, h + footerH * 0.5);

        let copied = false;
        try {
          const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
          if (blob && navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
            await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
            copied = true;
          }
        } catch (_) {}

        return {
          canvas: out,
          dataUrl: out.toDataURL('image/png'),
          copied,
          summary: bannerText,
        };
      }

  isTorsoEditActive() {
      return Boolean(this.torsoEditor && this.torsoEditor.isActive);
    }

  openTorsoEditor() {
      if (typeof TorsoBezierEditor === 'undefined') return null;
      if (!this.torsoEditor) this.torsoEditor = new TorsoBezierEditor(this);
      this.torsoEditor.toggle();
      this.midiPanel?.syncProfile?.();
      return this.torsoEditor;
    }
  setBezierTorso(dataOrNull = null) {
      if (dataOrNull && typeof TorsoBezierSurface !== 'undefined') {
        this.bezierTorsoSurface = dataOrNull instanceof TorsoBezierSurface
          ? dataOrNull
          : TorsoBezierSurface.fromCompactJSON(dataOrNull);
      } else {
        this.bezierTorsoSurface = null;
      }
      this._rebuildAndSync();
      return this.bezierTorsoSurface;
    }

  _ensureCameraWobble() {
      if (!this.wobbleSettings) {
        this.wobbleSettings = { oscillationEnabled: false, oscillationRadius: 0.08, oscillationSpeed: 0.34 };
      }
      if (
        this._ownsLoader &&
        !this._wobbleCleanup &&
        typeof globalThis.CameraViewTools !== 'undefined' &&
        this.loader?.camera &&
        this.loader?.controls &&
        this.THREE
      ) {
        this._wobbleCleanup = globalThis.CameraViewTools.installCameraWobble(
          this.THREE,
          this.loader.camera,
          this.loader.controls,
          {
            getSettings: () => this.wobbleSettings,
            getActiveManipulator: () => (
              this.torsoEditor?.isActive ? this.torsoEditor.manip : (this.gizmo?.jointManipulator || null)
            ),
          }
        );
      }
    }

  setCameraWobble(enabled, radius = null, speed = null) {
      this._ensureCameraWobble();
      this.wobbleSettings.oscillationEnabled = Boolean(enabled);
      if (radius !== null) this.wobbleSettings.oscillationRadius = Number(radius);
      if (speed !== null) this.wobbleSettings.oscillationSpeed = Number(speed);
      if (!this.wobbleSettings.oscillationEnabled && this.loader?.camera && this.loader?.controls) {
        this.loader.controls._unwrapWobble?.();
        this.loader.camera.lookAt(this.loader.controls.target);
      }
      return this.wobbleSettings.oscillationEnabled;
    }

  openMidiPanel() {
      if (typeof HumanMidiPanel === 'undefined') return null;
      if (!this.midiPanel) this.midiPanel = new HumanMidiPanel(this);
      this.midiPanel.toggle();
      return this.midiPanel;
    }
}

globalThis.Human = Human;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { Human, SquircleSurface: globalThis.SquircleSurface };
}