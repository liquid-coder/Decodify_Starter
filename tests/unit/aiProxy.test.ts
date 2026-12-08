import { describe, expect, it } from 'vitest';
import { buildUpstreamBody } from '../../api/llm/v1/chat/completions';

const MODEL = 'test/model:free';

describe('Vercel AI proxy', () => {
  it('forwards a normal game request with the server model and a short reply cap', () => {
    const body = buildUpstreamBody(
      { model: 'someone/expensive-model', messages: [{ role: 'user', content: 'hi' }], temperature: 0.9 },
      MODEL,
    );
    expect(body).toEqual({
      model: MODEL,
      messages: [{ role: 'user', content: 'hi' }],
      temperature: 0.9,
      max_tokens: 700,
      reasoning: { effort: 'low', exclude: true },
    });
  });

  it('rejects anything that is not a small chat request', () => {
    expect(buildUpstreamBody(null, MODEL)).toBeNull();
    expect(buildUpstreamBody({ messages: [] }, MODEL)).toBeNull();
    expect(buildUpstreamBody({ messages: [{ role: 'tool', content: 'x' }] }, MODEL)).toBeNull();
    expect(buildUpstreamBody({ messages: [{ role: 'user', content: 'x'.repeat(2001) }] }, MODEL)).toBeNull();
    expect(buildUpstreamBody({ messages: Array(5).fill({ role: 'user', content: 'x' }) }, MODEL)).toBeNull();
  });

  it('clamps odd temperatures to a safe default', () => {
    const body = buildUpstreamBody({ messages: [{ role: 'user', content: 'x' }], temperature: 99 }, MODEL);
    expect(body?.temperature).toBe(0.7);
  });
});
