// Every database table, in the order it was added. Forge remembers by name which
// entries a site has already run, so add new ones at the end and never edit,
// rename or reorder one that was deployed (docs/decisions/tables-per-phase.md).
//
// Forge SQL has no foreign keys: src/db/network.js keeps the tables consistent.
// The *_key columns hold matchKey() of the text next to them, so the database
// itself refuses the same name or reference in other capitals or spacing.
// `demo` only tells the demo remover what to delete. Nothing else may read it.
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
];
