#!/usr/bin/env bash
# Regression tests for the publishing gates. All GitHub, Git and Apple signing/
# notarization commands are mocked. Only dummy bundles in a temporary directory
# are zipped/extracted; this never publishes a release or changes the real repo.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(mktemp -d "${TMPDIR:-/tmp}/wailbrew-release-tests.XXXXXX")"
trap 'rm -rf -- "$ROOT"' EXIT
mkdir -p "$ROOT/bin"

cat > "$ROOT/bin/mock" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
cmd="$(basename "$0")"
printf '%s %s\n' "$cmd" "$*" >> "$CALLS"
case "$cmd:$1" in
  git:branch) echo main ;;
  git:status)
    if [[ "$SCENARIO" == status-error ]]; then exit 1; fi
    if [[ "$SCENARIO" == untracked ]]; then echo '?? stray.go'; fi ;;
  git:fetch) : ;;
  git:rev-parse)
    if [[ "$2" == -q ]]; then exit 1; fi
    if [[ "$SCENARIO" == head-error && "$2" == HEAD ]]; then exit 1; fi
    echo fake-head ;;
  git:ls-remote)
    if [[ "$SCENARIO" == remote-error ]]; then exit 1; fi ;;
  git:tag|git:push) : ;;
  gh:auth) : ;;
  gh:release)
    case "$2" in
      view)
        if [[ "$*" == *--json* ]]; then echo 'https://example.invalid/release'; else exit 1; fi ;;
      create) : ;;
      *) exit 99 ;;
    esac ;;
  security:find-identity) echo '1) MOCK "Developer ID Application: Test Only"' ;;
  lipo:-archs) echo 'arm64 x86_64' ;;
  codesign:--force) : ;;
  codesign:--verify)
    if [[ "$SCENARIO" == archive-signature && "$*" == *wailbrew-release-verify.* ]]; then exit 1; fi ;;
  xcrun:notarytool)
    case "$SCENARIO" in
      notary-error) exit 1 ;;
      rejected) echo '{"status":"Invalid"}' ;;
      pending) echo '{"status":"In Progress"}' ;;
      malformed) echo 'invalid JSON' ;;
      *) echo '{"status":"Accepted"}' ;;
    esac ;;
  xcrun:stapler)
    case "$2" in
      staple)
        if [[ "$SCENARIO" == staple ]]; then exit 1; fi ;;
      validate)
        if [[ "$SCENARIO" == validation ]]; then exit 1; fi
        if [[ "$SCENARIO" == archive-validation && "$*" == *wailbrew-release-verify.* ]]; then exit 1; fi ;;
      *) exit 99 ;;
    esac ;;
  spctl:--assess)
    if [[ "$SCENARIO" == gatekeeper ]]; then exit 1; fi ;;
  *) echo "Unexpected command: $cmd $*" >&2; exit 99 ;;
esac
MOCK
chmod +x "$ROOT/bin/mock"
for name in git gh security lipo codesign xcrun spctl; do
  ln -s mock "$ROOT/bin/$name"
done

fail() { printf 'FAIL: %s\n' "$*" >&2; exit 1; }

