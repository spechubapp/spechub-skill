#!/usr/bin/env node
/**
 * Start regenerating a feature's AI-generated overview. It runs in the
 * background for a minute or two and replaces the stored overview. REQ 9.10
 * Usage: ./refresh-feature-overview.js <feature-uuid> [--instance <name>]
 *
 * SpecHub also refreshes overviews by itself soon after a feature or its
 * requirements change, so this is rarely needed after an edit.
 */
const cli = require("../lib/cli");

const [featureId] = cli.positionals(process.argv.slice(2));

if (!featureId) {
  cli.usage(
    "Usage: ./refresh-feature-overview.js <feature-uuid>",
    "Example: ./refresh-feature-overview.js 123e4567-e89b-12d3-a456-426614174000",
  );
}

cli.run(async () => {
  const client = await cli.createClient();
  await client.post(`/api/v1/feature/${featureId}/overview/refresh`);
  console.log(
    "\nOverview refresh started. It takes a minute or two; get-feature.js shows whether it is still refreshing.\n",
  );
});
