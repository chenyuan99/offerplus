import { test } from 'node:test';
import assert from 'node:assert/strict';
import { submitIfEligible } from '../src/submit-if-eligible.js';

//= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-submission-preflight
//# An automated submission SHALL run only after verifying employer identity and policy and receiving a successful eligibility check that permits submission.
test('submission requires a verified employer and a successful eligibility check', async () => {
  let submitted = 0;
  const submit = () => ++submitted;
  const client = (state, blocked) => ({
    callTool: async ({ name, arguments: args }) => {
      assert.equal(name, 'check_employer_cooldown');
      assert.equal(args.company, 'Example Labs');
      return {
        content: [{ type: 'text', text: JSON.stringify({ state, blocked }) }],
      };
    },
  });
  for (const state of ['active', 'unknown_end', 'review_required']) {
    await assert.rejects(
      submitIfEligible(client(state, true), 'Example Labs', true, submit),
    );
  }
  for (const response of [
    { isError: true },
    {},
    { content: [{ type: 'text', text: 'invalid' }] },
  ]) {
    await assert.rejects(
      submitIfEligible(
        { callTool: async () => response },
        'Example Labs',
        true,
        submit,
      ),
    );
  }
  await assert.rejects(
    submitIfEligible(client('expired', false), 'Example Labs', false, submit),
  );
  await assert.rejects(
    submitIfEligible(client('unexpected', false), 'Example Labs', true, submit),
  );
  await assert.rejects(
    submitIfEligible(
      {
        callTool: async () => {
          throw Error('offline');
        },
      },
      'Example Labs',
      true,
      submit,
    ),
  );
  assert.equal(submitted, 0);
  assert.equal(
    await submitIfEligible(
      client('expired', false),
      'Example Labs',
      true,
      submit,
    ),
    1,
  );
});
