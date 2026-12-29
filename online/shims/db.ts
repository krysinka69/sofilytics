import sqlite3InitModule, { type BindableValue, type Database } from "@sqlite.org/sqlite-wasm";

/** Stands in for src/lib/server/db.ts: the same queries, on a copy of the database that lives in this tab's memory. */
let open: Database | undefined;
export async function load(file: Uint8Array) {
  const s = await sqlite3InitModule(), db = new s.oo1.DB(":memory:"), at = s.wasm.allocFromTypedArray(file);
  db.checkRc(s.capi.sqlite3_deserialize(db.pointer!, "main", at, file.length, file.length, s.capi.SQLITE_DESERIALIZE_FREEONCLOSE | s.capi.SQLITE_DESERIALIZE_READONLY));
  open?.close();
  open = db;
}
export type Params = BindableValue[];
export const all = <T>(sql: string, ...bind: Params) => {
  if (!open) throw new Error("The data is not open yet.");
  return open.exec({ sql, bind: bind.length ? bind : undefined, rowMode: "object", returnValue: "resultRows" }) as T[];
};
export const get = <T>(sql: string, ...bind: Params) => all<T>(sql, ...bind)[0] as T | undefined;
const readOnly = (): never => { throw new Error("This copy can't be changed."); };
export const run = readOnly, transaction = readOnly, db = readOnly;
export const marks = (n: number) => Array(n).fill("?").join(",");
