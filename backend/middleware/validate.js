/**
 * Schema-based input validation middleware (OWASP A03: Injection / A04: Insecure Design)
 *
 * Usage:
 *   const { validate } = require('../middleware/validate');
 *   const { z } = require('zod');
 *
 *   router.post('/', validate(z.object({ message: z.string().min(1).max(4000) })), handler);
 *
 * - Parses req.body against the provided Zod schema using .strict() mode,
 *   which REJECTS unknown fields (prevents parameter pollution).
 * - On success, replaces req.body with the parsed (sanitised) value.
 * - On failure, returns 400 with field-level error details.
 *
 * For query-param validation use validateQuery(schema) instead.
 */

const { z } = require('zod');

/**
 * Middleware factory for validating req.body against a Zod schema.
 * Uses .strict() to reject unexpected fields.
 *
 * @param {import('zod').ZodTypeAny} schema
 */
function validate(schema) {
  // Wrap object schemas in strict mode to reject unexpected keys
  const strict = schema instanceof z.ZodObject ? schema.strict() : schema;

  return (req, res, next) => {
    const result = strict.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: 'Invalid request body',
        details: result.error.errors.map((e) => ({
          field: e.path.join('.') || 'body',
          message: e.message,
        })),
      });
    }
    req.body = result.data;
    next();
  };
}

/**
 * Middleware factory for validating req.query params against a Zod schema.
 *
 * @param {import('zod').ZodTypeAny} schema
 */
function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return res.status(400).json({
        error: 'Invalid query parameters',
        details: result.error.errors.map((e) => ({
          field: e.path.join('.') || 'query',
          message: e.message,
        })),
      });
    }
    req.query = result.data;
    next();
  };
}

module.exports = { validate, validateQuery };
