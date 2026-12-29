/** Stands in for src/lib/server/auth.ts. There are no accounts here: whoever can decrypt the file is the user. */
export class UserError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
