#!/usr/bin/env bash
set -euo pipefail

# Prints the GitHub release notes (Markdown) for VERSION, built from the commits
# since the previous tag:
#   - merge commits, version bumps and chores are dropped
#   - commits are grouped by Conventional Commit type (feat -> New, fix -> Fixes,
#     perf -> Improvements, refactor/test/docs/... -> Under the hood)
#   - "(#123)" and "#123" become links, the commit hash is not shown
#   - internal work and Dependabot bumps are collapsed into <details>
#
# Usage: scripts/release-notes.sh <VERSION> [PREV_TAG] [END_REF]
#   PREV_TAG defaults to the newest tag before END_REF other than v<VERSION>.
#   END_REF defaults to HEAD.

VERSION="${1:?Usage: $0 <VERSION> [PREV_TAG] [END_REF]}"
END_REF="${3:-HEAD}"
PREV_TAG="${2:-$(git describe --tags --abbrev=0 --exclude "v${VERSION}" "${END_REF}" 2>/dev/null || true)}"
REPO_URL="https://github.com/wickenico/WailBrew"

if [[ -z "$PREV_TAG" ]]; then
  echo "No previous tag found; cannot generate release notes." >&2
  exit 1
fi

RANGE="${PREV_TAG}..${END_REF}"

# Human commits only: no merges, no Dependabot, no version bumps, no chores.
SUBJECTS=$(git log "$RANGE" --reverse --no-merges --pretty=format:"%an|%s" \
  --invert-grep -E --grep="[Bb]ump.*[0-9]+\.[0-9]+\.[0-9]+|^[Vv]ersion.*[0-9]+\.[0-9]+\.[0-9]+|^[Cc]hore" \
  | grep -vE "^dependabot(-preview)?\[bot\]\|" | sed 's/^[^|]*|//' || true)

DEPENDENCIES=$(git log "$RANGE" --reverse --pretty=format:"%s" \
  --author="dependabot\[bot\]" --author="dependabot-preview\[bot\]" || true)

NEW=""; FIXES=""; IMPROVEMENTS=""; INTERNAL=""; OTHER=""

# Turns "fix(scope): do the thing (#12)" into "Do the thing ([#12](url))".
format_line() {
  local text="$1"
  text="$(printf '%s' "$text" | sed -E 's/^[a-zA-Z]+(\([^)]*\))?!?:[[:space:]]*//')"
  text="$(printf '%s' "${text:0:1}" | tr '[:lower:]' '[:upper:]')${text:1}"
  printf '%s' "$text" | perl -pe "s{\\(#(\\d+)\\)}{([#\$1]($REPO_URL/pull/\$1))}g; s{(?<![\\[/\\w])#(\\d+)(?!\\])}{[#\$1]($REPO_URL/issues/\$1)}g"
}

while IFS= read -r subject; do
  [[ -z "$subject" ]] && continue
  type="$(printf '%s' "$subject" | sed -nE 's/^([a-zA-Z]+)(\([^)]*\))?!?:.*/\1/p' | tr '[:upper:]' '[:lower:]')"
  line="- $(format_line "$subject")"$'\n'
  case "$type" in
    feat)                          NEW+="$line" ;;
    fix)                           FIXES+="$line" ;;
    perf)                          IMPROVEMENTS+="$line" ;;
    refactor|test|docs|style|build|ci) INTERNAL+="$line" ;;
    *)                             OTHER+="$line" ;;
  esac
done <<< "$SUBJECTS"

section() { # title, body
  [[ -z "$2" ]] && return 0
  printf '## %s\n\n%s\n' "$1" "$2"
}

details() { # summary, body
  [[ -z "$2" ]] && return 0
  printf '<details>\n<summary>%s</summary>\n\n%s\n</details>\n\n' "$1" "$2"
}

count() { printf '%s' "$1" | grep -c . || true; }

section "✨ New" "$NEW"
section "🐛 Fixes" "$FIXES"
section "⚡ Improvements" "$IMPROVEMENTS"
section "Other changes" "$OTHER"

if [[ -z "$NEW$FIXES$IMPROVEMENTS$OTHER$INTERNAL$DEPENDENCIES" ]]; then
  echo "## Changes"
  echo
  echo "No changes detected"
  echo
fi

if [[ -n "$INTERNAL" ]]; then
  echo "## 🔧 Under the hood"
  echo
  details "$(count "$INTERNAL") internal changes (refactors, tests, docs)" "$INTERNAL"
fi

if [[ -n "$DEPENDENCIES" ]]; then
  DEP_LINES="$(printf '%s\n' "$DEPENDENCIES" | sed -E 's/^chore\([^)]*\): //; s/^/- /')"
  echo "## Dependencies"
  echo
  details "$(count "$DEPENDENCIES") dependency updates" "$DEP_LINES"$'\n'
fi

echo "## Feedback & Support"
echo
echo "- **Questions, ideas, troubleshooting:** [r/WailBrew](https://www.reddit.com/r/WailBrew)"
echo "- **Found a bug?** [Open an issue](${REPO_URL}/issues/new/choose)"
echo "- **Like WailBrew?** A [star on GitHub](${REPO_URL}) helps others find it."
echo "- **Support development:** WailBrew is free, open source and built in my spare time. Please consider [sponsoring on GitHub](https://github.com/sponsors/wickenico) or [buying me a coffee](https://ko-fi.com/wickenico). Thank you! ❤️"
echo
echo "**Full Changelog**: ${REPO_URL}/compare/${PREV_TAG}...v${VERSION}"
