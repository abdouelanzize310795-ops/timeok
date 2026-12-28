# Serveur de licences TimeOK

Il crée les clés, les vérifie, active les tablettes et refuse une clé déjà utilisée sur un autre appareil.

Tout tourne dans Docker : le serveur, Caddy (HTTPS automatique) et la sauvegarde quotidienne.

## Avant de commencer

- Un VPS Linux avec au moins 1 Go de mémoire, par exemple sous **Ubuntu 24.04**.
- Un nom de domaine, par exemple `licences.votre-domaine.com`, avec un enregistrement DNS de type **A** vers l'adresse IP du VPS.
- Les ports **80** et **443** ouverts chez l'hébergeur, et libres : aucun autre site ne doit les utiliser sur ce VPS.

## Installer

1. Depuis votre ordinateur, envoyez le fichier sur le VPS :

```
scp TimeOK-serveur-licences.zip root@ADRESSE_IP:
```

2. Connectez-vous avec `ssh root@ADRESSE_IP`, puis installez Docker s'il n'y est pas :

```
curl -fsSL https://get.docker.com | sh
```

3. Installez le serveur, avec votre domaine :

```
apt-get install -y unzip
unzip -o TimeOK-serveur-licences.zip -d /opt
cd /opt/serveur-licences
bash timeok.sh installer licences.votre-domaine.com
```

Choisissez un mot de passe de 12 caractères ou plus. À la fin, ouvrez l'adresse affichée dans votre navigateur.

## Ensuite

Depuis `/opt/serveur-licences` :

| Besoin | Commande |
| --- | --- |
| Changer le mot de passe | `sudo ./timeok.sh motdepasse` |
| Régler l'alerte WhatsApp | `sudo ./timeok.sh whatsapp` |
| Afficher la clé publique | `sudo ./timeok.sh cle-publique` |
| Voir si tout tourne | `sudo ./timeok.sh etat` |
| Voir les messages et erreurs | `sudo ./timeok.sh journal` |
| Sauvegarder maintenant | `sudo ./timeok.sh sauvegarder` |
| Remettre une sauvegarde | `sudo ./timeok.sh restaurer sauvegardes/timeok-DATE` |
| Mettre à jour | remplacer les fichiers, puis `sudo ./timeok.sh mettre-a-jour` |

Les services redémarrent tout seuls après une panne ou un redémarrage du VPS.

## Alerte WhatsApp à chaque demande de clé

Elle passe par l'API officielle de Meta. L'accès est gratuit ; Meta facture chaque message envoyé, selon le pays.

1. Sur https://developers.facebook.com, créez un compte développeur, puis une application avec le cas d'usage **WhatsApp**.
2. Ajoutez un numéro d'envoi. Il ne doit pas déjà servir à WhatsApp sur un téléphone. Pour un essai, Meta fournit un numéro de test : ajoutez votre propre numéro parmi ses destinataires.
3. Notez le **Phone number ID** (dans « API Setup »).
4. Dans le gestionnaire WhatsApp, créez un modèle de message, catégorie **Utilitaire**, langue **Français**, nom `timeok_demande`, avec ce texte :

```
Nouvelle demande de clé TimeOK : {{1}}, {{2}} employés, formule {{3}}. Ouvrez votre back-office pour répondre.
```

   Exemples demandés par Meta : `Boutique Exemple`, `12`, `Essentiel`. Attendez que le modèle soit approuvé.
5. Dans les paramètres de l'entreprise, créez un **utilisateur système** et un jeton permanent avec l'autorisation `whatsapp_business_messaging`. Le jeton temporaire expire en 24 heures.
6. Sur le VPS :

```
cd /opt/serveur-licences && sudo ./timeok.sh whatsapp
```

Un message de test part aussitôt. Le back-office montre ensuite si l'alerte est active et sa dernière erreur. Le jeton reste dans le volume Docker, fichier `whatsapp.json`, lisible par le serveur seul ; il n'est pas dans les sauvegardes. Ne le partagez jamais.

## À protéger

- **La clé privée** signe les licences. Avec elle, on peut fabriquer de fausses licences : ne la donnez à personne.
- **Le dossier `sauvegardes`** contient une copie par jour (14 gardées), avec la clé privée. Copiez-le régulièrement hors du VPS, dans un endroit sûr. Sans la clé privée, il faudrait publier une nouvelle application.
- **Ne lancez jamais `docker compose down -v`** : l'option `-v` efface toutes les licences. Pour arrêter, utilisez `sudo ./timeok.sh arreter`.

## Pour l'application

`POST /api/activer` avec `{"cle": "TOK-...", "appareil": "<empreinte hexadécimale>"}` répond `{"donnees": "<texte JSON>", "signature": "<base64>"}`. L'application vérifie la signature RSA (SHA-256) avec la clé publique, puis que `appareil` est bien le sien. Le même appel sert à renouveler.

`POST /api/demandes` reçoit une demande de clé (entreprise, contact, téléphone, formule, nombre d'employés, appareil) et rend un `jeton`. `POST /api/demandes/etat` avec ce jeton rend `attente`, `refusee`, ou `acceptee` avec la clé.
