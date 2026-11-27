/**
 * HumanUI
 * Interactive inspector dialog for posing joints, editing directional Bezier profiles
 * via SVG handles, adjusting bone lengths, and tuning materials.
 */
class HumanUI {
  constructor(human) {
    this.human = human;
    this.dialog = null;
    this.uiRefs = {};
    this.activeTab = 'joints';
  }

  injectStyles() {
        const css = `
          .hu-panel { display: flex; flex-direction: column; gap: 10px; font-size: 12px; color: #e2e8f0; }
          .hu-topbar { display: flex; align-items: center; gap: 6px; }
          .hu-hist-group { display: flex; gap: 4px; }
          .hu-seg {
            flex: 1; display: flex; background: rgba(0,0,0,0.28);
            border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; padding: 2px; gap: 2px;
          }
          .hu-seg-btn {
            flex: 1; background: transparent; border: none; color: #b4c2d3; border-radius: 6px;
            padding: 5px 8px; font-size: 11px; font-weight: 600; cursor: pointer; transition: all 0.15s;
          }
          .hu-seg-btn:hover { color: #ffffff; }
          .hu-seg-btn.active { background: rgba(88,166,255,0.28); color: #fff; box-shadow: inset 0 0 0 1px rgba(88,166,255,0.55); }
          .hu-cam-bar {
            display: flex; align-items: center; gap: 4px; padding: 4px 6px;
            background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px;
          }
          .hu-cam-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8; margin-right: 2px; }
          .hu-cam-btn {
            flex: 1; background: rgba(255,255,255,0.05); color: #cbd5e1; border: 1px solid transparent;
            border-radius: 5px; padding: 3px 4px; font-size: 10.5px; cursor: pointer; transition: all 0.14s;
          }
          .hu-cam-btn:hover { background: rgba(88,166,255,0.2); color: #fff; border-color: rgba(88,166,255,0.4); }
          .hu-presets { display: flex; flex-wrap: wrap; gap: 5px; }
          .hu-btn {
            background: rgba(255,255,255,0.07); color: #e2e8f0; border: 1px solid rgba(255,255,255,0.14);
            border-radius: 6px; padding: 5px 9px; font-size: 11px; cursor: pointer; transition: background 0.15s, border-color 0.15s, transform 0.08s;
          }
          .hu-btn:hover:not(:disabled) { background: rgba(88,166,255,0.22); border-color: rgba(88,166,255,0.5); color: #fff; }
          .hu-btn:active:not(:disabled) { transform: scale(0.97); }
          .hu-btn.active { background: rgba(88,166,255,0.28); border-color: #58a6ff; color: #fff; }
          .hu-card {
            display: flex; flex-direction: column; gap: 8px; padding: 9px 10px;
            background: rgba(255,255,255,0.035); border: 1px solid rgba(255,255,255,0.09); border-radius: 9px;
          }
          .hu-tabs { display: flex; gap: 4px; border-bottom: 1px solid rgba(255,255,255,0.12); padding-bottom: 6px; }
          .hu-tab {
            flex: 1; text-align: center; padding: 6px 3px; border-radius: 6px; cursor: pointer;
            background: rgba(255,255,255,0.04); border: 1px solid transparent; color: #b4c2d3; font-weight: 600; font-size: 10.5px;
            transition: all 0.14s;
          }
          .hu-tab:hover { color: #ffffff; }
          .hu-tab.active { background: rgba(88,166,255,0.20); border-color: rgba(88,166,255,0.5); color: #ffffff; }
          .hu-section { display: flex; flex-direction: column; gap: 8px; }
          .hu-row { display: flex; flex-direction: column; gap: 3px; }
          .hu-row-head { display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #d0dae5; }
          .hu-val { font-family: monospace; color: #7cc4ff; font-size: 11px; }
          .hu-slider {
            -webkit-appearance: none; appearance: none; width: 100%; height: 5px;
            background: rgba(255,255,255,0.14); border-radius: 999px; outline: none; cursor: pointer;
          }
          .hu-slider::-webkit-slider-thumb {
            -webkit-appearance: none; appearance: none; width: 13px; height: 13px;
            border-radius: 50%; background: #58a6ff; border: 2px solid #0d1117;
            box-shadow: 0 1px 4px rgba(0,0,0,0.5); transition: transform 0.1s;
          }
          .hu-slider::-webkit-slider-thumb:hover { transform: scale(1.16); background: #79b8ff; }
          .hu-slider::-moz-range-thumb {
            width: 13px; height: 13px; border-radius: 50%; background: #58a6ff;
            border: 2px solid #0d1117; cursor: pointer;
          }
          .hu-select {
            width: 100%; padding: 6px 8px; border-radius: 6px; background: #141922; color: #e6edf3;
            border: 1px solid rgba(255,255,255,0.16); font-size: 11.5px;
          }
          .hu-check-row { display: flex; align-items: center; gap: 8px; font-size: 11.5px; cursor: pointer; user-select: none; color: #e2e8f0; }
          .hu-check-row input[type="checkbox"] { accent-color: #58a6ff; width: 14px; height: 14px; cursor: pointer; flex-shrink: 0; }
          .hu-swatches { display: grid; grid-template-columns: repeat(2, 1fr); gap: 5px; }
          .hu-swatch {
            display: flex; align-items: center; gap: 7px; padding: 5px 7px; border-radius: 7px;
            background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.09);
            color: #dde5ee; font-size: 11px; cursor: pointer; text-align: left; transition: all 0.14s;
          }
          .hu-swatch:hover { background: rgba(88,166,255,0.14); border-color: rgba(88,166,255,0.4); }
          .hu-swatch.active { background: rgba(88,166,255,0.22); border-color: #58a6ff; color: #fff; }
          .hu-swatch-dot {
            width: 13px; height: 13px; border-radius: 50%; flex-shrink: 0;
            border: 1px solid rgba(255,255,255,0.35); box-shadow: inset -2px -2px 4px rgba(0,0,0,0.35);
          }
          .hu-axis-pill {
            display: inline-flex; align-items: center; gap: 5px;
            background: rgba(255,255,255,0.06); color: #e2e8f0; border: 1px solid rgba(255,255,255,0.14);
            border-radius: 6px; padding: 4px 8px; font-size: 11px; cursor: pointer; transition: all 0.14s;
          }
          .hu-axis-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
          .hu-textarea {
            width: 100%; min-height: 88px; background: #0d1117; color: #a5d6ff; border: 1px solid rgba(255,255,255,0.16);
            border-radius: 6px; padding: 7px; font-family: monospace; font-size: 10.5px; resize: vertical;
          }
          .hu-hint { font-size: 10.5px; color: #9fb0c4; line-height: 1.4; }
          .hu-dir-bar { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
          .hu-svg-box {
            background: #0d1117; border: 1px solid rgba(255,255,255,0.12); border-radius: 8px;
            padding: 4px; display: flex; justify-content: center; user-select: none;
          }
          .hu-svg-handle { cursor: grab; }
          .hu-svg-handle:active { cursor: grabbing; }
        `;
        if (typeof applyCss === 'function') applyCss(css, 'HumanAppStyles');
      }

  build() {
                this.injectStyles();
                this.injectExtraStyles();
                const human = this.human;
                const make = globalThis.makeElement;
                const root = make('div', { className: 'hu-panel' });

                const topBar = make('div', { className: 'hu-topbar' });
                const btnUndo = make('button', {
                  className: 'hu-btn',
                  title: 'Undo (Ctrl/Cmd+Z)',
                  onClick: () => human.history?.undo(),
                }, '↺');
                const btnRedo = make('button', {
                  className: 'hu-btn',
                  title: 'Redo (Ctrl/Cmd+Shift+Z)',
                  onClick: () => human.history?.redo(),
                }, '↻');

                this.activeMode = 'pose';
                const btnPoseMode = make('button', { className: 'hu-seg-btn active' }, 'Pose');
                const btnShapeMode = make('button', { className: 'hu-seg-btn' }, 'Shape');
                const btnAccuDraw = make('button', {
                  className: 'hu-btn',
                  title: 'Toggle AccuDraw (Sculpt Torso, Move/Rotate Human, CAD Lines & Planes)',
                  onClick: async () => {
                    if (human.accuDrawSlice && human.accuDrawSlice.isActive?.()) {
                      await human.setAccuDrawTool('orbit');
                    } else if (human.accuDrawSlice) {
                      await human.setAccuDrawTool('pull');
                    } else {
                      btnAccuDraw.textContent = '⏳';
                      await human.toggleAccuDraw(true);
                      btnAccuDraw.textContent = '🧭';
                    }
                  },
                }, '🧭');
                const btnFBX = make('button', {
                  className: 'hu-btn',
                  title: 'Open Advanced FBX / GLB Rig Inspector',
                  onClick: () => human.openFBXExplorer?.(),
                }, '🕺');
                const btnInspect = make('button', {
                  className: 'hu-btn',
                  title: 'Open 3D Geometry Inspector & Multi-View Screenshot Sheet',
                  onClick: () => human.openInspector?.(),
                }, '🔍');
                this.uiRefs.historyButtons = { btnUndo, btnRedo };
                this.uiRefs.btnFBX = btnFBX;
                this.uiRefs.btnInspect = btnInspect;
                this.uiRefs.btnAccuDraw = btnAccuDraw;

                topBar.appendChild(make('div', { className: 'hu-hist-group' }, btnUndo, btnRedo));
                topBar.appendChild(make('div', { className: 'hu-seg' }, btnPoseMode, btnShapeMode));
                if (human._ownsLoader && typeof human.loader?.loadAccuDraw === 'function') {
                  topBar.appendChild(btnAccuDraw);
                }
                if (typeof FBXExplorer !== 'undefined') {
                  topBar.appendChild(btnFBX);
                }
                topBar.appendChild(btnInspect);
                root.appendChild(topBar);

                const camBar = make('div', { className: 'hu-cam-bar' },
                  make('span', { className: 'hu-cam-label' }, 'View'),
                  ...[
                    ['threeQuarter', '3/4'],
                    ['front', 'Front'],
                    ['side', 'Side'],
                    ['back', 'Back'],
                    ['head', 'Head'],
                    ['feet', 'Feet'],
                  ].map(([vKey, vLabel]) =>
                    make('button', {
                      className: 'hu-cam-btn',
                      title: `Focus camera: ${vLabel}`,
                      onClick: () => human.setCameraView(vKey),
                    }, vLabel)
                  )
                );
                root.appendChild(camBar);

                if (typeof FBXExplorer !== 'undefined') {
                  const figBtns = {};
                  const figSeg = make('div', { className: 'hu-seg' },
                    ...[
                      ['sculpted', 'Sculpted'],
                      ['maleBot', 'Male Bot'],
                      ['femaleBot', 'Female Bot'],
                      ['highpolyBot', 'Highpoly'],
                    ].map(([fKey, fLabel]) => {
                      const b = make('button', {
                        className: `hu-seg-btn${(human.figureModel || 'sculpted') === fKey ? ' active' : ''}`,
                        style: { padding: '4px 4px', fontSize: '10.5px' },
                        onClick: async () => {
                          b.textContent = '⏳';
                          await human.setFigureModel?.(fKey);
                          b.textContent = fLabel;
                        },
                      }, fLabel);
                      figBtns[fKey] = b;
                      return b;
                    })
                  );

                  const btnDance = make('button', {
                    className: 'hu-btn',
                    title: 'Toggle live Samba / built-in animation on active figure',
                    onClick: async () => {
                      btnDance.textContent = '⏳';
                      await human.toggleFigureDance?.();
                      this.syncFigureBar();
                    },
                  }, '💃');

                  const clipSelect = make('select', {
                    className: 'hu-select',
                    style: { display: 'none', padding: '3px 6px', fontSize: '11px' },
                    onChange: (e) => {
                      const exp = human.fbxExplorer;
                      if (!exp) return;
                      exp._selectClip(parseInt(e.target.value, 10));
                      if (exp.controlMode !== 'dance') exp.setDanceActive(true);
                      else this.syncFigureBar();
                    },
                  });

                  const figBar = make('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
                    make('div', { style: { display: 'flex', alignItems: 'center', gap: '5px' } },
                      figSeg,
                      btnDance
                    ),
                    clipSelect
                  );
                  this.uiRefs.figBtns = figBtns;
                  this.uiRefs.btnDance = btnDance;
                  this.uiRefs.figClipSelect = clipSelect;
                  root.appendChild(figBar);
                }

                const accuBar = make('div', { className: 'hu-card', style: { display: 'none', gap: '5px', padding: '7px 8px' } });
                const accuToolBtns = {};
                const accuReadout = make('div', {
                  style: { fontFamily: 'monospace', fontSize: '10.5px', color: '#00f2fe', textAlign: 'center', background: '#0b1017', padding: '3px 6px', borderRadius: '5px', border: '1px solid rgba(0,242,254,0.22)' }
                }, 'DX: 0.000  DY: 0.000');

                const accuToolRow = make('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } },
                  [
                    ['orbit', 'Pose (Off)'],
                    ['pull', '✨ Sculpt'],
                    ['moveHuman', 'Move'],
                    ['rotateHuman', 'Rotate'],
                    ['path', 'Line'],
                    ['curve', 'Curve'],
                    ['rectangle', 'Rect'],
                  ].map(([tKey, tLabel]) => {
                    const b = make('button', {
                      className: `hu-btn${tKey === 'orbit' ? ' active' : ''}`,
                      style: { flex: '1 1 22%', padding: '3px 4px', fontSize: '10px' },
                      onClick: () => human.setAccuDrawTool(tKey),
                    }, tLabel);
                    accuToolBtns[tKey] = b;
                    return b;
                  })
                );

                const accuPlaneRow = make('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '3px' } }, [
                  ...['top', 'front', 'side', 'view'].map((p) =>
                    make('button', {
                      className: 'hu-btn',
                      style: { flex: '1', padding: '2px 4px', fontSize: '10px' },
                      title: `AccuDraw Plane: ${p}`,
                      onClick: () => human.accuDrawSlice?.setPlane(p),
                    }, p[0].toUpperCase())
                  ),
                  make('button', { className: 'hu-btn', style: { padding: '2px 5px', fontSize: '10px' }, title: 'Rect / Polar [Space]', onClick: () => human.accuDrawSlice?.logic?.switchMode() }, 'Spc'),
                  make('button', { className: 'hu-btn', style: { padding: '2px 5px', fontSize: '10px' }, title: 'Smart Lock [L]', onClick: () => human.accuDrawSlice?.logic?.handleSmartLock() }, 'L'),
                  make('button', { className: 'hu-btn', style: { padding: '2px 5px', fontSize: '10px' }, title: 'Set Origin [G]', onClick: () => { const pt = human.accuDrawSlice?.adapter?.getLastWorldPoint(); if (pt) human.accuDrawSlice.setOrigin(pt); } }, 'G'),
                  make('button', { className: 'hu-btn', style: { padding: '2px 5px', fontSize: '10px' }, title: 'Align to Surface Normal [Q]', onClick: () => human.accuDrawSlice?.adapter?.handleKeyDown?.({ key: 'q', preventDefault() {}, stopPropagation() {} }) }, 'Q'),
                  make('button', { className: 'hu-btn', style: { padding: '2px 5px', fontSize: '10px' }, title: 'Toggle AccuDraw numeric HUD', onClick: () => { human._accuDrawUiVisible = !human._accuDrawUiVisible; human.accuDrawSlice?.setUiVisible(human._accuDrawUiVisible); } }, 'HUD'),
                  make('button', { className: 'hu-btn', style: { padding: '2px 5px', fontSize: '10px', color: '#ff7b72' }, title: 'Clear CAD strokes', onClick: () => human.accuDrawSlice?.clearElements() }, 'Clr')
                ]);

