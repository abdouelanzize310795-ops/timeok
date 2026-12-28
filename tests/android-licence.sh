#!/bin/bash
# Active une licence avec le code Java de l'application et un serveur local.
set -euo pipefail; cd "$(dirname "$0")/.."; T=$(mktemp -d); trap 'kill $P 2>/dev/null; rm -rf "$T"' EXIT
export DONNEES=$T/d PORT=8093 NODE_NO_WARNINGS=1 B=http://127.0.0.1:8093
echo essai-serveur-01 | node serveur-licences/serveur.mjs motdepasse >/dev/null; node serveur-licences/serveur.mjs >/dev/null & P=$!; sleep 1
H=(-s -b "$T/c" -c "$T/c" -H Content-Type:application/json); curl "${H[@]}" $B/api/admin/connexion -d '{"mdp":"essai-serveur-01"}' >/dev/null; curl "${H[@]}" $B/api/admin/licences -d '{"client":"Hôtel Étoile","formule":"essentiel","mois":12,"montant":1}' >/dev/null
CLE=$(curl "${H[@]}" $B/api/admin/licences | grep -o 'TOK-[A-Z0-9-]*' | head -1)
javac -d "$T/k" application/src/km/pointage/rh/Licence.java tests/AndroidLicence.java 2>&1 | grep -v Picked || true; java -cp "$T/k" km.pointage.rh.AndroidLicence $B "$DONNEES/cle-publique.pem" "$CLE" 2>&1 | grep -v Picked
