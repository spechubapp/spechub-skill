/**
 * Shared CLI helpers for the SpecHub skill scripts.
 *
 * This module centralises the boilerplate every script needs — loading .env,
 * parsing flags, printing usage, wrapping the async entrypoint with a uniform
 * error handler, and rendering markdown context endpoints. Scripts still make
 * their own explicit, direct API calls; only the repetitive plumbing lives here.
 *
 * A typical script looks like:
 *
 *   const cli = require('../lib/cli');
 *   const args = process.argv.slice(2);
 *   const [slug, name] = args;
 *   if (!slug || !name) cli.usage('./create-x.js <project-slug> <name> [description]');
 *
 *   cli.run(async () => {
 *     const client = await cli.createClient();
 *     const project = await cli.resolveProjectSlug(client, slug);
 *     const res = await client.post('/api/v1/x', { projectId: project.id, name });
 *     console.log('Created', res.data.data.id);
 *   });
 */

const path = require("path");
const fs = require("fs");

// Load .env once, for every script that requires this module.
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const api = require("./api-client");

// ---------------------------------------------------------------------------
// Argument parsing
// ---------------------------------------------------------------------------

/**
 * Parse `--flag value` and boolean `--flag` options out of an argv slice.
 * A flag is treated as boolean (value `true`) when it is the last argument or
 * is immediately followed by another `--flag`.
 *
 * @param {string[]} args    argv slice (already stripped of --instance)
 * @param {number} [start=0] index to start scanning from (skip positionals)
 * @returns {Object<string, string|true>}
 */
function parseFlags(args, start = 0) {
  const flags = {};
  for (let i = start; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = args[i + 1];
    if (next === undefined || next.startsWith("--")) {
      flags[key] = true;
    } else {
      flags[key] = next;
      i++;
    }
  }
  return flags;
}

/** Positional (non-flag) arguments, in order. */
function positionals(args) {
  return args.filter((a) => !a.startsWith("--"));
}

/** Interpret a flag value as a boolean (`true` string or bare boolean flag). */
function bool(value) {
  return value === true || value === "true";
}

/** Interpret a `--shipped-date` value: `YYYY-MM-DD`, or `none` for null. REQ 9.7 */
function shippedDate(value) {
  if (value === "none") return null;
  // A date that rolls over, such as 2024-02-31, does not round-trip.
  const date = new Date(`${value}T00:00:00Z`);
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    abort("--shipped-date must be a YYYY-MM-DD date or none");
  return value;
}

/**
 * Split a long description into a 300-character description and notes overflow.
 * Requirements in SpecHub have a 300-character limit on the description field.
 * When a description is longer, this helper truncates it at a sensible break
 * point and returns the remainder to be appended to the notes field.
 *
 * @param {string} description - The full description text
 * @param {string} [existingNotes] - Existing notes to preserve
 * @returns {{ description: string, notes: string|undefined }} - Truncated description and combined notes
 */
function splitDescription(description, existingNotes = "") {
  const MAX_LENGTH = 300;

  if (description.length <= MAX_LENGTH) {
    return { description, notes: existingNotes || undefined };
  }

  // Find a good break point: prefer end of sentence, then end of word
  let breakPoint = MAX_LENGTH;

  // Look for sentence ending within the first 300 chars
  const sentenceEnd = description.slice(0, MAX_LENGTH).lastIndexOf(". ");
  if (sentenceEnd > MAX_LENGTH * 0.6) {
    breakPoint = sentenceEnd + 1; // Include the period
  } else {
    // Look for last space to avoid breaking mid-word
    const lastSpace = description.slice(0, MAX_LENGTH).lastIndexOf(" ");
    if (lastSpace > MAX_LENGTH * 0.7) {
      breakPoint = lastSpace;
    }
  }

  const truncatedDesc = description.slice(0, breakPoint).trim();
  const overflow = description.slice(breakPoint).trim();

  // Combine overflow with existing notes
  const combinedNotes = existingNotes
    ? `${overflow}\n\n${existingNotes}`
    : overflow;

  return {
    description: truncatedDesc,
    notes: combinedNotes,
  };
}

