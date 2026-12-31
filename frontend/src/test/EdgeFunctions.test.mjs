// @vitest-environment node
import { expect, test, vi } from 'vitest';

// These offline Deno suites only need the test registrar. Keep the live
// integration suite in Deno, where its environment permissions are enforced.
const originalDeno = Object.getOwnPropertyDescriptor(globalThis, 'Deno');
vi.stubGlobal('Deno', { test });
try {
  await import('../../../supabase/functions/_shared/agent/cooldowns.test.ts');
  await import('../../../supabase/functions/_shared/resume-match.test.ts');
  await import('../../../supabase/functions/agent-api/extension.test.ts');
  await import('../../../supabase/functions/agent-api/handler.test.ts');
  await import('../../../supabase/functions/delete-account/handler.test.ts');
  await import('../../../supabase/functions/jobgpt-prompt/handler.test.ts');
  await import('../../../supabase/functions/resume-semantic/handler.test.ts');
  await import('../../../supabase/functions/resume-tailor/handler.test.ts');
} finally {
  vi.unstubAllGlobals();
}

test('restores the original Deno global after registering the offline suites', () => {
  expect(Object.getOwnPropertyDescriptor(globalThis, 'Deno')).toEqual(originalDeno);
});
