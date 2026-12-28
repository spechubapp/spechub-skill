# API reference

Paths are relative to the instance URL; use the authenticated client from
`lib/cli.js`. Bodies are JSON; identifiers use lowercase `Id` / `Ids`
(`projectID` returns 400). For undocumented fields, see the instance's
`/.well-known/openapi.yaml`.

## Resources and endpoints

Organizations contain projects; projects contain features, epics, releases, and
user roles. Requirements and entities belong to a feature and may reference a
release and a secondary feature; entities contain fields. Epics and features
are many-to-many.

For `project`, `epic`, `feature`, `requirement`, `entity`, `release`, and
`userrole`:

| Operation      | Method and path                  |
| -------------- | -------------------------------- |
| List           | `GET /api/v1/<resource>`         |
| Create         | `POST /api/v1/<resource>`        |
| Detail         | `GET /api/v1/<resource>/{id}`    |
| Partial update | `PATCH /api/v1/<resource>/{id}`  |
| Delete         | `DELETE /api/v1/<resource>/{id}` |

Organizations support only `GET /api/v1/organization`. Raw context requests
need `Accept: text/markdown` and `responseType: 'text'`.

Deletes are permanent. Entity and entity-field deletes are idempotent (204);
other deletes return 404 if absent. Only managers of the project's
organization and System Administrators may delete a project; others get 403.

## Lists and responses

Lists return `{ pagination, data: [...] }`; details wrap the resource in
`{ data: {...} }`. Follow `pagination.nextCursor` while
`pagination.hasNext`; cursors are opaque. Page size defaults to 50 (100 before
SpecHub 1.33), minimum 20, maximum 500; a smaller `limit` fails with a 500,
although the OpenAPI document allows it. Prefer `fetchAll()`.

Since SpecHub 1.33, responses omit empty optional strings and lists, such as
`description`, `notes`, `fields`, and `nextCursor`: treat an absent field as
empty. A feature's `guidance` and `userRoleIds` are always returned.

| List                                 | Accepted query parameters                                                                        |
| ------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Organization, project, epic features | `cursor`, `limit`                                                                                |
| Feature, epic, release, user role    | Required `projectId`, `cursor`, `limit`                                                          |
| Requirement, entity                  | Above plus `featureId`, `epicId`, `releaseId`, `secondaryFeatureId`, `refs`, `includeDeprecated` |

`refs` is a comma-separated string of integer pairs, e.g. `1.23,2.45`;
malformed refs return 400. `includeDeprecated` defaults to false.
Requirement lists also take `quality`: `1`, `2`, or `3` match requirements
whose current content has that precision score, and `unevaluated` matches
those awaiting one. In a project without precision scoring, every value
matches nothing. With `detail=true` (from SpecHub 1.34), a requirement list
returns each item as the detail endpoint does; instances that predate the parameter ignore it, so
check an item for `created` before relying on it.

