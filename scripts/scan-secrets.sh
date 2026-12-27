#!/usr/bin/env bash
set -euo pipefail

cd -- "$(git rev-parse --show-toplevel)"
version=8.30.1

case "$(uname -s)/$(uname -m)" in
  Darwin/arm64)
    platform=darwin_arm64
    checksum=b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5
    ;;
  Darwin/x86_64)
    platform=darwin_x64
    checksum=dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709
    ;;
  Linux/aarch64|Linux/arm64)
    platform=linux_arm64
    checksum=e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080
    ;;
  Linux/x86_64)
    platform=linux_x64
    checksum=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
    ;;
  *)
    printf '%s\n' 'Unsupported Gitleaks platform.' >&2
    exit 2
    ;;
esac

if [[ "$(git rev-parse --is-shallow-repository)" != false ]]; then
  printf '%s\n' 'Fetch the full Git history before running the secret scan.' >&2
  exit 2
fi

umask 077
cache=.pipeline-reports/tools
mkdir -p -- "$cache"
scratch=$(mktemp -d "$cache/gitleaks.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT

archive="gitleaks_${version}_${platform}.tar.gz"
if [[ ! -f "$cache/$archive" ]]; then
  curl --fail --silent --show-error --location \
    "https://github.com/gitleaks/gitleaks/releases/download/v$version/$archive" \
    --output "$scratch/$archive"
  printf '%s  %s\n' "$checksum" "$scratch/$archive" | shasum -a 256 --check --status
  mv -- "$scratch/$archive" "$cache/$archive"
fi
printf '%s  %s\n' "$checksum" "$cache/$archive" | shasum -a 256 --check --status
tar -xzf "$cache/$archive" -C "$scratch" gitleaks

# Snapshot the current contents of indexed paths, including unstaged edits.
git ls-files --cached -z > "$scratch/index"
mkdir -- "$scratch/tree"
while IFS= read -r -d '' path; do
  if [[ -L "$path" ]]; then
    printf '%s\n' 'The tracked-file scan does not follow symbolic links.' >&2
    exit 2
  fi
  if [[ -f "$path" ]]; then
    destination="$scratch/tree/$path"
    mkdir -p -- "${destination%/*}"
    cp -- "$path" "$destination"
  fi
done < "$scratch/index"

scan() {
  "$scratch/gitleaks" "$@" --config .gitleaks.toml --gitleaks-ignore-path "$scratch" \
    --ignore-gitleaks-allow --redact=100 --no-banner
}

history_status=0
tree_status=0
scan git --log-opts='--full-history -m HEAD' . || history_status=$?
scan dir "$scratch/tree" || tree_status=$?
if (( history_status != 0 )); then
  exit "$history_status"
fi
exit "$tree_status"
