#!/usr/bin/env node
/**
 * Create a new feature in a project.
 * Usage: ./create-feature.js <project-slug> <name> [description] [--guidance <markdown> | --guidance-file <file.md>] [--user-roles <uuid,...>] [--instance <name>]
 */
const cli = require("../lib/cli");

const args = process.argv.slice(2);
// Positionals end at the first flag, so flag values are not read as a description.
const firstFlag = args.findIndex((a) => a.startsWith("--"));
const [slug, name, description] = cli.positionals(
  firstFlag < 0 ? args : args.slice(0, firstFlag),
);

if (!slug || !name) {
  cli.usage(
    "Usage: ./create-feature.js <project-slug> <name> [description] [--guidance <markdown> | --guidance-file <file.md>] [--user-roles <uuid,...>]",
    'Example: ./create-feature.js spechub "User authentication" "Login and registration flows"',
  );
}

cli.run(async () => {
  const fields = cli.featureBody(cli.parseFlags(args));
  const client = await cli.createClient();
  const project = await cli.resolveProjectSlug(client, slug);

  const body = { projectId: project.id, name, ...fields };
  if (description) body.description = description;

  const res = await client.post("/api/v1/feature", body);
  const created = res.data.data;

  console.log("\nFeature created successfully!\n");
  console.log(`  Name: ${created.name}`);
  console.log(`  ID:   ${created.id}`);
  if (created.description) console.log(`  Description: ${created.description}`);
  cli.printWebUrl(created);
});
