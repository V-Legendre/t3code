#!/bin/bash
# Bootstrap mise : la restauration doit fonctionner même sans Node ni node_modules.
set -euo pipefail
unset ELECTRON_RUN_AS_NODE
umask 077
export LC_ALL=C
die() { echo "$*" >&2; exit 1; }

if [[ $1 == sync ]]; then
  upstream=https://github.com/pingdotgg/t3code.git
  tag=${MERLIN_TAG:-}
  if [[ -z $tag ]]; then
    git ls-remote --refs --tags "$upstream" |
      awk -F/ '$3 ~ /^v[0-9]+\.[0-9]+\.[0-9]+$/ {print substr($3,2)}' |
      sort -t. -k1,1n -k2,2n -k3,3n | tail -10 | sed 's/^/v/'
    exit
  fi
  [[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "Tag stable attendu : vX.Y.Z"
  branch=$(git symbolic-ref --short HEAD)
  [[ $branch != main && $branch != master ]] || die "Utiliser une branche de travail."
  status=$(git status --porcelain)
  [[ -z $status ]] || die "Arbre de travail non propre."
  git fetch --no-tags "$upstream" "refs/tags/$tag"
  commit=$(git rev-parse --verify 'FETCH_HEAD^{commit}')
  echo "$tag : $commit"
  git merge --no-ff --no-commit "$commit"
  exit
fi

[[ $(uname -sm) == "Darwin arm64" ]] || die "macOS ARM64 requis."
identity=-
if [[ $1 == update && ${MERLIN_SIGNING_IDENTITY+x} ]]; then
  identity=$MERLIN_SIGNING_IDENTITY
  [[ $identity =~ ^[[:xdigit:]]{40}$ ]] ||
    die "MERLIN_SIGNING_IDENTITY : empreinte SHA-1 attendue (40 caractères hexadécimaux)."
  security find-identity -v -p codesigning |
    awk -v sha="$identity" '$1 ~ /^[0-9]+\)$/ && toupper($2) == toupper(sha) { found=1 } END { exit !found }' ||
    die "Identité de signature Merlin absente ou invalide : $identity"
fi
app=/Applications/Merlin.app
data="$HOME/.merlin/userdata"
support="$HOME/Library/Application Support/Merlin"
runtime="$data/server-runtime.json"
backups="$HOME/.merlin/backups"
artifact="$PWD/release/Merlin-arm64.dmg"
lock="$HOME/Library/Caches/merlin-maintenance.lock"
mkdir "$lock" || die "Vérifier le verrou : $lock"
mount=
work=
partial=
cleanup() {
  if [[ -n $mount ]]; then hdiutil detach "$mount" || return 1; fi
  if [[ -n $partial ]]; then rm -rf "$partial"; fi
  if [[ -n $work ]]; then rm -rf "$work"; fi
  rmdir "$lock"
}
trap cleanup EXIT

if [[ $1 == build ]]; then
  mkdir -p release
  work=$(mktemp -d "$PWD/release/.merlin.XXXXXX")
  T3CODE_DESKTOP_SIGNED=false T3CODE_DESKTOP_SKIP_BUILD=false \
    T3CODE_DESKTOP_MOCK_UPDATES=false CSC_IDENTITY_AUTO_DISCOVERY=false \
    node scripts/build-desktop-artifact.ts --platform mac --target dmg --arch arm64 --output-dir "$work"
  files=("$work"/Merlin-*-arm64.dmg)
  [[ ${#files[@]} == 1 && -s ${files[0]} ]] || die "DMG Merlin unique attendu."
  hdiutil verify "${files[0]}"
  mv -f "${files[0]}" "$artifact"
  echo "$artifact"
  exit
fi

field() { plutil -extract "$1" raw -o - "$runtime" 2>/dev/null; }
running() {
  local pid
  pid=$(field pid) && [[ $pid =~ ^[1-9][0-9]*$ ]] && kill -0 "$pid" 2>/dev/null
}
closed() {
  if pgrep -x Merlin >/dev/null || running; then die "Quitter Merlin et son serveur."; fi
}
verify() {
  local id
  id=$(plutil -extract CFBundleIdentifier raw -o - "$1/Contents/Info.plist")
  [[ $id == com.vlegendre.merlin ]] || die "Identité Merlin incorrecte."
  lipo -verify_arch arm64 "$1/Contents/MacOS/Merlin"
  codesign --verify --deep --strict "$1"
}
backup() {
  closed
  partial=$(mktemp -d "$backups/.partial.XXXXXX")
  local dest="$backups/$(date -u +%Y%m%dT%H%M%SZ)-$(printf '%06d' "$$")"
  if [[ -d $app ]]; then ditto "$app" "$partial/Merlin.app"; fi
  if [[ -d $data ]]; then ditto "$data" "$partial/userdata"; fi
  if [[ -d $support ]]; then ditto "$support" "$partial/Merlin"; fi
  closed
  touch "$partial/.complete"
  mv "$partial" "$dest"
  partial=
  echo "Sauvegarde : $dest"
  local snapshots=("$backups"/????????T??????Z-*/.complete)
  local i
  for ((i=0; i<${#snapshots[@]}-5; i++)); do
    rm -rf "${snapshots[i]%/.complete}"
  done
}
launch() {
  open "$app"
  local port deadline=$((SECONDS + 60))
  while ((SECONDS < deadline)); do
    if pgrep -x Merlin >/dev/null && running && port=$(field port) &&
      [[ $port =~ ^[0-9]+$ ]] &&
      curl -q --noproxy '*' -fs --max-time 2 "http://127.0.0.1:$port/.well-known/t3/environment" |
        plutil -extract environmentId raw -o - - >/dev/null 2>&1; then
      echo "Merlin opérationnel sur le port $port."
      return
    fi
    sleep 1
  done
  die "Échec du contrôle. Quitter Merlin puis exécuter mise run merlin:rollback."
}

for path in "$HOME/.merlin" "$backups" "$app" "$data" "$support"; do
  [[ ! -L $path && ( ! -e $path || -d $path ) ]] || die "Chemin inattendu : $path"
done
closed
mkdir -p "$backups"
if [[ $1 == backup ]]; then backup; exit; fi
work=$(mktemp -d /Applications/.merlin.XXXXXX)
case $1 in
  update)
    [[ -s $artifact ]] || die "Exécuter mise run merlin:build."
    mkdir "$work/dmg"
    hdiutil attach -readonly -nobrowse -mountpoint "$work/dmg" "$artifact"
    mount="$work/dmg"
    ditto "$mount/Merlin.app" "$work/Merlin.app"
    hdiutil detach "$mount"
    mount=
    codesign --force --deep --sign "$identity" "$work/Merlin.app"
    verify "$work/Merlin.app"
    backup
    ;;
  rollback)
    snapshots=("$backups"/????????T??????Z-*/.complete)
    latest=${snapshots[${#snapshots[@]}-1]}
    snapshot="$backups/${MERLIN_BACKUP:-$(basename "$(dirname "$latest")")}"
    [[ ${snapshot##*/} =~ ^[0-9]{8}T[0-9]{6}Z-[0-9]+$ && ${snapshot%/*} == "$backups" &&
       ! -L $snapshot && -f $snapshot/.complete ]] || die "Sauvegarde introuvable."
    if [[ -d $snapshot/Merlin.app ]]; then
      ditto "$snapshot/Merlin.app" "$work/Merlin.app"
      verify "$work/Merlin.app"
    fi
    for path in "$data" "$support"; do
      source="$snapshot/${path##*/}"
      if [[ -d $source ]]; then ditto "$source" "$work/${path##*/}"; fi
    done
    closed
    for path in "$data" "$support"; do
      if [[ -d $path ]]; then mv "$path" "$work/previous-${path##*/}"; fi
      if [[ -d $work/${path##*/} ]]; then mv "$work/${path##*/}" "$path"; fi
    done
    ;;
  *) die "Tâche inconnue." ;;
esac
if [[ -d $app ]]; then mv "$app" "$work/previous.app"; fi
if [[ -d $work/Merlin.app ]]; then
  if ! mv "$work/Merlin.app" "$app"; then
    if [[ -d $work/previous.app ]]; then mv "$work/previous.app" "$app"; fi
    die "Installation impossible."
  fi
  launch
fi
