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
if [[ ( $1 == update || $1 == install ) && ${MERLIN_SIGNING_IDENTITY+x} ]]; then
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
mkdir -p "$HOME/Library/Caches"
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

verify() {
  local id
  id=$(plutil -extract CFBundleIdentifier raw -o - "$1/Contents/Info.plist")
  [[ $id == com.vlegendre.merlin ]] || die "Identité Merlin incorrecte."
  lipo -verify_arch arm64 "$1/Contents/MacOS/Merlin"
  codesign --verify --deep --strict "$1"
}

check_head() {
  local status
  status=$(git status --porcelain --untracked-files=all --ignore-submodules=none)
  [[ -z $status && $(git rev-parse HEAD) == "$commit" ]] || die "Commit propre requis."
}

check_release() {
  local remote tags releases writable
  check_head
  remote=$(gh api --hostname github.com "repos/$repo/commits/main" --jq .sha)
  [[ $remote == "$commit" ]] || die "HEAD doit correspondre à main sur GitHub."
  writable=$(gh api --hostname github.com "repos/$repo" --jq .permissions.push)
  [[ $writable == true ]] || die "Droit d’écriture requis sur $repo."
  tags=$(gh api --hostname github.com "repos/$repo/git/matching-refs/tags/$tag" --jq '.[].ref')
  releases=$(gh api --hostname github.com --paginate "repos/$repo/releases" --jq '.[].tag_name')
  if grep -Fxq "refs/tags/$tag" <<<"$tags" || grep -Fxq "$tag" <<<"$releases"; then
    die "Tag ou release déjà utilisé : $tag"
  fi
}

inspect_app() {
  local bundle=$1 plist="$1/Contents/Info.plist"
  echo "Contrôle : $bundle"
  verify "$bundle"
  [[ $(plutil -extract CFBundleShortVersionString raw -o - "$plist") == "$version" &&
     $(plutil -extract CFBundleExecutable raw -o - "$plist") == Merlin &&
     -s $bundle/Contents/Resources/icon.icns ]] || die "Version, exécutable ou icône incorrects."
  if grep -rlF -e "$HOME/" -e '/Users/' "$bundle"; then
    die "Chemin personnel dans le bundle : publication bloquée."
  else
    [[ $? == 1 ]] || die "Inspection du bundle impossible."
  fi
}

fingerprint() {
  (
    cd "$work"
    shasum -a 256 Merlin-arm64.zip Merlin-arm64.dmg > expected
    cmp expected SHA256SUMS || die "SHA256SUMS incorrect."
    printf '%s\n' "$commit" "$tag" > provenance
    cat SHA256SUMS >> provenance
    shasum -a 256 provenance | awk '{print $1}'
  )
}

