# /release-packaging — Build Bundle & Integrity Check

1. Inspect the existing project and its actual engine output directories.
2. Read engine build reports and QA evidence; do not infer success from a folder name.
3. Configure igs.release.json using templates/igs.release.example.json as a starting point.
4. Mark only expected outputs as required; keep optional targets explicit.
5. Run python tools/release_packager.py --project <game> --validate-only and resolve all errors.
6. Run the packager to create the ZIP, manifest, JSON report, and Markdown report.
7. Inspect the manifest and SHA-256 values; review missing optional outputs and evidence warnings.
8. Install/launch the packaged build on each target platform and record those checks separately.

A successful package is not a successful engine build, store submission, runtime test, or device benchmark.
