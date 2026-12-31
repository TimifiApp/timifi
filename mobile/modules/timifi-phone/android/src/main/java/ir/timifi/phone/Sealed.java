package ir.timifi.phone;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Web push encryption (RFC 8291). Google carries the message but cannot read it. */
final class Sealed {
  private Sealed() {}

  static byte[] point(ECPublicKey key) {
    byte[] out = new byte[65];
    out[0] = 4;
    put(key.getW().getAffineX(), out, 1);
    put(key.getW().getAffineY(), out, 33);
    return out;
  }

  private static void put(BigInteger n, byte[] out, int at) {
    byte[] b = n.toByteArray();
    int size = Math.min(32, b.length);
    System.arraycopy(b, b.length - size, out, at + 32 - size, size);
  }

  private static byte[] hmac(byte[] key, byte[]... parts) throws GeneralSecurityException {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(key, "HmacSHA256"));
    for (byte[] p : parts) mac.update(p);
    return mac.doFinal();
  }

  private static byte[] label(String s) {
    return (s + "\0").getBytes(StandardCharsets.US_ASCII);
  }

  static String open(byte[] body, PrivateKey own, byte[] ownPoint, byte[] auth)
      throws GeneralSecurityException {
    // salt 16, record size 4, key length 1, key 65, then one encrypted record.
    if (body.length < 86 + 17 || body[20] != 65 || body[21] != 4)
      throw new GeneralSecurityException("Unknown message");
    byte[] salt = Arrays.copyOf(body, 16);
    byte[] theirs = Arrays.copyOfRange(body, 21, 86);
    AlgorithmParameters curve = AlgorithmParameters.getInstance("EC");
    curve.init(new ECGenParameterSpec("secp256r1"));
    ECPoint w =
        new ECPoint(
            new BigInteger(1, Arrays.copyOfRange(theirs, 1, 33)),
            new BigInteger(1, Arrays.copyOfRange(theirs, 33, 65)));
    KeyAgreement agree = KeyAgreement.getInstance("ECDH");
    agree.init(own);
    agree.doPhase(
        KeyFactory.getInstance("EC")
            .generatePublic(
                new ECPublicKeySpec(w, curve.getParameterSpec(ECParameterSpec.class))),
        true);
    byte[] one = {1};
    byte[] input =
        hmac(hmac(auth, agree.generateSecret()), label("WebPush: info"), ownPoint, theirs, one);
    byte[] secret = hmac(salt, input);
    byte[] key = Arrays.copyOf(hmac(secret, label("Content-Encoding: aes128gcm"), one), 16);
    byte[] nonce = Arrays.copyOf(hmac(secret, label("Content-Encoding: nonce"), one), 12);
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(
        Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
    byte[] plain = cipher.doFinal(body, 86, body.length - 86);
    int end = plain.length - 1;
    while (end >= 0 && plain[end] == 0) end--;
    if (end < 0 || plain[end] != 2) throw new GeneralSecurityException("Unknown padding");
    return new String(plain, 0, end, StandardCharsets.UTF_8);
  }
}
