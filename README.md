# SpecHub skill

Build and maintain software with AI agents using
[SpecHub](https://go.spechub.app) spec-driven development. With this skill,
your agent can:

- Create a SpecHub spec from existing source code
- Query a SpecHub project
- Draft specs for new or existing projects, implement them, and keep the code
  aligned with the spec
- Review a spec's quality, find requirements that contradict each other, and
  check the implementation against the spec

## Install

Requires Node.js 18+. Clone into your agent's skills directory, such as
`~/.agents/skills/` or `~/.claude/skills/`:

```bash
git clone https://github.com/spechubapp/spechub-skill.git ~/.claude/skills/spechub-skill
cd ~/.claude/skills/spechub-skill && npm install
```

Create a personal access token (PAT) in your SpecHub account settings, then add
an instance in your own terminal rather than through an agent:

```bash
./scripts/add-instance.js    # prompts for name, URL, and PAT (hidden)
./scripts/check-auth.js
```

For scripted setup, pipe the PAT on stdin:

```bash
pass show spechub | ./scripts/add-instance.js production --pat-stdin --default
```

PATs are stored in plaintext in `instances.json`, which is gitignored and
readable only by you.

## Linking a repository

A committed `.spechub.json` tells agents which project a repository, or a
package in a monorepo, implements:

```bash
./scripts/link-project.js ~/src/acme-portal acme-portal
./scripts/show-link.js ~/src/acme-portal
```

```json
{
  "version": 1,
  "apiUrl": "https://api.spechub.app",
  "projectId": "3f2c9a1e-0000-4000-8000-000000000000"
}
```

It holds no credentials. `projectId` survives project renames, and `apiUrl`
selects each developer's matching instance. Agents cite requirements as
`REQ 1.23` in code comments and commit messages.

When you ask an agent to commit or open a pull request, it also compares the
diff with the project's requirements and proposes any updates they need, so you
don't have to remember the spec or let it fall behind. It stays quiet while you
explore, except to point out a request that contradicts a requirement. Nothing
is written to SpecHub without your approval. To make sure agents load the skill
for everyday work, add this to the repository's `AGENTS.md` or `CLAUDE.md`:

```markdown
This repository is linked to a SpecHub project (`.spechub.json`). Load the
`spechub` skill before changing application behavior, committing, or opening a
pull request. After committing, propose any requirement updates the diff needs.
```

This repository is linked to its own private SpecHub project, so its `REQ`
comments illustrate the convention but cannot be opened publicly.

## Documentation

- [`SKILL.md`](SKILL.md): agent rules for writes, project context,
  requirements, and identifiers. SpecHub's rules for authoring, changing,
  and auditing requirements come from its agent guides, which the skill reads
  from the API with `./scripts/get-guide.js`.
- [Commands](references/commands.md): scripts and library helpers.
- [API](references/api.md): endpoints, bodies, filters, and errors.

## License

[MIT](LICENSE). Questions: hello@spechub.app.
