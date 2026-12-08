/**
 * HumanMidiPanel
 * 2D SVG DJ-Tech MIX-101 MIDI Controller + WebMIDI hardware link for Human.
 * - Jog Shuttle wheel nudges the active SmartPlane along its perpendicular Z/normal axis
 *   (even live mid-drag!) in Torso Edit Mode and IK Pose Mode.
 * - Encoders 1 / Load / 2 drive SmartPlane U / V / Normal-Z in Torso Edit Mode, or R/G/B joint axes in Pose Mode.
 */
class HumanMidiPanel {
  static get BINDINGS_KEY() { return 'dj_mix101_midi_bindings_v1'; }

  constructor(human) {
      this.human = human;
      this.dialog = null;
      this.surface = null;
      this.midiAccess = null;
      this.bindings = this._loadBindings();
      this._learnControlId = null;
      this._lastHwCc = new Map();
      this._statusEl = null;
      this.jogMode = 'normal'; // 'normal' | 'rotate'
    }
  _loadBindings() {
    try {
      const raw = localStorage.getItem(HumanMidiPanel.BINDINGS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    // Default MIX-101 CC/Note fallback map (learn overrides cleanly)
    return {};
  }

  _saveBindings() {
    try { localStorage.setItem(HumanMidiPanel.BINDINGS_KEY, JSON.stringify(this.bindings)); } catch (_) {}
  }

  async open() {
    if (this.dialog?.element && document.body.contains(this.dialog.element)) {
      this.dialog.element.style.display = 'flex';
      this.dialog.bringToFront?.();
      this.syncProfile();
      return this.dialog;
    }

    const make = globalThis.makeElement;
    if (!make || typeof UITools === 'undefined') return null;

    const wrap = make('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', fontFamily: 'monospace', fontSize: '11px', color: '#cbd5e1' } });
    const statusEl = make('div', { style: { padding: '5px 8px', background: '#090e17', border: '1px solid #1e293b', borderRadius: '5px', color: '#84cc16' } }, 'Loading 2D MIDI Controller...');
    this._statusEl = statusEl;

    const surfaceHost = make('div', { style: { width: '100%' } });
    const legendEl = make('div', { style: { fontSize: '10px', color: '#94a3b8', lineHeight: '1.45', background: '#090e17', padding: '6px 8px', borderRadius: '5px', border: '1px solid #1e293b' } });
    this._legendEl = legendEl;

    const btnRow = make('div', { style: { display: 'flex', gap: '6px' } },
      make('button', {
        className: 'hu-btn',
        style: { flex: '1' },
        onClick: () => this._connectWebMidi(true),
      }, '🎹 Reconnect WebMIDI'),
      make('button', {
        className: 'hu-btn',
        style: { color: '#fca5a5' },
        onClick: () => {
          this.bindings = {};
          this._saveBindings();
          statusEl.textContent = 'Cleared saved MIDI bindings. Hold a control + move hardware to learn.';
        },
      }, 'Clear Learn')
    );

    wrap.append(statusEl, surfaceHost, legendEl, btnRow);

    this.dialog = UITools.makeDialog({
      title: '🎛️ 2D MIDI Controller (MIX-101 + SmartPlane Z)',
      content: wrap,
      width: '430px',
      height: 'auto',
      position: [Math.max(20, window.innerWidth - 450), Math.max(40, window.innerHeight - 520)],
      allowMaximize: false,
      allowTransparency: true,
      stateId: 'human_midi_2d_panel',
      onClose: () => {
        if (this.surface) { this.surface.destroy(); this.surface = null; }
        this.dialog = null;
      },
    });

    await this._ensureSurfaceScripts();
    if (typeof globalThis.MidiSurface2D === 'function' && surfaceHost.isConnected) {
      this.surface = new globalThis.MidiSurface2D(surfaceHost, {
        schema: 'djtech_mix101',
        onControl: (evt) => this._routeEvent(evt),
        onLearnHold: ({ controlId, holding }) => {
          this._learnControlId = holding ? controlId : null;
          if (holding) statusEl.textContent = `MIDI LEARN: Move hardware control for "${controlId}"...`;
        },
      });
      this.syncProfile();
      statusEl.textContent = '2D MIDI ready — Drag Jog Wheel to push SmartPlane Z / Normal!';
    } else {
      statusEl.textContent = 'Could not load WorkshopAssets/MidiSurface2D.js';
    }

    this._connectWebMidi(false);
    return this.dialog;
  }

