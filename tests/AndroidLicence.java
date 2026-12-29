package km.pointage.rh;
import java.nio.file.*;import java.util.*;
/** Le vrai code de licence de l'application contre le vrai serveur local. Lancé par tests/android-licence.sh. */
public class AndroidLicence {
    static void ok(String n, boolean c) { System.out.println((c ? "OK  " : "KO  ") + n); }
    static String champ(String j, String k) { java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"" + k + "\":\"((?:[^\"\\\\]|\\\\.)*)\"").matcher(j); return m.find() ? m.group(1).replace("\\\"", "\"").replace("\\\\", "\\") : ""; }
    public static void main(String[] a) throws Exception {
        String s = a[0], cle = a[2]; byte[] pub = Base64.getMimeDecoder().decode(new String(Files.readAllBytes(Paths.get(a[1]))).replaceAll("-----[^-]+-----", ""));
        String app = Licence.appareil("0123456789abcdef"); ok("identifiant", app.matches("[a-f0-9]{32}") && app.equals(Licence.appareil("0123456789abcdef")) && !app.equals(Licence.appareil("x")));
        String r = Licence.appeler(s, "activer", "{\"cle\":\"" + cle + "\",\"appareil\":\"" + app + "\"}"), d = champ(r, "donnees"); byte[] sig = Base64.getDecoder().decode(champ(r, "signature"));
        ok("activation", d.contains(app)); ok("accents recus", d.contains("Hôtel Étoile")); ok("signature valable", Licence.verifier(pub, d, sig)); ok("licence modifiee refusee", !Licence.verifier(pub, d.replace("essentiel", "entreprise"), sig)); ok("signature vide refusee", !Licence.verifier(pub, d, new byte[0]));
        r = Licence.appeler(s, "activer", "{\"cle\":\"" + cle + "\",\"appareil\":\"" + Licence.appareil("autre") + "\"}"); ok("deuxieme tablette refusee", r.contains("erreur") && r.contains("autre appareil"));
        r = Licence.appeler(s, "demandes", "{\"entreprise\":\"Boutique Été\",\"contact\":\"C\",\"tel\":\"+269 000 00 00\",\"employes\":3,\"formule\":\"essentiel\",\"appareil\":\"" + app + "\"}"); ok("demande", !champ(r, "jeton").isEmpty()); ok("suivi", Licence.appeler(s, "demandes/etat", "{\"jeton\":\"" + champ(r, "jeton") + "\"}").contains("attente"));
        boolean x = false; try { Licence.appeler("http://127.0.0.1:1", "activer", "{}"); } catch (java.io.IOException e) { x = true; } ok("sans connexion", x); x = false; try { Licence.appeler(s, "admin/licences", "{}"); } catch (java.io.IOException e) { x = true; } ok("chemin interdit", x);
    }
}
