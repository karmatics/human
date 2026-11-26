/**
 * HumanPresets
 * Default anatomical proportions, joint limits, pose presets, material presets,
 * and directional Bezier cross-section profiles for the Human model.
 */
class HumanPresets {

  static get DEFAULT_PROPORTIONS() {
      return {
        // Torso & Head coordinates / lengths (meters)
        pelvisWidth: 0.19,
        pelvisHeight: 0.11,
        pelvisDepth: 0.13,
        lumbarLength: 0.16,
        thoraxLength: 0.28,
        chestWidth: 0.28,
        chestDepth: 0.18,
        shoulderWidth: 0.38,
        neckLength: 0.10,
        headHeight: 0.22,
        headWidth: 0.15,
        headDepth: 0.18,

        // Upper limbs
        upperArmLength: 0.30,
        forearmLength: 0.26,
        handLength: 0.17,

        // Lower limbs
        thighLength: 0.43,
        shinLength: 0.41,
        footLength: 0.23,
        footHeight: 0.074,

        // Joint sphere & segment radii
        hipRadius: 0.052,
        kneeRadius: 0.044,
        ankleRadius: 0.032,
        shoulderRadius: 0.046,
        elbowRadius: 0.034,
        wristRadius: 0.019,
        spineRadius: 0.048,
        neckRadius: 0.034,
        thighRadiusTop: 0.064,
        thighRadiusBottom: 0.046,
        shinRadiusTop: 0.044,
        shinRadiusBottom: 0.030,
        upperArmRadiusTop: 0.042,
        upperArmRadiusBottom: 0.033,
        forearmRadiusTop: 0.033,
        forearmRadiusBottom: 0.024,
      };
    }

