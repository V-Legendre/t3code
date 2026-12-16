# Merlin macOS arm64 — sources et notices

Merlin utilise LAME (https://lame.sourceforge.net/) pour l’encodage MP3 via
@breezystack/lamejs 1.2.7 (Alex Zhukov, port Java de Ken Händel), heic-to 1.5.2
(Hopper Gee) pour les images HEIC avec libheif 1.22.2 et libde265 1.0.16,
et FFmpeg via Electron 44.12.2 / Chromium 152.0.7977.169. Les copyrights et
licences des auteurs restent applicables. Les deux paquets npm déclarent
LGPL-3.0 ; lire aussi les en-têtes individuels, les notices LAME et les textes
GPLv3, LGPLv3 et LGPLv2.1 joints. Les fichiers LICENSE, COPYING et README
sans extension proviennent du port Java fourni avec lamejs.

## Préparer la distribution

Depuis la racine propre du dépôt au commit exact du build, avant le packaging :

```bash
work=$(mktemp -d)
mise exec -- bash .mise/merlin-sources.bash 1.2.3 "$(git rev-parse HEAD)" "$work/lgpl"
```

Remplacer `1.2.3` par la version Merlin. Copier `lgpl/notices` dans les ressources
de l’application avant signature. Distribuer `lgpl/Merlin-1.2.3-sources.tar.gz`
avec le DMG au même endroit et inclure son SHA-256 dans les sommes de contrôle.
`provenance.txt` donne le commit et les empreintes des téléchargements avant
extraction. Avant de modifier l’empreinte, examiner le diff du lockfile depuis
la version validée et comparer les `dist.integrity` npm aux résolutions du
lockfile. Vérifier les `gitHead` de lamejs et heic-to contre les commits du
script et les versions natives dans le README heic-to. Pour Electron 44.12.2,
npm ne fournit pas de `gitHead` : vérifier le tag du dépôt officiel, les deux
fichiers DEPS et la série de patches FFmpeg.

## Modifier et reconstruire

Extraire l’archive. Travailler sur une copie, avec Xcode, mise et les outils
du projet. Les commandes suivantes partent du dossier extrait.

1. Modifier `lamejs/src/js`, puis dans `lamejs` exécuter `pnpm install --frozen-lockfile`
   et `pnpm run build`. Conserver les deux sorties `dist` (ES et IIFE).
2. Pour modifier le décodeur, activer Emscripten et suivre `heic-to/README.md`
   (en particulier le chemin `llvm-nm`). Dans deux répertoires de build neufs
   sous `libheif`, placer une copie de `libde265-1.0.16.tar.gz` (recréer ce
   tarball après modification de libde265). Exécuter
   `LIBDE265_VERSION=1.0.16 USE_WASM=0 ../build-emscripten.sh ..`, puis dans
   le second ajouter `USE_UNSAFE_EVAL=0`. Remplacer respectivement
   `heic-to/src/lib/libheif.js` et `libheif-without-unsafe-eval.js`.
   Dans `heic-to`, modifier les sources puis lancer `npm ci` et `npm run build`.
3. Dans `merlin`, installer les outils (`mise install`, `mise exec -- vp i`).
   Remplacer les dépendances dans `apps/server/package.json` et
   `apps/web/package.json` par `file:../../../lamejs` et `file:../../../heic-to`
   respectivement. Régénérer le lockfile avec `mise exec -- pnpm install --no-frozen-lockfile`.
   Refaire le packaging local :

   ```bash
   T3CODE_DESKTOP_SIGNED=false T3CODE_DESKTOP_SKIP_BUILD=false T3CODE_DESKTOP_VERSION=1.2.3 \
     mise exec -- node scripts/build-desktop-artifact.ts --platform mac --target dmg --arch arm64 --output-dir "$PWD/release"
   ```

4. Pour FFmpeg, suivre `electron/docs/development` pour obtenir le checkout
   Electron v44.12.2 avec depot_tools et ses dépendances. `ffmpeg/` est la
   révision Chromium **avant** patches. Dans `src/third_party/ffmpeg`, appliquer
   `git apply` sur chaque fichier de `electron/patches/ffmpeg/.patches` dans
   l’ordre indiqué si la synchronisation Electron ne l’a pas déjà fait.
   Modifier le code, générer la configuration GN release Electron arm64
   (`import("//electron/build/args/release.gn")`, `target_cpu="arm64"`),
   puis `autoninja -C out/Release electron`. Remplacer `libffmpeg.dylib`
   dans `Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries`
   par la bibliothèque compatible reconstruite.
5. Préférer le bundle reconstruit. Pour remplacer l’ASAR sur une copie de même
   version, quitter Merlin, remplacer ensemble `Contents/Resources/app.asar`
   et `app.asar.unpacked` par ceux du nouveau bundle, et reprendre l’entrée
   `ElectronAsarIntegrity` du nouveau `Contents/Info.plist` si présente.
   Signer localement la copie (`codesign --force --deep --sign - Merlin.app`,
   puis `codesign --verify --deep --strict Merlin.app`). Cette signature ad hoc
   ne rétablit ni notarisation ni accès liés à l’identité d’origine.

## Limites

Le dépôt Merlin est exporté par `git archive` avec les sources et outils de
build, sans références vendoriées `.repos`, clés TLS de test ni test HTTP
contenant une clé. Les sources Electron fournies couvrent les scripts, patches,
DEPS et documentation de développement ; le checkout Chromium complet,
les SDK, registres de dépendances et outils de compilation restent externes.
Les versions natives HEIC viennent de la recette amont, sans attestation du
compilateur ni équivalence binaire des fichiers JS publiés. Le remplacement,
la signature et les fonctionnalités audio/HEIC doivent être testés sur le DMG
final. La génération seule ne valide pas la conformité de la distribution.
