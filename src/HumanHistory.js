/**
 * HumanHistory
 * Undo/Redo history stack and SEPARATE Pose vs. Shape (Figure) checkpointing
 * and portable JSON import/export.
 */
class HumanHistory {
  static get POSE_STORAGE_KEY() {
    return 'human_saved_pose_v1';
  }

  static get SHAPE_STORAGE_KEY() {
    return 'human_saved_shape_v1';
  }

  static get STORAGE_KEY() {
    return 'human_saved_checkpoint_v1';
  }

  constructor(human, maxEntries = 60) {
    this.human = human;
    this.maxEntries = maxEntries;
    this.undoStack = [];
    this.redoStack = [];
    this.savedPoseCheckpoint = null;
    this.savedShapeCheckpoint = null;
    this._restoring = false;
  }

  capturePoseSnapshot() {
    const h = this.human;
    return JSON.stringify({
      type: 'human-pose',
      version: 1,
      groundSnap: Boolean(h.shapeOptions.groundSnap),
      pose: h.pose,
    });
  }

  captureShapeSnapshot() {
        const h = this.human;
        return JSON.stringify({
          type: 'human-figure',
          version: 1,
          proportions: h.proportions,
          headOptions: h.headOptions,
          torsoOptions: h.torsoOptions,
          bezierTorso: h.bezierTorsoSurface ? h.bezierTorsoSurface.toCompactJSON() : null,
          bezierHead: h.bezierHeadSurface ? h.bezierHeadSurface.toCompactJSON() : null,
          handOptions: h.handOptions,
          footOptions: h.footOptions,
          sectionProfiles: h.sectionProfiles,
          shapeOptions: h.shapeOptions,
        });
      }

  captureSnapshot() {
          const h = this.human;
          return JSON.stringify({
            type: 'human-full',
            version: 1,
            transform: {
              position: { ...h.transformOptions.position },
              orientation: { ...h.transformOptions.orientation },
              scale: h.transformOptions.scale,
            },
            sculptEdits: Array.isArray(h.sculptEdits) ? h.sculptEdits.map((e) => ({ ...e })) : [],
            pose: h.pose,
            proportions: h.proportions,
            headOptions: h.headOptions,
            torsoOptions: h.torsoOptions,
            bezierTorso: h.bezierTorsoSurface ? h.bezierTorsoSurface.toCompactJSON() : null,
            bezierHead: h.bezierHeadSurface ? h.bezierHeadSurface.toCompactJSON() : null,
            handOptions: h.handOptions,
            footOptions: h.footOptions,
            sectionProfiles: h.sectionProfiles,
            shapeOptions: h.shapeOptions,
          });
        }
  applyPoseSnapshot(jsonOrObj) {
      if (!jsonOrObj) return false;
      try {
        const data = typeof jsonOrObj === 'string' ? JSON.parse(jsonOrObj) : jsonOrObj;
        const poseData = data.pose || (!data.proportions && !data.type ? data : null);
        if (!poseData) return false;

        const h = this.human;
        this._restoring = true;
        h.pose = HumanPresets.clonePose(poseData);
        if (data.groundSnap !== undefined) {
          h.shapeOptions.groundSnap = Boolean(data.groundSnap);
        }
        if (data.heightMeters !== undefined) {
          h.setTransform({ scale: Math.max(0.2, Number(data.heightMeters) / 1.72) });
        }
        if (data.transform) {
          h.setTransform(data.transform);
        }
        if (data.handOptions) {
          h.setHandOptions(data.handOptions);
        }
        h.applyPose();
        h.ui?.syncValues();
        return true;
      } catch (_) {
        return false;
      } finally {
        this._restoring = false;
      }
    }