  static get JOINT_LIMITS() {
      return {
        pelvis: {
          label: 'Pelvis (Root Tilt)',
          axes: [
            { key: 'x', label: 'Pitch (Fwd/Back)', min: -45, max: 45 },
            { key: 'y', label: 'Twist (Yaw)', min: -60, max: 60 },
            { key: 'z', label: 'Hip Drop (Roll)', min: -30, max: 30 },
          ],
        },
        lumbar: {
          label: 'Lumbar Spine',
          axes: [
            { key: 'x', label: 'Flex / Extend', min: -45, max: 55 },
            { key: 'y', label: 'Twist', min: -45, max: 45 },
            { key: 'z', label: 'Side Bend', min: -35, max: 35 },
          ],
        },
        thorax: {
          label: 'Thorax / Chest',
          axes: [
            { key: 'x', label: 'Flex / Extend', min: -35, max: 40 },
            { key: 'y', label: 'Twist', min: -45, max: 45 },
            { key: 'z', label: 'Side Bend', min: -30, max: 30 },
          ],
        },
        neck: {
          label: 'Neck',
          axes: [
            { key: 'x', label: 'Nod (Fwd/Back)', min: -45, max: 45 },
            { key: 'y', label: 'Turn', min: -60, max: 60 },
            { key: 'z', label: 'Tilt', min: -35, max: 35 },
          ],
        },
        head: {
          label: 'Head',
          axes: [
            { key: 'x', label: 'Nod', min: -35, max: 35 },
            { key: 'y', label: 'Turn', min: -45, max: 45 },
            { key: 'z', label: 'Tilt', min: -25, max: 25 },
          ],
        },
        rightShoulder: {
          label: 'Right Shoulder',
          axes: [
            { key: 'flex', label: 'Flex / Extend', min: -60, max: 175 },
            { key: 'abduct', label: 'Abduct / Adduct', min: -25, max: 165 },
            { key: 'twist', label: 'Twist', min: -90, max: 90 },
          ],
        },
        rightElbow: {
          label: 'Right Elbow',
          axes: [
            { key: 'flex', label: 'Flexion', min: 0, max: 145 },
            { key: 'twist', label: 'Forearm Twist Offset', min: -90, max: 90 },
          ],
        },
        rightWrist: {
          label: 'Right Wrist',
          axes: [
            { key: 'flex', label: 'Flex / Extend', min: -75, max: 75 },
            { key: 'twist', label: 'Pronation / Twist', min: -105, max: 105 },
            { key: 'deviate', label: 'Radial / Ulnar', min: -35, max: 35 },
          ],
        },
        leftShoulder: {
          label: 'Left Shoulder',
          axes: [
            { key: 'flex', label: 'Flex / Extend', min: -60, max: 175 },
            { key: 'abduct', label: 'Abduct / Adduct', min: -25, max: 165 },
            { key: 'twist', label: 'Twist', min: -90, max: 90 },
          ],
        },
        leftElbow: {
          label: 'Left Elbow',
          axes: [
            { key: 'flex', label: 'Flexion', min: 0, max: 145 },
            { key: 'twist', label: 'Forearm Twist Offset', min: -90, max: 90 },
          ],
        },
        leftWrist: {
          label: 'Left Wrist',
          axes: [
            { key: 'flex', label: 'Flex / Extend', min: -75, max: 75 },
            { key: 'twist', label: 'Pronation / Twist', min: -105, max: 105 },
            { key: 'deviate', label: 'Radial / Ulnar', min: -35, max: 35 },
          ],
        },
        rightHip: {
          label: 'Right Hip',
          axes: [
            { key: 'flex', label: 'Flex / Extend', min: -35, max: 125 },
            { key: 'abduct', label: 'Abduct / Adduct', min: -25, max: 75 },
            { key: 'twist', label: 'Turn Out / In', min: -55, max: 55 },
          ],
        },
        rightKnee: {
          label: 'Right Knee',
          axes: [
            { key: 'flex', label: 'Flexion', min: 0, max: 145 },
          ],
        },
        rightAnkle: {
          label: 'Right Ankle',
          axes: [
            { key: 'flex', label: 'Dorsi / Plantar', min: -45, max: 55 },
            { key: 'roll', label: 'Invert / Evert', min: -25, max: 25 },
            { key: 'twist', label: 'Toe Out / In', min: -35, max: 35 },
          ],
        },
        leftHip: {
          label: 'Left Hip',
          axes: [
            { key: 'flex', label: 'Flex / Extend', min: -35, max: 125 },
            { key: 'abduct', label: 'Abduct / Adduct', min: -25, max: 75 },
            { key: 'twist', label: 'Turn Out / In', min: -55, max: 55 },
          ],
        },
        leftKnee: {
          label: 'Left Knee',
          axes: [
            { key: 'flex', label: 'Flexion', min: 0, max: 145 },
          ],
        },
        leftAnkle: {
          label: 'Left Ankle',
          axes: [
            { key: 'flex', label: 'Dorsi / Plantar', min: -45, max: 55 },
            { key: 'roll', label: 'Invert / Evert', min: -25, max: 25 },
            { key: 'twist', label: 'Toe Out / In', min: -35, max: 35 },
          ],
        },
      };
    }
  static get POSE_PRESETS() {
      return {
        contrapposto: {
          name: 'Contrapposto',
          joints: {
            pelvis: { x: 4, y: -7, z: -6 },
            lumbar: { x: -3, y: 5, z: 5 },
            thorax: { x: 2, y: 5, z: 3.5 },
            neck: { x: 3, y: -4, z: -1.5 },
            head: { x: -2, y: -6, z: -1 },
            rightShoulder: { flex: -4, abduct: 7, twist: -6 },
            rightElbow: { flex: 16, twist: 15 },
            rightWrist: { flex: 4, twist: 0, deviate: 0 },
            leftShoulder: { flex: 6, abduct: 9, twist: 8 },
            leftElbow: { flex: 24, twist: -10 },
            leftWrist: { flex: 6, twist: 0, deviate: -3 },
            rightHip: { flex: 2, abduct: -5, twist: 6 },
            rightKnee: { flex: 4 },
            rightAnkle: { flex: -2, roll: 5, twist: 4 },
            leftHip: { flex: 18, abduct: 6, twist: 10 },
            leftKnee: { flex: 32 },
            leftAnkle: { flex: -18, roll: -3, twist: 6 },
          },
        },
        neutral: {
          name: 'Neutral Stand',
          joints: {
            pelvis: { x: 0, y: 0, z: 0 },
            lumbar: { x: 0, y: 0, z: 0 },
            thorax: { x: 0, y: 0, z: 0 },
            neck: { x: 0, y: 0, z: 0 },
            head: { x: 0, y: 0, z: 0 },
            rightShoulder: { flex: 2, abduct: 6, twist: 0 },
            rightElbow: { flex: 8, twist: 0 },
            rightWrist: { flex: 0, twist: 0, deviate: 0 },
            leftShoulder: { flex: 2, abduct: 6, twist: 0 },
            leftElbow: { flex: 8, twist: 0 },
            leftWrist: { flex: 0, twist: 0, deviate: 0 },
            rightHip: { flex: 0, abduct: 2, twist: 2 },
            rightKnee: { flex: 2 },
            rightAnkle: { flex: -2, roll: -2, twist: 2 },
            leftHip: { flex: 0, abduct: 2, twist: 2 },
            leftKnee: { flex: 2 },
            leftAnkle: { flex: -2, roll: -2, twist: 2 },
          },
        },
        apose: {
          name: 'A-Pose',
          joints: {
            pelvis: { x: 0, y: 0, z: 0 },
            lumbar: { x: 0, y: 0, z: 0 },
            thorax: { x: 0, y: 0, z: 0 },
            neck: { x: 0, y: 0, z: 0 },
            head: { x: 0, y: 0, z: 0 },
            rightShoulder: { flex: 0, abduct: 38, twist: 0 },
            rightElbow: { flex: 6, twist: 0 },
            rightWrist: { flex: 0, twist: 0, deviate: 0 },
            leftShoulder: { flex: 0, abduct: 38, twist: 0 },
            leftElbow: { flex: 6, twist: 0 },
            leftWrist: { flex: 0, twist: 0, deviate: 0 },
            rightHip: { flex: 0, abduct: 7, twist: 3 },
            rightKnee: { flex: 0 },
            rightAnkle: { flex: 0, roll: -7, twist: 0 },
            leftHip: { flex: 0, abduct: 7, twist: 3 },
            leftKnee: { flex: 0 },
            leftAnkle: { flex: 0, roll: -7, twist: 0 },
          },
        },
        tpose: {
          name: 'T-Pose',
          joints: {
            pelvis: { x: 0, y: 0, z: 0 },
            lumbar: { x: 0, y: 0, z: 0 },
            thorax: { x: 0, y: 0, z: 0 },
            neck: { x: 0, y: 0, z: 0 },
            head: { x: 0, y: 0, z: 0 },
            rightShoulder: { flex: 0, abduct: 90, twist: 0 },
            rightElbow: { flex: 0, twist: 0 },
            rightWrist: { flex: 0, twist: 0, deviate: 0 },
            leftShoulder: { flex: 0, abduct: 90, twist: 0 },
            leftElbow: { flex: 0, twist: 0 },
            leftWrist: { flex: 0, twist: 0, deviate: 0 },
            rightHip: { flex: 0, abduct: 0, twist: 0 },
            rightKnee: { flex: 0 },
            rightAnkle: { flex: 0, roll: 0, twist: 0 },
            leftHip: { flex: 0, abduct: 0, twist: 0 },
            leftKnee: { flex: 0 },
            leftAnkle: { flex: 0, roll: 0, twist: 0 },
          },
        },
        stride: {
          name: 'Stride',
          joints: {
            pelvis: { x: 6, y: 10, z: -2 },
            lumbar: { x: 4, y: -8, z: 2 },
            thorax: { x: 3, y: -12, z: 1 },
            neck: { x: -4, y: 8, z: 0 },
            head: { x: -3, y: 4, z: 0 },
            rightShoulder: { flex: 28, abduct: 8, twist: 0 },
            rightElbow: { flex: 38, twist: 10 },
            rightWrist: { flex: 5, twist: 0, deviate: 0 },
            leftShoulder: { flex: -22, abduct: 8, twist: 0 },
            leftElbow: { flex: 22, twist: 10 },
            leftWrist: { flex: 4, twist: 0, deviate: 0 },
            rightHip: { flex: -20, abduct: 2, twist: 0 },
            rightKnee: { flex: 24 },
            rightAnkle: { flex: -12, roll: 0, twist: 0 },
            leftHip: { flex: 32, abduct: 2, twist: 0 },
            leftKnee: { flex: 14 },
            leftAnkle: { flex: 8, roll: 0, twist: 0 },
          },
        },
      };
    }

