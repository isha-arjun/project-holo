# PROJECT HOLO — Spatial Engineering Workbench

A browser-based, Tony Stark-inspired 3D engineering sandbox built with Three.js. Version 0.3 focuses on clear geometry, practical CAD-style manipulation, local hand tracking, and mesh exchange with desktop CAD tools.

## Run

Open `index.html` in a modern browser with an internet connection. Three.js and MediaPipe Tasks Vision are loaded from public CDNs. For local module support, serve this folder over HTTP:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Workbench features

- High-contrast 3D viewport with PBR materials, illuminated solid edges, grid and axes
- Primitive fabrication: cube, sphere, cylinder, cone and torus
- Holographic reactor assembly starter scene
- Scene hierarchy, object selection, editable names and material colours
- CAD-style translate, rotate and scale gizmos
- Numeric position, rotation and scale fields
- Approximate primitive bounding dimensions in scene units
- Fit-to-scene camera control
- Save to browser local storage and JSON scene import/export
- Binary STL export for the selected solid or complete assembly; STL meshes can be opened in tools such as FreeCAD and imported into Onshape
- Optional webcam hand tracking: pinch to grab/reposition solids, with a visible holographic pointer

## Hand tracking

- Requires camera permission and HTTPS or localhost.
- Click **ACTIVATE HAND TRACKING** and grant camera permission.
- Pinch thumb and index finger together over a solid to grab it, move your hand to reposition it, and release to drop it.
- Camera frames are processed in the browser; this app does not upload or record camera footage.
- The MediaPipe runtime and model are fetched from public CDNs, so hand tracking requires an internet connection.
- Click **DISABLE HAND TRACKING** to stop the camera.

Hand tracking is an experimental interaction mode, not a precision CAD input device. Use the transform gizmo or numeric fields for accurate placement.

## Architecture

- `index.html`: UI, Three.js renderer, controls, hand tracking, persistence and STL export
- `src/scene-model.js`: pure scene data operations, dimensions and validation
- `src/hand-gestures.js`: hand landmark gesture classification
- `tests/`: Node's built-in test suite

## Tests

Requires Node.js:

```bash
npm test
```

## Scope and CAD interoperability

PROJECT HOLO is a mesh-based engineering workbench prototype, not a replacement for a parametric CAD kernel. It does not yet provide sketch constraints, feature history, assemblies with mates, B-rep solids, or manufacturing-grade tolerances. STL export is a triangle mesh exchange path: it preserves visible geometry but not editable parametric feature history. Use FreeCAD or Onshape for precision CAD edits and manufacturing validation.
