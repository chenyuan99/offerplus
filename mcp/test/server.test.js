import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';
import { analyzeResume, MAX_RESUME_MATCH_TEXT_LENGTH } from '../../supabase/functions/_shared/resume-match.ts';

async function fixture(t, authenticated = true, profile = { resume_text: 'Java Scala' }, tables = {}) {
  const calls = [];
  let fail = false;
  const queryFor = (table) => {
    const query = new Proxy({}, {
      get(_, method) {
        if (method === 'then') return (resolve) => resolve({
          data: table === 'profiles' ? profile : Object.hasOwn(tables, table) ? tables[table].shift() : [{ id: 1 }],
          error: fail ? new Error('secret upstream details') : null,
        });
        return (...args) => { calls.push([method, ...args]); return query; };
      },
    });
    return query;
  };
  const server = createServer({
    auth: { getUser: async () => ({ data: { user: authenticated ? { id: 'user-a' } : null }, error: null }) },
    rpc: async (...args) => {
      calls.push(['rpc', ...args]);
      return { data: args[0] === 'cooldown_needs_review' ? true : { submission: null }, error: fail ? new Error('secret upstream details') : null };
    },
    from: (...args) => { calls.push(['from', ...args]); return queryFor(args[0]); },
  });
  const client = new Client({ name: 'test', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => { await client.close(); await server.close(); });
  return { client, calls, fail: () => { fail = true; } };
}

test('discovers tools and enforces owner filters on reads and mutations', async t => {
  const { client, calls } = await fixture(t);
  assert.equal((await client.listTools()).tools.length, 19);
  for (const [name, args] of [
    ['list_applications', {}], ['get_application', { id: 1 }],
    ['list_employer_cooldowns', {}], ['check_employer_cooldown', { company: 'Example' }], ['clear_employer_cooldown', { id: 1, confirm: true }],
    ['update_application', { id: 1, updates: { status: 'offer' } }],
    ['delete_application', { id: 1, confirm: true }],
  ]) {
    calls.length = 0;
    assert.equal((await client.callTool({ name, arguments: args })).isError, false);
    assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'user_id' && call[2] === 'user-a'));
  }
});

test('application lists request the active or archived subset before pagination', async t => {
  const { client, calls } = await fixture(t);
  for (const args of [{}, { archived: true }]) {
    calls.length = 0;
    await client.callTool({ name: 'list_applications', arguments: args });
    assert.deepEqual(calls.find(call => call[1] === 'is_archived'), ['eq', 'is_archived', args.archived ?? false]);
  }
});

test('creation binds ownership; validation blocks unsafe updates and deletes', async t => {
  const { client, calls } = await fixture(t);
  const response = await client.callTool({ name: 'create_application', arguments: {
    job_title: 'Engineer', company_name: 'Example', job_link: '', company_link: '', status: 'applied', date_applied: '2026-11-12T12:00:00Z',
  } });
  assert.equal(response.isError, false);
  assert.equal(calls.find(call => call[0] === 'insert')[1].user_id, 'user-a');
  for (const args of [{}, { user_id: 'other' }, { status: 'invalid' }]) {
    calls.length = 0;
    assert.equal((await client.callTool({ name: 'update_application', arguments: { id: 1, updates: args } })).isError, true);
    assert.equal(calls.length, 0);
  }
  assert.equal((await client.callTool({ name: 'delete_application', arguments: { id: 1 } })).isError, true);
  assert.equal((await client.callTool({ name: 'list_applications', arguments: { limit: 101 } })).isError, true);
});

test('authentication failure prevents database access', async t => {
  const { client, calls } = await fixture(t, false);
  assert.equal((await client.callTool({ name: 'list_applications', arguments: {} })).isError, true);
  assert.equal(calls.length, 0);
});

test('upstream errors are reported without leaking details', async t => {
  const { client, fail } = await fixture(t);
  fail();
  const response = await client.callTool({ name: 'get_application', arguments: { id: 1 } });
  assert.equal(response.isError, true);
  assert.doesNotMatch(JSON.stringify(response), /secret upstream/);
});

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-agent-access
//# The system SHALL expose resume matching to authenticated Agent API and MCP clients using the same matching semantics as the web interface.
test('resume matching uses the shared engine and reads only the authenticated profile when omitted', async t => {
  const { client, calls } = await fixture(t);
  const explicit = await client.callTool({ name: 'analyze_resume', arguments: {
    job_description: 'Java Scala', resume_text: 'Java Python',
  } });
  assert.equal(explicit.isError, false);
  assert.deepEqual(JSON.parse(explicit.content[0].text), analyzeResume('Java Python', 'Java Scala'));
  assert.deepEqual(calls, []);

  const stored = await client.callTool({ name: 'analyze_resume', arguments: { job_description: 'Java Scala' } });
  assert.equal(stored.isError, false);
  assert.deepEqual(JSON.parse(stored.content[0].text), analyzeResume('Java Scala', 'Java Scala'));
  assert.deepEqual(calls, [
    ['from', 'profiles'], ['select', 'resume_text'], ['eq', 'id', 'user-a'], ['maybeSingle'],
  ]);
});