  applyShapeSnapshot(jsonOrObj) {
          if (!jsonOrObj) return false;
          try {
            const data = typeof jsonOrObj === 'string' ? JSON.parse(jsonOrObj) : jsonOrObj;
            const h = this.human;
            this._restoring = true;

            let anyShape = false;
            if (data.proportions) { Object.assign(h.proportions, data.proportions); anyShape = true; }
            if (data.headOptions) { Object.assign(h.headOptions, data.headOptions); anyShape = true; }
            if (data.torsoOptions) { Object.assign(h.torsoOptions, data.torsoOptions); anyShape = true; }
            if (data.bezierTorso !== undefined && typeof TorsoBezierSurface !== 'undefined') {
              h.bezierTorsoSurface = data.bezierTorso ? TorsoBezierSurface.fromCompactJSON(data.bezierTorso) : null;
              anyShape = true;
            }
            if (data.bezierHead !== undefined && typeof TorsoBezierSurface !== 'undefined') {
              h.bezierHeadSurface = data.bezierHead ? TorsoBezierSurface.fromCompactJSON(data.bezierHead) : null;
              if (h.bezierHeadSurface) h.bezierHeadSurface.meta.part = 'head';
              anyShape = true;
            }
            if (data.handOptions) {
              h.handOptions = typeof HandBuilder !== 'undefined' && typeof HandBuilder.cloneHandOptions === 'function'
                ? HandBuilder.cloneHandOptions({ ...h.handOptions, ...data.handOptions })
                : Object.assign(h.handOptions, data.handOptions);
              anyShape = true;
            }
            if (data.footOptions) { Object.assign(h.footOptions, data.footOptions); anyShape = true; }
            if (data.sectionProfiles) {
              h.sectionProfiles = HumanPresets.cloneSectionProfiles(data.sectionProfiles);
              anyShape = true;
            }
            if (data.shapeOptions) {
              Object.assign(h.shapeOptions, data.shapeOptions);
              anyShape = true;
            }
            if (!anyShape && data.pelvisWidth !== undefined) {
              Object.assign(h.proportions, data);
              anyShape = true;
            }
            if (!anyShape) return false;

            if (h.torsoEditor?.isActive) {
              h.torsoEditor._onHistoryRestored();
            } else {
              if (h.rootGroup) {
                h._updateMaterials();
                h._buildSkeleton();
              }
              h.applyPose();
            }
            h.ui?.syncValues();
            return true;
          } catch (_) {
            return false;
          } finally {
            this._restoring = false;
          }
        }

  applySnapshot(jsonStr) {
          if (!jsonStr) return false;
          try {
            const data = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
            if (data.type === 'human-pose') return this.applyPoseSnapshot(data);
            if (data.type === 'human-figure') return this.applyShapeSnapshot(data);

            const h = this.human;
            this._restoring = true;
            let needsRebuild = false;
            if (data.transform) {
              h.setTransform(data.transform);
            }
            if (Array.isArray(data.sculptEdits)) {
              h.sculptEdits = data.sculptEdits.map((e) => ({ ...e }));
              needsRebuild = true;
            }
            if (data.proportions) { Object.assign(h.proportions, data.proportions); needsRebuild = true; }
            if (data.headOptions) { Object.assign(h.headOptions, data.headOptions); needsRebuild = true; }
            if (data.torsoOptions) { Object.assign(h.torsoOptions, data.torsoOptions); needsRebuild = true; }
            if (data.bezierTorso !== undefined && typeof TorsoBezierSurface !== 'undefined') {
              h.bezierTorsoSurface = data.bezierTorso ? TorsoBezierSurface.fromCompactJSON(data.bezierTorso) : null;
              needsRebuild = true;
            }
            if (data.bezierHead !== undefined && typeof TorsoBezierSurface !== 'undefined') {
              h.bezierHeadSurface = data.bezierHead ? TorsoBezierSurface.fromCompactJSON(data.bezierHead) : null;
              if (h.bezierHeadSurface) h.bezierHeadSurface.meta.part = 'head';
              needsRebuild = true;
            }
            if (data.handOptions) {
              h.handOptions = typeof HandBuilder !== 'undefined' && typeof HandBuilder.cloneHandOptions === 'function'
                ? HandBuilder.cloneHandOptions({ ...h.handOptions, ...data.handOptions })
                : Object.assign(h.handOptions, data.handOptions);
              needsRebuild = true;
            }
            if (data.footOptions) { Object.assign(h.footOptions, data.footOptions); needsRebuild = true; }
            if (data.sectionProfiles) {
              h.sectionProfiles = HumanPresets.cloneSectionProfiles(data.sectionProfiles);
              needsRebuild = true;
            }
            if (data.shapeOptions) {
              Object.assign(h.shapeOptions, data.shapeOptions);
              needsRebuild = true;
            }
            if (data.pose && !h.torsoEditor?.isActive) {
              h.pose = HumanPresets.clonePose(data.pose);
            }

            if (h.torsoEditor?.isActive) {
              h.torsoEditor._onHistoryRestored();
            } else {
              if (needsRebuild && h.rootGroup) {
                h._updateMaterials();
                h._buildSkeleton();
              }
              h.applyPose();
            }
            h.ui?.syncValues();
            h.ui?.syncAccuDrawBar?.();
            return true;
          } catch (_) {
            return false;
          } finally {
            this._restoring = false;
          }
        }
  pushSnapshot(snapshotStr = null) {
    if (this._restoring) return;
    const snap = snapshotStr || this.captureSnapshot();
    const top = this.undoStack[this.undoStack.length - 1];
    if (top === snap) return;

    this.undoStack.push(snap);
    if (this.undoStack.length > this.maxEntries) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.human.ui?.syncHistoryButtons?.();
  }

