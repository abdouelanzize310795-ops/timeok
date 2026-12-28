#!/bin/bash
# Installe ou met à jour le serveur de licences TimeOK sur un VPS Ubuntu 24.04 ou Debian 12/13.
#   sudo bash installer.sh licences.votre-domaine.com
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
DOM="${1:-}"; DEST=/opt/timeok; DATA=/var/lib/timeok
dire() { printf '\n==> %s\n' "$*"; }
fin() { printf '\nERREUR : %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fin "Lancez la commande avec sudo."
[[ "$DOM" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || fin "Donnez le nom de domaine en minuscules. Exemple : sudo bash installer.sh licences.votre-domaine.com"
getent ahosts "$DOM" >/dev/null || fin "Le domaine $DOM ne pointe vers aucun serveur. Créez un enregistrement DNS de type A vers l'adresse IP de ce VPS, attendez quelques minutes, puis relancez."

dire "Installation des programmes"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q ca-certificates curl gnupg caddy || fin "Installation impossible. Il faut Ubuntu 24.04, Debian 12 ou plus récent."
bon_node() { command -v node >/dev/null && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'; }
if ! bon_node; then
  install -d -m 755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -q; apt-get install -y -q nodejs; bon_node || fin "Node 22.13 ou plus est nécessaire."
fi
NODE="$(command -v node)"

dire "Copie du serveur"
id timeok >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin timeok
install -d -m 755 "$DEST" "$DEST/public"
install -m 644 serveur.mjs "$DEST/"; install -m 644 public/* "$DEST/public/"
install -d -m 700 -o timeok -g timeok "$DATA"
comme() { runuser -u timeok -- env DONNEES="$DATA" NODE_NO_WARNINGS=1 "$NODE" "$DEST/serveur.mjs" "$@"; }

cat > /usr/local/sbin/timeok-motdepasse <<X
#!/bin/bash
# Change le mot de passe du back-office, puis ferme les sessions ouvertes.
[ -t 0 ] && { stty -echo; trap 'stty echo' EXIT; }
runuser -u timeok -- env DONNEES=$DATA NODE_NO_WARNINGS=1 $NODE $DEST/serveur.mjs motdepasse || exit 1
systemctl try-restart timeok
X
cat > /usr/local/sbin/timeok-whatsapp <<X
#!/bin/bash
# Règle l'alerte WhatsApp et envoie un message de test. Le jeton ne s'affiche pas pendant la saisie.
[ "\$(id -u)" = 0 ] || { echo "Lancez : sudo timeok-whatsapp"; exit 1; }
read -rp "Identifiant du numéro d'envoi (Phone number ID) : " A
read -rsp "Jeton permanent (il ne s'affiche pas) : " B; echo
read -rp "Votre numéro WhatsApp, avec l'indicatif (+269...) : " C
read -rp "Nom du modèle [timeok_demande] : " D
read -rp "Langue du modèle [fr] : " E
printf '%s\n' "\$A" "\$B" "\$C" "\${D:-timeok_demande}" "\${E:-fr}" | runuser -u timeok -- env DONNEES=$DATA NODE_NO_WARNINGS=1 $NODE $DEST/serveur.mjs whatsapp
X
cat > /etc/cron.daily/timeok-sauvegarde <<X
#!/bin/bash
# Garde les 14 dernières sauvegardes dans /var/backups/timeok
set -e; umask 077; D=/var/backups/timeok; mkdir -p "\$D"; T=\$(mktemp -d); trap 'rm -rf "\$T"' EXIT; chown timeok "\$T"
runuser -u timeok -- env DONNEES=$DATA NODE_NO_WARNINGS=1 $NODE $DEST/serveur.mjs sauvegarde "\$T/licences.db"
cp $DATA/cle-privee.pem $DATA/cle-publique.pem "\$T/"
tar -czf "\$D/timeok-\$(date +%F).tar.gz" -C "\$T" .
ls -1t "\$D"/timeok-*.tar.gz | tail -n +15 | xargs -r rm --
X
chmod 755 /usr/local/sbin/timeok-whatsapp /usr/local/sbin/timeok-motdepasse /etc/cron.daily/timeok-sauvegarde

if ! comme mdp-present; then
  dire "Mot de passe du back-office (il ne s'affiche pas pendant la saisie)"
  until /usr/local/sbin/timeok-motdepasse; do echo "Réessayez."; done
fi

dire "Démarrage"
cat > /etc/systemd/system/timeok.service <<X
[Unit]
Description=Serveur de licences TimeOK
After=network-online.target
Wants=network-online.target
[Service]
User=timeok
Environment=DONNEES=$DATA PORT=8080 PROXY=1 NODE_NO_WARNINGS=1
ExecStart=$NODE $DEST/serveur.mjs
Restart=always
RestartSec=3
UMask=0077
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=$DATA
[Install]
WantedBy=multi-user.target
X
install -d /etc/caddy/conf.d
cat > /etc/caddy/conf.d/timeok.caddy <<X
$DOM {
	encode gzip
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy 127.0.0.1:8080
}
X
touch /etc/caddy/Caddyfile
grep -qxF 'import conf.d/*.caddy' /etc/caddy/Caddyfile || printf '\nimport conf.d/*.caddy\n' >> /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || fin "Configuration Caddy refusée. Un autre site l'utilise-t-il déjà ? Voyez : caddy validate --config /etc/caddy/Caddyfile"
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then ufw allow 80/tcp; ufw allow 443/tcp; fi
systemctl daemon-reload; systemctl enable timeok caddy; systemctl restart timeok; systemctl reload-or-restart caddy
/etc/cron.daily/timeok-sauvegarde

dire "Vérification de https://$DOM"
OK=0; for _ in $(seq 20); do curl -fsS -m 5 "https://$DOM/api/etat" 2>/dev/null | grep -q '"ok":true' && { OK=1; break; }; sleep 3; done
if [ $OK = 1 ]; then echo "Le serveur fonctionne."; else echo "Pas encore de réponse. Vérifiez que le domaine pointe vers ce VPS et que les ports 80 et 443 sont ouverts chez votre hébergeur. Détails : journalctl -u caddy -u timeok -n 50"; fi
cat <<X

Back-office : https://$DOM
Changer le mot de passe : sudo timeok-motdepasse
Alerte WhatsApp : sudo timeok-whatsapp
Sauvegardes : /var/backups/timeok (copiez-les aussi hors du VPS)

Clé publique à mettre dans l'application Android (elle n'est pas secrète) :
X
cat "$DATA/cle-publique.pem"
[ $OK = 1 ]