// The sentence structure of each formulation type, as the
// requirement-authoring guide words it and SpecHub's bootstrap checks it.
const CONSTRAINT_VERB = "(?:prevents|requires|limits|never|does not)\\b";
const FORMULATIONS = {
  simple: new RegExp(`^The application\\s+(?!${CONSTRAINT_VERB})\\S`, "i"),
  "user-role-capability": /^(?!The application\b|When\b|If\b).+\s+can\s+\S/i,
  "event-triggered": /^When\s+.+,\s+the application\s+\S/i,
  constraint: new RegExp(
    `^(?:The application\\s+${CONSTRAINT_VERB}\\s+\\S|(?!The application\\b|When\\b|If\\b).+\\s+cannot\\s+\\S)`,
    "i",
  ),
  "state-based": /^If\s+.+,\s+the application\s+\S/i,
};

/** Check the declared formulation and its canonical sentence structure. */
function validateRequirementFormulation(description, formulation) {
  const key = String(formulation || "").toLowerCase();
  if (!Object.hasOwn(FORMULATIONS, key)) {
    abort(
      `--formulation must be one of: ${Object.keys(FORMULATIONS).join(", ")}`,
    );
  }
  if (!FORMULATIONS[key].test(description.trim())) {
    abort(
      `description does not follow the canonical ${key} structure; see ./scripts/get-guide.js requirement-authoring`,
    );
  }
  return key;
}

/** Abort when the requirement belongs to a shipped release. */
async function abortIfShipped(client, requirement, advice) {
  if (!requirement.releaseId) return;
  const res = await client.get(`/api/v1/release/${requirement.releaseId}`);
  if (res.data.data.shipped) {
    abort(
      `requirement ${requirement.fullyQualifiedRef} belongs to a shipped release; ${advice}`,
    );
  }
}

/**
 * Resolve the epic, feature, or requirement whose external references a script
 * reads or writes, from `<epic|feature> <uuid>` or
 * `requirement [<project>] <ref-or-uuid>` positionals. A requirement ref needs
 * the project; a requirement UUID does not.
 *
 * @returns {Promise<{ kind: string, id: string, label: string }>}
 */
async function resolveReferenceParent(client, [kind, first, second]) {
  if (kind === "epic" || kind === "feature") {
    if (!first || !api.isUuid(first)) abort(`${kind} must be a UUID`);
    return { kind, id: first, label: `${kind} ${first}` };
  }
  if (kind !== "requirement") {
    abort("parent must be one of: epic, feature, requirement");
  }
  const refOrId = second || first;
  if (!refOrId) abort("requirement needs a ref or UUID");
  if (!second && !api.isUuid(first)) {
    abort("a requirement ref needs the project: requirement <project> <ref>");
  }
  if (!second) return { kind, id: first, label: `requirement ${first}` };
  const project = await api.resolveProjectSlug(client, first);
  const requirement = await api.resolveRequirement(client, project.id, refOrId);
  return {
    kind,
    id: requirement.id,
    label: `REQ ${requirement.fullyQualifiedRef}`,
  };
}

/** Print an external reference as an indented block. */
function printReference(ref, indent = "  ") {
  console.log(`${indent}${ref.name} [${ref.type}]`);
  console.log(`${indent}  URL:   ${ref.url}`);
  if (ref.notes) console.log(`${indent}  Notes: ${ref.notes}`);
  if (ref.github) {
    const gh = ref.github;
    const number = gh.number ? ` #${gh.number}` : "";
    console.log(
      `${indent}  GitHub ${gh.kind}${number}: ${gh.title} (${gh.status})`,
    );
  }
  console.log(`${indent}  ID:    ${ref.id}`);
}

/**
 * Read a comment body from exactly one of a text argument or a file path,
 * trimming trailing whitespace. Aborts when the body is empty.
 */
function readCommentBody(text, file) {
  const body =
    file !== undefined
      ? fs.readFileSync(file, "utf8").replace(/\s+$/, "")
      : text;
  if (!body) abort("the comment body is empty");
  return body;
}

/**
 * Add a comment to a requirement, optionally as a reply to one of its journal
 * entries, and return the created comment. REQ 19.1, REQ 19.3
 */
async function addComment(client, requirementId, body, journalEntryId) {
  const payload = { requirementId, body };
  if (journalEntryId) payload.journalEntryId = journalEntryId;
  const res = await client.post("/api/v1/comment", payload);
  return res.data.data;
}

/** Print a comment as an indented block, with its body when asked. */
function printComment(comment, { body = false, indent = "  " } = {}) {
  console.log(`${indent}ID:      ${comment.id}`);
  console.log(`${indent}Created: ${comment.created}`);
  printWebUrl(comment, indent);
  if (body) {
    console.log("");
    for (const line of comment.body.split("\n"))
      console.log(`${indent}${line}`);
  }
}

