#!/bin/bash
# Copie vers les prototypes les fichiers partagés, après une modification de l'application ou du back-office.
set -e; cd "$(dirname "$0")/.."
cp application/assets/{app.js,rapports.js,licence.js,demarrage.js,jspdf.js,autotable.js,style.css,police.woff2} prototype/application/
cp application/assets/{style.css,police.woff2} serveur-licences/public/
cp serveur-licences/public/{backoffice.js,style.css,police.woff2} prototype/back-office/
