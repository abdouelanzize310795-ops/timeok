package km.pointage.rh;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;

/** Licence : identifiant de l'appareil, contrôle de la signature et appel au serveur. Sans classe Android, pour être testé sur un PC. */
final class Licence {
    private Licence() {
    }

    static String appareil(String id) throws Exception {
        if (id == null || id.isEmpty()) throw new IOException("Identifiant absent");
        byte[] h = MessageDigest.getInstance("SHA-256").digest(("timeok:" + id).getBytes("UTF-8"));
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < 16; i++) s.append(Character.forDigit((h[i] >> 4) & 15, 16)).append(Character.forDigit(h[i] & 15, 16));
        return s.toString();
    }

    static boolean verifier(byte[] clePublique, String donnees, byte[] signature) {
        try {
            Signature s = Signature.getInstance("SHA256withRSA");
            s.initVerify(KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(clePublique)));
            s.update(donnees.getBytes("UTF-8"));
            return s.verify(signature);
        } catch (Exception e) {
            return false;
        }
    }

    /** Rend le JSON du serveur, y compris ses refus. Lève une erreur sans connexion ou si la réponse n'est pas du JSON. */
    static String appeler(String serveur, String chemin, String json) throws IOException {
        if (!chemin.equals("activer") && !chemin.equals("demandes") && !chemin.equals("demandes/etat")) throw new IOException("Chemin refusé");
        HttpURLConnection c = (HttpURLConnection) new URL(serveur + "/api/" + chemin).openConnection();
        try {
            c.setConnectTimeout(15000);
            c.setReadTimeout(20000);
            c.setInstanceFollowRedirects(false);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            byte[] b = json.getBytes("UTF-8");
            c.setFixedLengthStreamingMode(b.length);
            OutputStream out = c.getOutputStream();
            try {
                out.write(b);
            } finally {
                out.close();
            }
            InputStream in = c.getResponseCode() < 400 ? c.getInputStream() : c.getErrorStream();
            String type = c.getContentType();
            if (in == null || type == null || !type.startsWith("application/json")) throw new IOException("Réponse inattendue");
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            try {
                byte[] t = new byte[8192];
                int n;
                while ((n = in.read(t)) > 0) {
                    buf.write(t, 0, n);
                    if (buf.size() > 100000) throw new IOException("Réponse trop longue");
                }
            } finally {
                in.close();
            }
            return buf.toString("UTF-8");
        } finally {
            c.disconnect();
        }
    }
}
