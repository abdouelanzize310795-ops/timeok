#!/bin/bash
# Commandes du serveur de licences TimeOK (Docker).
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
dire() { printf '\n==> %s\n' "$*"; }
fin() { printf '\nERREUR : %s\n' "$*" >&2; exit 1; }
dc() { docker compose "$@"; }
aide() { cat <<'X'
Utilisation : sudo ./timeok.sh COMMANDE

  installer DOMAINE   installer le serveur (exemple : licences.votre-domaine.com)
  mettre-a-jour       reconstruire après avoir remplacé les fichiers ; les licences sont conservées
  motdepasse          changer le mot de passe du back-office
  email               régler l'alerte par e-mail et envoyer un test
  whatsapp            régler l'alerte WhatsApp et envoyer un test
  cle-publique        afficher la clé à mettre dans l'application Android
  sauvegarder         faire une sauvegarde maintenant
  restaurer DOSSIER   remettre une sauvegarde (exemple : sauvegardes/timeok-2026-12-28-08-00-00-000)
  etat | journal      voir l'état ou les messages du serveur
  arreter | demarrer
X
}
prealable() {
  command -v docker >/dev/null || fin "Docker n'est pas installé. Suivez https://docs.docker.com/engine/install/ubuntu/ puis relancez."
  docker compose version >/dev/null 2>&1 || fin "Il manque Docker Compose (paquet docker-compose-plugin)."
  docker info >/dev/null 2>&1 || fin "Docker ne répond pas. Lancez la commande avec sudo."
}
installe() { [ -f .env ] || fin "Lancez d'abord : sudo ./timeok.sh installer votre-domaine"; }
motdepasse() {
  local A B
  read -rsp "Nouveau mot de passe, 12 caractères minimum (il ne s'affiche pas) : " A || return 1; echo
  read -rsp "Répétez-le : " B || return 1; echo
  [ "$A" = "$B" ] || { echo "Les deux sont différents."; return 2; }
  printf '%s\n' "$A" | dc exec -T timeok node serveur.mjs motdepasse >/dev/null || return 2
  dc restart timeok >/dev/null 2>&1; echo "Mot de passe enregistré."
}
lancer() { dc up -d --build --wait --wait-timeout 180 </dev/null || { dc logs --tail 30; fin "Le démarrage a échoué. Le port 80 ou 443 est peut-être déjà utilisé par un autre programme."; }; }
verifier() {
  local D OK=0; D=$(sed -n 's/^DOMAINE=//p' .env); dire "Vérification de https://$D"
  for _ in $(seq 20); do curl -fsS -m 5 "https://$D/api/etat" 2>/dev/null | grep -q '"ok":true' && { OK=1; break; }; sleep 3; done
  [ $OK = 1 ] && { echo "Le serveur fonctionne : https://$D"; return; }
  echo "Pas encore de réponse. Vérifiez que le domaine pointe vers ce VPS et que les ports 80 et 443 sont ouverts. Détails : sudo ./timeok.sh journal"; return 1
}
C="${1:-}"; [ $# -gt 0 ] && shift
case "$C" in
  installer)
    prealable; D="${1:-}"
    [[ "$D" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || fin "Donnez le domaine en minuscules : sudo ./timeok.sh installer licences.votre-domaine.com"
    getent ahosts "$D" >/dev/null || fin "Le domaine $D ne pointe vers aucun serveur. Créez un enregistrement DNS de type A vers l'adresse IP de ce VPS, attendez quelques minutes, puis relancez."
    printf 'DOMAINE=%s\n' "$D" > .env
    install -d -m 700 -o 1000 -g 1000 sauvegardes
    dire "Construction et démarrage"; lancer
    until dc exec -T timeok node serveur.mjs mdp-present </dev/null; do R=0; dire "Mot de passe du back-office"; motdepasse || R=$?; [ $R != 1 ] || fin "Mot de passe non saisi. Relancez la même commande."; done
    V=0; verifier || V=1
    dire "Clé publique à mettre dans l'application Android (elle n'est pas secrète)"; dc exec -T timeok cat /donnees/cle-publique.pem
    exit $V ;;
  mettre-a-jour) prealable; installe; dire "Sauvegarde"; dc run --rm -T --no-deps sauvegarde node sauvegarde.mjs une; dc pull -q caddy || true; dc build --pull timeok; lancer; dc up -d --force-recreate caddy sauvegarde; verifier ;;
  motdepasse) prealable; installe; motdepasse ;;
  email)
    prealable; installe
    read -rp "Adresse e-mail qui envoie l'alerte (Gmail conseillé) : " A; read -rsp "Mot de passe d'application (il ne s'affiche pas) : " B; echo
    read -rp "Adresse qui reçoit l'alerte [$A] : " N; H=smtp.gmail.com; P=465
    case "$A" in *@gmail.com) ;; *) read -rp "Serveur SMTP [$H] : " M; H="${M:-$H}"; read -rp "Port [$P] : " M; P="${M:-$P}" ;; esac
    printf '%s\n' "$A" "$B" "${N:-$A}" "$H" "$P" | dc exec -T timeok node serveur.mjs email ;;
  whatsapp)
    prealable; installe
    read -rp "Identifiant du numéro d'envoi (Phone number ID) : " A; read -rsp "Jeton permanent (il ne s'affiche pas) : " B; echo
    read -rp "Votre numéro WhatsApp, avec l'indicatif (+269...) : " N; read -rp "Nom du modèle [timeok_demande] : " M; read -rp "Langue du modèle [fr] : " L
    printf '%s\n' "$A" "$B" "$N" "${M:-timeok_demande}" "${L:-fr}" | dc exec -T timeok node serveur.mjs whatsapp ;;
  cle-publique) prealable; installe; dc exec -T timeok cat /donnees/cle-publique.pem ;;
  sauvegarder) prealable; installe; dc exec -T sauvegarde node sauvegarde.mjs une ;;
  restaurer)
    prealable; installe; S="${1:-}"; for F in licences.db cle-privee.pem cle-publique.pem; do [ -f "$S/$F" ] || fin "Sauvegarde incomplète ou introuvable : $S"; done
    read -rp "Les licences actuelles seront remplacées par cette sauvegarde. Tapez OUI pour continuer : " R; [ "$R" = OUI ] || fin "Annulé. Rien n'a changé."
    dc exec -T sauvegarde node sauvegarde.mjs une </dev/null; dc stop timeok sauvegarde </dev/null
    V=0; dc run --rm -T --no-deps -v "$(readlink -f "$S"):/source:ro" timeok node sauvegarde.mjs restaurer </dev/null || V=1
    lancer; [ $V = 0 ] && echo "Sauvegarde restaurée." || fin "La restauration a échoué. Le serveur a redémarré avec les données d'avant." ;;
  etat) prealable; installe; dc ps ;;
  journal) prealable; installe; dc logs --tail 80 ;;
  arreter) prealable; installe; dc stop ;;
  demarrer) prealable; installe; lancer ;;
  *) aide; [ -z "$C" ] || exit 1 ;;
esac