test('resume matching validates size and blank input before profile access', async t => {
  const { client, calls } = await fixture(t);
  for (const args of [
    {},
    { job_description: '   ' },
    { job_description: 'x'.repeat(MAX_RESUME_MATCH_TEXT_LENGTH + 1) },
    { job_description: 'Java', resume_text: '  ' },
    { job_description: 'Java', resume_text: 'x'.repeat(MAX_RESUME_MATCH_TEXT_LENGTH + 1) },
  ]) {
    const response = await client.callTool({ name: 'analyze_resume', arguments: args });
    assert.equal(response.isError, true);
  }
  assert.deepEqual(calls, []);
});

test('resume matching requires authentication even with pasted text', async t => {
  const { client, calls } = await fixture(t, false);
  const response = await client.callTool({ name: 'analyze_resume', arguments: { job_description: 'Java', resume_text: 'Java' } });
  assert.equal(response.isError, true);
  assert.deepEqual(calls, []);
});

test('resume matching reports a missing stored resume without revealing upstream details', async t => {
  const { client, fail } = await fixture(t, true, null);
  const args = { job_description: 'Java' };
  const missing = await client.callTool({ name: 'analyze_resume', arguments: args });
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /No stored resume text/);
  fail();
  const failed = await client.callTool({ name: 'analyze_resume', arguments: args });
  assert.equal(failed.isError, true);
  assert.doesNotMatch(failed.content[0].text, /secret upstream/);
});

//= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-external-access
//# Referral data SHALL stay out of extension, MCP, AI and automatic messaging flows.
test('referral tools are unavailable and resume analysis does not load referral records', async t => {
  const { client, calls } = await fixture(t);
  const names = (await client.listTools()).tools.map(tool => tool.name);
  assert.ok(names.every(name => !/referral|referrer/.test(name)));
  const response = await client.callTool({ name: 'list_referral_contacts', arguments: {} });
  assert.equal(response.isError, true);
  assert.equal(calls.length, 0);
  const analysis = await client.callTool({ name: 'analyze_resume', arguments: { job_description: 'Engineer' } });
  assert.equal(analysis.isError, false);
  assert.deepEqual(calls.filter(([method]) => method === 'from'), [['from', 'profiles']]);
});

test('resume tool ignores benefits copy while matching a technical phrase', async t => {
  const { client } = await fixture(t);
  const response = await client.callTool({ name: 'analyze_resume', arguments: {
    resume_text: 'Java Spring Boot SQL', job_description: 'Required: Java, Spring Boot, SQL, Kafka. We offer competitive benefits. We are an equal opportunity employer.',
  } });
  const result = JSON.parse(response.content[0].text);
  assert.equal(result.keywordCoverage, 75);
  assert.deepEqual(result.missingKeywords, ['kafka']);
});

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-career-tools
//# MCP SHALL scope career review, assembly, preview and verification to the owner and separate saves from archival.
test('career review scopes reads and separates explicit archive and save', async t => {
  const {client,calls}=await fixture(t);
  const version_id='55555555-5555-4555-8555-555555555555';
  for (const [name,args] of [['list_resume_versions',{}],['archive_resume_version',{version_id,confirm:true}]]) {
    calls.length=0;
    assert.equal((await client.callTool({name,arguments:args})).isError,false);
    assert.ok(calls.some(([m,k,v])=>m==='eq' && k==='user_id' && v==='user-a'));
  }
  calls.length=0;
  for(const name of ['save_resume_version','archive_resume_version']) {
    assert.equal((await client.callTool({name,arguments:{version_id}})).isError,true);
  }
  assert.equal(calls.length,0);
  const saved=await client.callTool({ name:'save_resume_version',arguments:{ name:'Test',resume_text:'Synthetic',confirm:true } });
  assert.equal(saved.isError,false);
  assert.equal(calls.find(([method])=>method==='insert')[1].user_id,'user-a');
});

test('receipt tools bind owner, require consent and suppress upstream errors', async t => {
  const { client, calls, fail } = await fixture(t);
  const version_id = crypto.randomUUID();
  const idempotency_key = crypto.randomUUID();
  const args = { application_id: 2, version_id, idempotency_key, occurred_on: '2025-04-01', method: 'Portal', requisition: 'R1' };
  const record = options => client.callTool({ name: 'record_resume_submission', arguments: { ...args, ...options } });
  assert.equal((await record({})).isError, true);
  assert.equal((await record({ confirm: true, file_base64: 'AA==' })).isError, true);
  assert.deepEqual(calls, []);
  assert.equal((await record({ confirm: true })).isError, false);
  assert.deepEqual(calls.pop(), ['rpc', 'record_resume_submission', { p_owner: 'user-a', p_application: 2,
    p_version: version_id, p_key: idempotency_key, p_date: args.occurred_on, p_method: 'Portal', p_requisition: 'R1', p_confirm: true }]);
  const read = await client.callTool({ name: 'get_resume_submission', arguments: { application_id: 2 } });
  assert.equal(read.isError, false);
  assert.deepEqual(calls.pop(), ['rpc', 'get_resume_submission', { p_owner: 'user-a', p_application: 2 }]);
  fail();
  const result = await record({ confirm: true });
  assert.equal(result.isError, true);
  assert.doesNotMatch(JSON.stringify(result), /secret upstream/);
});

