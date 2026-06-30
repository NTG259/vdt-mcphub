/**
 * Utility functions for converting parameter types based on JSON schema definitions
 */

/**
 * Convert parameters to their proper types based on the tool's input schema
 * This ensures that form-submitted string values are converted to the correct types
 * (e.g., numbers, booleans, arrays) before being passed to MCP tools.
 *
 * @param params - The parameters to convert (typically from form submission)
 * @param inputSchema - The JSON schema definition for the tool's input
 * @returns The converted parameters with proper types
 */
export function convertParametersToTypes(
  params: Record<string, any>,
  inputSchema: Record<string, any>,
): Record<string, any> {
  if (!inputSchema || typeof inputSchema !== 'object' || !inputSchema.properties) {
    return params;
  }

  const convertedParams: Record<string, any> = {};
  const properties = inputSchema.properties;

  for (const [key, value] of Object.entries(params)) {
    const propDef = properties[key];
    if (!propDef || typeof propDef !== 'object') {
      // No schema definition found, keep as is
      convertedParams[key] = value;
      continue;
    }

    const propType = propDef.type;

    try {
      switch (propType) {
        case 'integer':
        case 'number':
          // Convert string to number
          if (typeof value === 'string') {
            const numValue = propType === 'integer' ? parseInt(value, 10) : parseFloat(value);
            convertedParams[key] = isNaN(numValue) ? value : numValue;
          } else {
            convertedParams[key] = value;
          }
          break;

        case 'boolean':
          // Convert string to boolean
          if (typeof value === 'string') {
            convertedParams[key] = value.toLowerCase() === 'true' || value === '1';
          } else {
            convertedParams[key] = value;
          }
          break;

        case 'array':
          // Handle array conversion if needed (e.g., comma-separated strings)
          if (typeof value === 'string' && value.includes(',')) {
            convertedParams[key] = value.split(',').map((item) => item.trim());
          } else {
            convertedParams[key] = value;
          }
          break;

        case 'object':
          // Handle object conversion if needed
          if (typeof value === 'string') {
            try {
              convertedParams[key] = JSON.parse(value);
            } catch {
              // If parsing fails, keep as is
              convertedParams[key] = value;
            }
          } else {
            convertedParams[key] = value;
          }
          break;

        default:
          // For string and other types, keep as is
          convertedParams[key] = value;
          break;
      }
    } catch (error) {
      // If conversion fails, keep the original value
      console.warn(`Failed to convert parameter '${key}' to type '${propType}':`, error);
      convertedParams[key] = value;
    }
  }

  return convertedParams;
}

const isRecord = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const schemaAllowsNull = (schema: unknown): boolean => {
  if (!isRecord(schema)) {
    return false;
  }

  if (schema.nullable === true || schema.const === null) {
    return true;
  }

  if (Array.isArray(schema.enum) && schema.enum.includes(null)) {
    return true;
  }

  if (schema.type === 'null') {
    return true;
  }

  if (Array.isArray(schema.type) && schema.type.includes('null')) {
    return true;
  }

  if (Array.isArray(schema.anyOf) && schema.anyOf.some(schemaAllowsNull)) {
    return true;
  }

  if (Array.isArray(schema.oneOf) && schema.oneOf.some(schemaAllowsNull)) {
    return true;
  }

  if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
    return schema.allOf.every(schemaAllowsNull);
  }

  return false;
};

const omitInvalidOptionalNulls = (
  params: Record<string, any>,
  inputSchema: Record<string, any>,
): Record<string, any> => {
  if (!isRecord(inputSchema.properties)) {
    return params;
  }

  const required = new Set(
    Array.isArray(inputSchema.required)
      ? inputSchema.required.filter((key: unknown): key is string => typeof key === 'string')
      : [],
  );
  const sanitizedParams: Record<string, any> = {};

  for (const [key, value] of Object.entries(params)) {
    const propDef = inputSchema.properties[key];

    if (value === null && isRecord(propDef) && !required.has(key) && !schemaAllowsNull(propDef)) {
      continue;
    }

    if (isRecord(value) && isRecord(propDef) && isRecord(propDef.properties)) {
      sanitizedParams[key] = omitInvalidOptionalNulls(value, propDef);
      continue;
    }

    sanitizedParams[key] = value;
  }

  return sanitizedParams;
};

/**
 * Convert form/agent parameters to schema-compatible values and omit optional
 * nulls when the schema does not allow null. MCP tools often model omitted
 * optional strings as `undefined`, while LLM callers may send `null`.
 */
export function normalizeParametersForSchema(
  params: Record<string, any>,
  inputSchema: Record<string, any>,
): Record<string, any> {
  const convertedParams = convertParametersToTypes(params, inputSchema);

  if (!inputSchema || typeof inputSchema !== 'object' || !inputSchema.properties) {
    return convertedParams;
  }

  return omitInvalidOptionalNulls(convertedParams, inputSchema);
}
