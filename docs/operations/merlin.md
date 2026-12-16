# Merlin sur Mac Apple Silicon

Depuis la racine du dépôt, avec mise, Node et les dépendances du projet disponibles.
Utiliser son compte habituel, avec accès en écriture à `/Applications`. Ne pas lancer
de compilation concurrente. Les tâches retirent `ELECTRON_RUN_AS_NODE` de leur environnement.

1. `mise run merlin:build` construit et vérifie `release/Merlin-arm64.dmg`.
   Si la compilation échoue, le dernier DMG réussi reste en place.
2. Quitter Merlin et son serveur. `mise run merlin:update` monte ce DMG en lecture
   seule, signe la copie de Merlin.app (ad hoc par défaut), vérifie son identité, son architecture
   et sa signature, puis sauvegarde et remplace `/Applications/Merlin.app`.
3. La tâche ouvre Merlin et attend jusqu’à 60 secondes le processus, le PID serveur
   et le descripteur HTTP local sur le port de `server-runtime.json`. En cas d’échec,
   quitter Merlin puis lancer `mise run merlin:rollback`.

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
