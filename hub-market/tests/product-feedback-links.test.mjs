import test from 'node:test';
import assert from 'node:assert/strict';
import {productPages,insertFeedback} from '../product-feedback-links.mjs';
test('13 product links: placement, idempotency, validation',()=>{
 assert.equal(Object.keys(productPages).length,13);
 for(const target of Object.keys(productPages)){
  const html='<main><form></form></main><footer></footer>';
  const output=insertFeedback(html,target);
  assert.ok(output.includes('/explore/feedback?item='+encodeURIComponent(target)));
  assert.ok(output.indexOf('id="mz-product-feedback"')>output.indexOf('</form>'));
  assert.ok(output.indexOf('id="mz-product-feedback"')<output.indexOf('</main>'));
  assert.equal(insertFeedback(output,target),output);
 }
 assert.throws(()=>insertFeedback('<main></main>','bad'));
 assert.throws(()=>insertFeedback('<body></body>','tool:quote'));
});