List items are lighter than detail responses. Detail may include `notes`,
`source`, `acceptanceCriteria`, `created`, `updated`, and `webUrl`.
Entity detail includes `fields`; requirement detail includes `replacement`
(below). Requirements/entities expose `fullyQualifiedRef`; responses may omit
`businessCritical`, and entity detail omits `created`. Requirements may carry
`quality` and requirements and entities `alignment`, both derived by SpecHub
(see [Precision scores and drift checks](#precision-scores-and-drift-checks)). Features use integer `ref`. Projects include
`url`, an external site or app URL, or null. Requirement create and PATCH
responses report the stored `fullyQualifiedRef`, including after a feature
move. Entity create and move responses may report its feature part and
`webUrl` as `0`; re-read the detail for the stored values.

## Create and update bodies

For PATCH, send only changed fields and omit the parent ID (`organizationId` /
`projectId`).

| Resource    | Required on create                      | Optional on create and PATCH                      | PATCH only                 |
| ----------- | --------------------------------------- | ------------------------------------------------- | -------------------------- |
| Project     | `organizationId`, `name`, `slug`        | `description`, `brief`, `url`                     | —                          |
| Epic        | `projectId`, `name`                     | `description`                                     | `notes`, `slug`            |
| Feature     | `projectId`, `name`                     | `description`, `guidance`, `userRoleIds`          | —                          |
| Requirement | `projectId`, `featureId`, `description` | `requirementType` and shared item fields below    | `replacementRequirementId` |
| Entity      | `projectId`, `featureId`, `entityName`  | Shared item fields below                          | —                          |
| Release     | `projectId`, `name`                     | `description`, `shipped` (boolean), `shippedDate` | `slug`                     |
| User role   | `projectId`, `name`                     | `description`                                     | —                          |

Shared requirement/entity fields:

- `status`: `Untested` | `Passing` | `Failing` | `Deprecated`.
- `releaseId`, `secondaryFeatureId`: UUIDs; PATCH accepts null to clear them.
- `source`, `notes`: strings.
- `acceptanceCriteria`: Markdown string, such as a bullet list.
- `businessCritical`: boolean.

See [Feature guidance and overviews](#feature-guidance-and-overviews) for the
feature fields.

`shippedDate` is a `YYYY-MM-DD` date, or null on PATCH to clear it. A release
that is not shipped has no shipped date: `shippedDate` is ignored unless the
release is shipped, and `shipped: false` clears it. A release that becomes
shipped without one gets today's date in the user's timezone.

`requirementType` is `Functional`, `Design`, or `Performance`.
SpecHub 1.29 removed `automatedTestCoverageType`; the API ignores it, and the
drift check reports test coverage instead.
Project `url` must be an absolute http or https URL; PATCH accepts null or
`""` to clear it. Example:

```json
{
  "projectId": "<uuid>",
  "featureId": "<uuid>",
  "description": "The application displays a login form.",
  "requirementType": "Functional",
  "status": "Untested",
  "releaseId": "<uuid>",
  "acceptanceCriteria": "- ...\n- ...",
  "businessCritical": false
}
```

A requirement `description` holds at most 300 characters; move overflow to
the start of `notes` with `cli.splitDescription()`.

## Feature guidance and overviews

SpecHub 1.33 replaced a feature's `notes` and `source` with `guidance`;
requests that still send them return 400.

- `guidance`: Markdown with the feature's goals, non-goals, workflows, and
  decisions.
- `userRoleIds`: UUIDs of the project's user roles involved in the feature. An
  unknown one returns 400.

PATCH replaces each value sent, so read the feature first and send the complete
guidance and role set; `""` and `[]` clear them.

Feature detail, but not lists, includes `overview` once the feature has one:
SpecHub's read-only summary of the guidance, roles, and requirements.

| Field           | Meaning                                                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `prdMarkdown`   | The overview, citing requirements by ref                                                                                   |
| `gaps`          | `{ title, detail, section, requirementRefs }`: uncovered capabilities; refs name requirements whose update would cover one |
| `conflicts`     | `{ summary, requirementRefs, guidanceExcerpt }`: contradictions between guidance and requirements                          |
| `openQuestions` | Questions for the user, as strings                                                                                         |
| `generatedAt`   | When it was generated, or null                                                                                             |
| `refreshing`    | Whether it is being regenerated; the other fields hold the previous overview until it is false                             |

`POST /api/v1/feature/{featureId}/overview/refresh` starts regenerating it and
returns 202 without a body; it takes a minute or two. SpecHub also refreshes
overviews by itself a few minutes after a feature or its requirements change.
The overview is generated: check a gap or conflict against the requirements
before acting on it.

## Requirement replacements

A `Deprecated` requirement can point at the requirement that replaces it.
PATCH `replacementRequirementId` with the replacement's UUID, in the same
request as `"status": "Deprecated"` or later. Null removes the replacement;
omitting it leaves it unchanged, and changing the status away from
`Deprecated` keeps it. The replacement must be another requirement in the same
project; otherwise, or when the requirement is not `Deprecated`, the PATCH
returns 422 and changes nothing.

Requirement detail then includes `replacement`, omitted when there is none:

```json
{ "name": "1.31: Users can check out as a guest.", "url": "<webUrl>" }
```

`name` is the replacement's ref and description when it was set and does not
follow later edits. The replacement is stored as a `Replacement` external
reference on the deprecated requirement.

## External references

Epics, features, and requirements carry ordered links to external resources.

| Operation | Method and path                                          |
| --------- | -------------------------------------------------------- |
| List      | `GET /api/v1/{epic,feature,requirement}/{id}/reference`  |
| Add       | `POST /api/v1/{epic,feature,requirement}/{id}/reference` |
| Update    | `PATCH /api/v1/reference/{referenceId}`                  |
| Delete    | `DELETE /api/v1/reference/{referenceId}`                 |

Lists are not paginated: `{ "data": [...] }`, ordered by `weight`. Create
appends; create and update return the reference in `{ data: {...} }`.

```json
{
  "name": "Login issue",
  "url": "https://github.com/myorg/myrepo/issues/42",
  "type": "Implementation",
  "notes": "Tracks the implementation work."
}
```

`name` (at most 300 characters), a valid `url`, and `type` are required on
create; PATCH changes only the fields sent. Writable types are
`Documentation`, `Test`, `Implementation`, and `Other`. SpecHub manages
`Figma` and `Replacement` references: they appear in lists but cannot be
created, and other types cannot be changed to them (422). References also
include `id`, `weight`, `created`, and `updated`.

When the project is connected to a GitHub repository, an issue or pull request
URL in that repository is enriched on create or URL change with
`github: { kind: "issue" | "pr", number, title, status, labels, assignees }`;
enrichment failures do not fail the request. GitHub-enriched and `Replacement`
references cannot be updated (422) but can be deleted. Deleting a
`Replacement` reference removes the requirement's replacement.

## Epic features

`GET /api/v1/epic/{epicId}/feature` lists associated features (paginated).

`PUT /api/v1/epic/{epicId}/feature` replaces the complete association set:

```json
{ "featureIds": ["<uuid>", "<uuid>"] }
```

Omitted associations are removed; duplicate IDs are ignored. Nonexistent
features or features belonging to another project return 422.

## Resolve

`GET /api/v1/resolve` identifies an object from either `url`, a SpecHub web
URL, or `ref` (`2` for a feature, `2.45` for a requirement or entity) with
`projectId`. Pass one form, not both, or the request returns 400.

```json
{
  "data": {
    "type": "requirement",
    "id": "<uuid>",
    "projectId": "<uuid>",
    "webUrl": "https://go.spechub.app/acme/checkout/2.45"
  }
}
```

`url` may be absolute, lack the scheme, or be a path alone; query strings and
fragments are ignored. A sub-page resolves to its object: `.../2.45/notes` to
requirement 2.45, `.../features` to the project. `type` is `project`, `epic`,
`feature`, `requirement`, `entity`, `release`, `userRole`, or `reference`
(external references), naming the endpoints that accept the ID; `webUrl` is
canonical. An unknown or inaccessible object
returns 404; an unparseable `url` or `ref` returns 400.

## Comments

`POST /api/v1/comment` adds a comment to a requirement's conversation and
returns 201 with `{ data: { id, requirementId, body, created, webUrl } }`.

```json
{ "requirementId": "<uuid>", "body": "Implemented in `auth/login.ts`." }
```

`body` is Markdown, 1 to 50,000 characters. The comment is attributed to the
PAT's owner, and SpecHub does not yet send notifications for it. An optional
`journalEntryId` makes the comment a reply to an entry in the requirement's
change history; the entry must belong to that requirement, and SpecHub
prefixes the body with a quote of it. A requirement `PATCH` response returns
the `journalEntryId` of the entry recording the update, omitted when the update
changed no field or only the replacement.

`GET /api/v1/comment` takes a required `projectId`, an optional `requirementId`
(from SpecHub 1.33), an optional `since` (RFC 3339; comments created at or after
it), `cursor`, and `limit`, and lists the
project's comments oldest first. `GET /api/v1/comment/{commentId}` returns one
comment in `data`. `DELETE /api/v1/comment/{commentId}` deletes a comment; only
its author may, others get 403; deleting a deleted comment succeeds. SpecHub
replaces the body with `*This comment has been deleted*`, which stays in the
web app's conversation. Deleted comments are never listed, and getting one
returns 404. The API cannot edit comments. Project search also finds
comments, as `discussion` results.

## Project search

`GET /api/v1/project/{projectId}/search` takes a required `searchTerm`,
`typeFilter` (`all`, the default, `epic`, `feature`, `requirement`, `release`,
or `discussion`), `sortBy` (`relevance`, the default, or `last_updated`),
`cursor`, and `limit`. An empty `searchTerm` or invalid filter returns 400.

The response is a paginated list plus
`meta: { currentTypeFilter, currentSort, typeCounts }`. `typeCounts` gives the
matches of every type, regardless of `typeFilter`. Each result has `type`,
`id`, `title`, `relevance` (comparable only within one search), `updated`,
`webUrl`, and, by type, `ref` (features), `slug` (epics and releases),
`fullyQualifiedRef` (requirements), or `requirementId` (discussions, whose `id`
is the comment's).

`title` is the item's name, a requirement's description, or for discussions
the parent requirement's description. `snippet`, when present, is the first
matching field among name, description, notes, and discussion body, cut to an
excerpt of about 240 characters around the match since SpecHub 1.33, with
keywords in `<mark>` tags and other characters HTML-escaped (`&#34;`).
Entities appear as `requirement` results titled with the entity name.
Deprecated requirements are included, without their status. Search does not
match refs; resolve them instead.

## Requirement standardization

`POST /api/v1/project/{projectId}/requirements/standardize` rewrites 1 to 20
description strings into SpecHub's formulation types, using the project's
roles, entities, and entity fields. It creates and changes nothing.

```json
{ "requirements": ["usernames can only have letters and numbers"] }
```

```json
{
  "requirements": [
    {
      "original": "usernames can only have letters and numbers",
      "standardized": "The application prevents User.username values that contain characters other than letters and numbers."
    }
  ]
}
```

Results keep the input order, including duplicates. An empty or oversized list
returns 400; an inaccessible project returns 404; if any description fails,
the request returns 500. Vet results against project context and the
`requirement-authoring` guide.

## Requirement improvements

`GET /api/v1/requirement/improve` takes `projectId` and `requirementIds`.
Serialize IDs as one comma-separated parameter
(`?projectId=<uuid>&requirementIds=uuid1,uuid2`), not repeated parameters.

Response:

```json
{
  "requirementImprovements": { "<uuid>": "Suggested text" },
  "requirementAssumptions": { "<uuid>": ["Assumed a 2-second limit"] },
  "newRequirements": { "<uuid>": ["The application shows ..."] }
}
```

`requirementAssumptions` lists values a suggestion proposes rather than takes
from the requirement or project, and omits requirements without any; confirm
them with the user before applying a suggestion. For a requirement that states
several independent behaviors, the suggestion keeps the main one, and
`newRequirements` (from SpecHub 1.31) proposes a new requirement for each of
the others; ask the user which to create, in the requirement's feature and
release. A requirement that passes
every quality check keeps its description. Only projects with precision
scoring improve requirements; others return 403. Requirements outside the
project return 404; a failed item yields `""`. Vet suggestions against project
context and the `requirement-authoring` guide.

## Precision scores and drift checks

SpecHub derives both; they cannot be written. Lists include only `state` and
`score` or `result`; detail adds the rest.

`quality`, on requirements in projects with precision scoring (by default not
on entities, deprecated requirements, or shipped releases):

| Field                                                | Meaning                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `state`                                              | `scored` for the current content, or `pending`                                                   |
| `score`                                              | When scored: 3 Precise, 2 Could be more precise (only formulation fails), 1 Vague                |
| `checks`                                             | `{ dimension, label, pass, reason }` for `single_behavior`, `testable`, `aligned`, `formulation` |
| `suggestion`                                         | What to change to fix failed checks                                                              |
| `canImproveAutomatically`, `manualImprovementReason` | Whether improvement suggestions can fix it, or what only the team can decide                     |

`alignment`, the drift check, on active requirements and entities in shipped
releases of projects connected to GitHub:

| Field                  | Meaning                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `state`                | `checked` for the current content, or `pending`                                             |
| `result`               | When checked: `not_aligned`, `aligned_untested`, `aligned_tested`, or `unverifiable`        |
| `reason`, `testReason` | Why, and which test covers the behavior or what no test covers                              |
| `repository`, `commit` | The repository (`owner/name`) and default-branch commit checked                             |
| `files`                | `{ path, role, url }`, `role` `implementation` or `test`, `url` the lines checked on GitHub |
| `repositoryError`      | Why SpecHub can't currently read the repository                                             |

A re-check can be requested only in the web app.

## Agent guides

`GET /api/v1/agentguide` lists SpecHub's agent guides as
`{ "data": [{ "name": "...", "description": "..." }] }`, ordered by name and
not paginated; each `description` says when to read the guide.
`GET /api/v1/agentguide/{guideName}` returns one guide as `text/markdown`, or
404 for an unknown name. Any authenticated user can read every guide.

## Entity fields

`PATCH /api/v1/entity/{entityId}/fields` upserts fields: include `id` to
update (including renames), omit it to create. Field names must match
`^[a-z0-9_]+$` (e.g. `api_url`, not `apiUrl`); the request is rejected
otherwise.

```json
{
  "fields": [
    { "id": "<uuid>", "name": "email", "type": "Text/Short", "required": true },
    { "name": "age", "type": "Number/Integer", "sampleValue": "25" }
  ]
}
```

Field types: `Text/Short`, `Text/UUID`, `Text/Slug`, `Text/Long (Plain)`,
`Text/Long (Rich)`, `Text/URI`, `Text/Email`, `Number/Integer`,
`Number/Decimal`, `Choice/One`, `Choice/Many`, `Reference/One`,
`Reference/Many (Unordered)`, `Reference/Many (Ordered)`, `Date and time`,
`Boolean`, `File/Image`, `File/Any`.

Reference types take `referencedEntityId`. Other field details include
`notes`, `options` (string array), `defaultValue`, `helpText`,
`uiFieldGrouping`, `validations`, `created`, and `updated`.

`DELETE /api/v1/entity/{entityId}/fields` takes **repeated** `fieldIds`:

```text
/api/v1/entity/{entityId}/fields?fieldIds=uuid1&fieldIds=uuid2
```

Axios's default `fieldIds[]=uuid` is rejected. Use
`scripts/set-entity-fields.js` or explicitly build the query string.

## Authentication and errors

The client exchanges the PAT at `POST /api/v1/auth/token/refresh` and sends
`Authorization: Bearer <token>`.

Errors use RFC 9457 `application/problem+json`; surface `title` and `detail`.
For 401, use `scripts/check-auth.js`; for connectivity problems, use
`scripts/diagnose.js`. On 429, honor `Retry-After`.

SpecHub's firewall limits the requests an IP address may send in five minutes.
Over the limit, it answers every request with an empty 202 carrying the header
`x-amzn-waf-action: challenge`, which `createClient()` turns into an error.
Wait five minutes before retrying: requests sent sooner count toward the limit.
