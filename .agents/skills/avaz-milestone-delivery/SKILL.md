---
name: avaz-milestone-delivery
description: "Plan or execute an authorized Avaz React reconstruction milestone using its evidence, dependencies and acceptance gates. Use for this project\u2019s delivery work, not unrelated React tasks."
---

# Avaz milestone delivery

Read the repository AGENTS.md, current user instruction and planning/project-state.json. The initial setup is planning-only. A later explicit start request defines the authorized milestone; this skill does not itself authorize implementation or add a separate approval requirement.

1. Locate the milestone in planning/milestones.json and its feature rows in docs/FEATURE-COVERAGE.md. Check entry dependencies and separate resolvable work from content/service blockers.
2. Read only the relevant sections of docs/ARCHITECTURE.md and reference/manifest.json. Classify source facts and proposed web adaptations; record an unresolved behavior before making it part of a contract.
3. Assign bounded ownership and agree data/event interfaces before parallel edits. Keep one writer for schemas, core stores and dependency files. Use an independent reviewer for persistence and communication changes.
4. During authorized implementation, preserve stable card placement and independent navigation/composition/playback. Missing resources and real-service gaps remain visible. Use docs/BACKEND-HANDOFF.md for external-service work.
5. Run the relevant cases from docs/ACCEPTANCE.md and the milestone gate. Record actual commands, devices/results and remaining limits; update the milestone/coverage only to the achieved state.

Report the concrete outcome, evidence, changed files and next dependency. Do not relabel a partial or mock-backed milestone as complete. An already-authorized action does not need another permission question.

When a later user starts a milestone whose prerequisites are incomplete, identify the unmet gates first. Do the smallest necessary reversible local prerequisite work that is clearly implied by the requested outcome; do not expand it into every earlier milestone. Continue independent tasks within the requested scope. Record unfinished prerequisites honestly, and ask only for a material scope/product decision that cannot be inferred.

Execution now starts M01 → S01 → B01 → B02 → M02. Read SECURITY.md for cross-cutting gates; backend/identity foundations are not deferred to M13.
