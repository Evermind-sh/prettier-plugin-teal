# Releasing

Releases are cut by the **Release** workflow (`.github/workflows/release.yml`) and nowhere else. No one publishes from
a laptop, and the repo holds no npm token.

This is the repo's only GitHub Actions workflow. Checks run on Nx Cloud CI (`.nx/pipelines/ci.yaml`), but npm trusted
publishing, which gives the package its provenance and needs no token, works only from GitHub Actions, GitLab CI and
CircleCI. Nx Cloud CI has no OIDC identity tokens and no manual trigger, so it cannot publish this way.

## How a release works

1. A maintainer runs **Release** from the Actions tab on `main`.
2. The `release` job tests the code, then runs [Nx Release](https://nx.dev/docs/guides/nx-release). It picks the version
   from the Conventional Commits since the last tag (`feat` is a minor bump, `fix` a patch, `!` or `BREAKING CHANGE`
   a major one) unless a version is given. It builds the package first and writes the version into the built
   `dist/packages/prettier-plugin-teal/package.json`; the source manifest keeps `0.0.0`, and the current version is read
   from the latest `v*` tag. It writes `CHANGELOG.md`, commits `chore(release): <version>`, tags `v<version>`, pushes
   both, and creates the GitHub release with the changelog entry. It then checks the built package (no dependencies,
   every runtime file present), smoke-tests it and packs the tarball. This job has no npm credentials.
3. The `stage` job runs in the `npm` environment. It stages that exact tarball with `npm stage publish`, authenticated
   by [trusted publishing](https://docs.npmjs.com/trusted-publishers) (a short-lived OIDC token, no secret). npm
   attaches a [provenance attestation](https://docs.npmjs.com/generating-provenance-statements) linking the package to
   the commit and the workflow run. This job installs nothing and runs no project code.
4. A maintainer reviews the staged version on npmjs.com (**Staged Packages**) or with `npm stage list
@evermind-sh/prettier-plugin-teal` and `npm stage view <id>`, then approves it with two-factor authentication (`npm stage
approve <id>` or **Approve**). Only then is it public.

A version with a prerelease part (`1.2.0-beta.0`) goes to the `next` dist-tag; any other goes to `latest`.

## Cutting a release

1. Check that `main` is green and that the merged pull request titles say what changed; they become the changelog.
2. Actions → **Release** → **Run workflow** on `main`, with **Dry run** ticked (the default). Read the log: the version
   Nx picked, the changelog entry and the files `npm stage publish --dry-run` would send.
3. Run it again with **Dry run** cleared. Leave **version** as `auto`, or give `patch`, `minor`, `major`, a prerelease
   kind or an exact version.
4. Approve the staged version on npm with 2FA. Check the package page shows the provenance badge, and that
   `npm view @evermind-sh/prettier-plugin-teal version` gives the new version.

If `stage` fails after `release` succeeded, the tag and GitHub release already exist. Fix the cause and rerun only the
failed job (**Re-run failed jobs**): it stages the same tarball.

## One-time setup

Done once, by an owner of the GitHub repo and the npm package. `tools/setup-release.sh` does the scriptable parts: each
subcommand prints what it would run, and `--apply` runs it. Merge the release workflow to `main` first; npm can only
trust a workflow that exists.

1. **GitHub** (repo admin, `gh auth login` done): `tools/setup-release.sh github --apply`. It creates the `npm`
   environment (deployment branches limited to `main`), turns on private vulnerability reporting (which SECURITY.md
   points reporters to) and adds a tag ruleset so only admins can move or delete `v*`
   tags. Optionally add yourself as a required reviewer on the `npm` environment (Settings → Environments → npm), so the
   stage job waits for a click. Keep the repo public: npm only generates provenance for public repos.
2. **Create the npm organization** (not scriptable): the package is `@evermind-sh/prettier-plugin-teal`, so the
   `evermind-sh` scope must exist first. On npmjs.com choose **Add Organization**, name it `evermind-sh` and pick the
   free plan (public packages need no paid plan). Make yourself an owner, turn on 2FA for the account, and
   (Organization → Settings) require 2FA for members.
3. **Create the package on npm** (an npm account with 2FA, npm 11.15 or later): `tools/setup-release.sh bootstrap
--apply`. `npm trust` only works on a package that exists, and a staged version that is rejected never becomes one,
   so this publishes the built `0.0.0` as a placeholder (2FA in the browser, no provenance outside CI). After the first
   real release, deprecate it: `npm deprecate @evermind-sh/prettier-plugin-teal@0.0.0 "placeholder, use 0.1.0 or later"`.
4. **Add the trusted publisher**: `tools/setup-release.sh trust --apply`. It allows only `release.yml` in the `npm`
   environment, and only `npm stage publish`, so every automated publish needs a maintainer's 2FA approval. On npmjs.com
   it appears under the package's Settings → Trusted Publisher.
5. **Disallow tokens** (not scriptable): npmjs.com → the package → Settings → Publishing access → **Require two-factor
   authentication and disallow tokens**. Trusted publishing keeps working; no token, stolen or not, can publish.
6. **Keep `main` free of rules that block direct pushes** (a ruleset or branch protection that requires pull requests
   or status checks). The `release` job pushes the release commit with the Actions token, and GitHub does not let the
   Actions app bypass a ruleset, so such a rule makes the job fail. If `main` needs one, change the job to push with a
   GitHub App token first.
7. **Run the first release within 2 days of step 4**, or npm expires the trusted publisher and you repeat step 4:
   **Release** with **first-release** ticked and **version** `0.1.0` (or the one you want), first with **Dry run** ticked
   and then cleared. Then approve the staged version as above.

### Checking it worked

- The package page shows the provenance badge and links to the workflow run.
- `npm view @evermind-sh/prettier-plugin-teal version` gives the new version.
- `npm audit signatures` in a project that installs the package reports a verified attestation for it.
- The package's settings on npmjs.com list the trusted publisher with only staged publishing allowed, and tokens
  disallowed.
