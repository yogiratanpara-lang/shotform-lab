# ShotForm Lab

Browser-based jump-shot mechanics analysis for basketball practice. A live MediaPipe pose skeleton highlights the shooting arm and draws the hips, knees, ankles, heels, and toes. The camera is required. A dry shooting motion works without a basketball.

## Run

```sh
python3 -m [http.server 8000](https://yogiratanpara-lang.github.io/shotform-lab/)
```

Open (https://yogiratanpara-lang.github.io/shotform-lab/) and allow camera access. The hosted GitHub Pages build uses HTTPS. The browser needs a network connection to load the pinned MediaPipe runtime and model. Processing then happens on-device. Video and microphone data are not uploaded or stored.

1. Pick front view for stance and forearm alignment or shooting-side view for load and extension.
2. Keep head, raised wrist, and shoes in frame. Start with the hands lowered and knees upright.
3. Bend, rise, and hold the shooting hand high to register a rep. Select a recorded rep to inspect its trace and cues. Export JSON to save numeric measurements.

## Engineering

- MediaPipe Pose Landmarker Lite runs in the browser, with a GPU delegate and CPU fallback.
- A visibility-gated state machine identifies load, arm extension, and follow-through. A tracking interruption clears incomplete reps.
- The coach view reports camera-plane angles, timing, stance width, and front-view wrist–elbow offset. The overlay is mirrored for display only. Drawn points and measurements come from the same frame.
- Coaching cues use transparent engineering heuristics inspired by USA Basketball and Jr. NBA instruction. Thresholds are unvalidated against a labeled dataset. Perspective, occlusion, and shooting styles affect the readings. No pro-shot classifier, ball release angle, arc, or makes tracking is claimed.
- Session exports include only derived metrics and angle traces.

## References

- [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- [USA Basketball foundational shooting](https://www.usab.com/play/player-resources/skills-drills-players-foundational-shooting)
- [Jr. NBA starter practice plans](https://jr.nba.com/basketball-practice-plans/starter/)

## Phase breakdown

| Phase | How it is detected | What to review |
| --- | --- | --- |
| Set | Upright knees and a low shooting hand stabilize for roughly 220 ms | Starting stance, knee angles, and torso position |
| Load | The shooting knee bends relative to that upright reference | Deepest tracked knee flexion along with hip and ankle position |
| Extend | Knee opening starts the rise, then high wrist and elbow extension mark the shot motion | Arm alignment, leg drive, and elapsed time from the bottom |
| Hold | The shooting arm remains raised after extension | Finish duration, wrist angle change, guide-hand gap, and front-view foot shift |

Each completed rep has reviewable skeleton snapshots and an angle timeline. The wrist uses the tracking model's index-finger landmark, so it is an approximate forearm-to-hand angle. Low visibility or foreshortening can suppress the estimate. Guide-hand spacing is measured in torso lengths, and stance and front-view alignment are measured in shoulder widths. None of these measures requires a ball or estimates ball flight. Reports compare the previous rep only when hand and view agree.

Run the mechanics checks with `node --test mechanics.test.mjs`.

### Drill modes

- **Full shot** links all four phases using the shooting-side leg and arm.
- **Hips-up release** uses upper-body joints and elbow movement to detect a dry rep. Select a shooting-side profile for wrist and finish review. Leg and stance measurements require the full-shot drill.
- **Feet-only stance** uses heel and toe directions from an overhead shot. Align the top of the screen with the target reference before capturing. The report gives each foot's angle, the angle between feet, and heel spacing and stagger in foot lengths.

If the pose model can't find both feet in a tight overhead crop, **Mark feet on a frozen frame** lets you tap the four heel and toe landmarks. The frozen image is kept in the browser canvas. The stance export contains only the measured geometry and marks.
