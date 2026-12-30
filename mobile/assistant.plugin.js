// Lets Android offer the app as the phone's digital assistant. The system starts a
// small activity for the assist gesture, which opens the app with a private address.
// No intent filter declares that address, so a web page cannot open the microphone.
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins')
const fs = require('node:fs')
const path = require('node:path')
const source = (id) => `package ${id};

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

public class AssistActivity extends Activity {
  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    startActivity(new Intent(this, MainActivity.class)
        .setAction(Intent.ACTION_VIEW)
        .setData(Uri.parse("timifi-assist://voice"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    finish();
  }
}
`
module.exports = (config) => {
  config = withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults)
    app.activity = (app.activity || []).filter((a) => a.$['android:name'] !== '.AssistActivity')
    app.activity.push({
      $: {
        'android:name': '.AssistActivity',
        'android:exported': 'true',
        'android:excludeFromRecents': 'true',
        'android:noHistory': 'true',
        'android:taskAffinity': '',
        'android:theme': '@android:style/Theme.NoDisplay',
      },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': 'android.intent.action.ASSIST' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        },
      ],
    })
    return c
  })
  return withDangerousMod(config, [
    'android',
    (c) => {
      const id = c.android.package
      const folder = path.join(c.modRequest.platformProjectRoot, 'app/src/main/java', ...id.split('.'))
      fs.mkdirSync(folder, { recursive: true })
      fs.writeFileSync(path.join(folder, 'AssistActivity.java'), source(id))
      return c
    },
  ])
}
