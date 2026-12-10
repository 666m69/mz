import test from 'node:test';
import assert from 'node:assert/strict';
import {mailerConfigured,sendActivation} from '../mail-transport.mjs';
const env={RESEND_API_KEY:'synthetic-only-test-key-123456789',AUTH_FROM:'activation@notify.mzcodehub.com'}, code='a'.repeat(64);
test('requires configured transport and verified sender scope',async()=>{
 assert.ok(mailerConfigured(env));assert.equal(mailerConfigured({...env,AUTH_FROM:'x@example.test'}),false);
 assert.equal(await sendActivation({},'x@example.test',code),false);
});
test('sends only minimal data and requires provider acknowledgement',async()=>{
 assert.equal(await sendActivation(env,'x@example.test',code,async(url,init)=>{
  assert.equal(url,'https://api.resend.com/emails');
  const body=JSON.parse(init.body);assert.deepEqual(body.to,['x@example.test']);
  assert.ok(body.text.includes(code));assert.ok(!body.password);assert.equal(init.redirect,'error');
  return new Response(JSON.stringify({id:'test'}),{status:200});
 }),true);
 assert.equal(await sendActivation(env,'x@example.test',code,async()=>new Response('{}',{status:200})),false);
 assert.equal(await sendActivation(env,'x@example.test',code,async()=>new Response('',{status:429})),false);
});
test('bad recipient or token never reaches transport',async()=>{
 const forbidden=async()=>{throw Error('unexpected transport')};
 assert.equal(await sendActivation(env,'invalid',code,forbidden),false);
 assert.equal(await sendActivation(env,'x@example.test','bad',forbidden),false);
});
