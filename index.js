'use strict';
const { domainToASCII } = require('node:url');
const bundledDomains = new Set(require('./disposable-domains.json'));

function normalizeDomain(value) {
  if (typeof value !== 'string') return '';
  const raw = value.trim().toLowerCase();
  // IDNA conversion must not silently discard URL paths, ports, or other syntax.
  if (!raw || /[\s/@:#?\\%\[\]]/.test(raw)) return '';
  let domain;
  try { domain = domainToASCII(raw); } catch { return ''; }
  const labels = domain.split('.');
  if (domain.length > 253 || labels.length < 2 || /^\d+$/.test(labels.at(-1))) return '';
  return labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ? domain : '';
}

function domainSet(values, name) {
  if (values == null || typeof values === 'string' || typeof values[Symbol.iterator] !== 'function') throw new TypeError(`${name} must be an iterable of domain strings, such as an array or Set.`);
  const domains = new Set();
  for (const value of values) {
    const domain = normalizeDomain(value);
    if (!domain) throw new TypeError(`Invalid domain in ${name}: ${String(value)}`);
    domains.add(domain);
  }
  return domains;
}

/** Compile independent domain sets once and reuse across requests. */
function createEmailValidator(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Options must be an object.');
  const { allowedDomains = [], blockedDomains = [], blockSubdomains = true, useDefaultDomains = true } = options;
  if (typeof blockSubdomains !== 'boolean' || typeof useDefaultDomains !== 'boolean') throw new TypeError('blockSubdomains and useDefaultDomains must be booleans.');
  const allowed = domainSet(allowedDomains, 'allowedDomains');
  const blocked = domainSet(blockedDomains, 'blockedDomains');

  function match(domain, domains) {
    if (domains.has(domain)) return domain;
    if (!blockSubdomains) return null;
    const labels = domain.split('.');
    for (let i = 1; i < labels.length - 1; i++) {
      const parent = labels.slice(i).join('.');
      if (domains.has(parent)) return parent;
    }
    return null;
  }

  function validateEmail(input) {
    const reject = (code, message, extra = {}) => ({ valid: false, code, message, ...extra });
    if (typeof input !== 'string' || !input.trim()) return reject('EMAIL_REQUIRED', 'Email is required');
    const parts = input.trim().split('@');
    if (parts.length !== 2) return reject('INVALID_EMAIL', 'Invalid email format');
    const [localPart, rawDomain] = parts;
    const domain = rawDomain === rawDomain.trim() ? normalizeDomain(rawDomain) : '';
    const validLocal = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(localPart) && !localPart.startsWith('.') && !localPart.endsWith('.') && !localPart.includes('..');
    if (!validLocal || !domain || localPart.length > 64 || localPart.length + domain.length + 1 > 254) return reject('INVALID_EMAIL', 'Invalid email format');
    const email = `${localPart}@${domain}`;
    // Exact allowlist exceptions override custom and bundled blocks after syntax checks.
    if (allowed.has(domain)) return { valid: true, code: 'EMAIL_ACCEPTED', message: 'Email accepted', email, domain };
    const customMatch = match(domain, blocked);
    if (customMatch) return reject('BLOCKED_DOMAIN', 'Email domain is blocked', { email, domain, matchedDomain: customMatch });
    const disposableMatch = useDefaultDomains && match(domain, bundledDomains);
    if (disposableMatch) return reject('DISPOSABLE_EMAIL', 'Temporary or disposable emails are not allowed', { email, domain, matchedDomain: disposableMatch });
    return { valid: true, code: 'EMAIL_ACCEPTED', message: 'Email accepted', email, domain };
  }

  function validateMany(inputs) {
    if (!Array.isArray(inputs)) throw new TypeError('validateMany expects an array.');
    return inputs.map(validateEmail);
  }

  function middleware(req, res, next) {
    const result = validateEmail(req.body?.email);
    if (!result.valid) return res.status(400).json(result);
    req.body.email = result.email;
    return next();
  }

  return Object.freeze({ validateEmail, validateMany, isValid: input => validateEmail(input).valid, middleware });
}

const defaultValidator = createEmailValidator();
module.exports = { createEmailValidator, validateEmail: defaultValidator.validateEmail, isValidEmail: defaultValidator.isValid };
