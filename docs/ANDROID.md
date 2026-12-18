# remeed sur Android

<img src="readme/today.png" width="220" align="right" alt="remeed sur un téléphone">

remeed s'installe comme une application : une icône sur l'écran d'accueil, plein écran, sans barre d'adresse. Elle ouvre **remeed.fr**, elle est donc toujours à jour : rien à réinstaller.

## Installer le fichier (APK)

1. Sur le téléphone, ouvrez ce lien dans **Chrome** :
   **https://github.com/evanhzg/remeed/releases/download/android/remeed.apk**
2. Chrome demande s'il faut garder le fichier : touchez **Télécharger quand même**.
3. Ouvrez le fichier téléchargé (la notification « Téléchargement terminé », ou l'application **Fichiers** → **Téléchargements**).
4. Android demande d'autoriser Chrome à installer des applications : touchez **Paramètres**, activez **Autoriser cette source**, puis revenez en arrière.
5. Touchez **Installer**. Si Play Protect affiche « Application non reconnue », touchez **Plus de détails** → **Installer quand même** : l'application ne vient pas du Play Store, c'est tout.
6. Ouvrez **remeed** depuis l'écran d'accueil.

Ensuite, vous pouvez désactiver « Autoriser cette source » pour Chrome (Paramètres → Applications → Chrome → Installer des applications inconnues).

## Sans fichier : depuis Chrome

Même résultat, sans rien télécharger :

1. Ouvrez **https://remeed.fr** dans Chrome.
2. Menu **⋮** → **Ajouter à l'écran d'accueil** → **Installer**.

## Bon à savoir

- Il faut Chrome (ou un navigateur qui sait le faire : Edge, Samsung Internet). Il est là sur presque tous les téléphones Android.
- Les notifications passent par Chrome : autorisez-les quand remeed les demande (Réglages → Notifications dans l'application).
- Pour désinstaller : appui long sur l'icône → **Désinstaller**. Sans compte, les données restent sur le téléphone : elles partent avec l'application.

---

## In English

The APK above is a [Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity): a small Android shell, package `fr.remeed.app`, that opens https://remeed.fr full screen through Chrome. Download it from the [android release](https://github.com/evanhzg/remeed/releases/tag/android), open it, allow the install from Chrome and install. Opening remeed.fr in Chrome and choosing **Install app** gives the same app without a file.

**For maintainers.** `deploy/android/build.sh` builds and signs the APK with [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) from the live manifest. It needs Java 17, the Android SDK and the signing key, which is kept off the repository: an update must be signed with the same key. `public/.well-known/assetlinks.json` names that key's fingerprint, so Android trusts remeed.fr and hides the address bar. Rebuild only to change the icon, the name or the version, then upload the file to the `android` release:

```bash
VERSION_CODE=2 VERSION_NAME=1.17.0 sh deploy/android/build.sh remeed.apk
gh release upload android remeed.apk --clobber
```