function wrap(value, width = 58) {
  const lines = [];
  for (const paragraph of String(value || "").split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      if (line && line.length + word.length + 1 > width) {
        lines.push(line);
        line = "";
      }
      line += (line ? " " : "") + word;
    }
    lines.push(line);
  }
  return lines;
}

/** Print two texts in side-by-side columns under the given headings. */
function printComparison(leftLabel, left, rightLabel, right) {
  const leftLines = wrap(left);
  const rightLines = wrap(right);
  console.log(`${leftLabel.padEnd(60)} | ${rightLabel}`);
  console.log(`${"-".repeat(60)}-+-${"-".repeat(60)}`);
  for (let i = 0; i < Math.max(leftLines.length, rightLines.length); i++) {
    console.log(`${(leftLines[i] || "").padEnd(60)} | ${rightLines[i] || ""}`);
  }
}

/** Print a response URL when SpecHub provides one. */
function printWebUrl(item, indent = "  ") {
  if (item?.webUrl) console.log(`${indent}URL: ${item.webUrl}`);
}

// Users see a requirement's quality score as its precision.
const PRECISION_LABELS = {
  1: "Vague",
  2: "Could be more precise",
  3: "Precise",
};

const ALIGNMENT_LABELS = {
  not_aligned: "Not aligned",
  aligned_untested: "Aligned, untested",
  aligned_tested: "Aligned, tested",
  unverifiable: "Unverifiable",
};

/**
 * One-line precision of a requirement's `quality`, e.g. "Vague (1)", or null
 * when the project doesn't score it.
 */
function precisionSummary(quality) {
  if (!quality) return null;
  if (quality.state !== "scored" || !quality.score) return "pending";
  return `${PRECISION_LABELS[quality.score] || "Score"} (${quality.score})`;
}

/**
 * One-line drift check result of a requirement's or entity's `alignment`, or
 * null when it isn't checked.
 */
function driftSummary(alignment) {
  if (!alignment) return null;
  if (alignment.state !== "checked" || !alignment.result) return "pending";
  return ALIGNMENT_LABELS[alignment.result] || alignment.result;
}

/** Failed precision checks, the suggestion, and what only the team can decide. */
function qualityEvidence(quality) {
  if (!precisionSummary(quality)) return [];
  const lines = (quality.checks || [])
    .filter((check) => !check.pass)
    .map((c) => `✗ ${c.label}${c.reason ? `: ${c.reason}` : ""}`);
  if (quality.suggestion) lines.push(`Suggestion: ${quality.suggestion}`);
  if (quality.canImproveAutomatically === false)
    lines.push(
      `Needs the team: ${quality.manualImprovementReason || "improve by hand"}`,
    );
  return lines;
}

/** The repository and commit a drift check read, or "". */
function driftSource(alignment) {
  return [alignment?.repository, alignment?.commit?.slice(0, 12)]
    .filter(Boolean)
    .join(" @ ");
}

/** A drift check's reasons, cited files, and repository error. */
function driftEvidence(alignment) {
  if (!driftSummary(alignment)) return [];
  const lines = [];
  if (alignment.reason) lines.push(alignment.reason);
  if (alignment.testReason) lines.push(`Tests: ${alignment.testReason}`);
  for (const file of alignment.files || [])
    lines.push(`${file.role}: ${file.url || file.path}`);
  if (alignment.repositoryError)
    lines.push(`Repository error: ${alignment.repositoryError}`);
  return lines;
}

/** Print a requirement's precision score with its checks and suggestion. */
function printQuality(quality) {
  const summary = precisionSummary(quality);
  if (!summary) return;
  console.log(`\nPrecision:   ${summary}`);
  for (const line of qualityEvidence(quality)) console.log(`  ${line}`);
}

/** Print a requirement's or entity's drift check result with its evidence. */
function printAlignment(alignment) {
  const summary = driftSummary(alignment);
  if (!summary) return;
  const source = driftSource(alignment);
  console.log(`\nDrift check: ${summary}${source ? ` (${source})` : ""}`);
  for (const line of driftEvidence(alignment)) console.log(`  ${line}`);
}

/**
 * Abort when a script is given the --test-coverage flag, which SpecHub 1.29
 * removed: the drift check now reports test coverage.
 */
function rejectTestCoverage(flags) {
  if (flags["test-coverage"] !== undefined) {
    abort(
      "--test-coverage is no longer supported: SpecHub 1.29 removed the field and reports test coverage in the drift check",
    );
  }
}

