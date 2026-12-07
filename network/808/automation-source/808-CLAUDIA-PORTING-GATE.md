# 808 Claudia automation porting gate

The Claudia draft writer has been adapted for 808.news: Hawaii island classification, 808 memory project keys, 808 newsroom identity and an exact independent Supabase project-reference guard are in place. The automation workflow remains disabled by default until the independent 808 backend and source review are ready.

## Mandatory before enabling
- Hawaii island and community classification has been added; verify it against the complete Hawaii source registry.
- Use only 808 memory project keys, independent 808 endpoints and 808 secrets.
- Register and validate the Hawaii source registry; source presence is not republication permission.
- Enforce a minimum of 121 substantive words in every public article body, excluding headline, summary, metadata and source list. The writer now holds shorter drafts for editor review before the public insert; never pad.
- Require evidence-based verification and human review for unverified/developing items.
- Add automated tests for writer locality classification, duplicate handling, word counting, minimum-word enforcement, source attribution and safe failure; these have not yet been run against this copied writer.
- Use only independent 808 Supabase credentials and storage buckets.
- Run the workflow only from the future independent 808 repository after code review.

The writer exits unless \`808_CLAUDIA_WRITER_ENABLED=true\`; the copied workflow sets it to false. This is an intentional safety interlock, not a working publishing integration.
