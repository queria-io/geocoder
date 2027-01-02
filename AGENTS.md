# Geocoder contributor instructions

Read [CLAUDE.md](CLAUDE.md) for the repository architecture, release process
and checks. Follow [CONTRIBUTING.md](CONTRIBUTING.md) for tests and PR content.

## Country development

Keep **one open development PR per country** targeting `main`. Start it as
a draft. Continue on its actual head branch, even if its name describes an
older experiment. This applies to work under `countries/<code>/`, including
data ingestion, indexing, API work, experiments, benchmarks and documentation.

1. Before creating a branch or PR, inspect the open PRs, including drafts.
   Match the country by changed paths as well as title and branch. For example,
   run `gh pr list --state open --limit 1000 --json number,title,headRefName,baseRefName,isDraft`
   and `gh pr diff <number> --name-only`. Check for concurrent work.
2. If a country PR exists, fetch its latest head and work from that revision.
   Keep unrelated local changes intact. Use an isolated checkout if needed.
   Push ordinary commits to the same branch. If the head moved, reconcile
   the changes and rerun affected checks before pushing. Never force-push
   over someone else's work. If multiple candidates exist, resolve ownership
   before making changes. Do not start another stack.
3. If none exists, check recent closed and merged work. Start from current
   `main` for a new development cycle. Recheck for an open country PR
   immediately before opening the draft. Never target a previous phase's branch.
4. At milestones, update the same PR description with cumulative scope,
   verification commands, measured results, limitations and outstanding
   review items. Preserve earlier feedback and links. Keep detailed experiment
   logs and restricted inputs in the designated private workspace. Use the
   commit history for individual steps. Keep the draft open until ready for review.

Keep independent shared infrastructure changes in a separate focused PR.
Check existing shared work first and link dependencies in the country PR.
Keep other countries' changes out of the country branch.

Use Conventional Commits. Leave merges and releases to maintainers.
Do not push directly to `main` or `production`. Closing unrelated PRs,
deleting branches and rewriting history are outside routine country work.
