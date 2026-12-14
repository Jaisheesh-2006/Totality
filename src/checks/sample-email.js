// A made-up free-text notice with known answers, used to check AI reading.
export const SAMPLE_EMAIL = `Hello,

Bluepeak Telecom needs to replace a damaged fibre section near Pune. Our crew
will begin at 11:30 PM on Tuesday 15 December 2026 and expects to be done by
3:30 AM the following morning. All times are India time (Asia/Kolkata).

While we work, your circuit BP-PUN-7741 will be completely unavailable.
Please quote CHG-55120 if you contact us.

Bluepeak Network Operations`;

export const SAMPLE_EXPECTED = {
  circuitRefs: ['BP-PUN-7741'],
  start: Date.UTC(2026, 11, 15, 18, 0),
  end: Date.UTC(2026, 11, 15, 22, 0),
};
