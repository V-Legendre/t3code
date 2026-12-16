#!/bin/bash
# Bootstrap mise autonome, utilisable avant l'installation des dépendances.
set -euo pipefail
umask 077
export LC_ALL=C COPYFILE_DISABLE=1 GIT_NO_REPLACE_OBJECTS=1
die() { echo "$*" >&2; exit 1; }
[[ $# == 3 ]] || die "Usage : $0 X.Y.Z SHA_COMMIT SORTIE_INEXISTANTE"
version=$1
commit=$2
out=$3
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $commit =~ ^[0-9a-f]{40}$ ]] || die "Version ou SHA incorrect."
[[ $out == /* && ! -e $out && ! -L $out ]] || die "Chemin absolu inédit requis."
[[ $(git rev-parse --verify "$commit^{commit}") == "$commit" ]] || die "Commit absent."
work=$(mktemp -d "${out}.tmp.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
name=Merlin-$version-sources
root=$work/$name
n=$root/notices
mkdir -p "$n" "$root/merlin" "$work/result"
git archive "$commit" -- .cargo .mise .pnpmfile.cjs LICENSE README.md TRADEMARK.md \
  apps assets docs native oxlint-plugin-t3code package.json packages packaging patches \
  pnpm-lock.yaml pnpm-workspace.yaml scripts t3.json third-party-licenses \
  third-party-licenses.config.json tsconfig.base.json tsconfig.effect.json vite.config.ts mise.toml \
  ':!apps/server/src/peer/fixtures/*.pem' ':!apps/server/src/outboundHttp.test.ts' |
  tar xf - -C "$root/merlin"
cp docs/operations/merlin-sources.md "$n/README.md"
cp "$0" "$root/merlin-sources.bash"
for path in .mise/merlin-sources.bash docs/operations/merlin-sources.md; do
  if [[ -f $root/merlin/$path ]]; then
    cmp "$path" "$root/merlin/$path"
  fi
done
cd "$root"
[[ -z $(find merlin \( -name '.env' -o -name '.env.local' -o -name '*.p12' -o -name '*.key' -o -name '*.pem' \) -print) ]] || die "Fichier sensible à examiner."
check() {
  echo "$1  $2" | shasum -a 256 -c -
}
check a5d94db9e647445c53b54df0b131cb2540ece5d5d850991dddf1a16198f939f2 merlin/pnpm-lock.yaml
echo "Merlin $version https://github.com/V-Legendre/t3code/commit/$commit" > "$n/provenance.txt"
download() {
  curl -q --proto '=https' -fsSL --retry 2 -o "$1" "$3"
  check "$2" "$1"
  echo "$2  $1  $3" >> "$n/provenance.txt"
}
source_tree() {
  download "$1.tar.gz" "$2" "$3"
  mkdir "$1"
  tar xzf "$1.tar.gz" -C "$1" --strip-components 1
  rm "$1.tar.gz"
}
github=https://codeload.github.com
source_tree lamejs af8f08f0ff9a13777f2ffff737b48e40019b53a4b21db270dd62e829574e2b83 \
  "$github/shijinyu/lamejs/tar.gz/1fb0ef5fa177413107e2e107d054a9b994e3f79c"
source_tree heic-to 9d89de791cf8cc394637dcc74eb39319b9e3c5cff3271abbb4902916a94c785d \
  "$github/hoppergee/heic-to/tar.gz/f37af866f9aa6212ddc84b67a279c9f2386aba4f"
source_tree libheif af30a8b32dfbc1dc86a7f0f55a53107dad35010a65ebf1feb468082e402b11e0 \
  "$github/strukturag/libheif/tar.gz/v1.22.2"
download libde265-1.0.16.tar.gz b92beb6b53c346db9a8fae968d686ab706240099cdd5aff87777362d668b0de7 \
  https://github.com/strukturag/libde265/releases/download/v1.0.16/libde265-1.0.16.tar.gz
tar xzf libde265-1.0.16.tar.gz
download electron.tar.gz 13901ad7e7b075b6a6e316f116d131840c06a8f141fe9f08b2f113674d3a49a8 \
  "$github/electron/electron/tar.gz/v44.12.2"
mkdir electron
tar xzf electron.tar.gz -C electron --strip-components 1 \
  electron-44.12.2/{LICENSE,DEPS,build,patches,script,docs/development}
rm electron.tar.gz
download chromium-DEPS a4ff0cc771d64b1951767c7d54301d643cfb59df122b3e7e9904169547216704 \
  https://raw.githubusercontent.com/chromium/chromium/152.0.7977.169/DEPS
ff=2b68d2babae73714846961fb0ee47e3b3d2e39a9
url=https://chromium.googlesource.com/chromium/third_party/ffmpeg.git
grep -Fq "'152.0.7977.169'" electron/DEPS
grep -Fq "'ffmpeg_revision': '$ff'" chromium-DEPS
git init -q "$work/git"
git -C "$work/git" -c fetch.fsckObjects=true fetch --no-tags --depth=1 "$url" "$ff"
[[ $(git -C "$work/git" rev-parse FETCH_HEAD) == "$ff" ]] || die "Révision FFmpeg incorrecte."
echo "$ff  ffmpeg  $url" >> "$n/provenance.txt"
mkdir ffmpeg
git -C "$work/git" archive "$ff" | tar xf - -C ffmpeg
git -C "$work/git" read-tree "$ff"
count=0
while read -r patch || [[ -n $patch ]]; do
  git -C "$work/git" apply --cached "$root/electron/patches/ffmpeg/$patch"
  count=$((count+1))
done < electron/patches/ffmpeg/.patches
[[ $count == 5 ]] || die "Série de patches FFmpeg incomplète."
cp ffmpeg/COPYING.{GPLv3,LGPLv3,LGPLv2.1} "$n/"
cp ffmpeg/LICENSE.md "$n/FFmpeg.md"
cp lamejs/LICENSE "$n/lamejs.txt"
cp lamejs/src/main/java/{LICENSE,COPYING,README} "$n/"
cp heic-to/LICENSE "$n/heic-to.txt"
cp libheif/COPYING "$n/libheif.txt"
cp libde265-1.0.16/COPYING "$n/libde265.txt"
grep -ih 'copyright' lamejs/src/js/*.js | grep -iE 'copyright.*[0-9]{4}' | sort -u > "$n/LAME-copyrights.txt"
for src in libheif/libheif libde265-1.0.16/libde265 ffmpeg/libav*; do
  find "$src" -type f \( -name '*.c' -o -name '*.cc' -o -name '*.h' \) \
    -exec awk 'tolower($0) ~ /copyright.*[0-9]{4}/' {} + | sort -u > "$n/${src##*/}-copyrights.txt"
done
for file in notices/* merlin/scripts/build-desktop-artifact.ts merlin/.mise/merlin.bash \
  lamejs/src/js/Lame.js heic-to/src/index.js libheif/build-emscripten.sh \
  libde265-1.0.16/configure ffmpeg/chromium/config/Chrome/mac/arm64/config.h; do
  [[ -s $file ]] || die "Source ou notice absente : $file"
done
cd "$work"
tar -czf "result/$name.tar.gz" "$name"
tar xOf "result/$name.tar.gz" | {
  grep -aE '^-----BEGIN ([A-Z]+ )?PRIVATE KEY-----' >/dev/null && die "Clé privée détectée."
  [[ $? == 1 ]]
}
mv "$n" result/notices
mv result "$out"
