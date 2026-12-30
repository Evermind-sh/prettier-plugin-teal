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
prettier-plugin-teal` and `npm stage view <id>`, then approves it with two-factor authentication (`npm stage
approve <id>` or **Approve**). Only then is it public.

A version with a prerelease part (`1.2.0-beta.0`) goes to the `next` dist-tag; any other goes to `latest`.

## Cutting a release

1. Check that `main` is green and that the merged pull request titles say what changed; they become the changelog.
2. Actions → **Release** → **Run workflow** on `main`, with **Dry run** ticked (the default). Read the log: the version
   Nx picked, the changelog entry and the files `npm stage publish --dry-run` would send.
3. Run it again with **Dry run** cleared. Leave **version** as `auto`, or give `patch`, `minor`, `major`, a prerelease
   kind or an exact version.
4. Approve the staged version on npm with 2FA. Check the package page shows the provenance badge, and that
   `npm view prettier-plugin-teal version` gives the new version.

If `stage` fails after `release` succeeded, the tag and GitHub release already exist. Fix the cause and rerun only the
failed job (**Re-run failed jobs**): it stages the same tarball.

## One-time setup

Done once, by an owner of the GitHub repo and the npm package.

### Before the first release

1. **Keep the repo public.** npm only generates provenance for packages built from a public repo, and
   GitHub-hosted runners are free without limit for public repos.
2. **Create the `npm` environment** (Settings → Environments → New environment, named exactly `npm`). Under
   **Deployment branches and tags**, allow only `main`. Optionally add yourself as a required reviewer, so the stage job
   waits for a click before it runs.
3. **Let the workflow push the release commit.** If `main` gets a ruleset or branch protection, give the GitHub Actions
   app a bypass for it, or the `release` job cannot push. Add a tag ruleset on `v*` so that only maintainers and
   Actions can create release tags.
4. **Turn on private vulnerability reporting** (Settings → Code security), which SECURITY.md points reporters to.

### Creating the package and its trusted publisher

npm configures trusted publishing per package, and the package does not exist until something publishes it. Create it
with a staged publish from a maintainer's machine, which needs 2FA to approve and no token:

```sh
pnpm install --frozen-lockfile
pnpm nx run prettier-plugin-teal:build     # builds dist/packages/prettier-plugin-teal
npm login                                  # an npm account with 2FA turned on
npm stage publish ./dist/packages/prettier-plugin-teal --provenance=false
npm stage list prettier-plugin-teal        # npm has published the 0.0.0-stage placeholder
npm stage reject <id>                      # drop the 0.0.0 build; the first real release comes from CI
```

Then, on npmjs.com, open **prettier-plugin-teal → Settings**:

1. **Trusted publisher → GitHub Actions**: organization `Evermind-sh`, repository `prettier-plugin-teal`, workflow
   filename `release.yml`, environment `npm`. Under **Allowed actions**, leave only `npm stage publish` (always allowed);
   do not allow `npm publish` or `npm dist-tag`. Every CI publish then needs a maintainer's 2FA approval.
2. **Publishing access → Require two-factor authentication and disallow tokens.** Trusted publishing keeps working;
   no token, stolen or not, can publish.
3. Run the first real release within **2 days** of creating the trusted publisher, or the configuration expires and
   has to be made again: **Release** with **first-release** ticked and **version** `0.1.0` (or the version you want).

### Checking it worked

- The package page shows the provenance badge and links to the workflow run.
- `npm audit signatures` in a project that installs the package reports a verified attestation for it.
- Settings on npmjs.com list the trusted publisher with only staged publishing allowed, and tokens disallowed.