                const pullRadVal = make('span', { className: 'hu-val' }, '9.0 cm');
                const pullRadSlider = make('input', {
                  type: 'range',
                  className: 'hu-slider',
                  min: '0.02',
                  max: '0.25',
                  step: '0.005',
                  value: '0.09',
                  onInput: (e) => {
                    const v = parseFloat(e.target.value);
                    pullRadVal.textContent = `${(v * 100).toFixed(1)} cm`;
                    const cmd = human.accuDrawSlice?.adapter?.commands?.pull;
                    if (cmd) cmd.influenceRadius = v;
                  },
                });
                const pullMirrorChk = make('input', {
                  type: 'checkbox',
                  checked: true,
                  onChange: (e) => {
                    const cmd = human.accuDrawSlice?.adapter?.commands?.pull;
                    if (cmd) cmd.mirrorX = e.target.checked;
                  },
                });
                const pullNormChk = make('input', {
                  type: 'checkbox',
                  checked: true,
                  onChange: (e) => {
                    const cmd = human.accuDrawSlice?.adapter?.commands?.pull;
                    if (cmd) cmd.autoAlignNormal = e.target.checked;
                  },
                });
                const btnCopyLlm = make('button', {
                  className: 'hu-btn active',
                  style: { padding: '3px 6px', fontSize: '10px' },
                  title: 'Copy sculpted vertex deltas + grid coordinates as JSON for the LLM to bake into code',
                  onClick: async () => {
                    const patch = human.exportLLMSculptPatch();
                    const txt = JSON.stringify(patch, null, 2);
                    try {
                      await navigator.clipboard.writeText(txt);
                      btnCopyLlm.textContent = '✓ Copied LLM';
                      setTimeout(() => this.syncAccuDrawBar(), 1200);
                    } catch (_) {
                      console.log('[Human LLM Sculpt Patch]', txt);
                    }
                  },
                }, '📋 LLM (0)');
                const btnClearPulls = make('button', {
                  className: 'hu-btn',
                  style: { padding: '3px 6px', fontSize: '10px', color: '#ff7b72' },
                  title: 'Reset all sculpted surface pulls',
                  onClick: () => {
                    if (!human.sculptEdits?.length) return;
                    human.history?.pushSnapshot();
                    human.sculptEdits = [];
                    human._rebuildAndSync();
                    this.syncAccuDrawBar();
                  },
                }, 'Reset Pulls');

