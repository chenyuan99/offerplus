// Run at the final submission step, after the agent has prepared the application.
//= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-submission-preflight
//# An automated submission SHALL run only after verifying employer identity and policy and receiving a successful eligibility check that permits submission.
export async function submitIfEligible(
  client,
  company,
  employerVerified,
  submit,
) {
  if (employerVerified !== true)
    throw new Error('Verify the employer and its reapplication policy first.');
  const result = await client.callTool({
    name: 'check_employer_cooldown',
    arguments: { company },
  });
  const payload = result.content?.find((item) => item.type === 'text');
  const eligibility = payload && JSON.parse(payload.text);
  if (
    result.isError ||
    eligibility?.blocked !== false ||
    !['scheduled', 'expired', 'cleared', 'untracked'].includes(
      eligibility.state,
    )
  ) {
    throw new Error(
      'Submission stopped. Verify the employer cooldown before applying.',
    );
  }
  return submit();
}
