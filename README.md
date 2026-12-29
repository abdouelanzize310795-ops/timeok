# TimeOK

Pointage des employés par empreinte digitale, calcul des salaires et ordre de virement. L'application fonctionne sans Internet, sauf pour activer ou renouveler la licence.

**Dépôt privé.** Code propriétaire, tous droits réservés.

## Contenu

| Dossier | Rôle |
| --- | --- |
| `application/` | Application Android installée chez le client |
| `serveur-licences/` | Serveur et back-office du propriétaire, à installer sur un VPS avec Docker |
| `prototype/` | Prototypes à ouvrir dans un navigateur, avec des données fictives |
| `documents/` | Logo TimeOK et captures du manuel |
| `tests/` | Tests de l'application et du serveur |
| `outils/` | Copie des fichiers partagés, captures du manuel |

## État

- Interface, calculs, rapports et licences : terminés dans le prototype.
- Serveur de licences : terminé, testé localement avec Docker, pas encore installé sur un vrai VPS.
- Application Android : la coque est complète (activation, logo, PDF, sauvegarde), mais pas encore essayée sur une vraie tablette. Il manque le lecteur d'empreinte ZK9500 : le pointage est encore simulé. `application/build.sh essai` fait l'APK d'essai ; `application/build.sh client DOMAINE cle-publique.pem` fait celui des clients.
- Lecteur d'empreinte : simulé. Le ZKTeco ZK9500 reste à tester avec la tablette.

## Essayer

Ouvrez `prototype/application/index.html` et `prototype/back-office/index.html` dans un navigateur.

## Installer le serveur

Voir [serveur-licences/LISEZ-MOI.md](serveur-licences/LISEZ-MOI.md).

## Tester

```
node tests/serveur-activation.mjs
node tests/serveur-demandes.mjs
node tests/serveur-whatsapp.mjs
node tests/serveur-email.mjs
tests/android-licence.sh
python3 tests/android-pont.py DOSSIER_APK_EXTRAIT
pip install playwright && python3 tests/application.py
```

Il faut Node 22.13 ou plus. Chaque ligne affiche `OK` ou `KO`.

## Règles

- Ne jamais ajouter la clé de signature Android, la clé privée des licences, un jeton Meta ou des données de clients. Le fichier `.gitignore` bloque les noms habituels.
- Après une modification de `application/assets` ou du back-office, lancer `outils/synchroniser.sh`.