                const pullOptsBox = make('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', paddingTop: '2px', borderTop: '1px solid rgba(255,255,255,0.08)' } },
                  make('div', { className: 'hu-row' },
                    make('div', { className: 'hu-row-head' }, make('span', 'Sculpt Falloff Radius'), pullRadVal),
                    pullRadSlider
                  ),
                  make('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' } },
                    make('label', { className: 'hu-check-row', style: { fontSize: '10.5px' } }, pullMirrorChk, make('span', 'Mirror X')),
                    make('label', { className: 'hu-check-row', style: { fontSize: '10.5px' } }, pullNormChk, make('span', 'Normal')),
                    btnCopyLlm,
                    btnClearPulls
                  )
                );

                accuBar.append(
                  accuToolRow,
                  accuPlaneRow,
                  pullOptsBox,
                  accuReadout,
                  make('div', { className: 'hu-hint' }, 'Drag background to Orbit; click Torso to pull w/ AccuDraw (X/Y/Z, Space, typed dist).')
                );
                this.uiRefs.accuBar = accuBar;
                this.uiRefs.accuToolBtns = accuToolBtns;
                this.uiRefs.accuReadout = accuReadout;
                this.uiRefs.pullOptsBox = pullOptsBox;
                this.uiRefs.btnCopyLlm = btnCopyLlm;
                root.appendChild(accuBar);

                const poseSection = make('div', { className: 'hu-section' });
                const shapeSection = make('div', { className: 'hu-section', style: { display: 'none' } });
                root.appendChild(poseSection);
                root.appendChild(shapeSection);

                const switchMode = (mode) => {
                  this.activeMode = mode;
                  poseSection.style.display = mode === 'pose' ? 'flex' : 'none';
                  shapeSection.style.display = mode === 'shape' ? 'flex' : 'none';
                  btnPoseMode.classList.toggle('active', mode === 'pose');
                  btnShapeMode.classList.toggle('active', mode === 'shape');
                  if (mode === 'shape' && this.activeShapeTab === 'profile') {
                    this.renderProfileSVG();
                    this.renderProfileControls();
                  }
                  if (mode === 'shape' && this.activeShapeTab === 'sculpt') {
                    this.renderSculptTab();
                  }
                };
                btnPoseMode.addEventListener('click', () => switchMode('pose'));
                btnShapeMode.addEventListener('click', () => switchMode('shape'));

                const presetBar = make('div', { className: 'hu-presets' });
                this.uiRefs.posePresetBtns = {};
                for (const [key, info] of Object.entries(HumanPresets.POSE_PRESETS)) {
                  const b = make('button', {
                    className: `hu-btn${key === 'contrapposto' ? ' active' : ''}`,
                    onClick: () => {
                      human.setPosePreset(key);
                      Object.entries(this.uiRefs.posePresetBtns).forEach(([pk, pb]) => {
                        pb.classList.toggle('active', pk === key);
                      });
                    },
                  }, info.name);
                  this.uiRefs.posePresetBtns[key] = b;
                  presetBar.appendChild(b);
                }
                poseSection.appendChild(presetBar);

                const jointCard = make('div', { className: 'hu-card' });
                jointCard.appendChild(
                  make('div', { className: 'hu-hint' },
                    'Click any limb to pose, click again to cycle planes, or press Esc / click empty space to deselect.'
                  )
                );

                const jointSelect = make('select', {
                  className: 'hu-select',
                  onChange: (e) => {
                    if (e.target.value) human.selectJoint(e.target.value);
                    else human.deselectJoint();
                  },
                });
                const noneOpt = make('option', { value: '' }, '— None Selected —');
                if (!human.selectedJoint) noneOpt.selected = true;
                jointSelect.appendChild(noneOpt);
                for (const [jKey, meta] of Object.entries(HumanPresets.JOINT_LIMITS)) {
                  const opt = make('option', { value: jKey }, meta.label);
                  if (jKey === human.selectedJoint) opt.selected = true;
                  jointSelect.appendChild(opt);
                }
                this.uiRefs.jointSelect = jointSelect;
                jointCard.appendChild(jointSelect);

                const axisPillsBox = make('div', { className: 'hu-presets' });
                this.uiRefs.axisPillsBox = axisPillsBox;
                jointCard.appendChild(axisPillsBox);

                const jointSlidersBox = make('div', { className: 'hu-section' });
                this.uiRefs.jointSlidersBox = jointSlidersBox;
                jointCard.appendChild(jointSlidersBox);

                const quickBtns = make('div', { className: 'hu-presets' },
                  make('button', {
                    className: 'hu-btn',
                    onClick: () => {
                      if (!human.selectedJoint) return;
                      const def = HumanPresets.POSE_PRESETS.neutral.joints[human.selectedJoint];
                      if (def) {
                        human.history?.pushSnapshot();
                        human.pose[human.selectedJoint] = { ...def };
                        human.applyPose();
                        this.renderSelectedJointSliders();
                      }
                    },
                  }, 'Zero Joint'),
                  make('button', {
                    className: 'hu-btn',
                    onClick: () => {
                      if (!human.selectedJoint) return;
                      const opp = human.selectedJoint.startsWith('left')
                        ? human.selectedJoint.replace('left', 'right')
                        : human.selectedJoint.startsWith('right')
                          ? human.selectedJoint.replace('right', 'left')
                          : null;
                      if (opp && human.pose[opp]) {
                        human.history?.pushSnapshot();
                        human.pose[opp] = { ...human.pose[human.selectedJoint] };
                        human.applyPose();
                      }
                    },
                  }, 'Mirror Side')
                );
                jointCard.appendChild(quickBtns);
                poseSection.appendChild(jointCard);

                const poseJsonArea = make('textarea', { className: 'hu-textarea' });
                poseJsonArea.value = human.history ? JSON.stringify(JSON.parse(human.history.capturePoseSnapshot()), null, 2) : '';
                this.uiRefs.poseJsonArea = poseJsonArea;

                const chartPreviewImg = make('img', {
                  style: {
                    display: 'none', width: '100%', maxHeight: '160px', objectFit: 'contain',
                    borderRadius: '6px', border: '1px solid rgba(255,255,255,0.14)', background: '#0c1017',
                  },
                });
                const chartStatus = make('div', { className: 'hu-hint', style: { color: '#7cc4ff' } }, '');

                const btnPoseChart = make('button', {
                  className: 'hu-btn active',
                  title: 'Render & copy 8-pose visual calibration chart PNG for LLM posing',
                  onClick: async () => {
                    btnPoseChart.textContent = '⏳ Rendering...';
                    const res = await human.capturePoseChart?.();
                    btnPoseChart.textContent = '📊 Pose Chart';
                    if (res) {
                      chartPreviewImg.src = res.dataUrl;
                      chartPreviewImg.style.display = 'block';
                      chartStatus.textContent = res.copied
                        ? '✓ Copied 8-Pose Chart PNG to clipboard! Paste into LLM chat.'
                        : 'Rendered chart (right-click preview to copy).';
                    }
                  },
                }, '📊 Pose Chart');

                const btnCopySpec = make('button', {
                  className: 'hu-btn',
                  title: 'Copy joint angle limits, sign conventions & chart preset numbers as text',
                  onClick: async () => {
                    const txt = human.exportLLMPoseSpecText?.() || '';
                    poseJsonArea.value = txt;
                    try {
                      await navigator.clipboard.writeText(txt);
                      chartStatus.textContent = '✓ Copied Pose Spec text to clipboard!';
                    } catch (_) {}
                  },
                }, '📄 Spec Text');

                const btnLlmPoseBrief = make('button', {
                  className: 'hu-btn',
                  title: 'Copy compact current Pose + Height + Landmarks + Scene Bounding Boxes JSON',
                  onClick: async () => {
                    const brief = human.exportLLMPoseBrief();
                    const txt = JSON.stringify(brief, null, 2);
                    poseJsonArea.value = txt;
                    try {
                      await navigator.clipboard.writeText(txt);
                      chartStatus.textContent = '✓ Copied current Pose + Scene Brief JSON!';
                    } catch (_) {}
                  },
                }, '🤖 Brief JSON');

                const btnSavePose = make('button', {
                  className: 'hu-btn',
                  onClick: () => {
                    human.history?.savePoseCheckpoint();
                    btnSavePose.textContent = '✓ Saved';
                    setTimeout(() => { btnSavePose.textContent = 'Save Pose'; }, 1000);
                  },
                }, 'Save Pose');

                const poseIoDrawer = make('details', { className: 'hu-more' },
                  make('summary', 'LLM Pose Chart, Save & JSON'),
                  make('div', { className: 'hu-more-body' },
                    make('div', { className: 'hu-presets' },
                      btnPoseChart,
                      btnCopySpec,
                      btnLlmPoseBrief,
                      btnSavePose,
                      make('button', { className: 'hu-btn', onClick: () => human.history?.revertPoseCheckpoint() }, 'Revert Pose'),
                      make('button', {
                        className: 'hu-btn',
                        onClick: () => {
                          if (human.history) poseJsonArea.value = JSON.stringify(JSON.parse(human.history.capturePoseSnapshot()), null, 2);
                        },
                      }, 'Export'),
                      make('button', {
                        className: 'hu-btn',
                        onClick: () => {
                          try {
                            const parsed = JSON.parse(poseJsonArea.value);
                            human.history?.pushSnapshot();
                            if (!human.history?.applyPoseSnapshot(parsed)) {
                              alert('JSON does not contain valid pose data.');
                            }
                          } catch (err) {
                            alert('Invalid Pose JSON: ' + err.message);
                          }
                        },
                      }, 'Import')
                    ),
                    chartStatus,
                    chartPreviewImg,
                    poseJsonArea
                  )
                );
                poseSection.appendChild(poseIoDrawer);

                this.syncAxisPills();
                this.renderSelectedJointSliders();

                const shapeTabBar = make('div', { className: 'hu-tabs' });
                const shapeTabContents = {
                  sculpt: make('div', { className: 'hu-section' }),
                  proportions: make('div', { className: 'hu-section', style: { display: 'none' } }),
                  profile: make('div', { className: 'hu-section', style: { display: 'none' } }),
                  look: make('div', { className: 'hu-section', style: { display: 'none' } }),
                };
                this.uiRefs.tabContents = shapeTabContents;
                this.activeShapeTab = 'sculpt';

                const shapeTabButtons = {};
                const switchShapeTab = (tabKey) => {
                  this.activeShapeTab = tabKey;
                  for (const [k, el] of Object.entries(shapeTabContents)) {
                    el.style.display = k === tabKey ? 'flex' : 'none';
                    shapeTabButtons[k].classList.toggle('active', k === tabKey);
                  }
                  if (tabKey === 'profile') {
                    this.renderProfileSVG();
                    this.renderProfileControls();
                  }
                  if (tabKey === 'sculpt') {
                    this.renderSculptTab();
                  }
                };
                this.uiRefs.switchTab = (tabKey) => {
                  switchMode('shape');
                  switchShapeTab(tabKey);
                };

                [
                  ['sculpt', 'Sculpt'],
                  ['proportions', 'Lengths'],
                  ['profile', 'Profile'],
                  ['look', 'Look'],
                ].forEach(([key, label]) => {
                  const tb = make('button', {
                    className: `hu-tab${key === 'sculpt' ? ' active' : ''}`,
                    onClick: () => switchShapeTab(key),
                  }, label);
                  shapeTabButtons[key] = tb;
                  shapeTabBar.appendChild(tb);
                });

                shapeSection.appendChild(shapeTabBar);
                shapeSection.appendChild(shapeTabContents.sculpt);
                shapeSection.appendChild(shapeTabContents.proportions);
                shapeSection.appendChild(shapeTabContents.profile);
                shapeSection.appendChild(shapeTabContents.look);

                this.activeSculptTarget = 'torso';
                const sculptBox = make('div', { className: 'hu-section' });
                this.uiRefs.sculptBox = sculptBox;
                shapeTabContents.sculpt.appendChild(sculptBox);
                this.renderSculptTab();

                const fmtHeight = (m) => {
                  const totalIn = Math.round(m * 39.3701);
                  const ft = Math.floor(totalIn / 12);
                  const inch = totalIn % 12;
                  return `${m.toFixed(2)} m (${ft}'${inch}")`;
                };
                const curHeightM = 1.72 * (human.transformOptions.scale || 1);
                const heightVal = make('span', { className: 'hu-val' }, fmtHeight(curHeightM));
                const heightInput = make('input', {
                  type: 'range',
                  className: 'hu-slider',
                  min: '1.10',
                  max: '2.20',
                  step: '0.01',
                  value: String(curHeightM.toFixed(2)),
                  onPointerdown: () => { this._sliderPreSnap = human.history?.captureSnapshot(); },
                  onChange: () => { if (this._sliderPreSnap) { human.history?.pushSnapshot(this._sliderPreSnap); this._sliderPreSnap = null; } },
                  onInput: (e) => {
                    const hm = parseFloat(e.target.value);
                    heightVal.textContent = fmtHeight(hm);
                    human.setTransform({ scale: hm / 1.72 });
                  },
                });
                this.uiRefs.heightControl = { input: heightInput, valSpan: heightVal, fmt: fmtHeight };
                shapeTabContents.proportions.appendChild(
                  make('div', { className: 'hu-card', style: { gap: '4px' } },
                    make('div', { className: 'hu-row-head' }, make('span', 'Figure Height / Size'), heightVal),
                    heightInput
                  )
                );

                const propFields = [
                  ['pelvisWidth', 'Pelvis Width (Hip Span)', 0.10, 0.36, 0.005],
                  ['lumbarLength', 'Lumbar Spine Length', 0.08, 0.30, 0.005],
                  ['thoraxLength', 'Thorax / Chest Length', 0.14, 0.42, 0.005],
                  ['shoulderWidth', 'Shoulder Span', 0.20, 0.56, 0.005],
                  ['neckLength', 'Neck Length', 0.04, 0.22, 0.005],
                  ['headHeight', 'Head Length (Crown → Chin)', 0.14, 0.32, 0.005],
                  ['upperArmLength', 'Upper Arm (Shoulder→Elbow)', 0.15, 0.48, 0.005],
                  ['forearmLength', 'Forearm (Elbow→Wrist)', 0.14, 0.44, 0.005],
                  ['handLength', 'Hand Paddle Length', 0.08, 0.28, 0.005],
                  ['thighLength', 'Thigh (Hip→Knee)', 0.22, 0.65, 0.005],
                  ['shinLength', 'Shin (Knee→Ankle)', 0.22, 0.65, 0.005],
                  ['footLength', 'Foot Length', 0.12, 0.36, 0.005],
                ];

                this.uiRefs.propInputs = {};
                for (const [key, label, min, max, step] of propFields) {
                  const valSpan = make('span', { className: 'hu-val' }, `${human.proportions[key].toFixed(3)} m`);
                  const input = make('input', {
                    type: 'range',
                    className: 'hu-slider',
                    min: String(min),
                    max: String(max),
                    step: String(step),
                    value: String(human.proportions[key]),
                    onPointerdown: () => { this._sliderPreSnap = human.history?.captureSnapshot(); },
                    onChange: () => { if (this._sliderPreSnap) { human.history?.pushSnapshot(this._sliderPreSnap); this._sliderPreSnap = null; } },
                    onInput: (e) => {
                      const val = parseFloat(e.target.value);
                      valSpan.textContent = `${val.toFixed(3)} m`;
                      human.setProportions({ [key]: val });
                    },
                  });
                  this.uiRefs.propInputs[key] = { input, valSpan };
                  shapeTabContents.proportions.appendChild(
                    make('div', { className: 'hu-row' },
                      make('div', { className: 'hu-row-head' }, make('span', label), valSpan),
                      input
                    )
                  );
                }

                shapeTabContents.proportions.appendChild(
                  make('div', { className: 'hu-presets' },
                    make('button', {
                      className: 'hu-btn',
                      onClick: () => {
                        human.history?.pushSnapshot();
                        human.setTransform({ scale: 1.0 });
                        human.setProportions({ ...HumanPresets.DEFAULT_PROPORTIONS });
                      },
                    }, 'Reset Lengths & Size')
                  )
                );

                const secSelect = make('select', {
                  className: 'hu-select',
                  onChange: (e) => {
                    human.selectedSection = e.target.value;
                    this.renderProfileSVG();
                    this.renderProfileControls();
                  },
                });
                for (const [sKey, sVal] of Object.entries(human.sectionProfiles)) {
                  const opt = make('option', { value: sKey }, sVal.label);
                  if (sKey === human.selectedSection) opt.selected = true;
                  secSelect.appendChild(opt);
                }
                this.uiRefs.secSelect = secSelect;
                shapeTabContents.profile.appendChild(secSelect);

                const dirBar = make('div', { className: 'hu-dir-bar' });
                this.uiRefs.dirButtons = {};
                [
                  ['outer', 'Outer'],
                  ['inner', 'Inner'],
                  ['front', 'Front'],
                  ['back', 'Back'],
                  ['all', 'All 4'],
                ].forEach(([dKey, dLabel]) => {
                  const btn = make('button', {
                    className: `hu-btn${human.selectedDirection === dKey ? ' active' : ''}`,
                    onClick: () => {
                      human.selectedDirection = dKey;
                      for (const [k, b] of Object.entries(this.uiRefs.dirButtons)) {
                        b.classList.toggle('active', k === dKey);
                      }
                      this.renderProfileSVG();
                      this.renderProfileControls();
                    },
                  }, dLabel);
                  this.uiRefs.dirButtons[dKey] = btn;
                  dirBar.appendChild(btn);
                });
                shapeTabContents.profile.appendChild(dirBar);

                const svgWrap = make('div', { className: 'hu-svg-box' });
                this.uiRefs.profileSvgWrap = svgWrap;
                shapeTabContents.profile.appendChild(svgWrap);

                shapeTabContents.profile.appendChild(
                  make('div', { className: 'hu-hint' }, 'Green = Bezier handles, Orange = Cap/Shaft knots (rTop/rBot), Blue = Pivots.')
                );

                const profileControlsBox = make('div', { className: 'hu-section' });
                this.uiRefs.profileControlsBox = profileControlsBox;
                shapeTabContents.profile.appendChild(profileControlsBox);

                this.renderProfileSVG();
                this.renderProfileControls();

                this.uiRefs.lookInputs = { sliders: {}, checkboxes: {}, swatches: {} };

                const lookSlidersCard = make('div', { className: 'hu-card' });
                const addShapeSlider = (key, label, min, max, step, fmt) => {
                  const valSpan = make('span', { className: 'hu-val' }, fmt(human.shapeOptions[key]));
                  const input = make('input', {
                    type: 'range',
                    className: 'hu-slider',
                    min: String(min),
                    max: String(max),
                    step: String(step),
                    value: String(human.shapeOptions[key]),
                    onPointerdown: () => { this._lookPreSnap = human.history?.captureSnapshot(); },
                    onChange: () => {
                      if (this._lookPreSnap) {
                        human.history?.pushSnapshot(this._lookPreSnap);
                        this._lookPreSnap = null;
                      }
                    },
                    onInput: (e) => {
                      const v = parseFloat(e.target.value);
                      human.shapeOptions[key] = v;
                      valSpan.textContent = fmt(v);
                      human._buildSkeleton();
                      human.applyPose();
                    },
                  });
                  this.uiRefs.lookInputs.sliders[key] = { input, valSpan, fmt };
                  lookSlidersCard.appendChild(
                    make('div', { className: 'hu-row' },
                      make('div', { className: 'hu-row-head' }, make('span', label), valSpan),
                      input
                    )
                  );
                };

                addShapeSlider('squareness', 'Global Squareness (Circle → Squircle)', 0, 1, 0.02, (v) => v.toFixed(2));
                addShapeSlider('jointScale', 'Joint Pivot Sphere Scale', 0.4, 1.4, 0.04, (v) => `${v.toFixed(2)}x`);
                shapeTabContents.look.appendChild(lookSlidersCard);

                const matCard = make('div', { className: 'hu-card' },
                  make('div', { className: 'hu-row-head' }, make('span', 'Studio Material'))
                );
                const swatchGrid = make('div', { className: 'hu-swatches' });
                for (const [mKey, mVal] of Object.entries(HumanPresets.MATERIAL_PRESETS)) {
                  const hexStr = `#${mVal.limbColor.toString(16).padStart(6, '0')}`;
                  const sw = make('button', {
                    className: `hu-swatch${mKey === human.shapeOptions.materialPreset ? ' active' : ''}`,
                    onClick: () => {
                      human.history?.pushSnapshot();
                      human.shapeOptions.materialPreset = mKey;
                      human._updateMaterials();
                      Object.entries(this.uiRefs.lookInputs.swatches).forEach(([k, el]) => {
                        el.classList.toggle('active', k === mKey);
                      });
                    },
                  },
                    make('span', { className: 'hu-swatch-dot', style: { background: hexStr } }),
                    make('span', mVal.name)
                  );
                  this.uiRefs.lookInputs.swatches[mKey] = sw;
                  swatchGrid.appendChild(sw);
                }
                matCard.appendChild(swatchGrid);
                shapeTabContents.look.appendChild(matCard);

                const checksCard = make('div', { className: 'hu-card' });
                const addCheckbox = (key, label, onToggle) => {
                  const cb = make('input', {
                    type: 'checkbox',
                    checked: human.shapeOptions[key],
                    onChange: (e) => {
                      human.history?.pushSnapshot();
                      human.shapeOptions[key] = e.target.checked;
                      onToggle(e.target.checked);
                    },
                  });
                  this.uiRefs.lookInputs.checkboxes[key] = cb;
                  checksCard.appendChild(make('label', { className: 'hu-check-row' }, cb, make('span', label)));
                };

                addCheckbox('unifiedTorso', 'Seamless Single-Piece Torso', () => { human._buildSkeleton(); human.applyPose(); });
                addCheckbox('highlightSelectedLimb', 'Highlight Selected Limb Surface', () => human._refreshSelectedVisuals());
                addCheckbox('showGizmo', 'Show 3D Rotation Plane Gizmo', () => human.gizmo?.refresh());
                addCheckbox('showJointSpheres', 'Show Joint Pivot Spheres', () => human._refreshSelectedVisuals());
                addCheckbox('distinctJoints', 'Distinct Joint Sphere Material', () => human._updateMaterials());
                addCheckbox('showAxes', 'Show All Joint Rotation Axes', () => human._refreshSelectedVisuals());
                addCheckbox('groundSnap', 'Snap Lowest Foot to Floor (y = 0)', () => human.applyPose());
                addCheckbox('wireframeCage', 'Wireframe Cage (On Solid)', () => human._updateMaterials());
                addCheckbox('wireframe', 'Wireframe Only', () => human._updateMaterials());
                shapeTabContents.look.appendChild(checksCard);

                const shapeJsonArea = make('textarea', { className: 'hu-textarea' });
                shapeJsonArea.value = human.history ? JSON.stringify(JSON.parse(human.history.captureShapeSnapshot()), null, 2) : '';
                this.uiRefs.shapeJsonArea = shapeJsonArea;

                const btnSaveShape = make('button', {
                  className: 'hu-btn',
                  onClick: () => {
                    human.history?.saveShapeCheckpoint();
                    btnSaveShape.textContent = '✓ Saved';
                    setTimeout(() => { btnSaveShape.textContent = 'Save Shape'; }, 1000);
                  },
                }, 'Save Shape');

                const shapeIoDrawer = make('details', { className: 'hu-more' },
                  make('summary', 'Save, Revert & Figure JSON'),
                  make('div', { className: 'hu-more-body' },
                    make('div', { className: 'hu-presets' },
                      btnSaveShape,
                      make('button', { className: 'hu-btn', onClick: () => human.history?.revertShapeCheckpoint() }, 'Revert Shape'),
                      make('button', {
                        className: 'hu-btn',
                        onClick: () => {
                          if (human.history) shapeJsonArea.value = JSON.stringify(JSON.parse(human.history.captureShapeSnapshot()), null, 2);
                        },
                      }, 'Export'),
                      make('button', {
                        className: 'hu-btn',
                        onClick: () => {
                          try {
                            const parsed = JSON.parse(shapeJsonArea.value);
                            human.history?.pushSnapshot();
                            if (!human.history?.applyShapeSnapshot(parsed)) {
                              alert('JSON does not contain valid figure/shape data.');
                            }
                          } catch (err) {
                            alert('Invalid Shape JSON: ' + err.message);
                          }
                        },
                      }, 'Import')
                    ),
                    shapeJsonArea
                  )
                );
                shapeSection.appendChild(shapeIoDrawer);

                const isEmbedded = !human._ownsLoader;
                const pos = isEmbedded
                  ? [Math.max(280, window.innerWidth - 375), 56]
                  : [18, 18];

                this.dialog = UITools.makeDialog({
                  title: isEmbedded ? 'Human Pose & Sculpt' : 'Human Studio',
                  content: root,
                  width: '355px',
                  height: isEmbedded ? '600px' : '660px',
                  position: pos,
                  allowMaximize: false,
                  allowTransparency: true,
                  stateId: isEmbedded ? 'human_embedded_editor' : 'human_skeleton_inspector',
                });

                this.syncHistoryButtons();
                this.syncAccuDrawBar();
                this.syncFigureBar();
                return this.dialog;
              }
  renderSelectedJointSliders() {
      const box = this.uiRefs.jointSlidersBox;
      if (!box) return;
      box.innerHTML = '';

      const human = this.human;
      const make = globalThis.makeElement;
      if (!human.selectedJoint) {
        box.appendChild(
          make('div', { className: 'hu-hint' }, 'No joint selected. Click any limb in 3D or pick a joint above.')
        );
        return;
      }

      const meta = HumanPresets.JOINT_LIMITS[human.selectedJoint];
      const current = human.pose[human.selectedJoint];
      if (!meta || !current) return;

      this.uiRefs.activeJointSliders = {};

      for (const axis of meta.axes) {
        const val = current[axis.key] !== undefined ? current[axis.key] : 0;
        const valSpan = make('span', { className: 'hu-val' }, `${Math.round(val)}°`);
        const slider = make('input', {
          type: 'range',
          className: 'hu-slider',
          min: String(axis.min),
          max: String(axis.max),
          step: '1',
          value: String(val),
          onPointerdown: () => { this._jointSliderPreSnap = human.history?.captureSnapshot(); },
          onChange: () => {
            if (this._jointSliderPreSnap) {
              human.history?.pushSnapshot(this._jointSliderPreSnap);
              this._jointSliderPreSnap = null;
            }
          },
          onInput: (e) => {
            const deg = parseFloat(e.target.value);
            current[axis.key] = deg;
            valSpan.textContent = `${Math.round(deg)}°`;
            human.applyPose();
          },
        });
        this.uiRefs.activeJointSliders[axis.key] = { slider, valSpan };

        box.appendChild(
          make('div', { className: 'hu-row' },
            make('div', { className: 'hu-row-head' }, make('span', axis.label), valSpan),
            slider
          )
        );
      }
    }

  syncValues() {
        const human = this.human;
        if (this.uiRefs.jointSelect) {
          this.uiRefs.jointSelect.value = human.selectedJoint || '';
        }
        if (this.uiRefs.heightControl) {
          const hm = 1.72 * (human.transformOptions.scale || 1);
          this.uiRefs.heightControl.input.value = String(hm.toFixed(2));
          this.uiRefs.heightControl.valSpan.textContent = this.uiRefs.heightControl.fmt(hm);
        }
        if (this.uiRefs.propInputs) {
          for (const [k, ref] of Object.entries(this.uiRefs.propInputs)) {
            if (human.proportions[k] !== undefined) {
              ref.input.value = String(human.proportions[k]);
              ref.valSpan.textContent = `${human.proportions[k].toFixed(3)} m`;
            }
          }
        }

        const activeSide = this.activeHandSide || 'both';
        const effHandOpts = typeof HandBuilder !== 'undefined' && typeof HandBuilder.getSideHandOptions === 'function'
          ? HandBuilder.getSideHandOptions(human.handOptions, activeSide === 'both' ? null : activeSide)
          : human.handOptions;

        for (const [refKey, optObj] of [
          ['headInputs', human.headOptions],
          ['torsoInputs', human.torsoOptions],
          ['handInputs', effHandOpts],
          ['footInputs', human.footOptions],
        ]) {
          const refs = this.uiRefs[refKey];
          if (refs && optObj) {
            for (const [k, ref] of Object.entries(refs)) {
              if (optObj[k] !== undefined) {
                ref.input.value = String(optObj[k]);
                ref.valSpan.textContent = ref.fmt(optObj[k]);
              }
            }
          }
        }
        if (this.uiRefs.handWristTwist && human.pose) {
          const tw = activeSide === 'right'
            ? (human.pose.rightWrist?.twist || 0)
            : (human.pose.leftWrist?.twist || 0);
          this.uiRefs.handWristTwist.input.value = String(tw);
          this.uiRefs.handWristTwist.valSpan.textContent = `${Math.round(tw)}°`;
        }
        if (this.uiRefs.fingerCurlInputs && effHandOpts) {
          const curls = effHandOpts.fingerCurls || {};
          for (const [fKey, ref] of Object.entries(this.uiRefs.fingerCurlInputs)) {
            const fallback = fKey === 'thumb' ? effHandOpts.thumbCurl : effHandOpts.fingerCurl;
            const val = curls[fKey] !== null && curls[fKey] !== undefined ? curls[fKey] : fallback;
            if (val !== undefined) {
              ref.input.value = String(val);
              ref.valSpan.textContent = val.toFixed(2);
            }
          }
        }
        if (this.uiRefs.lookInputs) {
          for (const [k, ref] of Object.entries(this.uiRefs.lookInputs.sliders)) {
            if (human.shapeOptions[k] !== undefined) {
              ref.input.value = String(human.shapeOptions[k]);
              ref.valSpan.textContent = ref.fmt(human.shapeOptions[k]);
            }
          }
          for (const [k, cb] of Object.entries(this.uiRefs.lookInputs.checkboxes)) {
            cb.checked = Boolean(human.shapeOptions[k]);
          }
          for (const [k, el] of Object.entries(this.uiRefs.lookInputs.swatches)) {
            el.classList.toggle('active', k === human.shapeOptions.materialPreset);
          }
        }
        if (this.uiRefs.poseJsonArea && human.history) {
          this.uiRefs.poseJsonArea.value = JSON.stringify(JSON.parse(human.history.capturePoseSnapshot()), null, 2);
        }
        if (this.uiRefs.shapeJsonArea && human.history) {
          this.uiRefs.shapeJsonArea.value = JSON.stringify(JSON.parse(human.history.captureShapeSnapshot()), null, 2);
        }
        this.syncAxisPills();
        this.syncHistoryButtons();
        this.renderSelectedJointSliders();
      }
  renderProfileSVG() {
        const wrap = this.uiRefs.profileSvgWrap;
        if (!wrap) return;
        wrap.innerHTML = '';

        const human = this.human;
        const make = globalThis.makeElement;
        const sec = human.sectionProfiles[human.selectedSection];
        if (!sec) return;

        const dirKey = human.selectedDirection === 'all' ? 'outer' : human.selectedDirection;
        const oppKey = dirKey === 'outer' ? 'inner' : dirKey === 'inner' ? 'outer' : dirKey === 'front' ? 'back' : 'front';
        const dirCfg = sec.directions[dirKey];
        const oppCfg = sec.directions[oppKey];

        const segLen = human._getSectionLengthForPreview(human.selectedSection);
        const prof = SquircleSurface.evaluateProfile(dirCfg, 0, -segLen, sec, 10, 18);
        const oppProf = SquircleSurface.evaluateProfile(oppCfg, 0, -segLen, sec, 10, 18);

        const W = 280;
        const H = 200;
        const axisX = 185;
        const padY = 18;
        const yTop = prof.bounds.yTop;
        const yBot = prof.bounds.yBot;
        const totalH = Math.max(0.02, yTop - yBot);

        const maxR = Math.max(
          0.03,
          dirCfg.rTop, dirCfg.rUpper, dirCfg.rLower, dirCfg.rBot,
          oppCfg.rTop, oppCfg.rUpper, oppCfg.rLower, oppCfg.rBot
        );
        const scaleY = (H - padY * 2) / totalH;
        const scaleR = Math.min(scaleY, (axisX - 24) / (maxR * 1.35));

        const toSvgLeft = (r, y) => ({ x: axisX - r * scaleR, y: padY + (yTop - y) * scaleY });
        const toSvgRight = (r, y) => ({ x: axisX + r * scaleR, y: padY + (yTop - y) * scaleY });

        const leftPathD = prof.samples
          .map((pt, idx) => {
            const p = toSvgLeft(pt.r, pt.y);
            return `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
          })
          .join(' ');

        const rightPathD = oppProf.samples
          .map((pt, idx) => {
            const p = toSvgRight(pt.r, pt.y);
            return `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
          })
          .join(' ');

        const cTop = prof.cubics.top.map((p) => toSvgLeft(p.r, p.y));
        const cMid = prof.cubics.mid.map((p) => toSvgLeft(p.r, p.y));
        const cBot = prof.cubics.bot.map((p) => toSvgLeft(p.r, p.y));

        const jointTopPt = toSvgLeft(0, 0);
        const jointBotPt = toSvgLeft(0, -segLen);

        const svg = make('svg:svg', {
          viewBox: `0 0 ${W} ${H}`,
          width: String(W),
          height: String(H),
          style: { display: 'block', touchAction: 'none' },
        });

        svg.appendChild(make('svg:line', {
          x1: String(axisX), y1: '6', x2: String(axisX), y2: String(H - 6),
          stroke: '#9b59b6', 'stroke-width': '2', 'stroke-dasharray': '7 6',
        }));

        svg.appendChild(make('svg:path', {
          d: rightPathD, fill: 'none', stroke: 'rgba(130, 170, 220, 0.35)', 'stroke-width': '1.5',
        }));

        [cTop, cMid, cBot].forEach((pts) => {
          svg.appendChild(make('svg:polyline', {
            points: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
            fill: 'none', stroke: 'rgba(63, 214, 96, 0.38)', 'stroke-width': '1.1', 'stroke-dasharray': '3 3',
          }));
        });

        [jointTopPt, jointBotPt].forEach((jp) => {
          svg.appendChild(make('svg:circle', {
            cx: jp.x.toFixed(1), cy: jp.y.toFixed(1), r: '3.5',
            fill: '#58a6ff', stroke: '#0d1117', 'stroke-width': '1',
          }));
        });

        svg.appendChild(make('svg:path', {
          d: leftPathD, fill: 'none', stroke: '#f7df1e', 'stroke-width': '2.6', 'stroke-linecap': 'round',
        }));

        [cTop[3], cBot[0]].forEach((pt) => {
          svg.appendChild(make('svg:circle', {
            cx: pt.x.toFixed(1), cy: pt.y.toFixed(1), r: '3.5', fill: '#3fd660',
          }));
        });
        [cTop[1], cBot[2]].forEach((pt) => {
          svg.appendChild(make('svg:circle', {
            cx: pt.x.toFixed(1), cy: pt.y.toFixed(1), r: '3.0',
            fill: '#0d1117', stroke: '#3fd660', 'stroke-width': '1.4',
          }));
        });

        const bindDragHandle = (svgPt, role, color = '#3fd660') => {
          const c = make('svg:circle', {
            cx: svgPt.x.toFixed(1), cy: svgPt.y.toFixed(1), r: '5.5',
            fill: color, stroke: '#0d1117', 'stroke-width': '1.5',
            class: 'hu-svg-handle',
          });

          c.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const rect = svg.getBoundingClientRect();
            const preSnap = human.history?.captureSnapshot() || null;
            let changed = false;

            const onMove = (ev) => {
              const mx = ((ev.clientX - rect.left) / rect.width) * W;
              const my = ((ev.clientY - rect.top) / rect.height) * H;
              const rMeters = Math.max(0.005, (axisX - mx) / scaleR);
              const yMeters = yTop - (my - padY) / scaleY;

              const applyToDirs = human.selectedDirection === 'all'
                ? Object.values(sec.directions)
                : [sec.directions[dirKey]];

              if (role === 'topTangent') {
                sec.topCapTangent = Math.max(0.15, Math.min(1.15, rMeters / Math.max(0.004, dirCfg.rTop)));
              } else if (role === 'botTangent') {
                sec.botCapTangent = Math.max(0.15, Math.min(1.15, rMeters / Math.max(0.004, dirCfg.rBot)));
              } else if (role === 'rTopKnot') {
                const clampedR = Math.max(0.006, Math.min(0.24, rMeters));
                applyToDirs.forEach((dc) => { dc.rTop = clampedR; });
              } else if (role === 'rBotKnot') {
                const clampedR = Math.max(0.006, Math.min(0.24, rMeters));
                applyToDirs.forEach((dc) => { dc.rBot = clampedR; });
              } else if (role === 'upperMid') {
                const clampedR = Math.max(0.006, Math.min(0.26, rMeters));
                applyToDirs.forEach((dc) => { dc.rUpper = clampedR; });
                const shaftH = Math.max(0.004, prof.bounds.yTopJoin - prof.bounds.yBotJoin);
                const pos = (prof.bounds.yTopJoin - yMeters) / shaftH;
                sec.upperPos = Math.max(0.12, Math.min(sec.lowerPos - 0.12, pos));
              } else if (role === 'lowerMid') {
                const clampedR = Math.max(0.006, Math.min(0.26, rMeters));
                applyToDirs.forEach((dc) => { dc.rLower = clampedR; });
                const shaftH = Math.max(0.004, prof.bounds.yTopJoin - prof.bounds.yBotJoin);
                const pos = (prof.bounds.yTopJoin - yMeters) / shaftH;
                sec.lowerPos = Math.max(sec.upperPos + 0.12, Math.min(0.88, pos));
              }

              changed = true;
              human._buildSkeleton();
              human.applyPose();
              this.renderProfileSVG();
              this.renderProfileControls();
            };

            const onUp = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              if (changed && preSnap) {
                human.history?.pushSnapshot(preSnap);
              }
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          });

          svg.appendChild(c);
        };

        bindDragHandle(cTop[2], 'topTangent', '#3fd660');
        bindDragHandle(cMid[2], 'upperMid', '#3fd660');
        bindDragHandle(cMid[1], 'lowerMid', '#3fd660');
        bindDragHandle(cBot[1], 'botTangent', '#3fd660');
        bindDragHandle(cTop[0], 'rTopKnot', '#ffa657');
        bindDragHandle(cBot[3], 'rBotKnot', '#ffa657');

        wrap.appendChild(svg);
      }

  renderProfileControls() {
      const box = this.uiRefs.profileControlsBox;
      if (!box) return;
      box.innerHTML = '';

      const human = this.human;
      const make = globalThis.makeElement;
      const sec = human.sectionProfiles[human.selectedSection];
      if (!sec) return;

      const dirKey = human.selectedDirection === 'all' ? 'outer' : human.selectedDirection;
      const dirCfg = sec.directions[dirKey];

      const addDirSlider = (prop, label, min, max) => {
        const valSpan = make('span', { className: 'hu-val' }, `${(dirCfg[prop] * 100).toFixed(1)} cm`);
        const input = make('input', {
          type: 'range',
          className: 'hu-slider',
          min: String(min),
          max: String(max),
          step: '0.001',
          value: String(dirCfg[prop]),
          onPointerdown: () => { this._profPreSnap = human.history?.captureSnapshot(); },
          onChange: () => {
            if (this._profPreSnap) {
              human.history?.pushSnapshot(this._profPreSnap);
              this._profPreSnap = null;
            }
          },
          onInput: (e) => {
            const v = parseFloat(e.target.value);
            if (human.selectedDirection === 'all') {
              Object.values(sec.directions).forEach((d) => { d[prop] = v; });
            } else {
              dirCfg[prop] = v;
            }
            valSpan.textContent = `${(v * 100).toFixed(1)} cm`;
            human._buildSkeleton();
            human.applyPose();
            this.renderProfileSVG();
          },
        });
        box.appendChild(
          make('div', { className: 'hu-row' },
            make('div', { className: 'hu-row-head' }, make('span', label), valSpan),
            input
          )
        );
      };

      const addSecSlider = (prop, label, min, max, step, fmt, onExtra) => {
        const valSpan = make('span', { className: 'hu-val' }, fmt(sec[prop]));
        const input = make('input', {
          type: 'range',
          className: 'hu-slider',
          min: String(min),
          max: String(max),
          step: String(step),
          value: String(sec[prop]),
          onPointerdown: () => { this._profPreSnap = human.history?.captureSnapshot(); },
          onChange: () => {
            if (this._profPreSnap) {
              human.history?.pushSnapshot(this._profPreSnap);
              this._profPreSnap = null;
            }
          },
          onInput: (e) => {
            const v = parseFloat(e.target.value);
            sec[prop] = v;
            if (onExtra) onExtra(v);
            valSpan.textContent = fmt(v);
            human._buildSkeleton();
            human.applyPose();
            this.renderProfileSVG();
          },
        });
        box.appendChild(
          make('div', { className: 'hu-row' },
            make('div', { className: 'hu-row-head' }, make('span', label), valSpan),
            input
          )
        );
      };

      addDirSlider('rTop', 'Top Width (Joint)', 0.008, 0.22);
      addDirSlider('rUpper', 'Upper Mid Control (Q1)', 0.008, 0.22);
      addDirSlider('rLower', 'Lower Mid Control (Q2)', 0.008, 0.22);
      addDirSlider('rBot', 'Bottom Width (Joint)', 0.008, 0.22);

      addSecSlider('topCapTangent', 'Top Pole Tangent Out (P1)', 0.15, 1.15, 0.02, (v) => v.toFixed(2));
      addSecSlider('botCapTangent', 'Bottom Pole Tangent Out (R2)', 0.15, 1.15, 0.02, (v) => v.toFixed(2));
      addSecSlider('topOverhang', 'Top Overlap Past Pivot', 0.0, 0.09, 0.002, (v) => `${(v * 100).toFixed(1)} cm`);
      addSecSlider('bottomOverhang', 'Bottom Overlap Past Pivot', 0.0, 0.09, 0.002, (v) => `${(v * 100).toFixed(1)} cm`);

      box.appendChild(
        make('div', { className: 'hu-presets' },
          make('button', {
            className: 'hu-btn',
            onClick: () => {
              human.history?.pushSnapshot();
              const ref = sec.directions[dirKey];
              Object.values(sec.directions).forEach((d) => {
                d.rTop = ref.rTop;
                d.rUpper = ref.rUpper;
                d.rLower = ref.rLower;
                d.rBot = ref.rBot;
              });
              human._buildSkeleton();
              human.applyPose();
              this.renderProfileSVG();
              this.renderProfileControls();
            },
          }, 'Copy Dir → All 4'),
          make('button', {
            className: 'hu-btn',
            onClick: () => {
              const def = HumanPresets.DEFAULT_SECTION_PROFILES[human.selectedSection];
              if (def) {
                human.history?.pushSnapshot();
                human.sectionProfiles[human.selectedSection] = HumanPresets.cloneSectionProfiles({ [human.selectedSection]: def })[human.selectedSection];
                human._buildSkeleton();
                human.applyPose();
                this.renderProfileSVG();
                this.renderProfileControls();
              }
            },
          }, 'Reset Section')
        )
      );
    }
  renderHeadSculptControls(targetBox) {
      const box = targetBox || this.uiRefs.sculptInnerBox || this.uiRefs.sculptBox;
      const human = this.human;
      this._renderSculptFields(
        box,
        'Smooth ellipsoid head from Crown-Back (top) to Chin Tip (bottom).',
        [
          ['axisTiltDeg', 'Axis Tilt (Crown ↔ Chin)', 0, 50, 1, (v) => `${Math.round(v)}°`],
          ['foreheadRound', 'Forehead Fullness', -0.005, 0.025, 0.001, (v) => `${(v * 100).toFixed(1)} cm`],
          ['craniumBulge', 'Back of Head Fullness', -0.05, 0.45, 0.02, (v) => v.toFixed(2)],
          ['chinProjection', 'Chin Forward Projection', -0.01, 0.045, 0.001, (v) => `${(v * 100).toFixed(1)} cm`],
          ['chinDrop', 'Chin Tip Drop', -0.02, 0.035, 0.001, (v) => `${(v * 100).toFixed(1)} cm`],
          ['jawTaper', 'Jaw Taper → Chin', 0.0, 0.85, 0.02, (v) => v.toFixed(2)],
          ['underChinTuck', 'Under-Chin Neck Tuck', 0.0, 0.90, 0.02, (v) => v.toFixed(2)],
          ['noseProjection', 'Nose Bridge Ridge', 0.0, 0.030, 0.001, (v) => `${(v * 100).toFixed(1)} cm`],
          ['browProjection', 'Brow Shelf', 0.0, 0.020, 0.001, (v) => `${(v * 100).toFixed(1)} cm`],
          ['neckAnchorY', 'Head Height on Neck', 0.2, 0.85, 0.02, (v) => v.toFixed(2)],
          ['neckAnchorZ', 'Head Fwd/Back on Neck', -0.2, 0.45, 0.02, (v) => v.toFixed(2)],
        ],
        human.headOptions,
        (k, v) => human.setHeadOptions({ [k]: v }),
        'headInputs',
        [
          {
            label: 'Reset Head Sculpt',
            onClick: () => {
              human.history?.pushSnapshot();
              human.setHeadOptions({ ...HeadBuilder.DEFAULT_HEAD_OPTIONS });
              this.renderHeadSculptControls(box);
            },
          },
        ]
      );
    }

  syncAxisPills() {
        const box = this.uiRefs.axisPillsBox;
        if (!box) return;
        box.innerHTML = '';

        const human = this.human;
        if (!human.selectedJoint) return;
        const make = globalThis.makeElement;
        const meta = HumanPresets.JOINT_LIMITS[human.selectedJoint];
        if (!meta || !human.gizmo) return;

        const activeKey = human.gizmo.activeAxisKey || meta.axes[0]?.key;
        for (const axis of meta.axes) {
          const isAct = axis.key === activeKey;
          const hexNum = (typeof RotationGizmo !== 'undefined' && RotationGizmo.AXIS_COLORS[axis.key]) || 0x58a6ff;
          const hexCss = `#${hexNum.toString(16).padStart(6, '0')}`;
          const btn = make('button', {
            className: `hu-axis-pill${isAct ? ' active' : ''}`,
            style: isAct
              ? { background: `${hexCss}2e`, borderColor: hexCss, color: '#ffffff' }
              : {},
            onClick: () => human.gizmo.setActiveAxis(axis.key),
          },
            make('span', { className: 'hu-axis-dot', style: { background: hexCss } }),
            make('span', axis.label.split(' ')[0])
          );
          box.appendChild(btn);
        }
      }

  renderSculptTab() {
      const box = this.uiRefs.sculptBox;
      if (!box) return;
      box.innerHTML = '';

      const make = globalThis.makeElement;
      const bar = make('div', { className: 'hu-presets' },
        make('button', {
          className: `hu-btn${this.activeSculptTarget === 'torso' ? ' active' : ''}`,
          onClick: () => {
            this.activeSculptTarget = 'torso';
            this.renderSculptTab();
          },
        }, 'Torso & Pelvis'),
        make('button', {
          className: `hu-btn${this.activeSculptTarget === 'head' ? ' active' : ''}`,
          onClick: () => {
            this.activeSculptTarget = 'head';
            this.renderSculptTab();
          },
        }, 'Head & Chin'),
        make('button', {
          className: `hu-btn${this.activeSculptTarget === 'hand' ? ' active' : ''}`,
          onClick: () => {
            this.activeSculptTarget = 'hand';
            this.renderSculptTab();
          },
        }, 'Hand'),
        make('button', {
          className: `hu-btn${this.activeSculptTarget === 'foot' ? ' active' : ''}`,
          onClick: () => {
            this.activeSculptTarget = 'foot';
            this.renderSculptTab();
          },
        }, 'Foot')
      );
      box.appendChild(bar);

      const inner = make('div', { className: 'hu-section' });
      box.appendChild(inner);
      this.uiRefs.sculptInnerBox = inner;

      if (this.activeSculptTarget === 'torso') {
        this.renderTorsoSculptControls(inner);
      } else if (this.activeSculptTarget === 'head') {
        this.renderHeadSculptControls(inner);
      } else if (this.activeSculptTarget === 'hand') {
        this.renderHandSculptControls(inner);
      } else {
        this.renderFootSculptControls(inner);
      }
    }
  renderTorsoSculptControls(targetBox) {
        const box = targetBox || this.uiRefs.sculptInnerBox;
        const human = this.human;
        this._renderSculptFields(
          box,
          'Sculpt glutes, inguinal V crotch, pelvis hip stretch, raised torso shoulders, and waist arch.',
          [
            ['shoulderRise', 'Torso Shoulder Lift', 0.0, 0.06, 0.002, (v) => `${(v * 100).toFixed(1)} cm`],
            ['chestFullness', 'Chest / Pectoral Depth', 0.0, 0.045, 0.002, (v) => `${(v * 100).toFixed(1)} cm`],
            ['chestSpread', 'Breastplate Width Spread', 0.25, 0.90, 0.02, (v) => v.toFixed(2)],
            ['latTaper', 'Upper Back V-Taper', -0.1, 0.35, 0.02, (v) => v.toFixed(2)],
            ['hipFlare', 'Pelvis Hip Stretch (→ Legs)', -0.01, 0.045, 0.002, (v) => `${(v * 100).toFixed(1)} cm`],
            ['gluteFullness', 'Glute Fullness (Butt)', 0.0, 0.075, 0.002, (v) => `${(v * 100).toFixed(1)} cm`],
            ['gluteCleft', 'Gluteal Cleft Definition', 0.0, 1.0, 0.04, (v) => v.toFixed(2)],
            ['crotchForward', 'Front Pelvic / Crotch Contour', 0.0, 0.035, 0.001, (v) => `${(v * 100).toFixed(1)} cm`],
            ['crotchVLift', 'Inguinal V Lift (Crotch Shape)', 0.0, 0.07, 0.002, (v) => `${(v * 100).toFixed(1)} cm`],
            ['pelvisDrop', 'Pelvis Lower Depth', 0.01, 0.09, 0.002, (v) => `${(v * 100).toFixed(1)} cm`],
            ['waistPinch', 'Waist Pinch / Hourglass', -0.1, 0.35, 0.02, (v) => v.toFixed(2)],
            ['lumbarCurve', 'Lumbar Arch (Lordosis)', -0.02, 0.035, 0.002, (v) => `${(v * 100).toFixed(1)} cm`],
          ],
          human.torsoOptions,
          (k, v) => human.setTorsoOptions({ [k]: v }),
          'torsoInputs',
          [
            {
              label: 'Edit Pelvis Profile',
              onClick: () => {
                human.selectedSection = 'pelvis';
                if (this.uiRefs.secSelect) this.uiRefs.secSelect.value = 'pelvis';
                this.uiRefs.switchTab?.('profile');
              },
            },
            {
              label: 'Reset Torso',
              onClick: () => {
                human.history?.pushSnapshot();
                human.setTorsoOptions({ ...TorsoBuilder.DEFAULT_TORSO_OPTIONS });
                this.renderTorsoSculptControls(box);
              },
            },
          ]
        );
      }

  renderHandSculptControls(targetBox) {
      const box = targetBox || this.uiRefs.sculptInnerBox;
      if (!box) return;
      box.innerHTML = '';
      this.injectExtraStyles();

      const human = this.human;
      const make = globalThis.makeElement;
      this.activeHandSide = this.activeHandSide || 'both';
      const side = this.activeHandSide;

      const effOpts = typeof HandBuilder !== 'undefined' && typeof HandBuilder.getSideHandOptions === 'function'
        ? HandBuilder.getSideHandOptions(human.handOptions, side === 'both' ? null : side)
        : human.handOptions;
      const isFull = (effOpts.handStyle || 'full') !== 'mitten';

      // Target Side Selector: Both Hands / Left / Right + Zoom
      const sideBar = make('div', { style: { display: 'flex', gap: '5px', alignItems: 'center' } },
        make('div', { className: 'hu-seg' },
          ...[
            ['both', 'Both Hands'],
            ['left', 'Left'],
            ['right', 'Right'],
          ].map(([sKey, sLabel]) =>
            make('button', {
              className: `hu-seg-btn${side === sKey ? ' active' : ''}`,
              onClick: () => {
                if (this.activeHandSide === sKey) return;
                this.activeHandSide = sKey;
                this.renderHandSculptControls(box);
              },
            }, sLabel)
          )
        ),
        make('button', {
          className: 'hu-btn',
          title: `Focus camera on ${side === 'right' ? 'Right' : 'Left'} Hand`,
          onClick: () => human.setCameraView(side === 'right' ? 'rightHand' : 'leftHand'),
        }, '🔍')
      );
      box.appendChild(sideBar);

      // Side override helper when editing Left or Right individually
      if (side !== 'both') {
        const other = side === 'left' ? 'right' : 'left';
        const hasOv = Boolean(human.handOptions[side]);
        box.appendChild(
          make('div', { style: { display: 'flex', gap: '5px', alignItems: 'center', justifyContent: 'space-between' } },
            make('span', { className: 'hu-hint' }, hasOv ? `Editing ${side} independently` : `Editing ${side} (matches base)`),
            make('div', { style: { display: 'flex', gap: '4px' } },
              make('button', {
                className: 'hu-btn',
                style: { padding: '3px 7px', fontSize: '10.5px' },
                title: `Copy ${side} hand settings to ${other} hand`,
                onClick: () => {
                  human.history?.pushSnapshot();
                  const copy = HandBuilder.getSideHandOptions(human.handOptions, side);
                  delete copy.left;
                  delete copy.right;
                  human.setHandOptions(copy, 'both');
                  this.renderHandSculptControls(box);
                },
              }, `Mirror → ${other[0].toUpperCase() + other.slice(1)}`),
              hasOv ? make('button', {
                className: 'hu-btn',
                style: { padding: '3px 7px', fontSize: '10.5px' },
                title: 'Clear per-side override and match shared base',
                onClick: () => {
                  human.history?.pushSnapshot();
                  human.handOptions[side] = null;
                  human._rebuildAndSync();
                  this.renderHandSculptControls(box);
                },
              }, 'Re-sync') : null
            )
          )
        );
      }

      // Style Switcher: Full 5-Finger vs Mitten
      const styleBar = make('div', { className: 'hu-seg' },
        make('button', {
          className: `hu-seg-btn${isFull ? ' active' : ''}`,
          onClick: () => {
            if (isFull) return;
            human.history?.pushSnapshot();
            human.setHandOptions({ handStyle: 'full' }, side);
            this.renderHandSculptControls(box);
          },
        }, 'Full 5-Finger'),
        make('button', {
          className: `hu-seg-btn${!isFull ? ' active' : ''}`,
          onClick: () => {
            if (!isFull) return;
            human.history?.pushSnapshot();
            human.setHandOptions({ handStyle: 'mitten' }, side);
            this.renderHandSculptControls(box);
          },
        }, 'Mitten')
      );
      box.appendChild(styleBar);

      // Forearm-Synchronized Wrist Pronation / Twist slider (works for both Full and Mitten!)
      const getWristTwist = () => {
        if (side === 'right') return human.pose.rightWrist?.twist || 0;
        if (side === 'left') return human.pose.leftWrist?.twist || 0;
        return human.pose.leftWrist?.twist || 0;
      };
      const twistCur = getWristTwist();
      const twistValSpan = make('span', { className: 'hu-val' }, `${Math.round(twistCur)}°`);
      const twistInput = make('input', {
        type: 'range',
        className: 'hu-slider',
        min: '-105',
        max: '105',
        step: '1',
        value: String(twistCur),
        onPointerdown: () => { this._sculptPreSnap = human.history?.captureSnapshot(); },
        onChange: () => {
          if (this._sculptPreSnap) {
            human.history?.pushSnapshot(this._sculptPreSnap);
            this._sculptPreSnap = null;
          }
        },
        onInput: (e) => {
          const deg = parseFloat(e.target.value);
          twistValSpan.textContent = `${Math.round(deg)}°`;
          if (side === 'left' || side === 'both') {
            if (human.pose.leftWrist) human.pose.leftWrist.twist = deg;
          }
          if (side === 'right' || side === 'both') {
            if (human.pose.rightWrist) human.pose.rightWrist.twist = deg;
          }
          human.applyPose();
          this.syncValues();
        },
      });
      this.uiRefs.handWristTwist = { input: twistInput, valSpan: twistValSpan };
      box.appendChild(
        make('div', { className: 'hu-row' },
          make('div', { className: 'hu-row-head' }, make('span', 'Hand + Forearm Twist (Pronation)'), twistValSpan),
          twistInput
        )
      );

      if (!isFull) {
        const innerMitten = make('div', { className: 'hu-section' });
        box.appendChild(innerMitten);
        this._renderSculptFields(
          innerMitten,
          'Single continuous U-spine mitten: Thumb Tip → Wrist Heel → Curled Mitten Tip.',
          [
            ['fingerCurl', 'Finger Mitten Curl (Inward)', 0.0, 1.0, 0.02, (v) => v.toFixed(2)],
            ['thumbLength', 'Thumb Length', 0.25, 1.05, 0.02, (v) => v.toFixed(2)],
            ['thumbSpread', 'Thumb Spread (Forward)', 0.15, 1.25, 0.02, (v) => v.toFixed(2)],
            ['thumbCurl', 'Thumb Inward Curl', 0.0, 0.90, 0.02, (v) => v.toFixed(2)],
            ['palmWidth', 'Palm & Mitten Breadth', 0.65, 1.45, 0.02, (v) => `${v.toFixed(2)}x`],
            ['palmThickness', 'Palm Thickness', 0.65, 1.45, 0.02, (v) => `${v.toFixed(2)}x`],
            ['pinkySlope', 'Pinky Edge Taper', 0.0, 0.65, 0.02, (v) => v.toFixed(2)],
            ['wristWrap', 'Wrist Heel Wrap', 0.6, 1.4, 0.02, (v) => `${v.toFixed(2)}x`],
          ],
          effOpts,
          (k, v) => human.setHandOptions({ [k]: v }, side),
          'handInputs',
          [
            {
              label: 'Reset Hand',
              onClick: () => {
                human.history?.pushSnapshot();
                const def = HandBuilder.cloneHandOptions();
                delete def.left;
                delete def.right;
                def.handStyle = 'mitten';
                human.setHandOptions(def, side);
                this.renderHandSculptControls(box);
              },
            },
          ]
        );
        return;
      }

      box.appendChild(
        make('div', { className: 'hu-hint' }, 'Articulated hand: sculpted palm + 4 fingers (3 segments each) + 3-segment opposable thumb.')
      );

      const presets = typeof HandBuilder !== 'undefined' && HandBuilder.HAND_POSE_PRESETS ? HandBuilder.HAND_POSE_PRESETS : {};
      const presetBar = make('div', { className: 'hu-presets' });
      for (const [pKey, pVal] of Object.entries(presets)) {
        presetBar.appendChild(make('button', {
          className: 'hu-btn',
          onClick: () => {
            human.history?.pushSnapshot();
            human.setHandOptions({
              fingerCurl: pVal.fingerCurl,
              fingerSpread: pVal.fingerSpread,
              thumbSpread: pVal.thumbSpread,
              thumbCurl: pVal.thumbCurl,
              thumbOpposition: pVal.thumbOpposition,
              fingerCurls: { ...pVal.fingerCurls },
            }, side);
            this.renderHandSculptControls(box);
          },
        }, pVal.label));
      }
      box.appendChild(presetBar);

      this.uiRefs.handInputs = {};
      this.uiRefs.fingerCurlInputs = {};

      const addHandSlider = (container, key, label, min, max, step, fmt, onExtra) => {
        const cur = effOpts[key] !== undefined ? effOpts[key] : 0;
        const valSpan = make('span', { className: 'hu-val' }, fmt(cur));
        const input = make('input', {
          type: 'range',
          className: 'hu-slider',
          min: String(min),
          max: String(max),
          step: String(step),
          value: String(cur),
          onPointerdown: () => { this._sculptPreSnap = human.history?.captureSnapshot(); },
          onChange: () => {
            if (this._sculptPreSnap) {
              human.history?.pushSnapshot(this._sculptPreSnap);
              this._sculptPreSnap = null;
            }
          },
          onInput: (e) => {
            const val = parseFloat(e.target.value);
            valSpan.textContent = fmt(val);
            if (onExtra) onExtra(val);
            else human.setHandOptions({ [key]: val }, side);
          },
        });
        this.uiRefs.handInputs[key] = { input, valSpan, fmt };
        container.appendChild(
          make('div', { className: 'hu-row' },
            make('div', { className: 'hu-row-head' }, make('span', label), valSpan),
            input
          )
        );
      };

      addHandSlider(box, 'fingerCurl', 'Finger Curl (All 4)', 0.0, 1.0, 0.02, (v) => v.toFixed(2), (val) => {
        human.setHandOptions({
          fingerCurl: val,
          fingerCurls: { thumb: null, index: null, middle: null, ring: null, pinky: null },
        }, side);
        for (const fKey of ['index', 'middle', 'ring', 'pinky']) {
          const ref = this.uiRefs.fingerCurlInputs[fKey];
          if (ref) {
            ref.input.value = String(val);
            ref.valSpan.textContent = val.toFixed(2);
          }
        }
      });
      addHandSlider(box, 'fingerSpread', 'Finger Spread (Splay)', 0.0, 1.0, 0.02, (v) => v.toFixed(2));
      addHandSlider(box, 'thumbOpposition', 'Thumb Opposition (Across Palm)', 0.0, 1.0, 0.02, (v) => v.toFixed(2));
      addHandSlider(box, 'thumbSpread', 'Thumb Spread (Forward)', 0.0, 1.2, 0.02, (v) => v.toFixed(2));
      addHandSlider(box, 'thumbCurl', 'Thumb Curl (MCP + IP)', 0.0, 1.0, 0.02, (v) => v.toFixed(2), (val) => {
        human.setHandOptions({
          thumbCurl: val,
          fingerCurls: { thumb: null },
        }, side);
        const ref = this.uiRefs.fingerCurlInputs.thumb;
        if (ref) {
          ref.input.value = String(val);
          ref.valSpan.textContent = val.toFixed(2);
        }
      });

      this._moreOpen = this._moreOpen || {};
      const indivBody = make('div', { className: 'hu-more-body' });
      const curls = effOpts.fingerCurls || {};
      [
        ['thumb', 'Thumb Curl'],
        ['index', 'Index Finger Curl'],
        ['middle', 'Middle Finger Curl'],
        ['ring', 'Ring Finger Curl'],
        ['pinky', 'Pinky Finger Curl'],
      ].forEach(([fKey, fLabel]) => {
        const fallback = fKey === 'thumb' ? effOpts.thumbCurl : effOpts.fingerCurl;
        const cur = curls[fKey] !== null && curls[fKey] !== undefined ? curls[fKey] : fallback;
        const valSpan = make('span', { className: 'hu-val' }, cur.toFixed(2));
        const input = make('input', {
          type: 'range',
          className: 'hu-slider',
          min: '0',
          max: '1',
          step: '0.02',
          value: String(cur),
          onPointerdown: () => { this._sculptPreSnap = human.history?.captureSnapshot(); },
          onChange: () => {
            if (this._sculptPreSnap) {
              human.history?.pushSnapshot(this._sculptPreSnap);
              this._sculptPreSnap = null;
            }
          },
          onInput: (e) => {
            const val = parseFloat(e.target.value);
            valSpan.textContent = val.toFixed(2);
            human.setHandOptions({ fingerCurls: { [fKey]: val } }, side);
          },
        });
        this.uiRefs.fingerCurlInputs[fKey] = { input, valSpan };
        indivBody.appendChild(
          make('div', { className: 'hu-row' },
            make('div', { className: 'hu-row-head' }, make('span', fLabel), valSpan),
            input
          )
        );
      });

      box.appendChild(make('details', {
        className: 'hu-more',
        open: Boolean(this._moreOpen.handIndiv),
        onToggle: (e) => { this._moreOpen.handIndiv = e.target.open; },
      }, make('summary', 'Individual Fingers (5)'), indivBody));

      const propBody = make('div', { className: 'hu-more-body' });
      addHandSlider(propBody, 'fingerLength', 'Finger Length', 0.70, 1.30, 0.02, (v) => `${v.toFixed(2)}x`);
      addHandSlider(propBody, 'fingerThickness', 'Finger Thickness', 0.70, 1.35, 0.02, (v) => `${v.toFixed(2)}x`);
      addHandSlider(propBody, 'thumbLength', 'Thumb Length', 0.25, 1.05, 0.02, (v) => v.toFixed(2));
      addHandSlider(propBody, 'palmWidth', 'Palm Breadth', 0.75, 1.35, 0.02, (v) => `${v.toFixed(2)}x`);
      addHandSlider(propBody, 'palmThickness', 'Palm Thickness', 0.70, 1.40, 0.02, (v) => `${v.toFixed(2)}x`);
      addHandSlider(propBody, 'pinkySlope', 'Knuckle Pinky Slope', 0.0, 0.70, 0.02, (v) => v.toFixed(2));
      addHandSlider(propBody, 'wristWrap', 'Wrist Heel Wrap', 0.70, 1.35, 0.02, (v) => `${v.toFixed(2)}x`);

      box.appendChild(make('details', {
        className: 'hu-more',
        open: Boolean(this._moreOpen.handProps),
        onToggle: (e) => { this._moreOpen.handProps = e.target.open; },
      }, make('summary', 'Palm & Finger Proportions (7)'), propBody));

      box.appendChild(
        make('div', { className: 'hu-presets' },
          make('button', {
            className: 'hu-btn',
            onClick: () => {
              human.history?.pushSnapshot();
              if (side === 'both') {
                human.setHandOptions(HandBuilder.cloneHandOptions(), 'both');
              } else {
                const def = HandBuilder.cloneHandOptions();
                delete def.left;
                delete def.right;
                human.setHandOptions(def, side);
              }
              this.renderHandSculptControls(box);
            },
          }, side === 'both' ? 'Reset Both Hands' : `Reset ${side[0].toUpperCase() + side.slice(1)} Hand`)
        )
      );
    }
  renderFootSculptControls(targetBox) {
        const box = targetBox || this.uiRefs.sculptInnerBox;
        const human = this.human;
        this._renderSculptFields(
          box,
          'Smooth asymmetric foot: high instep, rounded toe box, fuller big-toe edge, flat sole.',
          [
            ['toeAsymmetry', 'Big-Toe / Outer Taper Bias', 0.0, 0.50, 0.02, (v) => v.toFixed(2)],
            ['toeWidth', 'Forefoot / Toe Breadth', 0.70, 1.35, 0.02, (v) => `${v.toFixed(2)}x`],
            ['heelWidth', 'Heel Width', 0.65, 1.25, 0.02, (v) => `${v.toFixed(2)}x`],
            ['instepHeight', 'Instep / Foot Thickness', 0.65, 1.35, 0.02, (v) => `${v.toFixed(2)}x`],
            ['toeThickness', 'Toe Box Thickness', 0.70, 1.50, 0.02, (v) => `${v.toFixed(2)}x`],
            ['archHeight', 'Medial Arch Lift', 0.0, 0.025, 0.001, (v) => `${(v * 100).toFixed(1)} cm`],
            ['soleFlatness', 'Sole Flatness', 0.30, 0.95, 0.02, (v) => v.toFixed(2)],
            ['toeSpring', 'Toe Tip Spring Lift', -0.005, 0.018, 0.001, (v) => `${(v * 100).toFixed(1)} cm`],
          ],
          human.footOptions,
          (k, v) => human.setFootOptions({ [k]: v }),
          'footInputs',
          [
            {
              label: 'Reset Foot',
              onClick: () => {
                human.history?.pushSnapshot();
                human.setFootOptions({ ...FootBuilder.DEFAULT_FOOT_OPTIONS });
                this.renderFootSculptControls(box);
              },
            },
          ]
        );
      }
  syncHistoryButtons() {
      const refs = this.uiRefs.historyButtons;
      const hist = this.human.history;
      if (!refs || !hist) return;
      refs.btnUndo.disabled = hist.undoStack.length === 0;
      refs.btnRedo.disabled = hist.redoStack.length === 0;
      refs.btnUndo.style.opacity = refs.btnUndo.disabled ? '0.45' : '1';
      refs.btnRedo.style.opacity = refs.btnRedo.disabled ? '0.45' : '1';
    }

  _renderSculptFields(box, hint, fields, sourceObj, applyFn, refKey, extraButtons = []) {
        if (!box) return;
        box.innerHTML = '';
        this.injectExtraStyles();

        const human = this.human;
        const make = globalThis.makeElement;
        if (hint) box.appendChild(make('div', { className: 'hu-hint' }, hint));

        // Most-used controls float to the top; the rest fold into "More controls"
        const PRIORITY = {
          headInputs: ['jawTaper', 'chinProjection', 'noseProjection', 'craniumBulge', 'foreheadRound'],
          torsoInputs: ['chestFullness', 'shoulderRise', 'waistPinch', 'gluteFullness', 'hipFlare'],
          handInputs: ['fingerCurl', 'thumbSpread', 'palmWidth', 'thumbLength', 'palmThickness'],
          footInputs: ['toeWidth', 'heelWidth', 'instepHeight', 'archHeight', 'toeAsymmetry'],
        };
        const order = PRIORITY[refKey] || [];
        const rank = (f) => {
          const i = order.indexOf(f[0]);
          return i < 0 ? 999 : i;
        };
        const sorted = [...fields].sort((a, b) => rank(a) - rank(b));

        const ESSENTIAL = 5;
        const splitAt = sorted.length > ESSENTIAL + 1 ? ESSENTIAL : sorted.length;
        const moreBody = make('div', { className: 'hu-more-body' });

        this.uiRefs[refKey] = {};
        sorted.forEach(([key, label, min, max, step, fmt], i) => {
          const cur = sourceObj[key];
          const valSpan = make('span', { className: 'hu-val' }, fmt(cur));
          const input = make('input', {
            type: 'range',
            className: 'hu-slider',
            min: String(min),
            max: String(max),
            step: String(step),
            value: String(cur),
            onPointerdown: () => { this._sculptPreSnap = human.history?.captureSnapshot(); },
            onChange: () => {
              if (this._sculptPreSnap) {
                human.history?.pushSnapshot(this._sculptPreSnap);
                this._sculptPreSnap = null;
              }
            },
            onInput: (e) => {
              const val = parseFloat(e.target.value);
              valSpan.textContent = fmt(val);
              applyFn(key, val);
            },
          });
          this.uiRefs[refKey][key] = { input, valSpan, fmt };
          const row = make('div', { className: 'hu-row' },
            make('div', { className: 'hu-row-head' }, make('span', label), valSpan),
            input
          );
          (i < splitAt ? box : moreBody).appendChild(row);
        });

        if (moreBody.childNodes.length > 0) {
          this._moreOpen = this._moreOpen || {};
          const details = make('details', {
            className: 'hu-more',
            open: Boolean(this._moreOpen[refKey]),
            onToggle: (e) => { this._moreOpen[refKey] = e.target.open; },
          },
            make('summary', `More controls (${sorted.length - splitAt})`),
            moreBody
          );
          box.appendChild(details);
        }

        if (extraButtons.length > 0) {
          const btnRow = make('div', { className: 'hu-presets' });
          for (const cfg of extraButtons) {
            btnRow.appendChild(make('button', { className: 'hu-btn', onClick: cfg.onClick }, cfg.label));
          }
          box.appendChild(btnRow);
        }
      }
  injectExtraStyles() {
      if (typeof applyCss !== 'function') return;
      applyCss(`
        .hu-more { border-top: 1px solid rgba(255,255,255,0.08); padding-top: 6px; }
        .hu-more > summary {
          cursor: pointer; font-size: 11px; font-weight: 600; color: #8fb8e8;
          user-select: none; padding: 2px 0 8px;
        }
        .hu-more > summary:hover { color: #c5defa; }
        .hu-more-body { display: flex; flex-direction: column; gap: 8px; }
      `, 'HumanMoreStyles');
    }

  syncInspectorButton(isOpen) {
      if (this.uiRefs.btnInspect) {
        this.uiRefs.btnInspect.classList.toggle('active', Boolean(isOpen));
      }
    }

  destroy() {
        if (this.dialog && typeof this.dialog.close === 'function') {
          try { this.dialog.close(); } catch (e) {}
        }
        this.dialog = null;
        this.uiRefs = {};
      }

  syncAccuDrawBar() {
      const slice = this.human.accuDrawSlice;
      const isDrawing = Boolean(slice && slice.isActive?.());
      if (this.uiRefs.btnAccuDraw) {
        this.uiRefs.btnAccuDraw.classList.toggle('active', isDrawing);
      }
      if (this.uiRefs.accuBar) {
        this.uiRefs.accuBar.style.display = isDrawing ? 'flex' : 'none';
      }
      if (this.uiRefs.accuToolBtns) {
        const cur = this.human.accuDrawTool || 'orbit';
        for (const [k, b] of Object.entries(this.uiRefs.accuToolBtns)) {
          b.classList.toggle('active', k === cur);
        }
      }
      if (this.uiRefs.pullOptsBox) {
        this.uiRefs.pullOptsBox.style.display = this.human.accuDrawTool === 'pull' ? 'flex' : 'none';
      }
      if (this.uiRefs.btnCopyLlm) {
        const count = Array.isArray(this.human.sculptEdits) ? this.human.sculptEdits.length : 0;
        this.uiRefs.btnCopyLlm.textContent = `📋 LLM (${count})`;
      }

      // Floating viewport Mode Pill (when standalone)
      const host = this.human._ownsLoader ? this.human.loader?.renderer?.domElement?.parentElement : null;
      if (host && !this.uiRefs.modePill) {
        const make = globalThis.makeElement;
        const pill = make('div', {
          style: {
            position: 'absolute',
            top: '14px',
            right: '14px',
            zIndex: '40',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '6px 11px',
            borderRadius: '999px',
            fontFamily: 'monospace',
            fontSize: '11px',
            backdropFilter: 'blur(8px)',
            userSelect: 'none',
          }
        });
        const dot = make('span', { style: { width: '8px', height: '8px', borderRadius: '50%' } });
        const label = make('span', { style: { fontWeight: 'bold' } });
        const sub = make('span', { style: { fontSize: '10px', opacity: '0.8' } });
        const actBtn = make('button', {
          style: {
            padding: '2px 8px',
            borderRadius: '999px',
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(255,255,255,0.08)',
            color: '#fff',
            fontFamily: 'monospace',
            fontSize: '10px',
            fontWeight: 'bold',
            cursor: 'pointer',
          }
        });
        pill.append(dot, label, sub, actBtn);
        host.appendChild(pill);
        this.uiRefs.modePill = { pill, dot, label, sub, actBtn };
      }

      if (this.uiRefs.modePill) {
        const { pill, dot, label, sub, actBtn } = this.uiRefs.modePill;
        if (!isDrawing) {
          pill.style.background = 'rgba(15, 23, 42, 0.84)';
          pill.style.border = '1px solid rgba(148, 163, 184, 0.4)';
          pill.style.color = '#e2e8f0';
          dot.style.background = '#34d399';
          dot.style.boxShadow = '0 0 6px #34d399';
          label.textContent = 'POSE / VIEW MODE';
          sub.textContent = 'AccuDraw OFF • Drag=Orbit';
          actBtn.textContent = '🧭 AccuDraw';
          actBtn.onclick = () => this.human.setAccuDrawTool('pull');
        } else {
          const t = (this.human.accuDrawTool || 'ACCUDRAW').toUpperCase();
          pill.style.background = 'rgba(8, 28, 42, 0.90)';
          pill.style.border = '1px solid rgba(0, 242, 254, 0.65)';
          pill.style.color = '#e0faff';
          dot.style.background = '#00f2fe';
          dot.style.boxShadow = '0 0 8px #00f2fe';
          label.textContent = `🧭 ACCUDRAW: ${t}`;
          sub.textContent = 'Alt+Drag=Orbit • Shift+Drag=Pan';
          actBtn.textContent = '✕ Pose Mode';
          actBtn.onclick = () => this.human.setAccuDrawTool('orbit');
        }
      }
    }
  updateAccuDrawReadout(delta, logic) {
      const el = this.uiRefs.accuReadout;
      if (!el || !delta) return;
      const locks = [];
      if (logic?.isLocked?.x) locks.push('X');
      if (logic?.isLocked?.y) locks.push('Y');
      if (logic?.isLocked?.z) locks.push('Z');
      const tag = locks.length ? ` [${locks.join('+')}]` : '';
      if (logic?.inputActive) {
        el.textContent = `${logic.currentAxis.toUpperCase()}: "${logic.inputBuffer}"${tag}`;
      } else if (logic?.mode === 'polar') {
        el.textContent = `D:${delta.dist.toFixed(3)} ∠:${delta.angle.toFixed(1)}°${tag}`;
      } else {
        el.textContent = `DX:${delta.x.toFixed(3)} DY:${delta.y.toFixed(3)}${tag}`;
      }
    }

  syncFBXButton(isOpen) {
      if (this.uiRefs.btnFBX) {
        this.uiRefs.btnFBX.classList.toggle('active', Boolean(isOpen));
      }
    }

  syncFigureBar() {
      const human = this.human;
      const activeFig = human.figureModel || 'sculpted';
      if (this.uiRefs.figBtns) {
        for (const [k, b] of Object.entries(this.uiRefs.figBtns)) {
          b.classList.toggle('active', k === activeFig);
        }
      }
      const exp = human.fbxExplorer;
      const isDancing = Boolean(exp && exp.controlMode === 'dance');
      if (this.uiRefs.btnDance) {
        this.uiRefs.btnDance.classList.toggle('active', isDancing);
        this.uiRefs.btnDance.textContent = isDancing ? '⏸' : '💃';
        this.uiRefs.btnDance.title = isDancing ? 'Stop animation & return to Posing' : 'Animate active figure';
      }
      const sel = this.uiRefs.figClipSelect;
      if (sel) {
        if (exp && exp.clips && exp.clips.length > 1 && activeFig !== 'sculpted') {
          sel.style.display = 'block';
          sel.innerHTML = '';
          exp.clips.forEach((c, idx) => {
            const opt = document.createElement('option');
            opt.value = String(idx);
            opt.textContent = `Clip: ${c.name || `Clip ${idx + 1}`} (${c.duration.toFixed(1)}s)`;
            if (idx === exp.activeClipIdx) opt.selected = true;
            sel.appendChild(opt);
          });
        } else {
          sel.style.display = 'none';
        }
      }
    }
}

globalThis.HumanUI = HumanUI;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = HumanUI;
}