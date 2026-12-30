#!/usr/bin/env bash
# One-time release setup (docs/RELEASING.md). Each step prints what it would run; add --apply to run it.
#
#   tools/setup-release.sh github      GitHub: the `npm` environment, private vulnerability reporting, the v* tag ruleset
#   tools/setup-release.sh bootstrap   npm: stage a placeholder so the package exists, then reject it (needs the
#                                      @evermind-sh npm organization, see docs/RELEASING.md)
#   tools/setup-release.sh trust       npm: add the trusted publisher (release.yml, environment npm, stage-only)
#
# Run `github` as a repo admin with `gh auth login` done, and the npm steps from an account that owns the package with
# 2FA on and npm 11.15 or later. Not scriptable, see docs/RELEASING.md: npm's "disallow tokens" setting, keeping
# `main` free of rules that block the release job's push, approving a staged version, and the first Release run.
set -euo pipefail

# `gh api` and `npm` would otherwise open a pager on a terminal and wait for `q`.
export GH_PAGER=cat PAGER=cat NPM_CONFIG_PAGER=cat

REPO="${REPO:-Evermind-sh/prettier-plugin-teal}"
PKG=@evermind-sh/prettier-plugin-teal
DIST=dist/packages/prettier-plugin-teal
APPLY=false

run() {
  printf '+ %s\n' "$*"
  if $APPLY; then "$@"; fi
}

github() {
  # The environment the stage job runs in; only `main` may deploy to it.
  run gh api --silent -X PUT "repos/$REPO/environments/npm" \
    -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
  run gh api --silent -X POST "repos/$REPO/environments/npm/deployment-branch-policies" -f name=main -f type=branch ||
    echo "  (the main policy may already exist)"
  # SECURITY.md points reporters here.
  run gh api --silent -X PUT "repos/$REPO/private-vulnerability-reporting"
  # Only repository admins (role 5) may move or delete a v* tag once it exists. Creating one is not restricted: the
  # release job creates the tag with the Actions token, and GitHub does not let the Actions app bypass a ruleset.
  if $APPLY && gh api "repos/$REPO/rulesets" --jq '.[].name' | grep -qx 'release tags'; then
    echo "+ ruleset 'release tags' already exists"
  else
    ruleset='{"name":"release tags","target":"tag","enforcement":"active",
      "conditions":{"ref_name":{"include":["refs/tags/v*"],"exclude":[]}},
      "rules":[{"type":"update"},{"type":"deletion"}],
      "bypass_actors":[{"actor_id":5,"actor_type":"RepositoryRole","bypass_mode":"always"}]}'
    printf '+ gh api -X POST repos/%s/rulesets --input - <<< %s\n' "$REPO" "$(jq -c . <<<"$ruleset")"
    if $APPLY; then gh api -X POST "repos/$REPO/rulesets" --input - --jq '"created ruleset: " + .name' <<<"$ruleset"; fi
  fi
}

bootstrap() {
  # npm sets up trusted publishing per package, and the package does not exist until something is staged or published.
  # The placeholder is rejected, never approved, so nothing becomes public.
  run npm whoami
  run npm org ls evermind-sh
  run pnpm install --frozen-lockfile
  run pnpm nx run prettier-plugin-teal:build
  run npm stage publish "./$DIST" --provenance=false
  run npm stage list "$PKG"
  if $APPLY; then
    read -rp "Id of the staged placeholder to reject: " id
    run npm stage reject "$id"
  else
    echo "+ npm stage reject <id of the staged placeholder>"
  fi
}

trust() {
  # Stage-only: every automated publish waits for a maintainer's 2FA approval on npm. Do this, then run the first
  # Release within 2 days or npm expires the configuration.
  run npm trust github "$PKG" --file release.yml --repo "$REPO" --env npm --allow-stage-publish
}

cmd="${1:-}"
shift || true
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=true ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done
case "$cmd" in
  github | bootstrap | trust) "$cmd" ;;
  *) sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
$APPLY || echo "(dry run: nothing was changed; add --apply to run it)"
