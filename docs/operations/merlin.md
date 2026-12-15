# Merlin sur Mac Apple Silicon

Depuis la racine du dépôt, avec mise, Node et les dépendances du projet disponibles.
Utiliser son compte habituel, avec accès en écriture à `/Applications`. Ne pas lancer
de compilation concurrente. Les tâches retirent `ELECTRON_RUN_AS_NODE` de leur environnement.

1. `mise run merlin:build` construit et vérifie `release/Merlin-arm64.dmg`.
   Si la compilation échoue, le dernier DMG réussi reste en place.
2. Quitter Merlin et son serveur. `mise run merlin:update` monte ce DMG en lecture
   seule, signe la copie de Merlin.app en ad hoc, vérifie son identité, son architecture
   et sa signature, puis sauvegarde et remplace `/Applications/Merlin.app`.
3. La tâche ouvre Merlin et attend jusqu’à 60 secondes le processus, le PID serveur
   et le descripteur HTTP local sur le port de `server-runtime.json`. En cas d’échec,
   quitter Merlin puis lancer `mise run merlin:rollback`.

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
