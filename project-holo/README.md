# PROJECT HOLO — Engineering Workbench

A browser-based 3D engineering sandbox prototype.

## Run
Open `index.html` in a modern browser with an internet connection. Three.js is loaded from jsDelivr. The scene model is a local ES module.

If your browser blocks local module imports from `file://`, run a simple static server from this folder:
- Python: `python3 -m http.server 8000`
- Then open `http://localhost:8000`

No API keys or account required.

## Current features (v0.2)
- 3D viewport with orbit, zoom and pan
- Add cube, sphere, cylinder, cone and torus
- Select objects in the viewport or scene hierarchy
- Edit position, rotation, scale, name and material colour
- Delete objects and clear the scene
- Save to browser local storage
- Export/import scene JSON
- Optional webcam hand tracking using MediaPipe Tasks Vision
- Pinch thumb + index finger over a component to select and drag it in 3D

## Architecture
- `src/scene-model.js`: pure scene data operations and validation
- `index.html`: UI, Three.js renderer, interaction and persistence
- `tests/scene-model.test.js`: Node's built-in test suite

## Tests
Requires Node.js:
```bash
npm test
```

## Current limits
This is an engineering workbench foundation, not a precision CAD system. Dimensions are arbitrary scene units; there is no constraint solver, parametric feature tree, physics engine, or manufacturing export yet.


## Hand tracking
- Use a modern browser on `https://` or `http://localhost`.
- Click **ACTIVATE HAND TRACKING** and grant camera permission.
- Pinch thumb and index finger together while pointing at a component to grab it; move your hand to reposition it; release the pinch to drop it.
- Camera processing is performed in the browser. The app does not upload or record camera footage.
- Hand tracking downloads the MediaPipe runtime and model from their public CDNs, so an internet connection is required.
- Click **DISABLE HAND TRACKING** to stop the camera stream.

Hand tracking is an experimental interaction prototype. It is not a precision input device; use the mouse for accurate positioning.
