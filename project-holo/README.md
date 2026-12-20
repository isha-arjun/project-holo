# PROJECT HOLO — Spatial CAD Studio

PROJECT HOLO is a browser-based CAD workbench with a cinematic Three.js viewport and an OpenCascade B-rep geometry kernel powered by Replicad. AI remains deliberately deferred until the modelling workflow is solid.

## What works

- Parametric rectangle and circle profiles on the XY plane
- Dimensioned base extrusions, additive bosses, and subtractive pocket cuts
- Solid edge fillets and chamfers
- Feature history, one-step undo, and local browser persistence
- STEP B-rep export and STL mesh export
- CAD geometry computation in a dedicated Web Worker
- Three.js viewport with orbit, zoom, selection, PBR materials, illuminated edges, grid, and transform controls
- Optional experimental MediaPipe gesture interface: point to aim, open palm to orbit the 3D view, one-hand pinch to grab and move quick primitives, and two-hand pinch to zoom the workspace
- Live hand skeleton, fingertip markers, spatial cursor, and gesture-state HUD for interaction feedback
- Visual Codeblocks Studio with drag-to-snap insertion points, nested loops, reusable variables, live program validation, and translucent CAD previews
- Independent scene objects with stable IDs, object-level selection, transforms, copying, visibility, deletion, grouping, and ungrouping
- Separate solid and hole object modes; grouped solids fuse and grouped hole tools subtract from the grouped solid geometry
- Multi-object scene persistence and STEP/STL export of the resulting assembly
- Automatic local saving of the Codeblocks program

## Run locally

Requires Node.js 20.19+ (or a current supported LTS release) and an internet connection for package installation.

```bash
npm install
npm run dev
```

For a production build:

```bash
npm run build
npm run preview
```

The build command runs the full Node test suite before Vite creates the production bundle.

## Parametric CAD workflow

1. Choose a rectangle or circle sketch profile.
2. Set dimensions in millimetres and create the base extrusion.
3. Add a boss to fuse another extrusion into the solid, or create a pocket to subtract a tool.
4. Apply an edge fillet or chamfer.
5. Export STEP for exact B-rep geometry or STL for a triangulated mesh.

## Visual programming workflow

1. Open **CODEBLOCKS** in the top bar.
2. Add a **BASE SOLID**, then add geometry blocks such as boss, pocket, fillet, or chamfer.
3. Click a gap between blocks to choose where the next block will be inserted, or drag a block onto a glowing insertion point.
4. Use the arrow controls for precise keyboard/touch-friendly reordering. Moving or removing a loop moves/removes its matching end marker too.
5. Add **REPEAT LOOP** to create a paired loop automatically. Subsequent blocks are inserted inside it. Loops can be nested up to four levels.
6. Add **SET VARIABLE** blocks and reference values with `$name`. Each loop exposes a configurable index variable (default `$i`). Simple expressions such as `$i * 12` and `$i * $spacing` are supported.
7. Use **NEW SOLID** and **NEW HOLE** to create separate objects. Objects receive IDs such as `object-1` and `object-2`; use **SELECT OBJECT** or **SELECT ALL** before object-level commands.
8. The **MODIFY** palette follows the Tinkercad Codeblocks command family: **SELECT ALL**, **MOVE**, **MOVE TO**, **ROTATE**, **SCALE**, **SCALE XYZ**, **SET SIZE**, **COPY**, **SET COLOR**, **SET COLOR RGB**, **SET COLOR HSB**, and **CREATE GROUP**. Additional scene controls include **SELECT OBJECT**, **UNGROUP**, **HIDE**, **SHOW**, **DELETE OBJECT**, and **SET SOLID / HOLE**. Search the palette by block name or description.
9. **MOVE TO** preserves spacing between features in an object. **ROTATE** turns feature positions and orientations around the object's base anchor. **SCALE** and **SET SIZE** resize dimensions and preserve feature offsets; non-uniform XY scaling of circular profiles currently uses an averaged diameter because the kernel profile is circular.
10. **POSITION REPORTER** and **SIZE REPORTER** save measurements to a named variable, which can then be reused in later blocks (for example, save the X minimum as `left`, then use `$left` in another block).
11. The editor validates the program and generates a translucent multi-object CAD preview after a short pause. Press **RUN** to commit the generated scene. STEP and STL export use the grouped scene geometry.

The visual compiler limits each loop to 50 iterations and the generated model to 200 features. The program is automatically saved in the current browser.

## Scope and limitations

This is an early parametric solid-modelling workbench, not a replacement for FreeCAD or Onshape. Sketching currently uses dimension fields and fixed XY-plane profiles; interactive constrained sketching, face/edge selection, feature parameter editing, persistent assembly constraints/mates, lofts/revolves, surface modelling, and a full undo/redo stack remain future work. Object selection in Codeblocks is currently by generated object ID or name rather than direct viewport picking. Grouping uses boolean fuse/cut operations; it is not yet a constraint-based assembly system. Fillet/chamfer operations apply to all eligible edges and may fail when the chosen radius is too large. Validate exported models before manufacturing use.

Hand tracking is an experimental spatial navigation aid, not a precision CAD input device. The current gesture vocabulary is: point/open hand to aim, open palm to orbit the camera, one-hand pinch to grab a quick primitive, and two-hand pinch to zoom the workspace. Camera frames are processed in the browser and are not uploaded or recorded by this application. The webcam experience still needs real-device testing across lighting conditions, camera angles, and hand sizes.

## AI roadmap

AI is intentionally postponed until the CAD core is dependable. Future possibilities include natural-language modelling assistance, feature-tree explanations, and parameter suggestions, with explicit user review before geometry changes.

## Tests

```bash
npm test
```

Tests cover scene-data validation, gesture classification, CAD feature validation, feature-history ordering, CAD document serialization, and Codeblocks compilation, nesting, and variable expressions. Unit tests do not replace browser-level testing of the OpenCascade WebAssembly kernel.


## Gesture Calibration Lab

The Gesture Calibration Lab lets a user tune pinch and open-palm recognition for their own camera framing and hand proportions. Activate hand tracking, capture a pinch pose and an open-palm pose (20 frames each), then apply the calibration. The resulting thresholds are stored in the browser's local storage and remain on that device. Reset restores the default thresholds. Camera frames and calibration samples are processed locally in the browser; calibration samples are not uploaded.