run_case() {
  local scenario="$1" expected="$2" message="$3"
  local version="${4:-1.0.0}" title="${5:-WailBrew 1.0}" override="${6:-}"
  local fixture app bundle_version calls result out
  fixture="$(mktemp -d "$ROOT/case.XXXXXX")"
  app="$fixture/build/bin/WailBrew.app"
  calls="$fixture/calls.log"
  out="$fixture/output.log"
  mkdir -p "$app/Contents/MacOS" "$fixture/scripts" "$fixture/frontend" "$fixture/tmp"
  cp "$SCRIPT_DIR/release.sh" "$fixture/scripts/"
  cp "$SCRIPT_DIR/../get-version.js" "$fixture/"
  printf '{"version":"%s"}\n' "$version" > "$fixture/frontend/package.json"
  printf 'fixture release notes\n' > "$fixture/notes.md"
  printf 'not an executable; test fixture only\n' > "$app/Contents/MacOS/WailBrew"
  bundle_version="$version"
  if [[ "$scenario" == wrong-version ]]; then bundle_version=0.15.8; fi
  cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>WailBrew</string>
<key>CFBundleShortVersionString</key><string>$bundle_version</string>
<key>CFBundleVersion</key><string>$bundle_version</string>
</dict></plist>
PLIST

  result=0
  (
    cd "$fixture"
    # Explicit fixture environment prevents inherited release credentials,
    # flags or paths from influencing the test.
    PATH="$ROOT/bin:$PATH" CALLS="$calls" SCENARIO="$scenario" \
      TMPDIR="$fixture/tmp" YES=1 IDENTITY="" NOTARY_PROFILE="mock-profile" \
      RELEASE_TITLE="$override" NOTES_FILE="$fixture/notes.md" \
      bash scripts/release.sh "$version"
  ) > "$out" 2>&1 || result=$?

  if [[ "$expected" == pass ]]; then
    [[ "$result" == 0 ]] || { cat "$out"; fail "$scenario returned $result"; }
    grep -Fxq "git tag v$version" "$calls" || fail "$scenario did not tag expected version"
    grep -Fxq "git push --quiet origin v$version" "$calls" || fail "$scenario did not push expected tag"
    grep -Fxq "gh release create v$version releases/wailbrew-v$version.zip --verify-tag --title $title --notes-file releases/notes-v$version.md" "$calls" || fail "$scenario release title/arguments incorrect"
    grep -q '^spctl --assess .*wailbrew-release-verify\.' "$calls" || fail "$scenario did not assess the extracted archive"
    cmp -s "$fixture/notes.md" "$fixture/releases/notes-v$version.md" || fail "$scenario custom notes were not preserved"
    # Gatekeeper must succeed before the first publication action.
    local verify_line tag_line
    verify_line="$(grep -n '^spctl --assess' "$calls" | cut -d: -f1)"
    tag_line="$(grep -n '^git tag ' "$calls" | cut -d: -f1)"
    [[ "$verify_line" -lt "$tag_line" ]] || fail "$scenario tagged before assessment"
  else
    [[ "$result" != 0 ]] || fail "$scenario unexpectedly succeeded"
    grep -Fq "$message" "$out" || { cat "$out"; fail "$scenario failed for the wrong reason"; }
    if grep -Eq '^(git (tag|push)|gh release create) ' "$calls"; then
      fail "$scenario tried to publish despite a failed check"
    fi
  fi
  [[ -z "$(find "$fixture/tmp" -mindepth 1 -maxdepth 1 -name 'wailbrew-release-verify.*' -print)" ]] || fail "$scenario left extracted archive behind"
  printf 'PASS: %s\n' "$scenario"
}

run_case success pass ''
run_case custom-title pass '' 1.0.0 'Custom release title' 'Custom release title'
run_case patch-title pass '' 1.0.1 v1.0.1
run_case untracked fail 'Uncommittete oder ungetrackte Änderungen'
run_case status-error fail 'Arbeitsverzeichnis konnte nicht geprüft werden'
run_case head-error fail 'Lokaler Commit konnte nicht bestimmt werden'
run_case remote-error fail 'Remote-Tag-Prüfung fehlgeschlagen'
run_case wrong-version fail 'passt nicht zur Release-Version'
run_case notary-error fail 'Notarisierung fehlgeschlagen'
run_case rejected fail 'Notarisierung nicht akzeptiert: Invalid'
run_case pending fail 'Notarisierung nicht akzeptiert: In Progress'
run_case malformed fail 'Notarisierungsstatus konnte nicht gelesen werden'
run_case staple fail 'Stapling fehlgeschlagen'
run_case validation fail 'Stapler-Validierung fehlgeschlagen'
run_case archive-signature fail 'Signatur im finalen ZIP ungültig'
run_case archive-validation fail 'Notarisierung im finalen ZIP ungültig'
run_case gatekeeper fail 'Gatekeeper-Prüfung des finalen ZIP fehlgeschlagen'
printf 'All release regression tests passed.\n'
