# PROJECT HOLO — Engineering Workbench

**Live:** https://project-holo.vercel.app

A browser-based 3D engineering sandbox. Build a little holographic scene, poke the components, inspect them like you mean it, save it, export it. Yes, you can also grab objects with your hand through the webcam. No, it is not CAD yet — the hologram has ambitions, not a constraint solver.

> The app code lives in the nested [`project-holo/`](project-holo/) folder in this repo. This README is the canonical one; the nested README is just a pointer so future-me does not maintain the same docs twice like a genius.

## Current features (v0.2)

- 3D viewport with orbit, zoom, pan, real shadows, and a proper selection highlight.
- Add cube, sphere, cylinder, cone, and torus components.
- Click/tap to select, click empty space to deselect; starting an orbit drag does not steal your selection.
- Edit position, rotation, scale, name, and material colour in the inspector.
- Mobile/tablet slide-over Tools and Inspector panels (the inspector actually exists on small screens now).
- Keyboard: `Delete`/`Backspace` removes, `Ctrl/Cmd+D` duplicates, `R` resets the view, `Esc` closes panels/deselects.
- Save to browser local storage; export/import scene JSON with stricter validation (material colour, duplicate IDs, positive scale).
- Deleting or clearing after a save updates the saved scene too, so removed objects do not resurrect on reload.
- Optional webcam hand tracking using MediaPipe Tasks Vision: pinch thumb + index finger over a component to select and drag it in 3D, release to drop it. GPU first, CPU fallback. Camera processing happens in the browser; the app does not upload or record camera footage.

## Stack / architecture

- `project-holo/index.html` — UI, Three.js renderer (loaded from jsDelivr), interaction, and persistence. No API keys or account required.
- `project-holo/src/scene-model.js` — pure scene data operations and validation.
- `project-holo/src/hand-gestures.js` — pinch/gesture classification used by the page.
- `project-holo/tests/` — Node's built-in test suite.

## Run locally

Open `project-holo/index.html` in a modern browser with an internet connection (Three.js and the MediaPipe runtime/model load from CDNs).

If your browser blocks local module imports from `file://`, run a static server from the `project-holo/` folder:

```bash
cd project-holo
python3 -m http.server 8000
# then open http://localhost:8000
```

Hand tracking needs a modern browser on `https://` or `http://localhost`: click **ACTIVATE HAND TRACKING**, grant camera permission, and click **DISABLE HAND TRACKING** to stop the camera stream.

## Tests

Requires Node.js:

```bash
cd project-holo
npm test
```

## Status / limits

In development. This is an engineering workbench foundation, **not a precision CAD system**: dimensions are arbitrary scene units, and there is no constraint solver, parametric feature tree, physics engine, or manufacturing export yet. Hand tracking is an experimental interaction prototype, not a precision input device — use the mouse for accurate positioning.


## What makes Holo different

Holo is being developed as a **gesture-first spatial CAD workbench**, rather than a conventional browser shape builder:

- **Three ways to create:** dimension-driven parametric CAD, visual code blocks, and quick 3D primitives.
- **Spatial interaction:** a live hand skeleton, fingertip cursor, and pinch-to-grab interaction make hand tracking visible and understandable.
- **Engineering output:** the parametric workflow is backed by OpenCascade and supports STEP/STL export.
- **Local-first experimentation:** camera landmarks are processed in the browser; the hand-tracking workflow does not upload camera footage to an application server.

The intended product direction is to let a maker move fluidly between precise dimensions, programmable construction, and direct spatial manipulation. Holo should feel like a new interaction model for CAD, not a Tinkercad reskin.
