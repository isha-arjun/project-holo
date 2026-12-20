import { validateFeatureHistory } from "./cad-model.js";

const FEATURE_TYPES = new Set(["base","boss","pocket","fillet","chamfer"]);
const CONTROL_TYPES = new Set(["repeat-start","repeat-end","setvar"]);
const MAX_REPEAT = 50;
const MAX_FEATURES = 200;
const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

function numeric(value, key, blockIndex, variables) {
  if (typeof value === "string") {
    const expression = value.trim();
    const match = expression.match(/^\$([A-Za-z_][A-Za-z0-9_]*)(?:\s*([+*/-])\s*(-?\d+(?:\.\d+)?|\$[A-Za-z_][A-Za-z0-9_]*))?$/);
    if (match) {
      if (!(match[1] in variables)) throw new Error("Block " + (blockIndex + 1) + ": variable $" + match[1] + " is not defined.");
      const base = Number(variables[match[1]]);
      const operandToken = match[3];
      const operand = operandToken === undefined
        ? null
        : operandToken.startsWith("$")
          ? (operandToken.slice(1) in variables ? Number(variables[operandToken.slice(1)]) : NaN)
          : Number(operandToken);
      if (operandToken !== undefined && !Number.isFinite(operand)) throw new Error("Block " + (blockIndex + 1) + ": variable in " + key + " is not defined.");
      const result = match[2] === "+" ? base + operand
        : match[2] === "-" ? base - operand
        : match[2] === "*" ? base * operand
        : match[2] === "/" ? base / operand
        : base;
      if (!Number.isFinite(result)) throw new Error("Block " + (blockIndex + 1) + ": " + key + " must resolve to a finite number.");
      return result;
    }
  }
  const result = Number(value);
  if (!Number.isFinite(result)) throw new Error("Block " + (blockIndex + 1) + ": " + key + " must be a number or a defined variable.");
  return result;
}

function findLoopEnd(blocks, start) {
  let depth = 0;
  for (let i = start; i < blocks.length; i++) {
    if (blocks[i]?.type === "repeat-start") depth++;
    if (blocks[i]?.type === "repeat-end" && --depth === 0) return i;
  }
  throw new Error("Block " + (start + 1) + ": missing REPEAT END block.");
}

export function compileCodeblocks(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) throw new Error("Add at least one block to your program.");
  const features = [], variables = Object.create(null);
  function execute(start, end, depth = 0) {
    if (depth > 4) throw new Error("Loops can only be nested four levels deep.");
    for (let i = start; i < end; i++) {
      const block = blocks[i], index = i;
      if (!block || (!FEATURE_TYPES.has(block.type) && !CONTROL_TYPES.has(block.type))) throw new Error("Block " + (index + 1) + " is not supported.");
      if (block.type === "repeat-end") throw new Error("Block " + (index + 1) + ": REPEAT END has no matching REPEAT block.");
      if (block.type === "setvar") {
        const name = String(block.name ?? "").trim();
        if (!NAME_PATTERN.test(name)) throw new Error("Block " + (index + 1) + ": use a valid variable name (letters, numbers and underscores; no spaces).");
        variables[name] = numeric(block.value, "variable value", index, variables);
        continue;
      }
      if (block.type === "repeat-start") {
        const loopEnd = findLoopEnd(blocks, i);
        if (loopEnd >= end) throw new Error("Block " + (index + 1) + ": REPEAT block is not closed inside its parent loop.");
        const count = numeric(block.count ?? 2, "repeat count", index, variables);
        if (!Number.isInteger(count) || count < 1 || count > MAX_REPEAT) throw new Error("Block " + (index + 1) + ": repeat count must be a whole number from 1 to " + MAX_REPEAT + ".");
        const variable = String(block.indexVar || "i").trim();
        if (!NAME_PATTERN.test(variable)) throw new Error("Block " + (index + 1) + ": use a valid loop variable name.");
        const previous = variables[variable], existed = Object.hasOwn(variables, variable);
        for (let iteration = 1; iteration <= count; iteration++) {
          variables[variable] = iteration;
          execute(i + 1, loopEnd, depth + 1);
          if (features.length > MAX_FEATURES) throw new Error("Program creates too many generated features (limit " + MAX_FEATURES + ").");
        }
        if (existed) variables[variable] = previous; else delete variables[variable];
        i = loopEnd;
        continue;
      }
      const n = (key, fallback) => numeric(block[key] ?? fallback, key, index, variables);
      const common = { id: "codeblock-" + (features.length + 1), name: block.label || block.type };
      if (block.type === "base" || block.type === "boss" || block.type === "pocket") {
        const profile = block.profile === "circle" ? "circle" : "rectangle";
        features.push({ ...common, type: block.type === "base" ? "extrude" : block.type === "boss" ? "boss" : "cut",
          profile, height: n("height", 10), x: n("x", 0), y: n("y", 0), z: n("z", 0),
          ...(profile === "circle" ? { diameter: n("diameter", 20) } : { width: n("width", 40), depth: n("depth", 30) }) });
      } else {
        features.push({ ...common, type: block.type, radius: n("radius", 1) });
      }
      if (features.length > MAX_FEATURES) throw new Error("Program creates too many generated features (limit " + MAX_FEATURES + ").");
    }
  }
  execute(0, blocks.length);
  validateFeatureHistory(features);
  return features;
}

export function inspectCodeblockStructure(blocks) {
  const depths = [], pairs = [], errors = [], stack = [];
  for (let index = 0; index < blocks.length; index++) {
    const type = blocks[index]?.type;
    depths[index] = stack.length;
    if (type === "repeat-start") stack.push(index);
    else if (type === "repeat-end") {
      if (!stack.length) errors.push({ index, message: "END REPEAT has no matching REPEAT block." });
      else pairs.push([stack.pop(), index]);
    }
  }
  while (stack.length) {
    const index = stack.pop();
    errors.push({ index, message: "REPEAT block needs its matching END REPEAT." });
  }
  pairs.sort((a,b)=>a[0]-b[0]);
  errors.sort((a,b)=>a.index-b.index);
  return { depths, pairs, errors };
}
