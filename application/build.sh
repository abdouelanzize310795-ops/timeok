#!/bin/bash
# Compile l'APK sous Ubuntu : apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java openjdk-21-jdk
#   ./build.sh essai                               -> out/TimeOK-Essai.apk : exemples, doigt simulé, aucun Internet
#   ./build.sh test DOMAINE                        -> out/TimeOK-Test.apk : vrai serveur, mais signature non contrôlée ; jamais pour un client
#   ./build.sh client DOMAINE cle-publique.pem     -> out/TimeOK.apk : relié à votre serveur de licences
set -euo pipefail; cd "$(dirname "$(readlink -f "$0")")"
domaine() { [[ "$1" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || fin "Donnez le domaine du serveur de licences."; }
fin() { echo "ERREUR : $*" >&2; exit 1; }
: "${MDP_CLE:?Donnez le mot de passe de la clé de signature : MDP_CLE=... ./build.sh essai}"; export MDP_CLE
J=/usr/lib/android-sdk/platforms/android-23/android.jar; MODE="${1:-}"
rm -rf out; mkdir -p out/cls out/gen; cp AndroidManifest.xml out/AndroidManifest.xml
case "$MODE" in
  essai)
    NOM=TimeOK-Essai; CLE=essai.keystore; ASSETS=../prototype/application; SERVEUR=; PUB=; ESSAI=true; REN=(--rename-manifest-package km.pointage.rh.essai)
    sed -i 's/android:label="TimeOK"/android:label="TimeOK Essai"/; /permission.INTERNET/d' out/AndroidManifest.xml ;;
  test)
    NOM=TimeOK-Test; CLE=essai.keystore; ASSETS=assets; PUB=; ESSAI=true; REN=(--rename-manifest-package km.pointage.rh.test); domaine "${2:-}"; SERVEUR="https://$2"
    sed -i 's/android:label="TimeOK"/android:label="TimeOK Test"/' out/AndroidManifest.xml ;;
  client)
    NOM=TimeOK; CLE=timeok.keystore; ASSETS=assets; ESSAI=false; REN=()
    domaine "${2:-}"
    openssl rsa -pubin -in "${3:-}" -noout 2>/dev/null || fin "Donnez le fichier de la clé PUBLIQUE."
    SERVEUR="https://$2"; PUB=$(openssl rsa -pubin -in "$3" -outform DER 2>/dev/null | base64 -w0) ;;
  *) sed -n '3,5p' "$0"; exit 1 ;;
esac
cat > out/gen/Config.java <<X
package km.pointage.rh;
final class Config {
    static final boolean ESSAI = $ESSAI;
    static final String SERVEUR = "$SERVEUR";
    static final byte[] CLE_PUBLIQUE = android.util.Base64.decode("$PUB", android.util.Base64.DEFAULT);
}
X
aapt package -f -M out/AndroidManifest.xml "${REN[@]}" -S res -A "$ASSETS" -I $J -F out/u.apk
javac -nowarn -source 8 -target 8 -encoding UTF-8 -bootclasspath $J -d out/cls src/km/pointage/rh/*.java out/gen/Config.java
dalvik-exchange --dex --output=out/classes.dex out/cls
(cd out && aapt add u.apk classes.dex >/dev/null)
zipalign -f 4 out/u.apk out/a.apk
# Garder timeok.keystore et son mot de passe : sans eux, une mise à jour ne pourra pas s'installer par-dessus l'ancienne version.
[ -f "$CLE" ] || keytool -genkeypair -keystore "$CLE" -storepass:env MDP_CLE -alias rh -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=TimeOK"
apksigner sign --ks "$CLE" --ks-pass env:MDP_CLE --out "out/$NOM.apk" out/a.apk
apksigner verify --verbose "out/$NOM.apk" | grep -E "Verif|v1|v2|v3"; echo "Prêt : application/out/$NOM.apk"
