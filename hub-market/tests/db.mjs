import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
export function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../accounts.sql',import.meta.url),'utf8'));
  return {prepare(sql) {
    const statement=db.prepare(sql);
    return { bind(...values) {return {
      first:()=>statement.get(...values),
      all:()=>({results:statement.all(...values)}),
      run:()=>({meta:statement.run(...values)})
    };}};
  }};
}
