# V2 independent audit — 26 December 2026

Decision: retain QA1 as security baseline; V2 is a development branch, not a replacement release.

- Incoming ZIP CRC passed; 87/87 SHA256 entries passed.
- Reproduced 38/38 local checks, 3 live checks not tested; standalone XLSX 5/5 (already included in 38).
- Three independent adversarial checks failed on original and passed after targeted patches: missing consent, non-string submission ID, reordered migration schema. Original 38 checks still pass after patches. Total 41 distinct local checks pass. Run `node 07_Automated_Tests/audit-v2.cjs` separately.
- Gemini's local counts are reproducible; its 9/10 rating and claim that only live boundaries remain are not supported.
- Static review: upgrade-rollback.mjs changes version metadata but does not install new source; rollback overlays files rather than removing newly introduced files. Fleet verification defaults to success and thrown verification errors are not caught. Drift audit checks listed files only. These are not real release upgrades.
- Config overrides can change tenant identity; installer saves configuration without binding workbook identity; admin override and workbook-level isolation need review. Backup captures values only, not formulas, and restore is destructive/nontransactional. Migration now rejects non-prefix headers; installer still does not invoke migration. P01 consent and ID fixes are deliberately narrow; native webhook, stable literal cell semantics and recovery remain uncertified.
- Missing evidence: verified source upgrade artifact and exact rollback, formula-preserving recovery, native per-client OAuth/trigger handover, concurrent live ingestion and inbox timing. No new native execution performed; prior QA1 Sheets fixture evidence is not V2 runtime evidence.
- Astra scope: reconcile QA1 security fixes with V2 fleet/ops additions; transactional source upgrade/rollback and schema recovery; private native P01 canary and real concurrency/notification acceptance. No need to repeat baseline research.
- P01 remains conditional $150 pilot preparation only; P02–P05 development candidates. No spend, production changes or external communications. Patch archive is not certified for deployment.
