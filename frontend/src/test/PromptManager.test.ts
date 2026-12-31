import { afterEach, expect, it } from 'vitest';
import { PromptManager as prompts } from '../lib/promptManager';
import type { PromptContext, PromptTemplate } from '../lib/prompts';

afterEach(() => prompts.clearCache());

it('requires initialization, restricts template selection by mode and clears the cache', async () => {
  prompts.clearCache();
  expect(() => prompts.getTemplate('general')).toThrow(/not initialized/);
  await prompts.initialize();
  const cached = prompts.getCacheStats();
  expect(cached.size).toBeGreaterThan(0);
  await prompts.initialize();
  expect(prompts.getCacheStats()).toEqual(cached);
  const template = prompts.getTemplate('general');
  expect(prompts.getTemplateOptions('general')).toContainEqual({
    id: template.id, name: template.name, description: template.description,
  });
  expect(prompts.getTemplate('general', template.id)).toEqual(template);
  expect(() => prompts.getTemplate('behavioral', template.id)).toThrow(/for mode/);
  expect(() => prompts.getTemplate('general', 'missing')).toThrow(/not found/);
  prompts.clearCache();
  expect(prompts.getCacheStats()).toEqual({ size: 0, initialized: false });
});

it('distinguishes advisory wording from invalid lengths', () => {
  expect(prompts.validateInput('  ', 'why_company').valid).toBe(false);
  expect(prompts.validateInput('a'.repeat(101), 'why_company')).toMatchObject({
    valid: true, warnings: [expect.stringMatching(/long/)],
  });
  expect(prompts.validateInput('why?', 'behavioral').valid).toBe(false);
  expect(prompts.validateInput('a long statement', 'behavioral').warnings).toHaveLength(1);
  for (const text of ['Tell me about teamwork', 'Describe teamwork', 'What changed?']) {
    expect(prompts.validateInput(text, 'behavioral')).toEqual({ valid: true, errors: [], warnings: [] });
  }
  expect(prompts.validateInput('help', 'general').valid).toBe(false);
  expect(prompts.validateInput('a'.repeat(5000), 'general').valid).toBe(true);
  expect(prompts.validateInput('a'.repeat(5001), 'general').valid).toBe(false);
});

const template: PromptTemplate = {
  id: 'example', mode: 'general', name: 'Example', description: 'Example prompt',
  systemPrompt: 'Help the applicant.',
  userTemplate: '{roleTitle} at {companyName} in {industry} / {companyName} / {a.b} / {axb}',
  variables: ['roleTitle', 'companyName', 'industry', 'a.b'],
  modelOptimizations: { 'gpt-4': { temperature: 0.2, maxTokens: 250 } },
};
const context: PromptContext = { userInput: 'Applying for engineer at Atlas', mode: 'general', model: 'gpt-4' };

it('uses explicit details before inferred values and escapes placeholder punctuation', () => {
  expect(prompts.formatPrompt(template, context)).toEqual({
    systemPrompt: template.systemPrompt,
    userPrompt: 'engineer at Atlas in this industry / Atlas / [a.b] / {axb}',
    modelConfig: { temperature: 0.2, maxTokens: 250 },
  });
  expect(prompts.formatPrompt(template, {
    ...context, additionalContext: { companyName: 'Delta', roleTitle: 'Lead', industry: 'energy' },
  }).userPrompt).toBe('Lead at Delta in energy / Delta / [a.b] / {axb}');
  expect(prompts.extractContext('  Acme  ', 'why_company')).toEqual({ companyName: 'Acme' });
  expect(prompts.extractContext('the analyst role', 'general')).toEqual({ roleTitle: 'analyst' });
});

it('provides defaults for missing optional details and rejects missing input', () => {
  const result = prompts.formatPrompt(template, { ...context, userInput: 'Help me prepare', model: 'gpt-5-mini' });
  expect(result.userPrompt).toContain('this position at the company in this industry');
  expect(result.modelConfig.maxTokens).toBeGreaterThan(0);
  expect(() => prompts.formatPrompt(template, { ...context, userInput: '' })).toThrow(/Invalid context/);
});
