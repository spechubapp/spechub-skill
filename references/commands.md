# Commands and helpers

Run from the skill directory. Positional arguments come first; `--instance
<name>` may appear anywhere. `<project>` is a slug or UUID; `<ref-or-uuid>` is a
`fullyQualifiedRef` such as `1.23` or a UUID.

## Setup and instances

```bash
./scripts/add-instance.js                                           # interactive; PAT is hidden
./scripts/add-instance.js <name> --url <url> --pat-stdin [--default] < token-file
./scripts/list-instances.js
./scripts/use-instance.js <name>
./scripts/remove-instance.js <name>
./scripts/check-auth.js       # verify the PAT
./scripts/diagnose.js         # connection + auth diagnostics
```

## Repository links

```bash
./scripts/show-link.js <repo-path>        # nearest .spechub.json, matching instance, verified project
./scripts/link-project.js <repo-path> <project> [--force]
```

`link-project.js` records the resolved instance's URL, so pass `--instance` to
link against a non-default instance. `lib/project-link.js` exports `find`,
`load`, `read`, `validate`, and `write`; `instances.getConfigForUrl(url)`
selects the instance for a link's `apiUrl` (`--instance` or `SPECHUB_INSTANCE`
wins, with `urlMismatch: true` when the URLs differ).

## Projects, epics, features, releases, user roles

```bash
./scripts/list-organizations.js
./scripts/list-projects.js
./scripts/analyze-project.js <project>          # counts + project context
./scripts/get-project-context.js <project> [output.md]
./scripts/delete-project.js <project>

./scripts/list-{epics,features,releases,userroles}.js <project>
./scripts/create-{epic,feature,release,userrole}.js <project> <name> [description]
  # create-release.js also takes --shipped true|false and --shipped-date YYYY-MM-DD
  # create-feature.js also takes --guidance, --guidance-file, and --user-roles
./scripts/delete-{epic,feature,release,userrole}.js <uuid>
./scripts/get-{epic,feature,release}-context.js <uuid> [output.md]

./scripts/update-epic.js <uuid> [--name] [--description] [--notes] [--slug]
./scripts/update-feature.js <uuid> [--name] [--description] [--guidance <markdown> | --guidance-file <file.md>] [--user-roles <uuid,...>|none]
./scripts/update-release.js <uuid> [--name] [--description] [--slug] [--shipped true|false] [--shipped-date YYYY-MM-DD|none]
./scripts/update-userrole.js <uuid> [--name] [--description]

./scripts/get-feature.js <project> <ref-or-uuid>       # guidance, user roles, and AI overview
./scripts/refresh-feature-overview.js <feature-uuid>   # regenerate the overview; runs in the background
./scripts/get-epic-features.js <epic-uuid>
./scripts/set-epic-features.js <epic-uuid> <feature-uuid>...   # replaces the full set
```

`--guidance` and `--user-roles` replace the stored values, so read the feature
with `get-feature.js` first. They need SpecHub 1.33, which also removed the
`--notes` and `--source` feature fields.

## Agent guides

```bash
./scripts/get-guide.js                        # every guide, with when to read it
./scripts/get-guide.js <name> [output.md]     # one guide as Markdown
```

## Resolve and search

```bash
./scripts/resolve.js <spechub-web-url>     # type, UUID, and project of the object shown there
./scripts/resolve.js <project> <ref>       # feature (2), requirement, or entity (2.45)
./scripts/search-project.js <project> <keywords...> [--type <type>] [--sort relevance|last_updated] [--limit <20-500>] [--all]
  # --type: all | epic | feature | requirement | release | discussion
```

`search-project.js` prints the matches per type, then each result's ref or
slug, title, matching snippet with keywords in `**bold**`, `webUrl`, and UUID.
It prints the first page unless `--all` is given.

## Requirements and entities

```bash
./scripts/list-requirements.js <project> [filters]
./scripts/get-entities.js <project> [filters]
  # filters: --feature, --epic, --release, --secondary-feature <uuid>,
  #          --refs 1.2,3.4, --include-deprecated,
  #          --quality 1|2|3|unevaluated (requirements only; precision score)

./scripts/export-requirements.js <project> [filters] [--evidence] [--output <file.md>]
  # full detail (notes, acceptance criteria, release) as Markdown by feature;
  # --evidence adds failed precision checks and drift check reasons and files

./scripts/get-requirement.js <project> <ref-or-uuid>   # with precision checks and drift check evidence
./scripts/get-entity.js <project> <ref-or-uuid>     # fields with UUIDs, options, defaults, validations, drift check

./scripts/create-requirement.js <project> <feature-uuid> <description> --formulation <type> [--type] [item flags]
./scripts/update-requirement.js <project> <ref-or-uuid> [--description <text> --formulation <type>] [--type] [--feature <uuid>] [--replacement <ref-or-uuid>|none] [item flags]
./scripts/create-entity.js <project> <feature-uuid> <entity-name> [item flags]
./scripts/update-entity.js <project> <ref-or-uuid> [--entity-name] [--feature <uuid>] [item flags]
  # --formulation: simple | user-role-capability | event-triggered | constraint | state-based
  # --type: Functional | Design | Performance
  # item flags: --status Untested|Passing|Failing|Deprecated, --release <uuid>,
  #   --secondary-feature <uuid>, --source, --notes, --business-critical true|false,
  #   --acceptance-criteria <markdown> (update only)
  # --replacement: the requirement replacing a Deprecated one (set with or after
  #   --status Deprecated); none removes it

./scripts/get-requirement-improvements.js <project> <ref-or-uuid>... --release-number <name|none>
./scripts/standardize-requirements.js <project> <description>...   # 1-20 drafts; writes nothing
./scripts/set-entity-fields.js <project> <ref-or-uuid> --fields <file.json>       # body: api.md
./scripts/set-entity-fields.js <project> <ref-or-uuid> --delete <field-uuid>[,...]
./scripts/delete-requirement.js <project> <ref-or-uuid>   # refuses shipped releases
./scripts/delete-entity.js <project> <ref-or-uuid>
```

