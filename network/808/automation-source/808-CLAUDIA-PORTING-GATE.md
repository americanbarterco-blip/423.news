# 808 Claudia automation porting gate

The copied 423 Claudia writer and workflows are quarantined. They are source material, not deployable workflows.

## Mandatory before enabling
- Replace Tennessee/423 locality classification with Hawaii island and community classification.
- Replace 423 memory project keys and all 423 endpoints with 808-specific configuration.
- Register and validate the Hawaii source registry; source presence is not republication permission.
- Enforce a minimum of 121 substantive words in every public article body, excluding headline, summary, metadata and source list. Never pad; save shorter supported items for editor review.
- Require evidence-based verification and human review for unverified/developing items.
- Add tests for locality classification, duplicate handling, word counting, minimum-word enforcement, source attribution and safe failure.
- Use only independent 808 Supabase credentials and storage buckets.
- Run the workflow only from the future independent 808 repository after code review.

The writer exits unless \`808_CLAUDIA_WRITER_ENABLED=true\`; the copied workflow sets it to false. This is an intentional safety interlock, not a working publishing integration.
