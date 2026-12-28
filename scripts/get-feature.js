#!/usr/bin/env node
/**
 * Get a feature by ref (e.g. "12") or UUID, with its guidance, user roles, and
 * SpecHub's AI-generated overview: conflicts, gaps, open questions, and PRD.
 * REQ 8.21
 * Usage: ./get-feature.js <project-slug> <feature-ref-or-uuid> [--instance <name>]
 *
 * For the feature's requirements, use get-feature-context.js.
 */
const cli = require("../lib/cli");

const [projectSlug, refOrId] = cli.positionals(process.argv.slice(2));

if (!projectSlug || !refOrId) {
  cli.usage(
    "Usage: ./get-feature.js <project-slug> <feature-ref-or-uuid>",
    "Example: ./get-feature.js spechub 12",
  );
}

/** UUID of the feature with an integer ref, or abort. */
async function featureId(client, projectId, ref) {
  if (!/^\d+$/.test(ref))
    cli.abort("give a feature ref, such as 12, or a UUID");
  try {
    const res = await client.get("/api/v1/resolve", {
      params: { projectId, ref },
    });
    return res.data.data.id;
  } catch (err) {
    if (err.response?.status === 404)
      cli.abort(`feature with ref "${ref}" not found in project`);
    throw err;
  }
}

function printSection(title, lines) {
  if (lines.length === 0) return;
  console.log(`\n${title} (${lines.length}):`);
  for (const line of lines) console.log(`  - ${line}`);
}

const refs = (item) =>
  item.requirementRefs?.length
    ? ` (REQ ${item.requirementRefs.join(", REQ ")})`
    : "";

function printOverview(overview) {
  if (!overview) return console.log("\nOverview: none");
  const generated = overview.generatedAt
    ? `generated ${overview.generatedAt}`
    : "not generated yet";
  let refreshing = "";
  if (overview.refreshing)
    refreshing = overview.generatedAt
      ? "; refreshing now, so this is the previous version"
      : "; generating now";
  console.log(`\nOverview: ${generated}${refreshing}`);
  printSection(
    "Conflicts",
    (overview.conflicts || []).map(
      (c) =>
        `${c.summary}${refs(c)}${c.guidanceExcerpt ? `\n    Guidance: ${c.guidanceExcerpt}` : ""}`,
    ),
  );
  printSection(
    "Gaps",
    (overview.gaps || []).map(
      (g) => `${g.title}${refs(g)}${g.detail ? `\n    ${g.detail}` : ""}`,
    ),
  );
  printSection("Open questions", overview.openQuestions || []);
  if (overview.prdMarkdown) console.log(`\nPRD:\n\n${overview.prdMarkdown}`);
}

cli.run(async () => {
  const client = await cli.createClient();
  const project = await cli.resolveProjectSlug(client, projectSlug);
  const id = cli.isUuid(refOrId)
    ? refOrId
    : await featureId(client, project.id, refOrId);
  const [res, roles] = await Promise.all([
    client.get(`/api/v1/feature/${id}`),
    cli.fetchAll(client, "/api/v1/userrole", { projectId: project.id }),
  ]);
  const feature = res.data.data;

  console.log(`\n=== Feature ${feature.ref}: ${feature.name} ===\n`);
  console.log(`ID:          ${feature.id}`);
  if (feature.description) console.log(`Description: ${feature.description}`);
  cli.printWebUrl(feature, "");

  const names = new Map(roles.map((r) => [r.id, r.name]));
  const involved = (feature.userRoleIds || []).map(
    (roleId) => `${names.get(roleId) ?? "Unknown role"} (${roleId})`,
  );
  console.log(`User roles:  ${involved.join(", ") || "none"}`);
  console.log(
    feature.guidance
      ? `\nGuidance:\n\n${feature.guidance}`
      : "\nGuidance: none",
  );
  printOverview(feature.overview);
  console.log("");
});