  static get MATERIAL_PRESETS() {
        return {
          mannequin: {
            name: 'Studio Mannequin',
            limbColor: 0xe2cab0,
            jointColor: 0x4c5866,
            limbRoughness: 0.36,
            limbMetalness: 0.03,
            limbClearcoat: 0.24,
            limbClearcoatRoughness: 0.22,
            limbSheen: 0.25,
            limbSheenColor: 0xfff0df,
            jointRoughness: 0.24,
            jointMetalness: 0.72,
            envMapIntensity: 1.05,
          },
          clay: {
            name: 'Sculptor Clay',
            limbColor: 0xc9967a,
            jointColor: 0xa2745b,
            limbRoughness: 0.64,
            limbMetalness: 0.02,
            limbClearcoat: 0.06,
            limbClearcoatRoughness: 0.45,
            limbSheen: 0.42,
            limbSheenColor: 0xffd7c2,
            jointRoughness: 0.56,
            jointMetalness: 0.04,
            envMapIntensity: 0.85,
          },
          marble: {
            name: 'Carrara Marble',
            limbColor: 0xf2f0eb,
            jointColor: 0xd0ccc2,
            limbRoughness: 0.24,
            limbMetalness: 0.01,
            limbClearcoat: 0.45,
            limbClearcoatRoughness: 0.18,
            limbSheen: 0.15,
            limbSheenColor: 0xffffff,
            jointRoughness: 0.30,
            jointMetalness: 0.05,
            envMapIntensity: 1.15,
          },
          wood: {
            name: 'Carved Beechwood',
            limbColor: 0xcfa476,
            jointColor: 0x525b66,
            limbRoughness: 0.42,
            limbMetalness: 0.02,
            limbClearcoat: 0.28,
            limbClearcoatRoughness: 0.30,
            limbSheen: 0.20,
            limbSheenColor: 0xffe4c4,
            jointRoughness: 0.24,
            jointMetalness: 0.78,
            envMapIntensity: 0.98,
          },
          bronze: {
            name: 'Brushed Bronze',
            limbColor: 0xc99c5e,
            jointColor: 0x735631,
            limbRoughness: 0.27,
            limbMetalness: 0.84,
            limbClearcoat: 0.18,
            limbClearcoatRoughness: 0.22,
            limbSheen: 0.0,
            jointRoughness: 0.22,
            jointMetalness: 0.90,
            envMapIntensity: 1.45,
          },
          porcelain: {
            name: 'Porcelain',
            limbColor: 0xf4f7fa,
            jointColor: 0x93a4b5,
            limbRoughness: 0.12,
            limbMetalness: 0.02,
            limbClearcoat: 0.95,
            limbClearcoatRoughness: 0.08,
            limbSheen: 0.10,
            limbSheenColor: 0xffffff,
            jointRoughness: 0.18,
            jointMetalness: 0.30,
            envMapIntensity: 1.25,
          },
          obsidian: {
            name: 'Obsidian Chrome',
            limbColor: 0x262e3a,
            jointColor: 0x58a6ff,
            limbRoughness: 0.18,
            limbMetalness: 0.88,
            limbClearcoat: 0.50,
            limbClearcoatRoughness: 0.12,
            limbSheen: 0.0,
            jointRoughness: 0.18,
            jointMetalness: 0.92,
            envMapIntensity: 1.45,
          },
        };
      }

