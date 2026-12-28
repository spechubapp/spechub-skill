#!/usr/bin/env node
/**
 * Export complete requirement detail as a Markdown checklist grouped by
 * feature, for reconciling requirements against an implementation. REQ 8.8
 * Usage: ./export-requirements.js <project-slug> [filters] [--evidence] [--output <file.md>] [--instance <name>]
 *
 * Filters (as list-requirements.js):
 *   --feature <uuid>            Filter by feature
 *   --epic <uuid>               Filter by epic
 *   --release <uuid>            Filter by release
 *   --secondary-feature <uuid>  Filter by secondary feature
 *   --refs <1.2,3.4>            Filter by fully qualified refs (integers only)
 *   --include-deprecated        Include deprecated requirements
 *   --quality 1|2|3|unevaluated  Filter by precision: 1 Vague, 2 Could be more
 *                               precise, 3 Precise, unevaluated awaiting a score
 *
 * --evidence adds each requirement's failed precision checks and suggestion, and
 * its drift check's reasons and files, as get-requirement.js shows them.
 * REQ 8.22
 */
const fs = require("fs");
const cli = require("../lib/cli");

const DETAIL_CONCURRENCY = 8;

const args = process.argv.slice(2);
const [slug] = cli.positionals(args);

if (!slug) {
  cli.usage(
    "Usage: ./export-requirements.js <project-slug> [--feature <uuid>] [--epic <uuid>] [--release <uuid>] [--refs <1.2,3.4>] [--quality 1|2|3|unevaluated] [--include-deprecated] [--evidence] [--output <file.md>]",
  );
}

/** Map items through an async function with at most `limit` in flight. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

/** Numeric sort key for a "feature.requirement" ref. */
function refKey(ref) {
  return String(ref || "")
    .split(".")
    .map(Number);
}

function compareRefs(a, b) {
  const [a1, a2] = refKey(a.fullyQualifiedRef);
  const [b1, b2] = refKey(b.fullyQualifiedRef);
  return a1 - b1 || a2 - b2;
}

function link(text, url) {
  return url ? `[${text}](${url})` : text;
}

/** Lines of a titled bullet list, or none without items. */
function bulletSection(title, items) {
  if (items.length === 0) return [];
  return ["", `${title}:`, "", ...items.map((item) => `- ${item}`)];
}

function renderRequirement(r, releases, { evidence }) {
  const release = releases.get(r.releaseId);
  const meta = [
    r.requirementType,
    `status ${r.status}`,
    release
      ? `release ${release.name}${release.shipped ? " (shipped)" : ""}`
      : "no release",
  ];
  if (r.businessCritical) meta.push("business critical");
  const precision = cli.precisionSummary(r.quality);
  if (precision) meta.push(`precision ${precision}`);
  const drift = cli.driftSummary(r.alignment);
  if (drift) meta.push(`drift check ${drift}`);

  const lines = [
    `### ${link(`REQ ${r.fullyQualifiedRef}`, r.webUrl)}`,
    "",
    `_${meta.join(" · ")}_`,
    "",
    r.description,
  ];
  // REQ 8.9
  if (r.replacement)
    lines.push(
      "",
      `Replaced by: ${link(r.replacement.name, r.replacement.url)}`,
    );
  if (r.notes) lines.push("", "Notes:", "", r.notes);
  if (r.acceptanceCriteria)
    lines.push("", "Acceptance criteria:", "", r.acceptanceCriteria);
  if (r.source) lines.push("", `Source: ${r.source}`);
  if (evidence) {
    const source = cli.driftSource(r.alignment);
    lines.push(
      ...bulletSection("Precision checks", cli.qualityEvidence(r.quality)),
      ...bulletSection(
        `Drift check evidence${source ? ` (${source})` : ""}`,
        cli.driftEvidence(r.alignment),
      ),
    );
  }
  return lines.join("\n");
}

cli.run(async () => {
  const flags = cli.parseFlags(args, 1);
  const evidence = cli.bool(flags.evidence);
  const client = await cli.createClient();
  const project = await cli.resolveProjectSlug(client, slug);

  const params = cli.buildBody(flags, {
    feature: "featureId",
    epic: "epicId",
    release: "releaseId",
    "secondary-feature": "secondaryFeatureId",
    refs: "refs",
    quality: "quality", // REQ 8.17
    "include-deprecated": { key: "includeDeprecated", transform: cli.bool },
  });
  params.projectId = project.id;

  const [items, features, releaseList] = await Promise.all([
    cli.fetchAll(client, "/api/v1/requirement", { ...params, detail: true }),
    cli.fetchAll(client, "/api/v1/feature", { projectId: project.id }),
    cli.fetchAll(client, "/api/v1/release", { projectId: project.id }),
  ]);
  if (items.length === 0) return console.log("No requirements found.");

  // An instance that predates `detail=true` ignores it and lists items
  // without `created`, notes, or acceptance criteria, so read each detail.
  // REQ 8.20
  const requirements =
    items[0].created !== undefined
      ? items
      : await mapLimit(items, DETAIL_CONCURRENCY, (r) =>
          client
            .get(`/api/v1/requirement/${r.id}`)
            .then((res) => res.data.data),
        );
  requirements.sort(compareRefs);

  const releases = new Map(releaseList.map((r) => [r.id, r]));
  const featuresById = new Map(features.map((f) => [f.id, f]));
  const byFeature = new Map();
  for (const r of requirements) {
    if (!byFeature.has(r.featureId)) byFeature.set(r.featureId, []);
    byFeature.get(r.featureId).push(r);
  }

  const sections = [
    `# Requirements: ${project.name}`,
    "",
    `${requirements.length} requirement(s) in ${byFeature.size} feature(s).`,
  ];
  for (const [featureId, group] of byFeature) {
    const f = featuresById.get(featureId);
    const title = f ? `${f.ref}. ${f.name}` : `Feature ${featureId}`;
    sections.push("", `## ${link(title, f?.webUrl)}`);
    if (f?.description) sections.push("", f.description);
    for (const r of group)
      sections.push("", renderRequirement(r, releases, { evidence }));
  }
  const markdown = `${sections.join("\n")}\n`;

  if (flags.output && flags.output !== true) {
    fs.writeFileSync(flags.output, markdown);
    console.log(
      `✓ Saved ${requirements.length} requirement(s) to ${flags.output}`,
    );
  } else {
    console.log(markdown);
  }
});
