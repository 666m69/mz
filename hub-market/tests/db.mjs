import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
export function database() {
  const db = new DatabaseSync(':memory:');
  for (const file of ['schema.sql','accounts.sql','verified-feedback.sql','account-recovery.sql','inbox.sql']) {
    db.exec(readFileSync(new URL('../'+file,import.meta.url),'utf8'));
  }
  return {prepare(sql) {
    const statement=db.prepare(sql);
    return { bind(...values) {return {
      first:()=>statement.get(...values),
      all:()=>({results:statement.all(...values)}),
      run:()=>({meta:statement.run(...values)})
    };}};
  }};
}
