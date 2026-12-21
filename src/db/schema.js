// Every database table, in the order it was added. Forge remembers by name which
// entries a site has already run, so add new ones at the end and never edit,
// rename or reorder one that was deployed (docs/decisions/tables-per-phase.md).
//
// Forge SQL has no foreign keys: src/db/network.js keeps the tables consistent.
// The *_key columns hold matchKey() of the text next to them, so the database
// itself refuses the same name or reference in other capitals or spacing.
// `demo` only tells the demo remover what to delete. Nothing else may read it. Notices
// do not use it: they go with their ticket (docs/decisions/demo-data.md).
export const MIGRATIONS = [
  ['v001_sites', `CREATE TABLE IF NOT EXISTS sites (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    name_key VARCHAR(255) NOT NULL,
    time_zone VARCHAR(100) NOT NULL,
    allowed_from INT NOT NULL,
    allowed_to INT NOT NULL,
    demo BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (name_key)
  )`],
  ['v002_parts', `CREATE TABLE IF NOT EXISTS parts (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    name_key VARCHAR(255) NOT NULL,
    ref VARCHAR(100),
    kind VARCHAR(20) NOT NULL,
    demo BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (name_key)
  )`],
  ['v003_circuits', `CREATE TABLE IF NOT EXISTS circuits (
    id VARCHAR(36) PRIMARY KEY,
    site_id VARCHAR(36) NOT NULL,
    carrier VARCHAR(100) NOT NULL,
    ref VARCHAR(100) NOT NULL,
    match_key VARCHAR(255) NOT NULL,
    demo BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (match_key)
  )`],
  // `source` says who linked them: 'manual' (a person) or 'inferred' (phase 9).
  ['v004_circuit_parts', `CREATE TABLE IF NOT EXISTS circuit_parts (
    circuit_id VARCHAR(36) NOT NULL,
    part_id VARCHAR(36) NOT NULL,
    source VARCHAR(10) NOT NULL DEFAULT 'manual',
    PRIMARY KEY (circuit_id, part_id)
  )`],
  // No site_id means the freeze covers every site.
  ['v005_freezes', `CREATE TABLE IF NOT EXISTS freezes (
    id VARCHAR(36) PRIMARY KEY,
    site_id VARCHAR(36),
    start_utc BIGINT NOT NULL,
    end_utc BIGINT NOT NULL,
    reason VARCHAR(100) NOT NULL,
    demo BOOLEAN NOT NULL DEFAULT FALSE
  )`],
  // `notice` is the whole notice as JSON; the other columns are only for searching.
  // A notice that waits for a person has no maintenance_key, so it can never take the
  // place of the accepted one.
  ['v006_notices', `CREATE TABLE IF NOT EXISTS notices (
    id VARCHAR(100) PRIMARY KEY,
    maintenance_key VARCHAR(255),
    reference_key VARCHAR(255),
    issue_key VARCHAR(100) NOT NULL,
    needs_review BOOLEAN NOT NULL,
    end_utc BIGINT,
    notice MEDIUMTEXT NOT NULL,
    demo BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (maintenance_key)
  )`],
  // What each ticket did to a notice, and what the notice said before.
  ['v007_notice_history', `CREATE TABLE IF NOT EXISTS notice_history (
    notice_id VARCHAR(100) NOT NULL,
    issue_key VARCHAR(100) NOT NULL,
    change_type VARCHAR(20) NOT NULL,
    old_start_utc BIGINT,
    old_end_utc BIGINT,
    old_status VARCHAR(20),
    at_utc BIGINT NOT NULL,
    PRIMARY KEY (notice_id, issue_key, change_type)
  )`],
  // `incident` is JSON: { siteIds, circuitIds, linked } (src/db/incidents.js).
  ['v008_incidents', `CREATE TABLE IF NOT EXISTS incidents (
    issue_key VARCHAR(100) PRIMARY KEY,
    created_utc BIGINT NOT NULL,
    incident MEDIUMTEXT NOT NULL
  )`],
  // Two lines that a person said share nothing, so they are never suggested again.
  ['v009_dismissed_pairs', `CREATE TABLE IF NOT EXISTS dismissed_pairs (
    circuit_a VARCHAR(36) NOT NULL,
    circuit_b VARCHAR(36) NOT NULL,
    PRIMARY KEY (circuit_a, circuit_b)
  )`],
  // `circuit_ids` is a JSON list. The times of a change stay in Jira (src/db/changes.js).
  ['v010_changes', `CREATE TABLE IF NOT EXISTS changes (
    issue_key VARCHAR(100) PRIMARY KEY,
    circuit_ids MEDIUMTEXT NOT NULL
  )`],
];