/**
 * Feature body fields from --guidance or --guidance-file and --user-roles
 * (comma-separated user role UUIDs, or none). Aborts on --notes and --source,
 * which SpecHub 1.33 replaced with guidance. REQ 9.9, REQ 9.11
 */
function featureBody(flags) {
  if (flags.notes !== undefined || flags.source !== undefined)
    abort(
      "--notes and --source are no longer supported: SpecHub 1.33 replaced them with --guidance",
    );
  const { guidance, "guidance-file": file, "user-roles": roles } = flags;
  if (guidance !== undefined && file !== undefined)
    abort("give --guidance or --guidance-file, not both");
  if (guidance === true || file === true)
    abort("--guidance needs text and --guidance-file needs a path");
  if (roles === true)
    abort("--user-roles needs comma-separated user role UUIDs, or none");

  const body = {};
  if (guidance !== undefined) body.guidance = guidance;
  if (file !== undefined)
    body.guidance = fs.readFileSync(file, "utf8").trimEnd();
  if (roles !== undefined)
    body.userRoleIds =
      roles === "none" ? [] : roles.split(",").map((id) => id.trim());
  return body;
}

// ---------------------------------------------------------------------------
// Body building
// ---------------------------------------------------------------------------

/**
 * Build a JSON request body from parsed flags using a declarative spec.
 *
 * The spec maps a flag name to either:
 *   - a string   → body key (value copied verbatim)
 *   - an object  → { key, transform? } where transform(value) => bodyValue
 *
 * Only flags that were actually provided are included, so this is safe for
 * partial PATCH bodies. Example:
 *
 *   buildBody(flags, {
 *     name: 'name',
 *     'business-critical': { key: 'businessCritical', transform: cli.bool },
 *   });
 *
 * @param {Object} flags
 * @param {Object<string, string|{key:string, transform?:Function}>} spec
 */
function buildBody(flags, spec) {
  const body = {};
  for (const [flag, def] of Object.entries(spec)) {
    if (flags[flag] === undefined) continue;
    const key = typeof def === "string" ? def : def.key;
    const raw = flags[flag];
    body[key] =
      typeof def === "object" && def.transform ? def.transform(raw) : raw;
  }
  return body;
}

// ---------------------------------------------------------------------------
// Output / control flow
// ---------------------------------------------------------------------------

/** Print usage lines to stderr and exit with status 1. */
function usage(...lines) {
  for (const line of lines) console.error(line);
  process.exit(1);
}

/** Print an error message and exit with status 1. */
function abort(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

/**
 * Run an async entrypoint with the uniform SpecHub error handler
 * (surfaces RFC 9457 `detail`, falling back to the raw message).
 */
function run(main) {
  main().catch((err) => {
    console.error("Error:", err.response?.data?.detail || err.message);
    process.exit(1);
  });
}

/**
 * Fetch a `text/markdown` context endpoint, optionally save it to a file, and
 * print it. Used by the get-*-context scripts.
 *
 * @param {import('axios').AxiosInstance} client
 * @param {string} path    e.g. '/api/v1/feature/context'
 * @param {Object} params  query params e.g. { featureId }
 * @param {{ title: string, outputFile?: string }} opts
 * @returns {Promise<string>} the markdown
 */
async function printContext(client, path, params, { title, outputFile }) {
  const markdown = await api.getContext(client, path, params);
  if (outputFile) {
    fs.writeFileSync(outputFile, markdown);
    console.log(`✓ Saved to ${outputFile}\n`);
  }
  console.log(`=== ${title} ===\n`);
  console.log(markdown);
  return markdown;
}

module.exports = {
  // re-exported API helpers so scripts require a single module
  createClient: api.createClient,
  getAccessToken: api.getAccessToken,
  fetchAll: api.fetchAll,
  getContext: api.getContext,
  isUuid: api.isUuid,
  listProjects: api.listProjects,
  resolveProjectSlug: api.resolveProjectSlug,
  resolveRequirement: api.resolveRequirement,
  resolveEntity: api.resolveEntity,
  // CLI helpers
  parseFlags,
  positionals,
  bool,
  shippedDate,
  buildBody,
  splitDescription,
  validateRequirementFormulation,
  abortIfShipped,
  resolveReferenceParent,
  printReference,
  readCommentBody,
  addComment,
  printComment,
  printComparison,
  printWebUrl,
  precisionSummary,
  driftSummary,
  qualityEvidence,
  driftSource,
  driftEvidence,
  printQuality,
  printAlignment,
  rejectTestCoverage,
  featureBody,
  usage,
  abort,
  run,
  printContext,
};
