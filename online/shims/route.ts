/** Stands in for src/lib/server/api.ts, so that the app's own routes become plain functions that request.ts can call. */
export const handler = <T>(fn: T) => fn;
export const intParam = Number;