  toggle() {
    if (this.dialog?.element && this.dialog.element.style.display !== 'none') {
      this.dialog.close();
    } else {
      this.open();
    }
  }

  async _ensureSurfaceScripts() {
    const loadUrl = (rel) => {
      if (typeof ThreeJSLoader !== 'undefined' && typeof ThreeJSLoader.resolveAppUrl === 'function') {
        return ThreeJSLoader.resolveAppUrl(rel);
      }
      return this.human?._resolveAssetUrl?.(rel) || `/${rel}`;
    };
    const loadScript = (rel) => new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = loadUrl(rel);
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
    if (typeof globalThis.MidiControllerProfiles === 'undefined') {
      await loadScript('WorkshopAssets/MidiControllerProfiles.js');
    }
    if (typeof globalThis.MidiSurface2D === 'undefined') {
      await loadScript('WorkshopAssets/MidiSurface2D.js');
    }
  }

  async _connectWebMidi(verbose = false) {
    if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') {
      if (verbose && this._statusEl) this._statusEl.textContent = 'WebMIDI unavailable in this browser (2D SVG works!).';
      return false;
    }
    try {
      const access = await navigator.requestMIDIAccess();
      this.midiAccess = access;
      const bindInputs = () => {
        const names = [];
        for (const inp of access.inputs.values()) {
          names.push(inp.name || 'MIDI');
          inp.onmidimessage = (msg) => this._onMidiMessage(msg);
        }
        if (this._statusEl && names.length > 0) {
          this._statusEl.textContent = `🎹 Linked: ${names.join(', ')} (Jog = SmartPlane Z)`;
        }
      };
      access.onstatechange = bindInputs;
      bindInputs();
      return true;
    } catch (_) {
      return false;
    }
  }

  _onMidiMessage(msg) {
    const [status, data1, data2 = 0] = msg.data || [];
    const cmd = status & 0xf0;
    const ch = status & 0x0f;
    if (cmd !== 0xb0 && cmd !== 0x90 && cmd !== 0x80) return;

    const sig = cmd === 0xb0 ? `cc:${ch}:${data1}` : `note:${ch}:${data1}`;

    if (this._learnControlId) {
      this.bindings[sig] = this._learnControlId;
      this._saveBindings();
      if (this._statusEl) this._statusEl.textContent = `✓ Learned ${sig} → ${this._learnControlId}`;
      this.surface?.setLearnControl(null);
      this._learnControlId = null;
    }

    const controlId = this.bindings[sig] || this._guessMix101Control(cmd, data1);
    if (!controlId) return;

    if (cmd === 0x90 || cmd === 0x80) {
      const pressed = cmd === 0x90 && data2 > 0;
      if (!pressed) return;
      this.surface?.setControlActive(controlId, true, { pulse: true });
      this._routeEvent({ controlId, value: 1, delta: 0, active: true, source: 'midi' });
      return;
    }

    const isRel = controlId === 'jog' || controlId === 'enc1' || controlId === 'encLoad' || controlId === 'enc2';
    if (isRel) {
      // Handle standard 2's complement (1..63 = CW, 65..127 = CCW) and binary offset (64+d)
      let rel = 0;
      if (data2 > 0 && data2 < 64) rel = data2;
      else if (data2 > 64) rel = data2 - 128;
      if (rel === 0) return;
      const d = rel * 0.08;
      this.surface?.pulseControl(controlId, -d);
      this._routeEvent({ controlId, value: 0.5, delta: -d, active: true, source: 'midi' });
    } else {
      const val = data2 / 127;
      this.surface?.setControlValue(controlId, val, { silent: true });
      this._routeEvent({ controlId, value: val, delta: 0, active: true, source: 'midi' });
    }
  }

  _guessMix101Control(cmd, num) {
    if (cmd === 0x90 || cmd === 0x80) {
      const nMap = { 59: 'play', 60: 'cue', 61: 'ab', 50: 'fx1', 51: 'fx2', 48: 'pflA', 49: 'pflB', 52: 'sync', 53: 'select' };
      return nMap[num] || null;
    }
    const cMap = { 24: 'jog', 25: 'jog', 17: 'enc1', 18: 'encLoad', 19: 'enc2', 20: 'faderA', 21: 'faderB', 22: 'crossfader' };
    return cMap[num] || null;
  }

  syncProfile() {
      if (!this.surface) return;
      const h = this.human;
      const inTorso = Boolean(h.torsoEditor?.isActive);

      if (inTorso) {
        const te = h.torsoEditor;
        const pf = te.manip?.planeFlipper;
        const spec = te.manip?.frame?.getPlaneSpec(pf?.activePlane || 'tangent');
        const allowU = spec?.allowU !== false;
        const allowV = spec?.allowV !== false;
        const allowN = spec?.allowNormal !== false;
        const allowRot = pf?._isRimRotateAllowedForPlane?.() ?? (spec?.allowRotate !== false);
        const isJogRot = this.jogMode === 'rotate';

        const items = [
          {
            id: 'jog',
            label: isJogRot
              ? (allowRot ? 'Jog → Rotate Frame/Bar' : 'Jog → Rotate (Locked)')
              : (allowN ? 'Jog → SmartPlane Z (Normal)' : 'Jog → Z (X=0 Locked)'),
            color: isJogRot ? (allowRot ? '#fbbf24' : '#475569') : (allowN ? '#fde047' : '#475569')
          },
          { id: 'enc1',    label: allowU ? 'Enc 1 → SmartPlane U' : 'Enc 1 → U (Locked)',       color: allowU ? '#2684ff' : '#475569' },
          { id: 'encLoad', label: allowV ? 'Enc Load → SmartPlane V' : 'Enc Load → V (Locked)', color: allowV ? '#1ee87a' : '#475569' },
          { id: 'enc2',    label: allowN ? 'Enc 2 → SmartPlane Z' : 'Enc 2 → Z (Locked)',       color: allowN ? '#fde047' : '#475569' },
          { id: 'hiB',     label: allowRot ? 'Hi B → Rotate Frame/Bar' : 'Hi B → Rotate (Locked)', color: allowRot ? '#fb923c' : '#475569' },
          { id: 'ab',      label: 'A/B → Jog: Z / Rotate',                                      color: '#facc15' },
          { id: 'faderA',  label: 'Fader A → Global Squareness',                                color: '#00f2fe' },
          { id: 'play',    label: 'Play → Flip SmartPlane',                                     color: '#34d399' },
          { id: 'fx1',     label: 'FX 1 → Point / Row / Col',                                   color: '#f59e0b' },
          { id: 'fx2',     label: 'FX 2 → Toggle 3D Wobble',                                    color: '#38bdf8' },
          { id: 'pflA',    label: 'PFL A → Prev Row',                                           color: '#a78bfa' },
          { id: 'pflB',    label: 'PFL B → Next Row',                                           color: '#a78bfa' },
          { id: 'cue',     label: 'Cue → Undo Last Edit',                                       color: '#ef4444' },
        ];
        const colorMap = {};
        items.forEach((it) => { colorMap[it.id] = it.color; });
        this.surface.applyColorProfile({
          targetId: `torso (${spec?.label || 'Surf'})`,
          profile: { label: 'Torso Bezier + SmartPlane', items },
          colorMap
        });
        this.surface.setControlState('jog', { hubText: isJogRot ? 'ROTATE' : 'Z-AXIS' });
        this.surface.setControlState('ab', { active: isJogRot });
        if (this._legendEl) {
          this._legendEl.textContent =
            `TORSO (${spec?.label || 'SmartPlane'}): Jog=${isJogRot ? (allowRot ? 'ROTATE' : 'ROT LOCKED') : (allowN ? 'Z-Normal' : 'Z LOCKED')} • ` +
            `Enc1/Load/2=U/V/Z • HiB=Rotate • A/B=Toggle Jog Z/Rot • Play=Flip`;
        }
        return;
      }

      const jName = h.selectedJoint || 'rightShoulder';
      const meta = HumanPresets.JOINT_LIMITS[jName];
      const axes = meta?.axes || [];
      const items = [
        { id: 'jog', label: 'Jog → SmartPlane Z / Closest Axis', color: '#00f2fe' },
      ];
      const encIds = ['enc1', 'encLoad', 'enc2'];
      const fadIds = ['faderA', 'faderB', 'crossfader'];
      const cols = ['#ff5f56', '#3fb950', '#58a6ff'];
      axes.forEach((ax, idx) => {
        if (encIds[idx]) items.push({ id: encIds[idx], label: `${encIds[idx].toUpperCase()} → ${ax.label}`, color: cols[idx] });
        if (fadIds[idx]) items.push({ id: fadIds[idx], label: `${fadIds[idx]} → ${ax.label}`, color: cols[idx] });
      });
      items.push(
        { id: 'hiB',  label: 'Hi B → Finger Curl',      color: '#f472b6' },
        { id: 'midB', label: 'Mid B → Finger Spread',   color: '#a3e635' },
        { id: 'pflA', label: 'PFL A → Prev Joint',      color: '#f43f5e' },
        { id: 'pflB', label: 'PFL B → Next Joint',      color: '#f43f5e' },
        { id: 'play', label: 'Play → Cycle Pose Preset',color: '#fbbf24' }
      );
      const colorMap = {};
      items.forEach((it) => { colorMap[it.id] = it.color; });
      this.surface.applyColorProfile({ targetId: 'human', profile: { label: meta?.label || jName, items }, colorMap });
      this.surface.setControlState('jog', { hubText: 'Z / AX' });
      this.surface.setControlState('ab', { active: false });
      if (this._legendEl) {
        this._legendEl.textContent = `POSE (${meta?.label || jName}): Jog = IK Z-Normal / Active Axis • Encoders & Faders = Joint R/G/B • PFL A/B = Switch Joint`;
      }
    }

  _routeEvent(evt) {
      if (!evt) return;
      const h = this.human;
      const { controlId, value, delta } = evt;

      if (h.torsoEditor?.isActive) {
        const te = h.torsoEditor;
        const manip = te.manip;
        const d = -(Number(delta) || 0);

        if (controlId === 'ab') {
          this.jogMode = this.jogMode === 'rotate' ? 'normal' : 'rotate';
          this.syncProfile();
          if (this._statusEl) {
            this._statusEl.textContent = this.jogMode === 'rotate'
              ? '🎛️ Jog Wheel switched to ROTATE (9-Pt Frame / 1D Bar)'
              : '🎛️ Jog Wheel switched to SmartPlane Z (Normal)';
          }
          return;
        }

        if (controlId === 'faderA') {
          h.shapeOptions.squareness = Math.max(0, Math.min(1, Number(value)));
          te._rebuildMeshFromSurface();
          h.ui?.syncValues?.();
          return;
        }
        if (controlId === 'fx1') {
          const modes = ['point', 'row', 'col'];
          te.setSelectionMode(modes[(modes.indexOf(te.selectionMode) + 1) % modes.length]);
          return;
        }
        if (controlId === 'fx2') {
          h.setCameraWobble?.(!h.wobbleSettings?.oscillationEnabled);
          return;
        }
        if (controlId === 'pflA' || controlId === 'pflB') {
          if (!te.selected) {
            te.selectControl(6, 3, 1);
            return;
          }
          const step = controlId === 'pflB' ? 1 : -1;
          const nr = Math.max(0, Math.min(12, te.selected.r + step));
          te.selectControl(nr, te.selected.c, te.selected.side);
          return;
        }
        if (controlId === 'cue') {
          te.undo();
          return;
        }

        if (!te.selected) {
          if (this._statusEl) this._statusEl.textContent = 'Click a control dot on the surface first (or press PFL A/B)';
          return;
        }

        if (controlId === 'jog') {
          if (this.jogMode === 'rotate') {
            const rad = d * 0.35;
            if (manip?.nudgeRotate(rad)) {
              if (this._statusEl) this._statusEl.textContent = `↻ Rotated ${rad >= 0 ? '+' : ''}${((rad * 180) / Math.PI).toFixed(1)}°`;
            } else if (this._statusEl) {
              this._statusEl.textContent = '🔒 Rotation locked on this handle/plane (select Center or Main Plane)';
            }
          } else {
            const meters = d * 0.025;
            if (manip?.nudgeNormal(meters)) {
              if (this._statusEl) this._statusEl.textContent = `🎛️ SmartPlane Normal Z: ${meters >= 0 ? '+' : ''}${(meters * 100).toFixed(2)} cm`;
            } else if (this._statusEl) {
              this._statusEl.textContent = '🔒 Normal Z locked by X=0 symmetry — press Play to flip plane';
            }
          }
          return;
        }

        if (controlId === 'enc2') {
          const meters = d * 0.025;
          if (manip?.nudgeNormal(meters)) {
            if (this._statusEl) this._statusEl.textContent = `🎛️ SmartPlane Normal Z: ${meters >= 0 ? '+' : ''}${(meters * 100).toFixed(2)} cm`;
          } else if (this._statusEl) {
            this._statusEl.textContent = '🔒 Normal Z locked by X=0 symmetry — press Play to flip plane';
          }
          return;
        }

        if (controlId === 'enc1' || controlId === 'encLoad') {
          const amt = d * 0.025;
          const ok = controlId === 'enc1' ? manip?.nudgePlanar(amt, 0) : manip?.nudgePlanar(0, amt);
          if (!ok && this._statusEl) {
            this._statusEl.textContent = `🔒 ${controlId === 'enc1' ? 'U' : 'V'} axis locked by centerline symmetry`;
          }
          return;
        }

        if (controlId === 'hiB') {
          const rad = (Number(delta) || 0) * Math.PI * 1.5;
          if (Math.abs(rad) > 1e-6) {
            if (manip?.nudgeRotate(rad)) {
              if (this._statusEl) this._statusEl.textContent = `↻ Rotated ${rad >= 0 ? '+' : ''}${((rad * 180) / Math.PI).toFixed(1)}°`;
            } else if (this._statusEl) {
              this._statusEl.textContent = '🔒 Rotation locked on this handle/plane';
            }
          }
          return;
        }

        if (controlId === 'lowB') {
          const factor = Math.max(0.75, Math.min(1.25, 1 + (Number(delta) || 0) * 1.4));
          const surf = te._getActiveSurface();
          if (surf && Math.abs(factor - 1.0) > 1e-4) {
            te._beginDebouncedJogUndo();
            if (surf.scaleEdgeSpread(te.selected.r, te.selected.c, factor)) {
              te._rebuildMeshFromSurface();
              if (this._statusEl) this._statusEl.textContent = `↔ Corner Spread ×${factor.toFixed(3)}`;
            }
            te._commitDebouncedJogUndo();
          }
          return;
        }

        if (controlId === 'play') {
          manip?.planeFlipper?.flipNextPlane();
          te._syncManipulatorToSelection(false, false);
          te._refreshUI();
          return;
        }
        return;
      }

      const jName = h.selectedJoint || 'rightShoulder';
      if (!h.selectedJoint) h.selectJoint(jName);
      const meta = HumanPresets.JOINT_LIMITS[jName];
      const axes = meta?.axes || [];
      const d = -(Number(delta) || 0);

      if (controlId === 'jog') {
        const manip = h.gizmo?.jointManipulator;
        if (manip && h.gizmo?._isIKJoint?.(jName) && h.ikEnabled !== false && manip.mode === 'planeFlip') {
          if (manip.nudgeNormal(d * 0.045)) return;
        }
        const activeAx = axes.find((a) => a.key === h.gizmo?.activeAxisKey) || axes[0];
        if (activeAx) {
          h.applyJointAxesStream(jName, { deltaDeg: { [activeAx.key]: d * 32 } });
        }
        return;
      }

      const encMap = { enc1: 0, encLoad: 1, enc2: 2 };
      if (controlId in encMap) {
        const ax = axes[encMap[controlId]];
        if (ax) h.applyJointAxesStream(jName, { deltaDeg: { [ax.key]: d * 32 } });
        return;
      }
      const fadMap = { faderA: 0, faderB: 1, crossfader: 2 };
      if (controlId in fadMap) {
        const ax = axes[fadMap[controlId]];
        if (ax) h.applyJointAxesStream(jName, { valuesDeg: { [ax.key]: ax.min + Number(value) * (ax.max - ax.min) } });
        return;
      }
      if (controlId === 'hiB') {
        h.setHandOptions?.({ fingerCurl: Number(value), thumbCurl: Number(value) * 0.85, fingerCurls: { thumb: null, index: null, middle: null, ring: null, pinky: null } });
        return;
      }
      if (controlId === 'midB') {
        h.setHandOptions?.({ fingerSpread: Number(value), thumbSpread: 0.15 + Number(value) * 0.85 });
        return;
      }
      if (controlId === 'pflA' || controlId === 'pflB') {
        const names = Object.keys(HumanPresets.JOINT_LIMITS);
        const idx = names.indexOf(jName);
        h.selectJoint(names[(idx + (controlId === 'pflB' ? 1 : names.length - 1)) % names.length]);
        this.syncProfile();
        return;
      }
      if (controlId === 'play') {
        const presets = Object.keys(HumanPresets.POSE_PRESETS);
        h._presetIdx = ((h._presetIdx || 0) + 1) % presets.length;
        h.setPosePreset(presets[h._presetIdx]);
      }
    }
  destroy() {
    if (this.surface) { this.surface.destroy(); this.surface = null; }
    if (this.dialog && typeof this.dialog.close === 'function') {
      try { this.dialog.close(); } catch (_) {}
    }
    this.dialog = null;
  }
}

globalThis.HumanMidiPanel = HumanMidiPanel;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = HumanMidiPanel;
}