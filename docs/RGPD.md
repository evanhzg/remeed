# Protection des données (RGPD)

Dossier de travail de remeed : ce qui est traité, sur quelle base, où, combien de temps, et ce qu'il reste à faire. État au 23 décembre 2026.

**Ce document ne dit pas que remeed est conforme.** Il décrit ce que le code fait et rassemble des brouillons (registre, analyse d'impact) qu'une personne compétente doit relire. Ce qui n'a pas été vérifié est marqué « à vérifier ».

## Le principe

Rien de ce que la personne note ne quitte son appareil avant un accord explicite.

| Situation | Ce qui est en ligne |
|---|---|
| Sans compte | Rien |
| Connecté·e, sans accord (refus, ou pas de réponse) | Le compte (e-mail, nom, couleur), l'adresse des appareils si les notifications sont activées, les mots écrits sur les proches d'un cercle, les questions « Tout va bien ? » et leurs notifications coupées, un éventuel paiement |
| Connecté·e, avec accord | En plus, ce que la personne note (voir le registre) |
| Accord retiré | Comme sans accord : tout le reste est effacé, après une copie sur l'appareil |

- La question : `app/consent.tsx`, texte dans `lib/consentText.ts`. Case non cochée, réservée aux données de santé ; deux boutons identiques ; refuser ne coupe que ce qui a besoin du serveur.
- La preuve : table `public.consents` (qui, quoi, version du texte, oui ou non, heure du serveur). On y ajoute, on n'y modifie rien ; seule la suppression du compte l'efface.
- Le contrôle : l'app demande au serveur avant chaque synchronisation, et la base refuse d'elle-même toute nouvelle donnée d'un compte sans accord, qui que ce soit qui écrive (`supabase/migrations/20261230000000_consent.sql`, essais dans `supabase/tests/consent.sql`).
- Un nouveau texte (autre donnée, autre but, autre hébergeur) augmente `CONSENT_VERSION` et repose la question à qui avait accepté.

La CNIL demande un consentement libre, spécifique, éclairé et univoque, une case dédiée pour les données sensibles, un retrait aussi simple que l'accord, et de pouvoir en apporter la preuve ([CNIL, le consentement](https://www.cnil.fr/fr/les-bases-legales/consentement)).

## Registre des traitements

Responsable du traitement : la personne qui édite remeed (`lib/seller.ts`, à compléter). Pas de délégué à la protection des données désigné.

La dérogation des organismes de moins de 250 salariés ne couvre pas les données sensibles : le registre est nécessaire ([CNIL, le registre](https://www.cnil.fr/fr/RGDP-le-registre-des-activites-de-traitement)).

| Traitement | Données | Base légale | Destinataires | Durée |
|---|---|---|---|---|
| Compte et connexion | E-mail, mot de passe haché ou clé d'accès, nom, couleur | Contrat (art. 6.1.b) | Supabase ; Google ou Meta si la personne se connecte avec | Vie du compte |
| Données notées, en ligne | Santé : mesures, ressentis, glycémies, insuline, repas, questionnaires, plan de soutien, rappels et prises, ordonnances, rendez-vous, carte d'urgence, frais, jours de maladie (points notés : température, cétones, vomissements, mots). Quotidien : stock et trousses, listes, objectifs, réglages | Consentement explicite (art. 6.1.a et 9.2.a) | Supabase ; les membres du cercle pour ce qui est coché | Jusqu'au retrait ou à la suppression du compte |
| Capteur ou pompe | Lectures ; accès au compte du fabricant, chiffré | Consentement explicite | Supabase ; Dexcom, Abbott ou Medtronic | Accès : jusqu'à la déconnexion. Lectures : comme ci-dessus |
| Cercle et discussions | Partages, invitations (code haché), messages, photos | Consentement explicite de la personne à qui appartient l'espace | Supabase ; les membres concernés | Comme ci-dessus ; invitations effacées 30 jours après usage ou expiration |
| Mots sur les proches | Qui est la personne pour moi (relation ou mot libre), le nom sous lequel je la retiens ; vus de leur auteur seul | Contrat : la personne les écrit d'un geste (art. 6.1.b). Ce n'est pas une donnée de santé ; à faire relire | Supabase | Tant qu'un partage lie les deux personnes (sur une invitation : comme elle) |
| « Tout va bien ? » | Qui demande à qui et quand, arrivée sur un téléphone, réponse (« tout va bien » ou « besoin d'aide »), phrase facultative ; personnes à prévenir en plus | Réponse et personnes à prévenir : consentement explicite de la personne qui répond (cela peut parler de sa santé). La question seule : contrat | Supabase ; les deux personnes concernées, et celles choisies d'avance pour un appel à l'aide | 7 jours ; tout de suite à la fin du partage ou, pour les réponses, au retrait |
| Téléphone devenu silencieux | Depuis quand aucun appareil ne peut recevoir de notifications ; aucun détail sur les appareils | Intérêt légitime de la personne et de qui compte sur ses rappels ; elle est prévenue en premier (à faire relire) | Supabase ; la personne, puis après 2 heures celles qui ont ses rappels ou sont prévenues d'un rappel sans réponse | Jusqu'au retour d'un appareil |
| Comptes de mineurs et leurs Meed Tutors (**fermé au public**, voir `docs/TUTORS.md`) | Date de naissance ; qui est responsable de qui, depuis quand ; déclarations et accords (qui, quand, version du texte) ; historique des actions des tuteurs ; codes hachés | À établir par un juriste avant toute ouverture. Moins de 15 ans : l'accord au stockage est donné par un tuteur et enregistré à son nom | Supabase ; l'enfant et ses tuteurs | Vie du compte de l'enfant ; historique : 400 jours ; codes : 1 jour après expiration ; essais ratés : 1 jour |
| Dernière visite d'un espace partagé | Qui, quelle rubrique, date et heure de la dernière ouverture ; pas d'historique | Intérêt légitime de la personne qui partage, dit sur la page à qui ouvre (à faire relire) | Supabase ; les deux personnes concernées | Fin du partage ou de la rubrique |
| Notifications | Adresse technique de l'appareil, fuseau, langue ; journal des envois | Contrat : la personne les demande d'un geste. Ce n'est pas une donnée de santé | Supabase ; Apple, Google ou Mozilla, qui acheminent le message (chiffré jusqu'à l'appareil) | Jusqu'à la désactivation ou la suppression du compte ; journal : 400 jours |
| Rappels de l'application iPhone et Android | Aucune : le téléphone les fait sonner lui-même, rien n'est envoyé | | Aucun | Sur le téléphone, jusqu'à la désactivation ou la déconnexion |
| Widget | Jeton haché, date de dernier usage | Consentement explicite (il lit les données en ligne) | Supabase | Jusqu'à la révocation ou au retrait |
| Preuve du consentement | Compte, version, réponse, date | Obligation de pouvoir le démontrer (art. 7.1) | Supabase | Vie du compte |
| Paiement de remeed design (vente fermée à ce jour) | Date, montant, numéro de paiement | Contrat, puis obligation comptable | Stripe | Sans lien avec le compte après sa suppression |
| Connexion directe : @tag, blocages | @tag choisi ; personnes bloquées, avec le nom affiché ce jour-là | Contrat pour le @tag ; intérêt légitime (sécurité) pour les blocages (à faire relire) | Supabase. Un blocage n'est dit à personne d'autre que son auteur | Jusqu'au retrait ou à la suppression du compte. Un @tag abandonné est réservé 30 jours, sans lien avec le compte si celui-ci est supprimé |
| Connexion directe : disponibilité et position | Jeton du QR code, heure de fin ; position arrondie à 0,001 degré (environ 100 m) sur l'appareil, seulement si la personne touche « Me laisser trouver autour de moi » | Contrat : demandé d'un geste, avec l'autorisation du navigateur. La position n'est pas une donnée de santé | Supabase. Jamais rendue, pas même une distance ; ni dans l'export, ni dans les journaux que remeed écrit | 5 minutes au plus, moins si une demande arrive ou si la personne arrête ; effacée dans la minute qui suit. La position de qui cherche n'est pas enregistrée |
| Connexion directe : demandes et limites | Qui propose quoi à qui, code haché ; heure des recherches et des demandes, sans ce qui a été cherché | Consentement explicite de la personne qui partage ; intérêt légitime (sécurité) pour les limites | Supabase ; les deux personnes | Demande : environ 10 minutes après sa fin, ou tout de suite si l'accord est retiré. Limites : 1 jour ; changements de @tag : 30 jours |
| Essais d'invitation | Empreinte salée de l'adresse IP | Intérêt légitime (sécurité) | Supabase | 1 jour |

Une personne qui aide seulement quelqu'un d'autre a un compte et peut recevoir des notifications sans consentir à rien pour elle-même : ce qu'elle voit est enregistré avec l'accord de la personne aidée. La date de sa dernière visite est montrée à cette personne.

## Sous-traitants et tiers

| Qui | Rôle | Où | À vérifier |
|---|---|---|---|
| Supabase | Comptes, base, fonctions | Francfort (Allemagne) | Accord de sous-traitance (DPA) signé ; accès depuis hors de l'UE et garanties ; durée des sauvegardes. N'annonce pas de certification HDS |
| Hostinger | Fichiers du site ; serveur d'essai, avec sa propre base | Voir le contrat | DPA ; journaux d'accès et leur durée |
| Apple, Google, Mozilla | Acheminement des notifications | Monde | Contenu chiffré de bout en bout par le protocole Web Push ; ils voient l'adresse de l'appareil et l'heure |
| Dexcom, Abbott, Medtronic | Source des lectures, si la personne relie son compte | Selon le fabricant | Accès non officiels : conditions d'utilisation |
| Google, Meta | Connexion, si choisie | Monde | |
| Expo (650 Industries) | Application iPhone et Android en préparation : recherche d'une mise à jour à l'ouverture. Reçoit l'adresse IP, un numéro d'installation, la version et le système ; jamais ce que la personne note | États-Unis | DPA ; durée des journaux |
| Stripe | Paiement, quand la vente ouvrira | | DPA |
| Open Food Facts, openFDA | Nom d'un code-barres scanné : reçoivent le code et l'adresse IP | France, États-Unis | |

## Durées et effacement

- « Ne plus stocker en ligne » (`consent_withdraw`) efface dans une seule opération : données notées, lectures et accès aux capteurs, widgets, invitations, partages accordés, discussions de l'espace avec leurs photos, messages écrits chez d'autres, réponses à « Tout va bien ? » et personnes à prévenir. Restent : le compte, la place dans le cercle d'autres personnes et les mots écrits sur elles, un paiement, la preuve. L'adresse des appareils ne reste que si la personne est dans le cercle de quelqu'un.
- « Supprimer mon compte » efface en plus le compte, la preuve et les traces du compte dans le journal des notifications d'autres personnes.
- **Sauvegardes de l'hébergeur : à vérifier.** Une donnée effacée peut y rester un temps. La durée doit être connue et écrite dans « Vos données ».
- Les lectures de capteur n'ont pas de durée propre. À décider.

## Les droits, et où ils sont dans l'app

| Droit | Où |
|---|---|
| Information (art. 13) | Écran de consentement ; Réglages → Mes données → Informations légales → Vos données |
| Accès et portabilité (art. 15 et 20) | Réglages → Mes données : « Exporter » (ce que contient l'appareil) et « Tout ce qui est en ligne » (données, messages, photos, partages, mots sur les proches, « Tout va bien ? », dernières visites, @tag et personnes bloquées, consentements ; ni mot de passe ni clé) |
| Rectification (art. 16) | Chaque écran |
| Effacement (art. 17) | Réglages → Compte → « Ne plus stocker en ligne » ou « Supprimer mon compte » |
| Retrait du consentement (art. 7.3) | Réglages → Compte → « Ne plus stocker en ligne » |
| Limitation, opposition, autre demande | Par e-mail (adresse à compléter). Réponse sous un mois |
| Réclamation | CNIL, indiquée dans « Vos données » |

## En cas de violation de données

Perte, accès ou diffusion non voulus, même par erreur.

1. **Arrêter** : couper l'accès (clés, fonction, compte), sans effacer les journaux.
2. **Noter** tout de suite l'heure de découverte, les faits, les données et le nombre de personnes, les effets possibles, les mesures prises. Ce registre des violations est tenu même sans notification.
3. **Évaluer** le risque pour les personnes. Avec des données de santé, le supposer élevé par défaut.
4. **Notifier la CNIL dans les 72 heures** après la découverte s'il y a un risque. Une première notification incomplète est possible, à compléter ensuite ; passé 72 heures, expliquer le retard ([téléservice](https://www.cnil.fr/fr/services-en-ligne/notifier-une-violation-de-donnees-personnelles), [règles](https://www.cnil.fr/fr/violations-de-donnees-personnelles-les-regles-suivre)).
5. **Prévenir les personnes** dès que possible si le risque est élevé : ce qui s'est passé, les effets probables, ce qui est fait, que faire de leur côté, qui contacter.
6. **Corriger** et noter ce qui change.

À préparer : un moyen de joindre tout le monde (pas de serveur d'e-mail aujourd'hui) et l'accès au téléservice.

## Analyse d'impact (AIPD), brouillon

**Pourquoi.** La CNIL la demande en général dès que deux critères sont réunis. Ici : données de santé et personnes vulnérables (patients) ([CNIL, l'AIPD](https://www.cnil.fr/fr/ce-quil-faut-savoir-sur-lanalyse-dimpact-relative-la-protection-des-donnees-aipd), [liste des traitements concernés](https://www.cnil.fr/sites/default/files/atoms/files/liste-traitements-aipd-requise.pdf)). Dans le doute, elle est à faire.

**Nécessité et proportion.** L'app marche sans rien envoyer. L'enregistrement en ligne sert à retrouver ses données, à faire sonner les rappels, à relier un capteur et à partager. Pas de publicité, de mesure d'audience ni de profilage. Le suivi du quotidien, les questionnaires et le plan de soutien ne se partagent jamais.

| Risque | Effet pour la personne | Ce qui existe | Ce qui reste |
|---|---|---|---|
| Accès illégitime à la base | Révélation de l'état de santé, discrimination | Règles d'accès par ligne, testées ; accès aux capteurs chiffrés ; clés hors du dépôt | Pas de chiffrement de bout en bout ; la personne qui gère le service voit tout ; double authentification des comptes d'administration à vérifier |
| Compte volé | Idem, pour une personne | Clés d'accès ; mots de passe de 10 caractères ; « Déconnecter tous les appareils » | Pas de réinitialisation par e-mail ni de contrôle des mots de passe divulgués |
| Téléphone prêté ou perdu | Lecture par un proche | Effacement à la déconnexion ; titres de notifications discrets pour le suivi du quotidien | Pas de verrou propre à l'app ; données de l'appareil non chiffrées par l'app |
| Partage trop large dans le cercle | Un proche en sait plus que voulu | Choix par catégorie, rien de coché au-delà, retrait immédiat | |
| Connexion directe détournée | Être trouvé par un inconnu, ou partager avec la mauvaise personne | Trouvable 5 minutes, sur demande ; même réponse pour un @tag inconnu, une personne indisponible ou un blocage ; code dit de vive voix, 5 essais ; limites par compte ; position arrondie, jamais montrée | Une position peut être inventée par qui cherche : il verrait le nom affiché des personnes qui se laissent trouver à cet endroit pendant ces minutes |
| Donnée fausse ou perdue | Dose oubliée ou doublée | Copie sur l'appareil ; tout est relu avant un effacement en ligne ; l'app ne donne jamais de dose | Une personne qui garde tout sur l'appareil n'a que ses exports |
| Rappel qui ne sonne pas | Soin manqué | Dit sur l'écran de consentement et là où un rappel se règle | |

**Avis.** À compléter par la personne responsable, avec quelqu'un de compétent et si possible des utilisateurs. Si un risque élevé demeure, consulter la CNIL avant (art. 36).

## Ce qui reste à faire

1. **Hébergement certifié (HDS). Le consentement ne le remplace pas.** L'article [L. 1111-8 du code de la santé publique](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000049577902) impose un hébergeur certifié pour des données de santé recueillies à l'occasion de la prévention, du diagnostic, des soins ou du suivi, y compris pour le compte du patient lui-même. Supabase n'annonce pas cette certification. Que l'article couvre une app où la personne note elle-même ses données est **à vérifier** auprès d'un juriste ou de l'Agence du numérique en santé. Tant que ce n'est pas tranché, ne pas ouvrir largement ni vendre.
2. Compléter l'identité et l'adresse de contact de la personne responsable (`lib/seller.ts`).
3. Signer et archiver les accords de sous-traitance ; vérifier les transferts hors de l'UE et la durée des sauvegardes.
4. Faire relire par un juriste : bases légales, texte du consentement, « Vos données ».
5. Finir et signer l'analyse d'impact ; décider s'il faut un délégué à la protection des données.
6. **Moins de 15 ans** : la loi française demande l'accord conjoint de l'enfant et d'un parent. L'écran le dit ; rien ne le vérifie. Des comptes de mineurs avec leurs tuteurs sont écrits mais fermés : `docs/TUTORS.md` liste ce qu'un juriste et l'analyse d'impact doivent trancher avant.
7. Ouvrir le registre des violations et prévoir un moyen de prévenir tout le monde.
8. Décider d'une durée pour les lectures de capteur et les comptes inactifs.
9. Appliquer la deuxième migration (`20261230010000_consent_required.sql`) une fois que chacun a pu répondre.
10. Vérifier la frontière avec le dispositif médical (`docs/REMEED-DESIGN.md`).
