/**
 * Vercel Function: the deployed game's AI gateway.
 *
 * The browser calls `/api/llm/v1/chat/completions`. This function adds the
 * OpenRouter key server-side and forwards the request, so the key never
 * reaches the page. Set these in Vercel → Project → Settings → Environment
 * Variables (NOT prefixed with VITE_, which would ship them to the browser):
 *
 *   OPENROUTER_API_KEY   your OpenRouter key
 *   AI_MODEL             e.g. nvidia/nemotron-3.5-super-vl:free
 *
 * It is locked to what the game sends: the model is fixed here, replies
 * are capped and requests must be small, so the endpoint is useless as
 * a general free proxy for your key. Any failure returns an error status,
 * and the game then falls back to its offline lines.
 */

export const config = { runtime: 'edge' };

const UPSTREAM = 'https://openrouter.ai/api/v1/chat/completions';
const MAX_MESSAGES = 4;
const MAX_CHARS_PER_MESSAGE = 2000;
/**
 * Room for the reply. Reasoning models spend tokens "thinking" first (a cap
 * of 120 left none for the answer), so allow more and ask for low effort.
 */
const MAX_TOKENS = 700;

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Validate the browser's request and build the upstream body, or return
 * null to reject it. Pure, for tests.
 */
export function buildUpstreamBody(input: unknown, model: string): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  const { messages, temperature } = input as { messages?: unknown; temperature?: unknown };
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) return null;

  const clean: ChatMessage[] = [];
  for (const m of messages) {
    if (!m || typeof m !== 'object') return null;
    const { role, content } = m as { role?: unknown; content?: unknown };
    if (role !== 'system' && role !== 'user' && role !== 'assistant') return null;
    if (typeof content !== 'string' || content.length === 0 || content.length > MAX_CHARS_PER_MESSAGE) return null;
    clean.push({ role, content });
  }

  const temp = typeof temperature === 'number' && temperature >= 0 && temperature <= 1.5 ? temperature : 0.7;
  return {
    model,
    messages: clean,
    temperature: temp,
    max_tokens: MAX_TOKENS,
    // OpenRouter: think briefly, and leave the thinking out of the reply.
    reasoning: { effort: 'low', exclude: true },
  };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'POST only' });

  const key = process.env.OPENROUTER_API_KEY;
  const model = process.env.AI_MODEL;
  if (!key || !model) return json(503, { error: 'AI not configured' });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return json(400, { error: 'bad JSON' });
  }
  const body = buildUpstreamBody(input, model);
  if (!body) return json(400, { error: 'request not allowed' });

  try {
    const upstream = await fetch(UPSTREAM, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        'X-Title': 'Decodify',
      },
      body: JSON.stringify(body),
    });
    // Pass the reply (or the upstream error status) straight through.
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch {
    return json(502, { error: 'upstream unreachable' });
  }
}
