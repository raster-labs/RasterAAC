---
name: avaz-parity-audit
description: "Independently qualify Avaz React milestones against decoded data, compiled behavior and controlled device observations. Use for parity reviews and release acceptance."
---

# Avaz parity audit

Read AGENTS.md, the requested milestone and docs/ACCEPTANCE.md. Inspect actual implementation and tests within the authorized review scope. Do not change the implementer’s files during an independent audit.

Trace each claimed feature through docs/FEATURE-COVERAGE.md to DATA, CODE, RUNTIME, STATIC or DESIGN evidence. Use reference/manifest.json; newer decoded/AOT findings supersede earlier missing-data assumptions. Do not use uncontrolled tablet captures to establish causality.

Focus checks on identity/scopes, stable layout slots, link context, sentence persistence, category exclusion, asynchronous speech/composition/navigation, stale callbacks, unknown-property preservation and recoverable writes. For prediction/media, identify the actual pack/corpus/provider and its coverage; a placeholder or mock cannot establish parity.

Test meaningful boundary cases from the acceptance plan, including physical audible/touch behavior where required. Do not infer browser support from Android implementation, runtime success from compiled symbols, full offline behavior from a networked voice test, or durable storage from one reload.

Return findings with severity, reproduction, source/code pointers and affected gate. Separate accepted evidence, defects, approved web adaptations and open product/resource dependencies. Do not declare full parity while a required row is unresolved. The primary agent owns the acceptance decision; the implementer must not self-certify a high-risk change.

Security claims additionally require avaz-security-review evidence. Passing source parity does not establish secure authorization, passkey recovery, container isolation or protected data handling.