  undo() {
    if (this.undoStack.length === 0) return false;
    const current = this.captureSnapshot();
    const prev = this.undoStack.pop();
    this.redoStack.push(current);
    this.applySnapshot(prev);
    this.human.ui?.syncHistoryButtons?.();
    return true;
  }

  redo() {
    if (this.redoStack.length === 0) return false;
    const current = this.captureSnapshot();
    const next = this.redoStack.pop();
    this.undoStack.push(current);
    this.applySnapshot(next);
    this.human.ui?.syncHistoryButtons?.();
    return true;
  }

  initBaseline() {
    try {
      this.savedPoseCheckpoint = localStorage.getItem(HumanHistory.POSE_STORAGE_KEY);
      this.savedShapeCheckpoint = localStorage.getItem(HumanHistory.SHAPE_STORAGE_KEY);
    } catch (_) {}
    if (!this.savedPoseCheckpoint) this.savedPoseCheckpoint = this.capturePoseSnapshot();
    if (!this.savedShapeCheckpoint) this.savedShapeCheckpoint = this.captureShapeSnapshot();
  }

  savePoseCheckpoint() {
    const snap = this.capturePoseSnapshot();
    this.savedPoseCheckpoint = snap;
    try { localStorage.setItem(HumanHistory.POSE_STORAGE_KEY, snap); } catch (_) {}
    this.human.ui?.syncHistoryButtons?.();
    return snap;
  }

  revertPoseCheckpoint() {
    let target = this.savedPoseCheckpoint;
    if (!target) {
      try { target = localStorage.getItem(HumanHistory.POSE_STORAGE_KEY); } catch (_) {}
    }
    if (!target || target === this.capturePoseSnapshot()) return false;
    this.pushSnapshot();
    return this.applyPoseSnapshot(target);
  }

  saveShapeCheckpoint() {
    const snap = this.captureShapeSnapshot();
    this.savedShapeCheckpoint = snap;
    try { localStorage.setItem(HumanHistory.SHAPE_STORAGE_KEY, snap); } catch (_) {}
    this.human.ui?.syncHistoryButtons?.();
    return snap;
  }

  revertShapeCheckpoint() {
    let target = this.savedShapeCheckpoint;
    if (!target) {
      try { target = localStorage.getItem(HumanHistory.SHAPE_STORAGE_KEY); } catch (_) {}
    }
    if (!target || target === this.captureShapeSnapshot()) return false;
    this.pushSnapshot();
    return this.applyShapeSnapshot(target);
  }

  saveCheckpoint() {
    this.savePoseCheckpoint();
    this.saveShapeCheckpoint();
  }

  hasSavedCheckpoint() {
    return Boolean(this.savedPoseCheckpoint || this.savedShapeCheckpoint);
  }

  revertToCheckpoint() {
    const rPose = this.revertPoseCheckpoint();
    const rShape = this.revertShapeCheckpoint();
    return rPose || rShape;
  }
}

globalThis.HumanHistory = HumanHistory;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = HumanHistory;
}