`update-requirement.js` refuses content changes to requirements in shipped
releases; status, replacement, and acceptance criteria changes are allowed.
The create and update scripts reject `--test-coverage`, which SpecHub 1.29
removed.

Lists, exports, and detail show each requirement's precision (Precise,
Could be more precise, or Vague, with the score) when the project scores it,
and the drift check result for requirements and entities in shipped releases
of projects connected to GitHub. `get-requirement-improvements.js` prints the
assumptions each suggestion makes and the new requirements it proposes for a
requirement that states several behaviors; it fails with a 403 message in
projects without precision scoring.

## Comments

```bash
./scripts/create-comment.js <project> <ref-or-uuid> <body> [--journal-entry <uuid>]
./scripts/create-comment.js <project> <ref-or-uuid> --body-file <file.md> [--journal-entry <uuid>]
./scripts/update-requirement.js <project> <ref-or-uuid> --status <status> --comment <body>   # or --comment-file <file.md>
./scripts/list-comments.js <project> [--requirement <ref-or-uuid>] [--since <time>]   # oldest first; RFC 3339 time or YYYY-MM-DD (UTC)
./scripts/get-comment.js <comment-uuid>
./scripts/delete-comment.js <comment-uuid>              # author only
```

`create-comment.js` adds a Markdown comment to a requirement's conversation;
`--journal-entry` makes it a reply to an entry in the requirement's change
history, which SpecHub quotes at the start of the comment.
`update-requirement.js` prints the journal entry recording each update. With
`--comment` or `--comment-file`, it adds the comment as a reply to that entry
after the update succeeds, so one approval covers a status change and its
evidence. It skips the comment when the update records no entry, which happens
when nothing changed or only the replacement did. `delete-comment.js` replaces
the body with a placeholder that stays in the web app's conversation; the API
no longer returns the comment. Creating, updating, and deleting are data
writes.

## External references

```bash
./scripts/list-references.js <epic|feature> <uuid>
./scripts/list-references.js requirement [<project>] <ref-or-uuid>    # project needed for a ref
./scripts/add-reference.js <parent> --name <text> --url <url> --type <type> [--notes <text>]
  # <parent> as for list-references.js; --type: Documentation | Test | Implementation | Other
./scripts/update-reference.js <reference-uuid> [--name] [--url] [--type] [--notes]
./scripts/delete-reference.js <reference-uuid>
```

`list-references.js` prints each reference's UUID for update and delete.

## Direct API usage

Write a script for what the scripts cannot express, such as project creation
or clearing a relationship with `null` (scripts send flag values as strings).

```javascript
const cli = require("../lib/cli"); // from a file in scripts/
cli.run(async () => {
  const client = await cli.createClient();
  const project = await cli.resolveProjectSlug(client, "spechub");
  console.log(
    await cli.getContext(client, "/api/v1/project/context", {
      projectId: project.id,
    }),
  );
});
```

For another instance, pass `require("../lib/instances").getConfig("staging")`
to `createClient()`; resolve each instance's identifiers with its own client.

## Helpers

`lib/cli.js` loads `.env` and re-exports `lib/api-client.js`.

| Helper                                                                         | Behavior                                                        |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `createClient(config?)` / `getAccessToken(config?)`                            | Authenticate with optional `{ url, pat }`; tokens auto-refresh  |
| `fetchAll(client, path, params)`                                               | All pages of a list                                             |
| `getContext(client, path, params)`                                             | Markdown context                                                |
| `printContext(client, path, params, { title, outputFile })`                    | Print and optionally save context                               |
| `resolveProjectSlug(client, slugOrId)`                                         | Project from a per-process cached list                          |
| `resolveRequirement` / `resolveEntity(client, projectId, refOrId, { detail })` | UUID → detail; ref → list item, or detail with `detail: true`   |
| `abortIfShipped(client, requirement, advice)`                                  | Exit if the requirement's release is shipped                    |
| `resolveReferenceParent(client, positionals)`                                  | `{ kind, id, label }` of an epic, feature, or requirement       |
| `printReference(reference, indent?)`                                           | Print an external reference                                     |
| `printComparison(leftLabel, left, rightLabel, right)`                          | Print two texts in side-by-side columns                         |
| `splitDescription(description, existingNotes)`                                 | `{ description, notes }` within the 300-character limit         |
| `validateRequirementFormulation(description, formulation)`                     | Exit unless the description matches the formulation's structure |
| `parseFlags(args, start)` / `positionals(args)` / `bool(value)`                | Argument parsing                                                |
| `shippedDate(value)`                                                           | `--shipped-date` value: `YYYY-MM-DD`, or null for `none`        |
| `featureBody(flags)`                                                           | Feature `guidance` and `userRoleIds` from their flags           |
| `buildBody(flags, spec)`                                                       | Map supplied flags to body keys, with optional transforms       |
| `run(main)` / `abort(message)` / `usage(...lines)`                             | Error handling and exits                                        |
