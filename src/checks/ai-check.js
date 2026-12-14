// Check 2: does Forge AI turn a free-text email into usable, correct fields?
import { chat, list } from '@forge/llm';
import { buildMessages, checkReading, NOTICE_TOOL } from '../core/ai-notice.js';
import { SAMPLE_EMAIL, SAMPLE_EXPECTED } from './sample-email.js';

// Cheapest active model first: reading an email is a small job.
async function pickModel() {
  const { models } = await list();
  const active = models.filter(({ status }) => status === 'active');
  const model =
    active.find((candidate) => candidate.model === 'claude-haiku-5-5') ??
    active.find((candidate) => candidate.class === 'haiku') ??
    active[0];
  if (!model) throw new Error('No active AI model is available to this app');
  return model.model;
}

export async function checkAi() {
  const started = Date.now();
  const model = await pickModel();
  const response = await chat({
    model,
    messages: buildMessages(SAMPLE_EMAIL),
    tools: [NOTICE_TOOL],
    tool_choice: { type: 'function', function: { name: NOTICE_TOOL.function.name } },
    max_completion_tokens: 1500,
  });
  const choice = response.choices?.[0];
  const args = choice?.message?.tool_calls?.[0]?.function?.arguments;
  if (!args) {
    return { pass: false, detail: `${model} replied without structured fields (${choice?.finish_reason}).` };
  }
  const reading = typeof args === 'string' ? JSON.parse(args) : args;
  const notice = checkReading(SAMPLE_EMAIL, reading);

  const wrong = [...notice.problems];
  if (notice.start !== SAMPLE_EXPECTED.start) wrong.push('wrong start');
  if (notice.end !== SAMPLE_EXPECTED.end) wrong.push('wrong end');
  if (notice.circuitRefs.join() !== SAMPLE_EXPECTED.circuitRefs.join()) wrong.push('wrong circuit');
  if (notice.impact !== 'OUTAGE') wrong.push('wrong impact');

  const usage = response.usage?.total_tokens ? `, ${response.usage.total_tokens} tokens` : '';
  return {
    pass: wrong.length === 0,
    detail:
      wrong.length === 0
        ? `${model} read the circuit, start, end and impact correctly in ${Date.now() - started} ms${usage}.`
        : `${model} answered, but: ${wrong.join('; ')}. It said: ${JSON.stringify(reading).slice(0, 400)}`,
  };
}
