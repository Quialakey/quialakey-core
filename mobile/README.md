# Quialakey sur Android et iPhone

Cette cible mobile embarque l'application Quialakey existante dans une application Capacitor. À chaque nouveau lancement à froid, l'utilisateur saisit son code agence et son mot de passe. La version mobile ne conserve pas la session de connexion.

La configuration multi-agences s'appuie sur le fichier racine `agency.json` et `agency-map.json`. Elle ne contient aucun mot de passe : Supabase vérifie les mots de passe.

## Construire un aperçu Android

Le workflow GitHub Actions `Build Quialakey Android` prépare et compile l'application. Depuis GitHub : ouvrez **Actions**, sélectionnez **Build Quialakey Android**, puis **Run workflow**. À la fin, téléchargez l'artefact **Quialakey-Android-preview**. Le fichier APK de débogage permet d'installer l'application sur un appareil Android pour la vérifier.

Le workflow est aussi déclenché automatiquement par un push sur la branche `android-app`.

## Publication sur Google Play

L'aperçu APK n'est pas le fichier à envoyer sur Google Play. La publication demande un compte développeur Google Play, un Android App Bundle (`.aab`) signé avec une clé d'envoi, ainsi que les éléments de la fiche Play (description, captures d'écran, icône et déclarations de confidentialité et de données). La clé de signature doit être créée et conservée de façon sécurisée avant de configurer la génération de l'AAB de publication.

L'identifiant de l'application est `com.quialakey.app`. Il ne faudra pas le modifier après la création de l'application dans Play Console. La version Android utilise Capacitor 8 et cible l'API 36, niveau requis actuellement pour les nouvelles applications Google Play.

## iPhone

La compilation iOS s'exécute sur un runner macOS de GitHub Actions avec le workflow `Build Quialakey iOS`. L'artefact est non signé ; l'envoi à TestFlight ou à l'App Store demande un compte Apple Developer et la configuration de la signature.
