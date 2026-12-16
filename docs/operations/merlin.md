# Merlin sur Mac Apple Silicon

## Installation par mise

Merlin se compile localement depuis les sources GitHub sans le provider Grok
Build (`cursor`), son SDK ni son patch. Les anciens fils restent consultables.
L’ouverture des fichiers dans l’éditeur Cursor reste disponible.

Utiliser son compte habituel avec accès en écriture à `/Applications`. Garder
une seule installation : les copies de Merlin partagent les mêmes profils.

1. Dans Terminal, lancer `xcode-select -p`. Si aucun chemin ne s’affiche,
   lancer `xcode-select --install` et attendre la fin de l’installation des
   Command Line Tools d’Apple. Pour Apple Speech, vérifier que
   `xcrun --show-sdk-version` indique au moins 26. Cette exigence concerne le
   SDK, pas la version de macOS installée. Si nécessaire, mettre à jour les
   Command Line Tools dans Réglages Système → Général → Mise à jour de logiciels.
   Si `SDKROOT` force un autre SDK, lancer `unset SDKROOT` puis revérifier.
2. Installer [mise](https://mise.jdx.dev/getting-started.html) avec le script
   officiel et vérifier que `mise --version` fonctionne dans le terminal.
   mise gère les autres outils de compilation.
3. Si Merlin est déjà installé, quitter l’application et son serveur.
   Cloner le dépôt et approuver sa configuration avec `mise trust` :

```sh
git clone https://github.com/V-Legendre/t3code.git
cd t3code
mise trust
mise install
mise run merlin:install
```

Conserver ce clone pour les mises à jour. Exécuter les tâches depuis sa racine,
une à la fois.

## Mettre Merlin à jour

Quitter Merlin et son serveur, puis lancer dans le clone :

```sh
git pull --ff-only
mise trust
mise install
mise run merlin:install
```

Si Git refuse la mise à jour, s’arrêter et examiner les modifications locales
avec `git status`. En cas de problème après installation, consulter les
[sauvegardes](#sauvegardes) avant de restaurer les profils.

## Maintenance locale : séparer compilation et installation

Pour inspecter le résultat entre les deux étapes, utiliser les tâches suivantes
à la place de `merlin:install`. Elles retirent `ELECTRON_RUN_AS_NODE` de leur environnement.

1. `mise run merlin:build` construit et vérifie `release/Merlin-arm64.dmg`,
   `release/Merlin-arm64.zip` et `release/SHA256SUMS`.
   Si la compilation échoue, le dernier DMG réussi reste en place.
2. Quitter Merlin et son serveur. `mise run merlin:update` monte ce DMG en lecture
   seule, signe la copie de Merlin.app (ad hoc par défaut), vérifie son identité, son architecture
   et sa signature, puis sauvegarde et remplace `/Applications/Merlin.app`.
3. La tâche ouvre Merlin et attend jusqu’à 60 secondes le processus, le PID serveur
   et le descripteur HTTP local sur le port de `server-runtime.json`. En cas d’échec,
   quitter Merlin puis lancer `mise run merlin:rollback`.

## Publication de binaires en pause

La [bêta historique `merlin-0.1.16-beta.1`](https://github.com/V-Legendre/t3code/releases/tag/merlin-0.1.16-beta.1)
ne contient que `Merlin-arm64.dmg`. La tâche `merlin:publish` est réservée
aux mainteneurs. Seule sa simulation prépare les fichiers localement sans les publier :

```sh
mise run merlin:publish merlin-X.Y.Z --dry-run
(cd release && shasum -a 256 -c SHA256SUMS)
cat release/provenance
shasum -a 256 release/provenance
```

Remplacer `X.Y.Z` par trois nombres. Partir d’un HEAD propre, sans autre
modification pendant le build. La simulation ne consulte pas GitHub pour la
publication et ne demande aucun droit d’écriture distant. Le processus de build
reçoit un environnement minimal sans token ; ce n’est pas une sandbox (accès
au dossier personnel et téléchargements de dépendances possibles).

La simulation signe ad hoc une copie de l’app du DMG initial, puis en fait un ZIP
et un nouveau DMG avec un lien vers Applications. Elle contrôle séparément le
ZIP extrait et le DMG final monté en lecture seule : signature stricte, identifiant,
exécutable ARM64, version, icône et recherche de chemins personnels. Un échec
bloque la préparation. En cas de succès, elle remplace les trois fichiers locaux
et écrit `release/provenance` (commit, tag, sommes). Conserver **hors du dépôt**
la valeur `MERLIN_SHA256` affichée et la comparer au SHA-256 de cette provenance
lors de l’inspection. C’est un repère local, pas une attestation signée.

Avant diffusion publique, relire [la politique de marque](../../TRADEMARK.md),
remplacer les marques et visuels résiduels, conserver les licences et vérifier les
droits de redistribution des dépendances natives. Inspecter le contenu de
`app.asar`, les ressources et les caches pour les chemins personnels, secrets et
variables injectées au build. Utiliser un clone propre sans configuration locale.

Sans `--dry-run`, la tâche peut créer une release GitHub. Ne pas l’utiliser
pendant la pause. `merlin:build` reste local et ne prépare pas de provenance.

## Signature locale persistante (facultative)

Pour que macOS puisse reconnaître Merlin d’une version à l’autre, réutiliser le
même certificat et sa clé privée. La signature s’applique à la copie installée, pas au DMG.

1. Dans **Trousseaux d’accès**, sélectionner le trousseau de session, puis
   **Trousseaux d’accès → Assistant de certification → Créer un certificat**.
   Choisir un nom personnel, par exemple `Merlin local`, une racine auto-signée
   et le type **Signature de code**. Créer le certificat.
2. Dans les informations du certificat, déplier **Se fier** et choisir **Toujours
   approuver** uniquement pour la signature de code. Fermer et confirmer.
3. Lancer `security find-identity -v -p codesigning`. Copier les 40 caractères
   hexadécimaux de l’identité créée. Dans la section `[env]` de `.mise.local.toml`
   à la racine du dépôt (ignoré par Git), ajouter `MERLIN_SIGNING_IDENTITY = "EMPREINTE"`
   en remplaçant `EMPREINTE` par cette valeur.
4. Après `mise run merlin:update`, exécuter `codesign -d -r- /Applications/Merlin.app`.
   Comparer la ligne `designated =>` entre deux versions : elle doit rester identique,
   avec `com.vlegendre.merlin` et une référence au certificat plutôt qu’un `cdhash`
   propre à chaque build.

Une valeur vide, mal formée ou sans identité valide bloque la mise à jour avant
le montage du DMG. Pour revenir à la signature ad hoc, supprimer la variable.
La restauration conserve la signature de la sauvegarde.

## Sauvegardes

`mise run merlin:backup` sauvegarde à froid l’application, `~/.merlin/userdata`
et `~/Library/Application Support/Merlin`. Les cinq dernières sauvegardes terminées
restent dans `~/.merlin/backups`. Elles peuvent contenir des secrets.

`mise run merlin:rollback` remplace ces trois éléments par la dernière sauvegarde
et relance l’application si elle existait. **Les modifications postérieures sont perdues.**
Un élément absent de la sauvegarde sera supprimé, y compris l’application pour un
retour avant première installation. Pour choisir une sauvegarde, utiliser son nom :
`MERLIN_BACKUP=20261215T120000Z-012345 mise run merlin:rollback`.

Après une interruption, vérifier qu’aucune tâche ne tourne et qu’aucun DMG n’est
encore monté avant de retirer le verrou avec `rmdir ~/Library/Caches/merlin-maintenance.lock`.

## Intégrer une version stable de T3 Code

`mise run merlin:sync` liste les dix derniers tags `vX.Y.Z` de `pingdotgg/t3code`.
Sur une branche de travail propre contenant les adaptations Merlin, lancer
`MERLIN_TAG=vX.Y.Z mise run merlin:sync` avec le tag choisi. La tâche récupère ce
tag par URL sans configurer de remote et prépare une fusion sans commit.
Relire `git diff --cached`, vérifier les adaptations Merlin et résoudre les conflits
avant de valider, ou annuler une fusion en cours avec `git merge --abort`.
La compilation et l’installation restent des étapes explicites.
