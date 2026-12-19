# PROJECT HOLO — Engineering Workbench

**Live:** https://project-holo.vercel.app

A browser-based 3D engineering sandbox prototype. Instantiate components in a spatial viewport, move them around, and experiment — including, optionally, with your hands via webcam hand tracking.

> The app code lives in the nested [`project-holo/`](project-holo/) folder in this repo.

## Current features (v0.2)

- 3D viewport with orbit, zoom, and pan.
- Add cube, sphere, cylinder, cone, and torus components.
- Select objects in the viewport or scene hierarchy.
- Edit position, rotation, scale, name, and material colour.
- Delete objects and clear the scene.
- Save to browser local storage; export/import scene JSON.
- Optional webcam hand tracking using MediaPipe Tasks Vision: pinch thumb + index finger over a component to select and drag it in 3D, release to drop it. Camera processing happens in the browser; the app does not upload or record camera footage.

## Stack / architecture

- `project-holo/index.html` — UI, Three.js renderer (loaded from jsDelivr), interaction, and persistence. No API keys or account required.
- `project-holo/src/scene-model.js` — pure scene data operations and validation.
- `project-holo/src/hand-gestures.js` — hand-gesture helpers.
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