  static get DEFAULT_SECTION_PROFILES() {
      return {
        upperArm: {
          label: 'Upper Arm',
          topOverhang: 0.044,
          bottomOverhang: 0.032,
          capHeightRatioTop: 1.05,
          capHeightRatioBot: 1.0,
          topCapTangent: 0.68,
          botCapTangent: 0.65,
          upperPos: 0.25,
          lowerPos: 0.72,
          squarenessOffset: 0.0,
          directions: {
            outer: { rTop: 0.046, rUpper: 0.052, rLower: 0.038, rBot: 0.034 },
            inner: { rTop: 0.040, rUpper: 0.043, rLower: 0.034, rBot: 0.031 },
            front: { rTop: 0.043, rUpper: 0.048, rLower: 0.037, rBot: 0.033 },
            back:  { rTop: 0.044, rUpper: 0.046, rLower: 0.036, rBot: 0.033 },
          },
        },
        forearm: {
          label: 'Forearm',
          topOverhang: 0.032,
          bottomOverhang: 0.022,
          capHeightRatioTop: 1.0,
          capHeightRatioBot: 0.95,
          topCapTangent: 0.65,
          botCapTangent: 0.68,
          upperPos: 0.24,
          lowerPos: 0.74,
          squarenessOffset: 0.0,
          directions: {
            outer: { rTop: 0.037, rUpper: 0.043, rLower: 0.024, rBot: 0.019 },
            inner: { rTop: 0.035, rUpper: 0.040, rLower: 0.024, rBot: 0.018 },
            front: { rTop: 0.036, rUpper: 0.041, rLower: 0.031, rBot: 0.026 },
            back:  { rTop: 0.036, rUpper: 0.040, rLower: 0.030, rBot: 0.025 },
          },
        },
        hand: {
          label: 'Hand (Paddle)',
          topOverhang: 0.018,
          bottomOverhang: 0.0,
          capHeightRatioTop: 0.9,
          capHeightRatioBot: 1.2,
          topCapTangent: 0.7,
          botCapTangent: 0.6,
          upperPos: 0.30,
          lowerPos: 0.76,
          squarenessOffset: 0.20,
          directions: {
            outer: { rTop: 0.014, rUpper: 0.016, rLower: 0.013, rBot: 0.009 },
            inner: { rTop: 0.014, rUpper: 0.016, rLower: 0.013, rBot: 0.009 },
            front: { rTop: 0.028, rUpper: 0.038, rLower: 0.034, rBot: 0.022 },
            back:  { rTop: 0.026, rUpper: 0.036, rLower: 0.032, rBot: 0.020 },
          },
        },
        thigh: {
          label: 'Thigh',
          topOverhang: 0.036,
          bottomOverhang: 0.040,
          capHeightRatioTop: 1.05,
          capHeightRatioBot: 1.0,
          topCapTangent: 0.68,
          botCapTangent: 0.64,
          upperPos: 0.26,
          lowerPos: 0.74,
          squarenessOffset: 0.0,
          directions: {
            outer: { rTop: 0.072, rUpper: 0.075, rLower: 0.052, rBot: 0.045 },
            inner: { rTop: 0.084, rUpper: 0.078, rLower: 0.050, rBot: 0.043 },
            front: { rTop: 0.068, rUpper: 0.075, rLower: 0.051, rBot: 0.045 },
            back:  { rTop: 0.084, rUpper: 0.086, rLower: 0.058, rBot: 0.047 },
          },
        },
        shin: {
          label: 'Shin / Calf',
          topOverhang: 0.040,
          bottomOverhang: 0.028,
          capHeightRatioTop: 1.0,
          capHeightRatioBot: 0.95,
          topCapTangent: 0.65,
          botCapTangent: 0.65,
          upperPos: 0.24,
          lowerPos: 0.68,
          squarenessOffset: 0.0,
          directions: {
            outer: { rTop: 0.044, rUpper: 0.050, rLower: 0.033, rBot: 0.029 },
            inner: { rTop: 0.042, rUpper: 0.048, rLower: 0.032, rBot: 0.028 },
            front: { rTop: 0.043, rUpper: 0.041, rLower: 0.030, rBot: 0.028 },
            back:  { rTop: 0.045, rUpper: 0.064, rLower: 0.034, rBot: 0.029 },
          },
        },
        foot: {
          label: 'Foot',
          topOverhang: 0.0,
          bottomOverhang: 0.0,
          capHeightRatioTop: 1.0,
          capHeightRatioBot: 1.1,
          topCapTangent: 0.72,
          botCapTangent: 0.70,
          upperPos: 0.30,
          lowerPos: 0.74,
          squarenessOffset: 0.20,
          directions: {
            outer: { rTop: 0.042, rUpper: 0.044, rLower: 0.036, rBot: 0.032 },
            inner: { rTop: 0.040, rUpper: 0.042, rLower: 0.035, rBot: 0.031 },
            front: { rTop: 0.024, rUpper: 0.028, rLower: 0.028, rBot: 0.026 },
            back:  { rTop: 0.018, rUpper: 0.024, rLower: 0.034, rBot: 0.030 },
          },
        },
        pelvis: {
          label: 'Pelvis & Glutes',
          topOverhang: 0.032,
          bottomOverhang: 0.032,
          capHeightRatioTop: 0.50,
          capHeightRatioBot: 0.72,
          topCapTangent: 0.74,
          botCapTangent: 0.64,
          upperPos: 0.30,
          lowerPos: 0.70,
          squarenessOffset: 0.0,
          directions: {
            outer: { rTop: 0.122, rUpper: 0.144, rLower: 0.154, rBot: 0.120 },
            inner: { rTop: 0.122, rUpper: 0.144, rLower: 0.154, rBot: 0.120 },
            front: { rTop: 0.080, rUpper: 0.084, rLower: 0.080, rBot: 0.062 },
            back:  { rTop: 0.080, rUpper: 0.086, rLower: 0.088, rBot: 0.068 },
          },
        },
        lumbar: {
          label: 'Lumbar / Waist',
          topOverhang: 0.048,
          bottomOverhang: 0.048,
          capHeightRatioTop: 0.42,
          capHeightRatioBot: 0.42,
          topCapTangent: 0.65,
          botCapTangent: 0.65,
          upperPos: 0.30,
          lowerPos: 0.70,
          squarenessOffset: 0.0,
          directions: {
            outer: { rTop: 0.126, rUpper: 0.114, rLower: 0.116, rBot: 0.124 },
            inner: { rTop: 0.126, rUpper: 0.114, rLower: 0.116, rBot: 0.124 },
            front: { rTop: 0.086, rUpper: 0.080, rLower: 0.080, rBot: 0.082 },
            back:  { rTop: 0.084, rUpper: 0.078, rLower: 0.080, rBot: 0.084 },
          },
        },
        thorax: {
          label: 'Thorax / Chest',
          topOverhang: 0.050,
          bottomOverhang: 0.040,
          capHeightRatioTop: 0.52,
          capHeightRatioBot: 0.44,
          topCapTangent: 0.72,
          botCapTangent: 0.64,
          upperPos: 0.24,
          lowerPos: 0.72,
          squarenessOffset: 0.0,
          directions: {
            outer: { rTop: 0.156, rUpper: 0.162, rLower: 0.132, rBot: 0.122 },
            inner: { rTop: 0.156, rUpper: 0.162, rLower: 0.132, rBot: 0.122 },
            front: { rTop: 0.082, rUpper: 0.104, rLower: 0.094, rBot: 0.084 },
            back:  { rTop: 0.082, rUpper: 0.100, rLower: 0.088, rBot: 0.082 },
          },
        },
        neck: {
          label: 'Neck (Round Column)',
          topOverhang: 0.048,
          bottomOverhang: 0.058,
          capHeightRatioTop: 0.75,
          capHeightRatioBot: 0.62,
          topCapTangent: 0.70,
          botCapTangent: 0.74,
          upperPos: 0.28,
          lowerPos: 0.74,
          squarenessOffset: -1.0,
          directions: {
            outer: { rTop: 0.039, rUpper: 0.041, rLower: 0.046, rBot: 0.060 },
            inner: { rTop: 0.039, rUpper: 0.041, rLower: 0.046, rBot: 0.060 },
            front: { rTop: 0.037, rUpper: 0.039, rLower: 0.044, rBot: 0.052 },
            back:  { rTop: 0.041, rUpper: 0.043, rLower: 0.048, rBot: 0.058 },
          },
        },
        head: {
          label: 'Head (Crown → Chin)',
          topOverhang: 0.0,
          bottomOverhang: 0.0,
          capHeightRatioTop: 1.0,
          capHeightRatioBot: 0.90,
          topCapTangent: 0.78,
          botCapTangent: 0.74,
          upperPos: 0.26,
          lowerPos: 0.72,
          squarenessOffset: 0.0,
          directions: {
            outer: { rTop: 0.072, rUpper: 0.078, rLower: 0.068, rBot: 0.046 },
            inner: { rTop: 0.072, rUpper: 0.078, rLower: 0.068, rBot: 0.046 },
            front: { rTop: 0.078, rUpper: 0.086, rLower: 0.078, rBot: 0.050 },
            back:  { rTop: 0.082, rUpper: 0.096, rLower: 0.070, rBot: 0.040 },
          },
        },
      };
    }
  static clonePose(poseObj) {
    const out = {};
    for (const [k, v] of Object.entries(poseObj || {})) {
      out[k] = { ...v };
    }
    return out;
  }

  static cloneSectionProfiles(src) {
    const out = {};
    for (const [secKey, sec] of Object.entries(src || {})) {
      out[secKey] = {
        ...sec,
        directions: {
          outer: { ...sec.directions.outer },
          inner: { ...sec.directions.inner },
          front: { ...sec.directions.front },
          back: { ...sec.directions.back },
        },
      };
    }
    return out;
  }
}

globalThis.HumanPresets = HumanPresets;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = HumanPresets;
}