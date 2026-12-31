package ir.timifi.phone;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;

// Dedicated website APK only. Both the current signer and Android's installer
// must accept a package, even when a delivery server has been compromised.
final class SiteUpdate {
  private static final String APP = "ir.timifi.app";
  @SuppressWarnings("deprecation")
  static synchronized String install(Context c, Activity host, int code, String sha, int bytes) throws Exception {
    if (!APP.equals(c.getPackageName()) || code < 1 || !sha.matches("[0-9a-f]{64}") ||
        bytes < 1 || bytes > 200000000 || host == null || host.isFinishing()) return "invalid";
    PackageManager pm = c.getPackageManager();
    PackageInfo current = pm.getPackageInfo(APP, PackageManager.GET_SIGNATURES);
    if (current.versionCode >= code) return "current";
    if (Build.VERSION.SDK_INT >= 26 && !pm.canRequestPackageInstalls()) {
      host.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:"+APP)));
      return "permission";
    }
    File dir = new File(c.getCacheDir(),"site-updates");
    if (!dir.isDirectory() && !dir.mkdirs()) return "storage";
    File apk = new File(dir,"update.apk");
    File temp = new File(dir,"download.tmp");
    HttpsURLConnection conn = (HttpsURLConnection) new URL(
      "https://timifi.ir/downloads/android/"+code+"/Timifi.apk").openConnection();
    conn.setInstanceFollowRedirects(false);
    conn.setConnectTimeout(15000);
    conn.setReadTimeout(30000);
    try {
      if (conn.getResponseCode() != 200) return "network";
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      int total = 0;
      try (InputStream input = conn.getInputStream(); FileOutputStream output = new FileOutputStream(temp)) {
        byte[] buf = new byte[65536];
        int n;
        while ((n=input.read(buf)) != -1) {
          total += n;
          if (total > bytes) return "invalid";
          digest.update(buf,0,n);
          output.write(buf,0,n);
        }
      }
      StringBuilder hex = new StringBuilder();
      for (byte b : digest.digest()) hex.append(String.format(java.util.Locale.ROOT,"%02x",b & 255));
      if (total != bytes || !sha.equals(hex.toString()) || !temp.renameTo(apk)) return "invalid";
      PackageInfo pack = pm.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNATURES);
      if (pack == null || !APP.equals(pack.packageName) || pack.versionCode != code ||
          current.signatures == null || current.signatures.length != 1 ||
          !Arrays.equals(current.signatures, pack.signatures)) {
        apk.delete(); return "invalid";
      }
      if (host.isFinishing() || host.isDestroyed() || !host.hasWindowFocus()) return "retry";
      Uri uri = FileProvider.getUriForFile(c, APP+".updates",apk);
      host.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
      return "installer";
    } finally {
      conn.disconnect();
      temp.delete();
    }
  }
}
