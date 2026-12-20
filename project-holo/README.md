# PROJECT HOLO — Spatial CAD Studio

PROJECT HOLO is a browser-based, cinematic CAD workbench. It combines a holographic Three.js viewport with a real OpenCascade B-rep geometry kernel through Replicad. AI is intentionally not part of this build; the priority is to make the modelling workflow useful before adding an AI layer.

## What works in this build

- Parametric 2D sketch profiles (rectangle and circle) on the XY plane
- Dimensioned base extrusions, additive extrusions (bosses), and subtractive pocket cuts
- Solid edge fillets and chamfers using the CAD kernel
- Feature-history list and one-step undo
- STEP B-rep export for continued editing in compatible CAD software such as FreeCAD or Onshape
- STL mesh export for mesh-oriented workflows
- OpenCascade geometry computation in a dedicated Web Worker so the viewport remains responsive
- Three.js spatial viewport with orbit, zoom, selection, PBR materials, illuminated edges, grid and transform controls
- Optional MediaPipe hand tracking for experimental grab-and-move interaction
- Local browser persistence for CAD feature history and scene objects

## Run locally

Requires Node.js 20.19+ (or a current supported LTS release) and an internet connection for package installation and the optional MediaPipe runtime.

```bash
npm install
npm run dev
```

For a production build:

```bash
npm run build
npm run preview
```

## CAD workflow

1. Choose a rectangle or circle sketch profile.
2. Set dimensions in millimetres and create the base extrusion.
3. Add a boss to fuse another extrusion into the solid, or create a pocket to subtract a tool.
4. Apply an edge fillet or chamfer.
5. Export STEP to preserve exact B-rep geometry for compatible CAD software, or STL for a triangulated mesh.

All CAD calculations run in a Web Worker using Replicad/OpenCascade. The kernel is loaded on demand. Large models and complex edge operations may take longer, especially on lower-powered computers.

## Scope and limitations

This is an early parametric solid-modelling workbench, not yet a full replacement for FreeCAD or Onshape. The current sketcher uses dimension fields and fixed XY-plane profiles; interactive sketch drawing, geometric constraints, face/edge selection, feature parameter editing, assemblies/mates, lofts/revolves, surface modelling, and a full undo/redo stack remain future work. Fillet/chamfer operations apply to all eligible edges and may fail when the selected radius is too large for the geometry. Validate exported models before manufacturing use.

Hand tracking is an experimental navigation aid, not a precision CAD input device. Camera frames are processed in the browser and are not uploaded or recorded by this application. Camera access requires HTTPS or localhost.

## AI roadmap

AI is deliberately deferred until the CAD core is stable. Future possibilities include natural-language modelling assistance, feature-tree explanations, and parameter suggestions, with explicit user review before changing geometry.

## Tests

```bash
npm test
```

The tests cover scene-data validation, gesture classification, CAD feature validation, feature-history ordering, and CAD document serialization. They do not replace browser-level testing of the OpenCascade WebAssembly kernel.
