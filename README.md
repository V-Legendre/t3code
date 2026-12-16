# Merlin

Merlin réunit vos agents de développement dans une application de bureau pour Mac Apple Silicon. Vous pouvez suivre plusieurs conversations et examiner les modifications Git de chaque agent. L’intégration de Scholar Ledger est facultative.

Merlin est un **fork non officiel de [T3 Code](https://github.com/pingdotgg/t3code)**. Le projet n’est pas affilié à T3 Tools, Inc., qui ne l’approuve pas et n’en assure pas la maintenance.

## Installer Merlin sur Mac Apple Silicon

Clonez le dépôt GitHub et laissez [mise](https://mise.jdx.dev/getting-started.html) installer les outils et compiler Merlin localement avec tous ses providers. Gardez une seule installation : les copies de Merlin partagent les mêmes profils.

Dans Terminal, vérifiez les outils Apple avec `xcode-select -p`. Si aucun chemin ne s’affiche, lancez `xcode-select --install` et attendez la fin de l’installation. Pour compiler Apple Speech, les Command Line Tools avec le SDK macOS 26 ou ultérieur suffisent. Vérifiez la version du SDK avec `xcrun --show-sdk-version`.

Une fois mise disponible, exécutez :

```sh
git clone https://github.com/V-Legendre/t3code.git
cd t3code
mise trust
mise install
mise run merlin:install
```

Pour [mettre Merlin à jour](./docs/operations/merlin.md#mettre-merlin-à-jour), quittez Merlin et son serveur, puis exécutez `git pull --ff-only` dans le clone et répétez les trois commandes `mise`.

La publication de binaires est en pause. La [bêta historique `merlin-0.1.16-beta.1`](https://github.com/V-Legendre/t3code/releases/tag/merlin-0.1.16-beta.1) ne contient que le DMG de cette version.

## Retours et contributions

Pour signaler un problème, ouvrez une [issue sur le fork](https://github.com/V-Legendre/t3code/issues) avec les versions de Merlin et de macOS, les étapes de reproduction et le résultat attendu. Les échanges sont publics : retirez les données privées et les secrets des exemples, captures et journaux.

- [Compiler, mettre à jour et sauvegarder Merlin](./docs/operations/merlin.md)
- [Environnement de développement](./docs/operations/00_development.md#first-checkout) · [Architecture](./docs/internals/01_architecture.md)
- [Documentation](./docs/README.md) et [guide de contribution](./CONTRIBUTING.md) hérités du projet d’origine

## Licence et marques

Code source sous [licence MIT](./LICENSE). Copyright (c) 2026 T3 Tools Inc.
La licence ne confère aucun droit sur les [marques et éléments visuels de T3 Tools, Inc.](./TRADEMARK.md).
