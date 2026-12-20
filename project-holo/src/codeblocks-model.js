import { validateFeatureHistory } from "./cad-model.js";

const BLOCK_TYPES = new Set(["base","boss","pocket","fillet","chamfer"]);
export function compileCodeblocks(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) throw new Error("Add at least one block to your program.");
  const features = blocks.map((block, index) => {
    if (!block || !BLOCK_TYPES.has(block.type)) throw new Error("Block " + (index + 1) + " is not supported.");
    const n = (key, fallback) => {
      const value = Number(block[key] ?? fallback);
      if (!Number.isFinite(value)) throw new Error("Block " + (index + 1) + ": " + key + " must be a number.");
      return value;
    };
    const common = { id: "codeblock-" + (index + 1), name: block.label || block.type, };
    if (block.type === "base" || block.type === "boss" || block.type === "pocket") {
      const profile = block.profile === "circle" ? "circle" : "rectangle";
      return { ...common, type: block.type === "base" ? "extrude" : block.type === "boss" ? "boss" : "cut",
        profile, height: n("height", 10), x: n("x", 0), y: n("y", 0), z: n("z", 0),
        ...(profile === "circle" ? { diameter: n("diameter", 20) } : { width: n("width", 40), depth: n("depth", 30) }) };
    }
    return { ...common, type: block.type, radius: n("radius", 1) };
  });
  validateFeatureHistory(features);
  return features;
}
