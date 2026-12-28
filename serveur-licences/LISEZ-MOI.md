# Serveur de licences TimeOK

Il crée les clés, les vérifie, active les tablettes et refuse une clé déjà utilisée sur un autre appareil.

## Avant de commencer

- Un VPS avec **Ubuntu 24.04** (ou Debian 12 et plus). Le plus petit suffit : 1 Go de mémoire.
- Un nom de domaine, par exemple `licences.votre-domaine.com`, avec un enregistrement DNS de type **A** vers l'adresse IP du VPS.
- Les ports **80** et **443** ouverts chez l'hébergeur.

## Installer

1. Depuis votre ordinateur, envoyez le fichier sur le VPS :

```
scp TimeOK-serveur-licences.zip root@ADRESSE_IP:
```

2. Connectez-vous au VPS :

```
ssh root@ADRESSE_IP
```

3. Installez, avec votre domaine :

```
apt-get update && apt-get install -y unzip
unzip -o TimeOK-serveur-licences.zip
bash licences/installer.sh licences.votre-domaine.com
```

Choisissez un mot de passe de 12 caractères ou plus quand il est demandé. À la fin, ouvrez l'adresse affichée dans votre navigateur.

## Ensuite

| Besoin | Commande |
| --- | --- |
| Changer le mot de passe | `sudo timeok-motdepasse` |
| Voir si le serveur tourne | `systemctl status timeok` |
| Voir les erreurs | `journalctl -u timeok -n 50` |
| Mettre à jour | relancer `installer.sh` avec le même domaine ; les licences sont conservées |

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
sudo timeok-whatsapp
```

Un message de test part aussitôt. Le back-office montre ensuite si l'alerte est active et sa dernière erreur. Le jeton reste dans `/var/lib/timeok/whatsapp.json`, lisible par le serveur seul ; il n'est pas dans les sauvegardes. Ne le partagez jamais.

## À protéger

- `/var/lib/timeok/cle-privee.pem` signe les licences. **Ne l'envoyez à personne** : avec elle, on peut fabriquer de fausses licences.
- Une sauvegarde est faite chaque jour dans `/var/backups/timeok`. **Copiez-la régulièrement hors du VPS.** Sans la clé privée, il faudrait publier une nouvelle application.

## Restaurer une sauvegarde

```
systemctl stop timeok
rm -f /var/lib/timeok/licences.db-wal /var/lib/timeok/licences.db-shm
tar -xzf timeok-DATE.tar.gz -C /var/lib/timeok
chown -R timeok:timeok /var/lib/timeok && chmod 700 /var/lib/timeok
systemctl start timeok
```

## Pour l'application

`POST /api/activer` avec `{"cle": "TOK-...", "appareil": "<empreinte hexadécimale>"}` répond `{"donnees": "<texte JSON>", "signature": "<base64>"}`. L'application vérifie la signature RSA (SHA-256) avec la clé publique, puis que `appareil` est bien le sien. Le même appel sert à renouveler.

`POST /api/demandes` reçoit une demande de clé (entreprise, contact, téléphone, formule, nombre d'employés, appareil) et rend un `jeton`. `POST /api/demandes/etat` avec ce jeton rend `attente`, `refusee`, ou `acceptee` avec la clé.
