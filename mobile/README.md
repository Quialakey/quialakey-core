# Quialakey pour iPhone

Cette cible emballe l'application Quialakey existante dans une application iOS Capacitor. À chaque nouveau lancement à froid, l'utilisateur saisit son code agence et son mot de passe. La version iPhone ne conserve pas la session de connexion.

## Compilation

La compilation iOS s'exécute sur un runner macOS de GitHub Actions. Le workflow `Build Quialakey iOS` se déclenche manuellement depuis l'onglet Actions. Il prépare les fichiers web, génère le projet iOS et compile l'application. L'artefact actuel est non signé ; l'envoi à TestFlight ou à l'App Store demandera ensuite un compte Apple Developer et la configuration de la signature.

La configuration multi-agences s'appuie sur le fichier racine `agency.json` et `agency-map.json`. Elle ne contient aucun mot de passe : Supabase vérifie les mots de passe.

L'icône iPhone est générée depuis `assets/logo.png`, qui reprend le logo Quialakey existant.
