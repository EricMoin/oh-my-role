# oh-my-role

The default rolebox registry — community AI agent roles for [opencode](https://github.com/sst/opencode).

## What is oh-my-role?

oh-my-role provides pre-built AI agent roles that extend opencode's capabilities. Each role bundles a system prompt, curated skills, and domain-specific knowledge into a single installable package.

## Directory Structure

```
oh-my-role/
├── registry.yaml          # Registry manifest listing all available roles
├── README.md
└── roles/
    ├── react-frontend/       # React/Next.js frontend development
    ├── role-creator/          # Role verification and testing
    ├── doc-writer/            # Documentation writing/editing with domain sub-roles and a final humanizer gate
    ├── software-architecture/   # Architecture design, review, ADRs, migration planning
    ├── ai-designer/          # UI/UX design and prototyping
    ├── oss-finder/           # OSS discovery, source tracing, and adoption advice
    ├── supersearch/          # Evidence-backed search across local files, web, GitHub, docs, sessions, and media
    ├── tauri/                # Tauri desktop app development
    ├── dart-flutter/         # Dart/Flutter cross-platform development
    ├── emperor/              # Supreme orchestrator — triages, delegates, synthesizes
    ├── jetpack-compose/      # Jetpack Compose and Android development
    └── swift-developer/      # Native iOS development with SwiftUI and UIKit
```

`react-frontend` traces React and Next.js behavior to the consuming package and verifies the affected interaction. Its [source guide](roles/react-frontend/references/source-evidence.md) connects symptoms to project checks and upstream evidence. Its [Graph v3 workflow](roles/react-frontend/references/graph-protocol.md) shows how a source finding reaches the implementation and how a verifier returns a failing case for repair.

`doc-writer` is the documentation writing/editing lead with domain sub-roles for comments, API reference, guides, decisions, releases, and prose, plus a final humanizer gate before publishing.

`swift-developer` builds and maintains native iOS apps, with separate SwiftUI, UIKit and interop workflows. Its [iOS field guide / iOS 开发资料导读](roles/swift-developer/references/field-guide.md) connects symptoms with engineering evidence. The [role design notes / 角色设计取舍](roles/swift-developer/DESIGN.md) explain how Apple's and community authors' skills informed the design.

Each role directory contains:

```
{role}/
├── role.yaml      # Role definition (prompt, skills, references, functions, permissions)
├── skills/        # Skill files (SKILL.md per skill)
├── subagents/     # Optional rolebox child agents
└── references/    # Optional long-form reference material
```

Rolebox discovers file-based subagents from `subagents/{subagent}/role.yaml` and injects them into the parent role as `{role}--{subagent}` dispatch targets. Keep each subagent `name` slug aligned with its directory name so dispatch IDs and local skills resolve correctly.

In DSH Standard and Rolebox Workbench, a role starts with a small set of tools.
Set `tool_preload` in the role or child that needs a tool on its first turn. For
example, a document writer can use `tool_preload: [load_role_skill, load_reference, read, write]`.
The default for a selected role is `load_role_skill`, `load_reference`, and
`read` where available. The role can discover additional authorized tools with
`role_tools` in its main session or `graph_worker_tools` in a graph node. The
`tools` map and host permissions determine which tools it can use.

Rolebox also discovers Markdown reference files under `references/`. A top-level `references:` block in `role.yaml` can provide stable names and descriptions for those files.

## Usage

Install a role with rolebox:

```bash
rolebox install software-architecture
```

This downloads the role from the default registry and installs it to your local opencode configuration.

## Adding Your Own Registry

To use a custom registry with rolebox, add it to your opencode configuration. See the [rolebox documentation](https://github.com/EricMoin/rolebox) for details on registry configuration and creating custom roles.

## Version Management

Role versions are tracked via git tags. Each release corresponds to a semver tag:

```bash
git tag v1.0.0
git push --tags
```

Individual role versions are declared in their `role.yaml` files and cross-referenced in `registry.yaml`.

## Contributing

To contribute a role, create a directory under `roles/` with a `role.yaml` and any required `skills/`, `references/`, or `subagents/`. Submit a pull request to this repository.
