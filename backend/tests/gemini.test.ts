import test from 'node:test';
import assert from 'node:assert/strict';
import { explainTopic } from '../src/services/gemini';

test('Gemini only receives fixed topics and a server-side header', async () => {
  const answer = 'Income adds to cash flow while expenses reduce it.';
  const mock: typeof fetch = async (url, options) => {
    assert.ok(String(url).endsWith(':generateContent'));
    assert.equal(new Headers(options?.headers).get('x-goog-api-key'), 'mock-key');
    assert.match(String(options?.body), /total income and expenses/);
    assert.doesNotMatch(String(options?.body), /mock-key|workspaceId|merchant|amountMinor/);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: answer }] } }] });
  };
  assert.equal(await explainTopic('totals', 'mock-key', mock), answer);
});

test('Gemini fails closed when disabled, rate limited, unavailable or returning figures', async () => {
  let calls = 0;
  const blocked = async () => { calls++; return new Response(null, { status: 429 }); };
  assert.equal(await explainTopic('totals', '', blocked), null);
  assert.equal(await explainTopic('my private question', 'mock-key', blocked), null);
  assert.equal(calls, 0);
  assert.equal(await explainTopic('totals', 'mock-key', blocked), null);
  assert.equal(calls, 1);
  assert.equal(await explainTopic('totals', 'mock-key', async () => { throw new Error('timeout'); }), null);
  assert.equal(await explainTopic('totals', 'mock-key', async () => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Spend 500' }] } }],
  })), null);
});
