/**
 * [TEMP-TORSO-TWEAKER]
 * Temporary fine-tuning dialog for dialing in the pelvis, butt, crotch V,
 * shoulders, and upper chest. Marked for clean deletion once finalized.
 */
class TorsoTweaker {
  static get DEFAULTS() {
    return {
      // Butt & Sacrum
      gluteFullness: 0.022,
      glutePeakY: 0.012,
      gluteSpan: 0.085,
      gluteBottomRound: 0.018,
      gluteBackShift: -0.012,
      gluteCleft: 0.26,
      sacrumBlend: 0.012,
      // Crotch V & Hips
      pelvisDrop: 0.032,
      crotchSaddleWidth: 0.018,
      inguinalVLift: 0.048,
      inguinalVSharpness: 0.15,
      backFoldLift: 0.62,
      pubisForward: 0.006,
      // Shoulders & Upper Chest
      shoulderExtendY: 0.054,
      shoulderWidthTop: 0.93,
      shoulderRise: 0.022,
      pecPeakY: 0.50,
      chestFullness: 0.024,
      upperChestRecess: 0.018,
      collarFrontDepth: 0.56,
      collarBackShift: -0.010,
    };
  }

  static get GROUPS() {
    return [
      {
        title: 'Butt & Sacrum',
        open: true,
        fields: [
          ['gluteFullness', 'Glute Fullness', 0.0, 0.060, 0.001],
          ['glutePeakY', 'Glute Peak Y', -0.025, 0.050, 0.002],
          ['gluteSpan', 'Upper Glute Span', 0.035, 0.150, 0.003],
          ['gluteBottomRound', 'Lower Butt Roundness', 0.0, 0.040, 0.001],
          ['gluteBackShift', 'Pelvis Bottom Back Shift', -0.030, 0.015, 0.001],
          ['sacrumBlend', 'Sacrum Fill', 0.0, 0.035, 0.001],
          ['gluteCleft', 'Glute Cleft', 0.0, 0.80, 0.02],
        ],
      },
      {
        title: 'Front Crotch V & Hips',
        open: true,
        fields: [
          ['pelvisDrop', 'Crotch Drop', 0.010, 0.060, 0.002],
          ['crotchSaddleWidth', 'Saddle Width', 0.006, 0.045, 0.001],
          ['inguinalVLift', 'Front V Lift', 0.010, 0.085, 0.002],
          ['inguinalVSharpness', 'V Sharpness (low=sharp)', 0.05, 0.45, 0.01],
          ['backFoldLift', 'Rear Fold Arch Wrap', 0.0, 1.0, 0.02],
          ['pubisForward', 'Pubis Forward', 0.0, 0.030, 0.001],
        ],
      },
      {
        title: 'Shoulders & Upper Chest',
        open: false,
        fields: [
          ['shoulderExtendY', 'Shoulder Top Height', 0.025, 0.080, 0.002],
          ['shoulderWidthTop', 'Shoulder Top Width', 0.70, 1.05, 0.01],
          ['shoulderRise', 'Trapezius / Shoulder Lift', 0.0, 0.045, 0.002],
          ['pecPeakY', 'Breast / Pec Peak Height', 0.35, 0.70, 0.01],
          ['chestFullness', 'Chest Fullness', 0.0, 0.055, 0.002],
          ['upperChestRecess', 'Upper Chest Recess', 0.0, 0.040, 0.001],
          ['collarFrontDepth', 'Collar Front Depth', 0.35, 0.95, 0.02],
          ['collarBackShift', 'Collar Back Shift', -0.025, 0.010, 0.001],
        ],
      },
    ];
  }

  constructor(human) {
    this.human = human;
    this.dialog = null;
    this.inputs = {};
    if (!human.torsoTweaks) {
      human.torsoTweaks = { ...TorsoTweaker.DEFAULTS };
    }
  }

  toggle() {
    if (this.dialog?.element) {
      const hidden = this.dialog.element.style.display === 'none';
      this.dialog.element.style.display = hidden ? 'flex' : 'none';
      if (hidden) this.dialog.bringToFront?.();
      return;
    }
    this.open();
  }

  open() {
    if (this.dialog?.element) {
      this.dialog.element.style.display = 'flex';
      this.dialog.bringToFront?.();
      return;
    }
    const make = globalThis.makeElement;
    if (!make || typeof UITools === 'undefined') return;

    const root = make('div', { className: 'hu-panel' });
    const status = make('div', { className: 'hu-hint', style: { color: '#79c0ff' } },
      'Temporary [TEMP] Torso Tweaker — live updates torso_unified.'
    );
    root.appendChild(status);

    for (const grp of TorsoTweaker.GROUPS) {
      const body = make('div', { className: 'hu-more-body' });
      for (const [key, label, min, max, step] of grp.fields) {
        const cur = this.human.torsoTweaks[key] ?? TorsoTweaker.DEFAULTS[key];
        const valSpan = make('span', { className: 'hu-val' }, cur.toFixed(3));
        const slider = make('input', {
          type: 'range',
          className: 'hu-slider',
          min: String(min),
          max: String(max),
          step: String(step),
          value: String(cur),
          onInput: (e) => {
            const v = parseFloat(e.target.value);
            this.human.torsoTweaks[key] = v;
            valSpan.textContent = v.toFixed(3);
            this.human._rebuildAndSync();
            this.human.inspector?.redrawOverlay?.();
          },
        });
        this.inputs[key] = { slider, valSpan };
        body.appendChild(make('div', { className: 'hu-row' },
          make('div', { className: 'hu-row-head' }, make('span', label), valSpan),
          slider
        ));
      }
      root.appendChild(make('details', { className: 'hu-more', open: grp.open },
        make('summary', grp.title),
        body
      ));
    }

    root.appendChild(make('div', { className: 'hu-presets' },
      make('button', {
        className: 'hu-btn',
        onClick: () => {
          Object.assign(this.human.torsoTweaks, TorsoTweaker.DEFAULTS);
          for (const [k, ref] of Object.entries(this.inputs)) {
            const v = this.human.torsoTweaks[k];
            ref.slider.value = String(v);
            ref.valSpan.textContent = v.toFixed(3);
          }
          this.human._rebuildAndSync();
          this.human.inspector?.redrawOverlay?.();
          status.textContent = 'Reset to tuned defaults.';
        },
      }, 'Reset'),
      make('button', {
        className: 'hu-btn active',
        onClick: async () => {
          const json = JSON.stringify(this.human.torsoTweaks, null, 2);
          try {
            await navigator.clipboard.writeText(json);
            status.textContent = '✓ Copied tuned TorsoTweaker JSON to clipboard!';
          } catch (_) {
            console.log('[TorsoTweaker]', json);
            status.textContent = 'Logged tuned JSON to console.';
          }
        },
      }, 'Copy JSON')
    ));

    this.dialog = UITools.makeDialog({
      title: 'Torso Tweaker [TEMP]',
      content: root,
      width: '320px',
      height: '580px',
      position: [388, 18],
      allowMaximize: false,
      allowTransparency: true,
      stateId: 'temp_torso_tweaker',
      onClose: () => { this.dialog = null; },
    });
  }

  destroy() {
        if (this.dialog && typeof this.dialog.close === 'function') {
          try { this.dialog.close(); } catch (e) {}
        }
        this.dialog = null;
        this.inputs = {};
      }
}

globalThis.TorsoTweaker = TorsoTweaker;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = TorsoTweaker;
}