test('assembled text uses approved achievements and a missing profile cannot save a draft', async t => {
  const content = {
    schema: 1,
    entries: [{ id: 'one', category: 'Projects', organization: 'Atlas', source: 'reviewed',
      wording: 'Built Java services', skills: ['Java'] }],
    profiles: [{ id: 'developer', name: 'Engineer', entries: ['one'] }],
  };
  const { client, calls } = await fixture(t, true, null, { career_libraries: [null, { content }, { content }] });
  const read = await client.callTool({ name: 'read_career_library', arguments: {} });
  assert.deepEqual(JSON.parse(read.content[0].text), { schema: 1, entries: [], profiles: [] });
  const assemble = profile_id => client.callTool({
    name: 'assemble_resume', arguments: { profile_id, job_description: 'Java services' },
  });
  assert.equal((await assemble('removed')).isError, true);
  const result = await assemble('developer');
  assert.equal(result.isError, false);
  const { resume_text, match } = JSON.parse(result.content[0].text);
  assert.match(resume_text, /Built Java services/);
  assert.deepEqual(match, analyzeResume(resume_text, 'Java services'));
  assert.deepEqual(calls.filter(([method]) => method === 'eq'), Array(3).fill(['eq', 'user_id', 'user-a']));
  assert.ok(!calls.some(([method]) => ['insert', 'update', 'upsert'].includes(method)));
});

test('snapshot comparisons, preview warnings and analysis use only owned versions', async t => {
  const left = { id: crypto.randomUUID(), resume_text: 'Built Java' };
  const right = { id: crypto.randomUUID(), resume_text: 'Built Python' };
  const { client, calls } = await fixture(t, true, null, { resume_versions: [left, right, right, null, left] });
  const compared = await client.callTool({
    name: 'compare_resume_versions', arguments: { version_id: left.id, other_id: right.id },
  });
  assert.equal(compared.isError, false);
  const [diff] = JSON.parse(compared.content[0].text);
  assert.equal(diff.before, left.resume_text);
  assert.equal(diff.after, right.resume_text);
  const preview = await client.callTool({
    name: 'preview_resume', arguments: { version_id: right.id, extracted_text: left.resume_text },
  });
  assert.deepEqual(JSON.parse(preview.content[0].text).verification, ['Missing or changed text.']);
  const analyze = args => client.callTool({
    name: 'analyze_resume', arguments: { version_id: left.id, job_description: 'Java', ...args },
  });
  assert.equal((await analyze({ resume_text: 'ambiguous' })).isError, true);
  const missing = await analyze({});
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /Version unavailable/);
  assert.deepEqual(JSON.parse((await analyze({})).content[0].text), analyzeResume(left.resume_text, 'Java'));
  assert.deepEqual(calls.filter(([method]) => method === 'eq'),
    [left, right, right, left, left].flatMap(({ id }) => [['eq', 'user_id', 'user-a'], ['eq', 'id', id]]));
});

test('distinguishes employer cooldown dates and requires alias review before unblocking', async t => {
  const past = '2000-01-01';
  const future = '2999-01-01';
  const active = { starts_on: past, eligible_on: future };
  const expired = { starts_on: past, eligible_on: '2001-01-01' };
  const unknown = { starts_on: past, eligible_on: null };
  const rows = [active, expired, unknown, { starts_on: future }, { ...active, cleared_at: past }];
  const { client, calls } = await fixture(t, true, null, { employer_cooldowns: [rows, [active], [unknown], [expired]] });
  const list = await client.callTool({ name: 'list_employer_cooldowns', arguments: {} });
  assert.deepEqual(JSON.parse(list.content[0].text).map(row => row.state),
    ['active', 'expired', 'unknown_end', 'scheduled', 'cleared']);
  for (const state of ['active', 'unknown_end', 'review_required']) {
    const response = await client.callTool({ name: 'check_employer_cooldown', arguments: { company: 'Atlas' } });
    const value = JSON.parse(response.content[0].text);
    assert.equal(value.state, state);
    assert.equal(value.blocked, true);
  }
  assert.deepEqual(calls.filter(([method]) => method === 'rpc'),
    [['rpc', 'cooldown_needs_review', { owner_id: 'user-a', company: 'Atlas' }]]);
});
