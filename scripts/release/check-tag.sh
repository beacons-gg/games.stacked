#!/usr/bin/env bash
# May this tag be released now? The release workflow asks it before the gate, and again in each job
# that publishes (the update, the web image), since re-running a release's failed jobs skips the
# jobs that passed.
#
#   scripts/release/check-tag.sh <tag> <commit>
#
# Needs the full history and the tags (a checkout with fetch-depth 0), and GH_TOKEN to look up the
# GitHub Release. Refuses:
#   - a tag that isn't v<major>.<minor>.<patch>;
#   - a commit that isn't on main;
#   - a tag that isn't the newest release, so an old one (re-run, or tagged late) never publishes
#     older code over a newer update;
#   - a commit that doesn't contain the previous release's, so a tag on an old commit can't either;
#   - a tag that was released already, so re-running a finished release doesn't publish it twice.
set -euo pipefail

tag=${1:?usage: check-tag.sh <tag> <commit>}
sha=${2:?usage: check-tag.sh <tag> <commit>}
fail() { echo "::error::$1"; exit 1; }

[[ "$tag" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] \
  || fail "$tag is not a release tag: expected v<major>.<minor>.<patch>, such as v1.0.3"

git merge-base --is-ancestor "$sha" origin/main \
  || fail "$tag points at a commit that isn't on main: a release ships from main"

releases=$(git tag -l 'v*' | grep -E '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' | sort -V || true)
newest=$(tail -n 1 <<<"$releases")
[ "$newest" = "$tag" ] \
  || fail "$tag isn't the newest release ($newest is): publishing it would put older code over a newer update"

previous=$(grep -vxF -- "$tag" <<<"$releases" | tail -n 1 || true)
if [ -n "$previous" ]; then
  git merge-base --is-ancestor "$previous^{commit}" "$sha" \
    || fail "$tag's commit doesn't contain $previous's: a release never goes back"
fi

if gh release view "$tag" --repo "$GITHUB_REPOSITORY" >/dev/null 2>&1; then
  fail "$tag was released already: push a new tag to release again"
fi

echo "$tag at ${sha::8} may be released${previous:+ (after $previous)}."
