# ShotForm Lab

Browser-based jump-shot mechanics analysis for basketball practice. A live MediaPipe pose skeleton highlights the shooting arm and draws the hips, knees, ankles, heels, and toes. The camera is required. A dry shooting motion works without a basketball.

## Run

```sh
python3 -m http.server 8000
```

Open http://localhost:8000/ and allow camera access. The hosted GitHub Pages build uses HTTPS. The browser needs a network connection to load the pinned MediaPipe runtime and model. Processing then happens on-device. Video and microphone data are not uploaded or stored.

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
