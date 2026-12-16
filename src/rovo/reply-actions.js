// What the Rovo agent can do with a carrier's reply: have the offered times tested, and
// save the answer as a draft. The AI finds the offers; src/core/offers.js judges them.
import api from '@forge/api';
import { checkOffers, fromOption, isSameTime } from '../core/offers.js';
import { maintenanceName } from '../core/outcome-text.js';
import { whyNotMovable } from '../core/safe-window.js';
import { findByTicket } from '../db/notices.js';
import { loadPortfolio } from '../db/portfolio.js';
import { readLatestReply, readTicket } from '../ingest/jira.js';
import { saveDraft as saveDraftToTicket } from '../ingest/save-draft.js';
import { NO_TICKET, openTicket, whyNotReady } from './open-ticket.js';

// The one maintenance of this ticket that can still move: { portfolio, window }, or { note }.
async function findWork(issueKey, now) {
  const [items, portfolio] = await Promise.all([findByTicket(issueKey), loadPortfolio()]);
  const windows = items.map(({ id }) => portfolio.windows.find((window) => window.id === id))
    .filter((window) => !whyNotMovable(window, now));
  if (windows.length === 1) return { portfolio, window: windows[0] };
  return {
    note: windows.length === 0
      ? 'This ticket has no planned maintenance that can still move. If a notice waits for a person, check it in the Totality panel first.'
      : `This ticket has several maintenances: ${windows.map(maintenanceName).join(', ')}. Use the timeline on the Totality page to move one of them.`,
  };
}

export async function checkTimes(payload) {
  const issueKey = openTicket(payload);
  if (!issueKey) return { ticket: null, note: NO_TICKET };
  const note = await whyNotReady();
  if (note) return { ticket: issueKey, note };
  await readTicket(issueKey, api.asUser()); // Fails when this person may not see the ticket.

  const now = Date.now();
  const work = await findWork(issueKey, now);
  if (work.note) return { ticket: issueKey, note: work.note };
  const offers = [payload.offer_1, payload.offer_2, payload.offer_3, payload.offer_4].filter((offer) => offer?.trim());
  // The reply is read again here, so quotes are checked against what the carrier really wrote.
  const reply = offers.length > 0 ? await readLatestReply(issueKey, api.asUser()) : null;
  return {
    ticket: issueKey,
    maintenance: maintenanceName(work.window),
    ...checkOffers(work.portfolio, work.window.id, { offers, timeZone: payload.time_zone }, reply?.text ?? '', now),
  };
}

export async function saveDraft(payload) {
  const issueKey = openTicket(payload);
  if (!issueKey) return { ok: false, message: NO_TICKET };
  const slot = fromOption(payload.option);
  if (!slot || !isSameTime(payload.time, slot)) {
    return { ok: false, message: 'The option and the time in words must both be copied from check-times, and belong together.' };
  }
  const note = await whyNotReady();
  if (note) return { ok: false, message: note };
  const work = await findWork(issueKey, Date.now());
  if (work.note) return { ok: false, message: work.note };
  // It tests the time again: the network may have changed since the agent asked.
  return saveDraftToTicket({ windowId: work.window.id, ...slot });
}
