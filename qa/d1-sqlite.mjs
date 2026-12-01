// Local stand-in for Cloudflare D1 used by tests and browser QA. Not D1 itself.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
export function localEnv(file=':memory:'){
 const db=new DatabaseSync(file);
 db.exec(fs.readFileSync(new URL('../migration.sql',import.meta.url),'utf8'));
 const DB={prepare(sql){let args=[];const statement={bind(...values){args=values;return statement},async first(){return db.prepare(sql).get(...args)??null},async run(){db.prepare(sql).run(...args);return{success:true}}};return statement}};
 return {db,env:{DB,MZ_CONTACT_SECRET:crypto.randomBytes(32).toString('hex')}};
}
