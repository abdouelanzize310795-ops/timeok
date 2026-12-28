#!/bin/bash
# Compile l'APK sous Ubuntu : apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java openjdk-21-jdk
set -e; : "${MDP_CLE:?Donnez le mot de passe de la clé de signature : MDP_CLE=... ./build.sh}"; cd "$(dirname "$0")"
J=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf out; mkdir -p out/cls
aapt package -f -M AndroidManifest.xml -S res -A assets -I $J -F out/u.apk
javac -nowarn -source 8 -target 8 -bootclasspath $J -d out/cls src/km/pointage/rh/*.java
dalvik-exchange --dex --output=out/classes.dex out/cls
(cd out && aapt add u.apk classes.dex >/dev/null)
zipalign -f 4 out/u.apk out/a.apk
# Garder timeok.keystore : sans lui, une mise à jour ne pourra pas s'installer par-dessus l'ancienne version.
[ -f timeok.keystore ] || keytool -genkeypair -keystore timeok.keystore -storepass "$MDP_CLE" -alias rh -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=TimeOK"
apksigner sign --ks timeok.keystore --ks-pass pass:"$MDP_CLE" --out out/TimeOK.apk out/a.apk
apksigner verify --verbose out/TimeOK.apk | grep -E "Verif|v1|v2|v3"