if [[ $1 == build || $1 == publish ]]; then
  unset T3CODE_DESKTOP_UPDATE_REPOSITORY GITHUB_REPOSITORY
  assets=(Merlin-arm64.zip Merlin-arm64.dmg SHA256SUMS)
  mkdir -p release
  work=$(mktemp -d "$PWD/release/.merlin.XXXXXX")
  if [[ $1 == publish ]]; then
    export GH_HOST=github.com
    repo=V-Legendre/t3code
    tag=$2
    [[ $tag =~ ^merlin-(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] ||
      die "Version attendue : merlin-X.Y.Z"
    export T3CODE_DESKTOP_VERSION=${tag#merlin-}
    origin=$(git remote get-url origin)
    case ${origin%.git} in
      "git@github.com:$repo"|"https://github.com/$repo") ;;
      *) die "Origine attendue : github.com/$repo" ;;
    esac
    commit=$(git rev-parse HEAD)
    version=$T3CODE_DESKTOP_VERSION
    check_head
    case $3 in
      true) echo "Simulation depuis le checkout courant, sans contrôle distant." ;;
      false)
        [[ ${MERLIN_SHA256:-} =~ ^[0-9a-f]{64}$ ]] || die "MERLIN_SHA256 du dry-run requis."
        for file in "${assets[@]}" provenance; do
          [[ -f release/$file && ! -L release/$file ]] || die "Artefact absent ou invalide : $file"
          cp "release/$file" "$work/$file"
        done
        mv "$work/provenance" "$work/record"
        fingerprint > "$work/digest"
        cmp "$work/record" "$work/provenance" || die "Provenance périmée."
        [[ $(cat "$work/digest") == "$MERLIN_SHA256" ]] || die "Commit, version ou artefacts différents du dry-run."
        ;;
      *) die "Mode de publication inconnu." ;;
    esac
  fi
  if [[ $1 == build || ${3:-} == true ]]; then
    umask 022
    build_env=(env)
    if [[ $1 == publish ]]; then
      build_env+=(-i HOME="$HOME" PATH="$PATH" TMPDIR="${TMPDIR:-/tmp}" LC_ALL=C
        RUSTFLAGS="--remap-path-prefix=$HOME=/build" T3CODE_DESKTOP_REUSE_RESOURCE_MONITOR=false
        T3CODE_DESKTOP_VERSION="$version")
    fi
    unset GH_TOKEN GITHUB_TOKEN GH_ENTERPRISE_TOKEN GITHUB_ENTERPRISE_TOKEN
    "${build_env[@]}" T3CODE_DESKTOP_SIGNED=false T3CODE_DESKTOP_SKIP_BUILD=false \
      T3CODE_DESKTOP_MOCK_UPDATES=false CSC_IDENTITY_AUTO_DISCOVERY=false \
      node scripts/build-desktop-artifact.ts --platform mac --target dmg --arch arm64 --output-dir "$work"
    files=("$work"/Merlin-*-arm64.dmg)
    [[ ${#files[@]} == 1 && -s ${files[0]} ]] || die "DMG Merlin unique attendu."
    hdiutil verify "${files[0]}"
    mkdir "$work/source" "$work/image"
    hdiutil attach -readonly -nobrowse -mountpoint "$work/source" "${files[0]}"
    mount="$work/source"
    ditto "$mount/Merlin.app" "$work/image/Merlin.app"
    hdiutil detach "$mount"
    mount=
    if [[ $1 == build ]]; then
      version=$(plutil -extract CFBundleShortVersionString raw -o - "$work/image/Merlin.app/Contents/Info.plist")
      mv "${files[0]}" "$work/Merlin-arm64.dmg"
    fi
    codesign --force --deep --sign - "$work/image/Merlin.app"
    verify "$work/image/Merlin.app"
    (cd "$work/image" && /usr/bin/zip -qry ../Merlin-arm64.zip Merlin.app)
    if [[ $1 == publish ]]; then
      ln -s /Applications "$work/image/Applications"
      hdiutil create -srcfolder "$work/image" -volname Merlin -format UDZO "$work/Merlin-arm64.dmg"
    fi
    (cd "$work" && shasum -a 256 Merlin-arm64.zip Merlin-arm64.dmg > SHA256SUMS && shasum -a 256 -c SHA256SUMS)
  fi
  mkdir "$work/test"
  ditto -x -k "$work/Merlin-arm64.zip" "$work/test"
  if [[ $1 == build ]]; then
    verify "$work/test/Merlin.app"
    test -s "$work/test/Merlin.app/Contents/Resources/icon.icns"
  else
    inspect_app "$work/test/Merlin.app"
    hdiutil verify "$work/Merlin-arm64.dmg"
    mkdir "$work/dmg"
    hdiutil attach -readonly -nobrowse -mountpoint "$work/dmg" "$work/Merlin-arm64.dmg"
    mount="$work/dmg"
    inspect_app "$mount/Merlin.app"
    hdiutil detach "$mount"
    mount=
    check_head
    if [[ $3 == true ]]; then
      fingerprint > "$work/digest"
      mv "$work/provenance" release/
    fi
  fi
  if [[ $1 == build || ${3:-} == true ]]; then
    for file in "${assets[@]}"; do mv -f "$work/$file" release/; done
    echo "Merlin $version : $PWD/release"
  fi
  if [[ $1 == publish ]]; then
    args=(release create "$tag" --repo "$repo" --target "$commit" --title "Merlin $version"
      --notes "Fork non officiel de T3 Code, sans affiliation avec T3 Tools, Inc. macOS Apple Silicon, installation manuelle, sans notarisation Apple."
    )
    if [[ $3 == true ]]; then
      printf 'Commit : %s\nMERLIN_SHA256=%s\n' "$commit" "$(cat "$work/digest")"
      printf 'Simulation : gh'
      printf ' %q' "${args[@]}" "${assets[@]/#/release/}"
      printf '\n'
    else
      check_release
      fingerprint > "$work/digest"
      [[ $(cat "$work/digest") == "$MERLIN_SHA256" ]] || die "Artefacts modifiés."
      (cd "$work" && gh "${args[@]}" "${assets[@]}")
    fi
  fi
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
backup() {
  closed
  partial=$(mktemp -d "$backups/.partial.XXXXXX")
  local dest
  dest="$backups/$(date -u +%Y%m%dT%H%M%SZ)-$(printf '%06d' "$$")"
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
work=$(mktemp -d "${app%/*}/.merlin.XXXXXX")
case $1 in
  install)
    if [[ -d $app ]]; then
      [[ $(plutil -extract CFBundleIdentifier raw -o - "$app/Contents/Info.plist") == com.vlegendre.merlin ]] ||
        die "L’application existante n’est pas Merlin : $app"
    fi
    if [[ -f .t3/setup-running ]]; then
      pid=$(cat .t3/setup-running)
      if [[ $pid =~ ^[1-9][0-9]*$ ]] && kill -0 "$pid" 2>/dev/null; then
        die "Initialisation T3 en cours. Relancer après sa fin."
      fi
    fi
    xcode-select -p >/dev/null 2>&1 ||
      die "Command Line Tools absents. Exécuter xcode-select --install puis réessayer."
    for tool in clang make iconutil swiftc lipo; do
      xcrun --find "$tool" >/dev/null ||
        die "$tool introuvable. Vérifier xcode-select -p et mettre à jour les Command Line Tools."
    done
    sips --help >/dev/null || die "sips indisponible. Vérifier que /usr/bin figure dans le PATH."
    sdk=$(xcrun --show-sdk-path) && [[ -d $sdk/System/Library/Frameworks/Speech.framework ]] &&
      version=$(xcrun --show-sdk-version) && [[ $version =~ ^[0-9]+(\.[0-9]+)*$ && ${version%%.*} -ge 26 ]] ||
      die "Apple Speech requiert le SDK macOS 26 ou ultérieur. Vérifier SDKROOT et mettre à jour les Command Line Tools."
    for tool in node vp pnpm rustc cargo python3; do
      "$tool" --version || die "$tool indisponible. Exécuter mise install."
    done
    (
      umask 022
      unset T3CODE_DESKTOP_UPDATE_REPOSITORY GITHUB_REPOSITORY
      PYTHON=$(command -v python3)
      export PYTHON
      vp install --frozen-lockfile
      T3CODE_DESKTOP_SIGNED=false T3CODE_DESKTOP_SKIP_BUILD=false \
        T3CODE_DESKTOP_REUSE_RESOURCE_MONITOR=false T3CODE_DESKTOP_MOCK_UPDATES=false \
        CSC_IDENTITY_AUTO_DISCOVERY=false node scripts/build-desktop-artifact.ts \
        --platform mac --target dir --arch arm64 --output-dir "$work/output"
    )
    mv "$work/output/mac-arm64/Merlin.app" "$work/Merlin.app"
    ;;
  update)
    [[ -s $artifact ]] || die "Exécuter mise run merlin:build."
    mkdir "$work/dmg"
    hdiutil attach -readonly -nobrowse -mountpoint "$work/dmg" "$artifact"
    mount="$work/dmg"
    ditto "$mount/Merlin.app" "$work/Merlin.app"
    hdiutil detach "$mount"
    mount=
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
if [[ $1 != rollback ]]; then
  codesign --force --deep --sign "$identity" "$work/Merlin.app"
  verify "$work/Merlin.app"
  backup
  closed
fi
if [[ -d $app ]]; then mv "$app" "$work/previous.app"; fi
if [[ -d $work/Merlin.app ]]; then
  if ! mv "$work/Merlin.app" "$app"; then
    if [[ -d $work/previous.app ]]; then mv "$work/previous.app" "$app"; fi
    die "Installation impossible."
  fi
  if [[ $1 == install ]]; then
    echo "Merlin installé : $app"
  else
    launch
  fi
fi
