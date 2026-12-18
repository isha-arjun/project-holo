let sequence = 0;

export function createObject(name, type, seed = Date.now()) {
  sequence += 1;
  return {
    id: `holo-${seed}-${sequence}`,
    name,
    type,
    transform: {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1]
    },
    material: { color: type === "sphere" ? "#4cc9f0" : "#35e0c1" }
  };
}

export function updateTransform(object, property, values) {
  if (!["position", "rotation", "scale"].includes(property)) {
    throw new Error("Unknown transform property");
  }
  if (!Array.isArray(values) || values.length !== 3 || !values.every(Number.isFinite)) {
    throw new Error("Transform must contain three numbers");
  }
  if (property === "scale" && values.some(value => value <= 0)) {
    throw new Error("Scale values must be greater than zero");
  }
  return {
    ...object,
    transform: { ...object.transform, [property]: [...values] }
  };
}

export function removeObject(objects, id) {
  return objects.filter(object => object.id !== id);
}

export function serializeScene(objects) {
  return JSON.stringify({ format: "PROJECT-HOLO", version: 1, objects }, null, 2);
}

export function deserializeScene(source) {
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error("Scene file is not valid JSON");
  }
  if (
    !parsed ||
    parsed.format !== "PROJECT-HOLO" ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.objects) ||
    parsed.objects.some(object =>
      !object || typeof object.id !== "string" ||
      typeof object.name !== "string" ||
      !["box", "sphere", "cylinder", "torus", "cone"].includes(object.type) ||
      !object.transform ||
      !["position", "rotation", "scale"].every(key =>
        Array.isArray(object.transform[key]) &&
        object.transform[key].length === 3 &&
        object.transform[key].every(Number.isFinite)
      )
    )
  ) {
    throw new Error("File does not contain a valid scene");
  }
  return parsed.objects;
}
