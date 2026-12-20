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

export function getObjectDimensions(object) {
  const base = {
    box: [1, 1, 1],
    sphere: [1.3, 1.3, 1.3],
    cylinder: [1.1, 1.2, 1.1],
    cone: [1.3, 1.3, 1.3],
    torus: [1.46, 1.46, 0.36]
  }[object?.type];
  if (!base || !Array.isArray(object?.transform?.scale) || object.transform.scale.length !== 3) {
    throw new Error("Cannot calculate dimensions for this component");
  }
  return base.map((dimension, axis) => Number((dimension * Math.abs(object.transform.scale[axis])).toFixed(3)));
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

  const validVector = value =>
    Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
  const validObject = object =>
    object &&
    typeof object === "object" &&
    typeof object.id === "string" && object.id.trim().length > 0 &&
    typeof object.name === "string" && object.name.trim().length > 0 &&
    ["box", "sphere", "cylinder", "torus", "cone"].includes(object.type) &&
    object.transform &&
    validVector(object.transform.position) &&
    validVector(object.transform.rotation) &&
    validVector(object.transform.scale) &&
    object.transform.scale.every(value => value > 0) &&
    object.material &&
    typeof object.material === "object" &&
    typeof object.material.color === "string" &&
    /^#[0-9a-fA-F]{6}$/.test(object.material.color);

  if (
    !parsed ||
    parsed.format !== "PROJECT-HOLO" ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.objects) ||
    parsed.objects.some(object => !validObject(object)) ||
    new Set(parsed.objects.map(object => object.id)).size !== parsed.objects.length
  ) {
    throw new Error("File does not contain a valid scene");
  }

  return parsed.objects.map(object => ({
    id: object.id,
    name: object.name,
    type: object.type,
    transform: {
      position: [...object.transform.position],
      rotation: [...object.transform.rotation],
      scale: [...object.transform.scale]
    },
    material: { color: object.material.color.toLowerCase() }
  }));
}
