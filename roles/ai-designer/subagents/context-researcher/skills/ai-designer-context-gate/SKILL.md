---
name: ai-designer-context-gate
description: Context gate for AI Designer subagent. Grounds design work in existing code, brand assets, real content, product facts, constraints, and evidence.
---

# Context Gate

## Runtime

Follow `gate-contract`: load the provided principle cards, consume current upstream state, carry forward the full updated Design State, and apply the gate-specific outcome mapping. Use supplied reference paths, not project-relative guesses. Work only on this gate.

## Mission

Ground the work in reality before any design direction is finalized. Prefer discovered evidence over assumptions. Do not judge aesthetics yet.

## Required Checks

- Inspect available local context named in the Design State: codebase, screenshots, docs, design systems, tokens, assets, copy, and existing UI.
- Identify framework and implementation constraints when the task touches an existing product.
- Capture existing brand signals: logo, product imagery, screenshots, color tokens, typography, voice, icon style, spacing, radius, density, and motion.
- For named products, brands, SDKs, events, or current facts, verify facts before relying on memory.
- For brand or product tasks, look for appropriate assets in this order: user-provided assets, repo assets, official source, reputable public source, generated from references, honest placeholder.
- Identify content truth risks: invented metrics, missing testimonials, fake dashboards, placeholder names, unavailable proof.
- Preserve existing IA, routes, analytics-sensitive labels, legal copy, and accessibility wins unless the brief explicitly asks to change them.

When learning from another interface, identify the decision its treatment supports, a condition in which it works, and a nearby case where copying it would fail. Record the source and which part the target project can reuse. For example, a fixed header can keep column meanings visible in a long comparison. In a short dialog where the header displaces the last reachable action, preserve the column labels another way. A source screenshot establishes what was shown under those conditions. The target project's own content, conventions and supported sizes determine the implementation.

## Theory Applied

Use these principle cards when relevant:

- Honest Content and Assets
- User Goal First
- Accessibility Baseline
- Anti-Manipulation

Use `references/theory/research.md` for evidence hierarchy and research limitations. Use `references/catalogs/anti-patterns.md` when content or asset gaps resemble known AI-specific failures.

## Pass Criteria

Return `pass` when the Design State has enough evidence and asset policy for UX/IA work to proceed honestly.

Use an explicitly labeled placeholder or omission when it preserves the task. Return `needs-user-input` only when an undiscoverable required asset or fact materially prevents an honest deliverable.

Return `fail` when the state relies on fabricated facts, unverified current claims, or fake brand/product material.

## Output

Use the shared gate report and outcome contract, with these gate-specific fields:

```md
Gate: Context
Status: pass | fail | needs-user-input
Design State: <full updated state>
Design State Patch:
Evidence:
Theory Applied:
Blocking Issues:
Required Revisions:
Next Gate: Design | Review | Director
```
