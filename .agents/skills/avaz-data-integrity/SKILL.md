---
name: avaz-data-integrity
description: "Design, implement or audit Avaz vocabulary imports, scoped settings, linked folders, editing and backup recovery. Use when data identity, migration or persistence is affected."
---

# Avaz data integrity

Apply the current authorized scope from AGENTS.md and planning/project-state.json. Begin with reference/decoded/populated-model-findings.md, populated-database-schema.sql and the specific settings/native findings relevant to the change. Read docs/ARCHITECTURE.md for repository boundaries.

Keep these distinctions in contracts and fixtures:

- ZID versus Z_PK; configured Home versus structural root; placement versus reusable picture; ZLEVEL_ID versus hierarchy depth.
- Content coordinates versus viewport position; per-preset references; gaps versus deliberate compaction.
- Link-source path context versus pointer-target content; pointer links versus explicit jump actions.
- Ordered extra-property map merging versus field-specific override precedence. Preserve raw strings, nulls and unknown fields.
- Locale/vocabulary-scoped settings versus locale-only voice and global touch preferences. This backup’s values are not defaults.
- Caption TTS, custom TTS text, file references and missing/ambiguous media. Basename matching alone is insufficient identity.

For import/edit/restore, stage validation before committing, keep the prior active vocabulary recoverable and specify collision/concurrency behavior. Test failures that could destroy or misbind communication data. Verify semantic export/import equality including geometry, settings scopes and media references.

The 62,504 placements, 4,502 pictures, 12 roots and 66 pointers are expectations for the named source fixture only. Empty overrides/frozen/prediction tables do not constrain all valid imports. Use synthetic committed fixtures for sparse cases; keep raw private data and recordings outside Git. Reference paths are in .local/evidence-paths.json when available.

Report violations with IDs/aggregates rather than personal communication contents. A proposed schema change cannot erase an unresolved field or silently promote a sample invariant into a universal rule.

For PostgreSQL-backed records, also apply avaz-secure-backend guidance: source identity is not tenant authority. Test current profile membership, scoped queries, RLS runtime-role behavior where used, and local/server conflict recovery.
