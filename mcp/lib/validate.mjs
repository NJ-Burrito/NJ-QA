// A tiny JSON-schema subset for tool input: type, required, enum, properties, items, minimum. Returns a message or null.
const typeOk = (v, t) => {
  switch (t) {
    case 'string': return typeof v === 'string';
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'integer': return Number.isInteger(v);
    case 'boolean': return typeof v === 'boolean';
    case 'array': return Array.isArray(v);
    case 'object': return v !== null && typeof v === 'object' && !Array.isArray(v);
    case 'null': return v === null;
    default: return true;
  }
};

export function validate(value, schema, at = 'input') {
  if (!schema) return null;
  const types = schema.type ? [].concat(schema.type) : null;
  if (types && !types.some((t) => typeOk(value, t))) return `${at} must be ${types.join(' or ')}`;
  if (schema.enum && !schema.enum.includes(value)) return `${at} must be one of ${schema.enum.map((x) => JSON.stringify(x)).join(', ')}`;
  if (typeof schema.minimum === 'number' && typeof value === 'number' && value < schema.minimum) return `${at} must be >= ${schema.minimum}`;
  if (typeOk(value, 'object') && schema.properties) {
    for (const k of schema.required || []) if (value[k] === undefined) return `${at}.${k} is required`;
    for (const [k, sub] of Object.entries(schema.properties)) {
      if (value[k] !== undefined) { const m = validate(value[k], sub, `${at}.${k}`); if (m) return m; }
    }
  }
  if (Array.isArray(value) && schema.items) {
    for (let i = 0; i < value.length; i++) { const m = validate(value[i], schema.items, `${at}[${i}]`); if (m) return m; }
  }
  return null;
}
