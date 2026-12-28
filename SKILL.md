---
name: spechub
description: >
  Browse, analyze, and manage SpecHub projects, epics, features, requirements,
  entities, releases, and user roles across named instances. Use for tasks
  involving SpecHub (go.spechub.app) data, checking a project's requirements
  for contradictions, or reconciling a linked repository's implementation
  against its requirements. Also use when changing application behavior,
  committing, or opening a pull request in a repository with a `.spechub.json`
  file, even when the user does not mention SpecHub or requirements, to catch
  contradictions and propose the requirement updates the change needs.
license: MIT
---

# SpecHub

## Agent guides

SpecHub serves the rules and procedures that every SpecHub agent follows, as
guides. At the start of a task, list them with `./scripts/get-guide.js`, then
read each guide whose description matches the task with
`./scripts/get-guide.js <name>` before acting<!-- REQ 18.3 -->. Read a guide once per task. In
particular, read `requirement-authoring` before drafting, reviewing, or
improving any requirement<!-- REQ 14.13 -->, and `requirement-changes` before proposing any
data write. If the instance does not serve guides, say so and follow only the
rules in this file<!-- REQ 18.4 -->.

Guides name capabilities, not scripts. In this skill:

| Guide term                        | In this skill                                                                                                          |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| project context                   | `./scripts/get-project-context.js <project>` or `cli.getContext()` (see [Project context](#project-context))           |
| feature, epic, or release context | `./scripts/get-{feature,epic,release}-context.js <uuid>`                                                               |
| reading requirements in full      | `./scripts/export-requirements.js <project> [filters] --output <file>`, saved to a temporary directory                 |
| requirement detail                | `./scripts/get-requirement.js <project> <ref-or-uuid>`                                                                 |
| entity detail                     | `./scripts/get-entity.js <project> <ref-or-uuid>`                                                                      |
| feature overview and guidance     | `./scripts/get-feature.js <project> <ref-or-uuid>`                                                                     |
| `updateFeature`                   | `./scripts/update-feature.js <uuid>`, with `--guidance` or `--guidance-file` and `--user-roles`                        |
| `refreshFeatureOverview`          | `./scripts/refresh-feature-overview.js <uuid>`                                                                         |
| project search                    | `./scripts/search-project.js <project> <keywords> [--type requirement]`                                                |
| requirement comment               | `./scripts/create-comment.js <project> <ref-or-uuid> <body>`, or `--body-file <file.md>` for a long body               |
| a reply to a journal entry        | `update-requirement.js ... --comment <body>`, or `create-comment.js ... --journal-entry <uuid>`                        |
| standardization                   | `./scripts/standardize-requirements.js <project> <draft>...`, at most 20 per run<!-- REQ 14.8, REQ 14.9, REQ 14.10 --> |
| improvement suggestion            | `./scripts/get-requirement-improvements.js <project> <ref-or-uuid>... --release-number <name\|none>`                   |
| requirement quality               | `get-requirement.js` for one requirement; `list-requirements.js <project> --quality 1\|2\|3\|unevaluated` to find them |
| write confirmation                | [Write confirmation](#write-confirmation) below                                                                        |
| the repository                    | The linked repository (see [Linked repositories](#linked-repositories))                                                |
| a link to an item                 | The item's `webUrl`                                                                                                    |

## Write confirmation

Before each data write (POST, PATCH, PUT, DELETE), wait for explicit approval.
Show the proposed content as the `requirement-changes` guide requires.

Always show deprecations in a table, even a single one, with the columns
`Deprecated` and `Replacement`. Give each side's ref (`new` if not created yet)
and full description, so the user does not have to look either up; if nothing
replaces the item, give the reason instead. This table also serves as the
`Current`/`Proposed` comparison for a replacement, so mark removed and added
words in it and do not repeat the descriptions elsewhere. To keep it narrow
enough for a terminal, state shared metadata and the status change once above
it, and list each replacement's source and each comment below it<!-- REQ 12.13 -->.

Then show the execution plan:

- The instance name and URL, once.
- One line per write: method and endpoint path, plus a short explanation when
  its purpose is not obvious. Combine repeated writes, e.g.
  `POST /api/v1/requirement` ×4<!-- REQ 12.11 -->.

Do not show JSON bodies or script commands unless the user asks<!-- REQ 12.12 -->. Every value
being written must still appear in the proposed content, including shared
metadata such as feature, release, type, and status. Scripts write immediately,
so confirm **before running them**.

The `requirement-changes` guide lets agents update a feature's guidance and user
roles and refresh its overview without confirmation. In this skill those are
data writes: confirm them too<!-- REQ 12.1 -->.

Token exchange and requirement standardization
(`POST .../requirements/standardize`) are not data writes<!-- REQ 12.8 -->.

## Project context

Before any project-scoped suggestion or analysis, even about a single item,
load `GET /api/v1/project/context?projectId=<uuid>` (reuse it within the task
if still current). Account for its description, roles, entities, features,
and releases, and explain material influences such as existing
capabilities, data-model constraints, and release scope. Add focused reads only
for what it lacks.

Context endpoints are `GET /api/v1/<resource>/context` and return Markdown:

| Resource | Parameter   | Contents                                                                          |
| -------- | ----------- | --------------------------------------------------------------------------------- |
| Project  | `projectId` | Description, brief, epics, features, entities, requirement count, roles, releases |
| Epic     | `epicId`    | Epic, its features, and their requirements                                        |
| Feature  | `featureId` | Feature, its guidance, and its requirement descriptions                           |
| Release  | `releaseId` | Release, its features, and their requirements                                     |

Use `cli.getContext()` / `cli.printContext()`. Context gives each listed item's
name and UUID (project, roles, entities, epics, features, releases, and
requirements), usable directly in API calls. Project context also gives
feature refs, epic and release slugs, whether each release is shipped, and
each entity's field names; it does not list requirements, so read them from
epic, feature, or release context or a requirement list. Entity field types,
options, and UUIDs come from entity detail. Context has no requirement refs,
statuses, `webUrl`s, or timestamps. Project context omits deprecated entities,
epic and feature context omit deprecated requirements, and release context
includes them.

## Requirements

The guides set the rules for drafting and changing requirements. In this
skill:

- The create and description-update scripts require `--formulation` and check
  only sentence structure; judge meaning and testability yourself.
- Ask for a release by its number and resolve it to its UUID from project
  context, with no separate request. Omit `releaseId` for no release.
- Replace a requirement in a shipped release with a new one, and set
  `replacementRequirementId` on the old one when marking it `Deprecated`<!-- REQ 16.4 -->.
  In write confirmation, show both in one annotated deprecation table (see
  [Write confirmation](#write-confirmation)).
  Acceptance criteria changes are not content changes: edit them in place,
  even in a shipped release<!-- REQ 10.11 -->.
- A requirement `description` holds at most 300 characters. The requirement
  scripts move overflow to the start of `notes` via `cli.splitDescription()`;
  direct API callers must do the same.

## Linked repositories

A repository is linked when a committed `.spechub.json` exists at or above the
working directory; the nearest one wins, so monorepo packages can link
different projects. It holds `version`, `apiUrl`, and `projectId`, and never
credentials. At the start of work in a repository, run
`./scripts/show-link.js <repo-path>` to find and verify the link. It prints the
project's current name, slug, and UUID and the local instance whose URL matches
`apiUrl`. Use that project for all project-scoped work and pass `--instance` to
every script; ask before using another project. Report an unmatched instance or
a project the instance cannot see rather than guessing. Link a repository with
`./scripts/link-project.js` only when the user asks. Writing the file is a local
change, not a data write.

### Keeping requirements current

The developer should not have to remember the spec, or be interrupted about it
while exploring. In a linked repository, propose requirement updates when the
work is committed, without being asked:

- **While working**, do not propose requirement updates unless the user asks<!-- REQ 6.11 -->.
  Before changing behavior, check the `REQ` comments near the code and search
  the project; if the request contradicts a requirement, say so in one line and
  continue, treating the request as the new intent<!-- REQ 6.12 -->.
- **When the user asks for a commit**, commit first; never hold a commit for a
  requirement decision. Then compare the committed diff, not your memory of the
  session, with the project's requirements, and make one consolidated proposal
  under the rules above for those now wrong, missing, or obsolete. If a release
  must be chosen first, list the needed changes and ask that one question. If
  nothing needs changing, do not mention it<!-- REQ 6.9 -->.
- **When the user asks for a pull request**, or to check the requirements, do
  the same for the whole branch diff, which covers commits made without you<!-- REQ 6.10 -->.

Do not repeat a proposal the user has already seen in the session, except to
mention deferred ones once when opening a pull request. Drop declined ones.

Propose only significant behavior: what users, roles, integrations, or the
business rely on. Skip implementation details, and skip the check for diffs
that leave behavior alone, such as pure refactors, formatting, tests, and
dependency updates. A fix that restores specified behavior needs no update. If
SpecHub is unreachable or no instance matches, say after the commit that the
requirements were not checked.

### Requirement references

After accepted writes, add the refs near the implementing code in a comment,
each prefixed with `REQ` (e.g. `// REQ 1.23, REQ 2.4`), without restating the
code. Include known refs in commit messages the same way (e.g. `Refs: REQ 1.23,
REQ 2.4`); never invent refs or block a commit when none applies. When refs
come from writes accepted after the commit, offer to add them in a follow-up
commit, or by amending if the commit is not pushed. Use the `feat` commit type
only for work that adds a new feature to the SpecHub project; use `change` for
work that adds or updates requirements in an existing
feature<!-- REQ 6.7, REQ 6.8 -->.

## Audits

The `consistency` and `reconciliation` guides define these read-only audits<!-- REQ 6.5, REQ 12.7 -->.
In this skill:

- Identify the project and instance with `./scripts/show-link.js <repo-path>`;
  outside a linked repository, ask which project to check. Reconcile only a
  linked repository.
- For a consistency check, export the whole project without filters, since
  requirements in scope are compared with every active requirement. For a
  reconciliation, export the requirements in scope.
- Keep exports and working files in a temporary directory, not the
  repository.
- Exports and detail show SpecHub's drift check result for requirements and
  entities in shipped releases. Treat it as a lead to verify in the code, like
  a `REQ` comment, not as evidence; a `pending` result is for content that has
  changed since.
- Lead the report with the project and instance; for a reconciliation, give
  the commit as `git rev-parse --short HEAD` and locations as
  repository-relative `path:line`.
- Report in the conversation; for a long report, offer to save it to a file.
- Code fixes follow the linked-repository rules above, including `REQ`
  comments.

## Reads and identifiers

- API calls take UUIDs. Resolve project slugs with `resolveProjectSlug()` and
  requirement/entity refs with `resolveRequirement()` / `resolveEntity()`.
- When a message gives a SpecHub web URL, or a ref whose UUID or type you
  need, get it with `./scripts/resolve.js <url>` or
  `resolve.js <project> <ref>`: one request, instead of parsing the URL or
  reading lists. It also prints the object's type (a ref may be a feature,
  requirement, or entity) and project. Scripts that take `<ref-or-uuid>`
  resolve refs themselves; pass refs to them directly<!-- REQ 8.11 -->.
- In output, lead with refs (`1.23`, feature `4`) and link each object's
  `webUrl` with its ref or name as text. If `webUrl` is missing, fetch detail
  when practical; never invent URLs. Show UUIDs only when needed.
- Prefer context for overviews and server-side filters (e.g. `refs=1.23,2.45`)
  for structured reads; avoid whole-project fetches and per-item detail loops.
  Run independent reads concurrently; use `fetchAll()` for complete lists.
- To explore a project, such as finding the items related to a task or a
  code change, search first with
  `./scripts/search-project.js <project> <keywords>`: one request across
  epics, features, requirements, releases, and discussions replaces paging
  lists and reading details. Results include deprecated requirements without
  marking them and report entities as requirements; search does not match
  refs, so resolve those instead<!-- REQ 8.15 -->.
- List items omit notes, source, acceptance criteria, replacements, and entity
  fields; fetch detail when needed. To read many requirements in full, list
  them with `detail=true` (from SpecHub 1.34) instead of fetching each one, or
  use `export-requirements.js`, which works with any version; add
  `--evidence` to review many requirements' failed precision checks or drift
  check reasons. Deprecated
  requirements/entities are excluded unless `includeDeprecated=true`.
- SpecHub limits how many requests an IP address may send in five minutes.
  When a script reports that the firewall is rate limiting it, stop and wait
  five minutes; retrying sooner extends the limit.
- Epics, features, and requirements carry external references: documentation,
  test, implementation, and other links, plus SpecHub-managed Figma and
  replacement links. Read them only when a task needs them.

## Setup and execution

Requires Node.js 18+ and a SpecHub personal access token. Run scripts from this
directory (`npm install` first if needed). Every script accepts
`--instance <name>`; otherwise the instance comes from `SPECHUB_INSTANCE`, the
default in `instances.json`, then `SPECHUB_PAT` / `SPECHUB_API_URL`. PATs are
stored in plaintext in gitignored `instances.json`; never expose or commit them.
Never ask for a PAT in the conversation or pass one with `--pat`; ask the user
to run `./scripts/add-instance.js` in their own terminal.

Read only the reference the task needs:

- [Commands](references/commands.md): script arguments, direct API usage, and
  `lib/cli.js` helpers.
- [API](references/api.md): endpoints, bodies, filters, entity fields,
  responses, and errors.
