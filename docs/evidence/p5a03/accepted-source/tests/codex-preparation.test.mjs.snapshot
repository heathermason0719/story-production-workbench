import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { prepareCodex } from '../src/codex-executor.mjs';
import { hash } from '../src/contracts.mjs';

const input = () => {
  const text = '{"prompt":{"text":"Explore the selected target"},"materials":[]}';
  const inputHash = hash(text);
  return { input:text, inputHash, attemptId:'preparation-only', sources:[],
    request:{ inputHash, policy:{ executor:{ id:'codex-cli',version:'0.160.0',model:'gpt-6.1-sol' } } } };
};
const probe = { version:'0.160.0', executable:'/usr/local/bin/codex' };

test('explicit High creative run reaches CLI without a silent Low override', t => {
  const prepared = prepareCodex(input(), {probe, model:'gpt-6.1-sol', reasoningEffort:'high'});
  t.after(() => rmSync(prepared.workdir,{recursive:true,force:true}));
  assert.ok(prepared.args.includes('model_reasoning_effort="high"'));
  assert.ok(!prepared.args.includes('model_reasoning_effort="low"'));
  assert.equal(prepared.reasoningEffort,'high');
});

test('unsupported reasoning effort is rejected before creating a submission', () => {
  assert.throws(() => prepareCodex(input(), {probe,model:'gpt-6.1-sol',reasoningEffort:'invalid'}), {code:'INVALID_REASONING_EFFORT'});
});
