const { z } = require('zod');
const { bad, notFound } = require('../utils/errors');

/** Replaces req.body (or stores req.q for the query string) with the parsed value. */
const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    throw bad(details[0] ? `${details[0].field || 'request'}: ${details[0].message}` : 'Invalid request', 'VALIDATION', details);
  }
  if (source === 'query') req.q = result.data;
  else req.body = result.data;
  next();
};

const numericParam = (router, ...names) => names.forEach((name) => router.param(name, (req, res, next, value) => {
  if (!/^\d{1,15}$/.test(value)) return next(notFound());
  next();
}));

const text = (max = 160, min = 1) => z.string().trim().min(min).max(max);
const optional = (max) => z.string().trim().max(max).nullish().transform((v) => v || null);
const email = z.string().trim().toLowerCase().pipe(z.email().max(190));
const password = z.string().min(10, 'must be at least 10 characters').max(72)
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), 'must contain letters and numbers');
const mobile = z.string().trim().regex(/^\+?\d{10,15}$/, 'enter a valid mobile number');
const pincode = z.string().trim().regex(/^\d{6}$/, 'must be a 6 digit PIN code');
const money = z.coerce.number().min(0).max(1000000);
const id = z.coerce.number().int().positive();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const webUrl = z.string().trim().max(500).refine((v) => /^https?:\/\//i.test(v), 'must be an http(s) URL')
  .nullish().or(z.literal('')).transform((v) => v || null);

module.exports = { z, validate, numericParam, text, optional, email, password, mobile, pincode, money, id, date, webUrl };
