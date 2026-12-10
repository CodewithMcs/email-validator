declare namespace emailValidator {
  interface Options {
    /** Exact exceptions overriding bundled and custom blocks. */
    allowedDomains?: Iterable<string>;
    blockedDomains?: Iterable<string>;
    /** Apply blocking rules to subdomains. Default true. */
    blockSubdomains?: boolean;
    /** Use bundled disposable domains. Default true. */
    useDefaultDomains?: boolean;
  }
  interface Accepted { valid: true; code: 'EMAIL_ACCEPTED'; message: string; email: string; domain: string; }
  interface Rejected { valid: false; code: 'EMAIL_REQUIRED' | 'INVALID_EMAIL' | 'BLOCKED_DOMAIN' | 'DISPOSABLE_EMAIL'; message: string; email?: string; domain?: string; matchedDomain?: string; }
  type Result = Accepted | Rejected;
  interface MiddlewareRequest { body?: { email?: unknown; [key: string]: unknown }; }
  interface MiddlewareResponse { status(code: number): MiddlewareResponse; json(body: Rejected): unknown; }
  interface Validator {
    validateEmail(input: unknown): Result;
    validateMany(inputs: readonly unknown[]): Result[];
    isValid(input: unknown): boolean;
    middleware(req: MiddlewareRequest, res: MiddlewareResponse, next: () => void): unknown;
  }
  function createEmailValidator(options?: Options): Validator;
  function validateEmail(input: unknown): Result;
  function isValidEmail(input: unknown): boolean;
}
export = emailValidator;
