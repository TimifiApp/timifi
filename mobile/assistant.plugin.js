// Lets Android offer the app as the phone's digital assistant. The assist gesture opens a
// small panel over the app that is on the screen: a transparent activity with its own
// React component. What the assistant may use on the phone is declared here too, so other
// builds of the app do not ask for it.
const {
  AndroidConfig,
  withAndroidManifest,
  withAndroidStyles,
  withDangerousMod,
} = require('expo/config-plugins')
const fs = require('node:fs')
const path = require('node:path')
const permissions = [
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION',
  'android.permission.READ_CONTACTS',
  'android.permission.READ_CALENDAR',
  'android.permission.READ_CALL_LOG',
  'android.permission.CALL_PHONE',
  'android.permission.SEND_SMS',
  'com.android.alarm.permission.SET_ALARM',
]
const source = (id) => `package ${id}

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

import expo.modules.ReactActivityDelegateWrapper

class AssistActivity : ReactActivity() {
  private val handler = Handler(Looper.getMainLooper())
  private val close = Runnable { finish() }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }

  // The gesture was used again while the panel is open. No filter declares this address.
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(Intent(Intent.ACTION_VIEW, Uri.parse("timifi-assist://again")))
  }

  override fun onStart() {
    super.onStart()
    handler.removeCallbacks(close)
  }

  // The panel belongs to one moment. A clock app that only passes by does not close it.
  override fun onStop() {
    super.onStop()
    // The system screen-sharing picker may cover the panel while consent is pending.
    if (!isChangingConfigurations && window.attributes.alpha != 0f) handler.postDelayed(close, 1500)
  }

  override fun onDestroy() {
    handler.removeCallbacks(close)
    super.onDestroy()
  }

  override fun invokeDefaultOnBackPressed() {
    finish()
  }

  override fun getMainComponentName(): String = "assist"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
    ReactActivityDelegateWrapper(
      this,
      BuildConfig.IS_NEW_ARCHITECTURE_ENABLED,
      object : DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled) {}
    )
}
`
const style = {
  'android:windowIsTranslucent': 'true',
  'android:windowBackground': '@android:color/transparent',
  'android:windowContentOverlay': '@null',
  'android:windowAnimationStyle': '@null',
  'android:backgroundDimEnabled': 'true',
  'android:backgroundDimAmount': '0.08',
  'android:statusBarColor': '@android:color/transparent',
  'android:navigationBarColor': '@android:color/transparent',
}
module.exports = (config) => {
  const site = !!config.extra?.siteRelease
  config = AndroidConfig.Permissions.withPermissions(
    config,
    site ? [...permissions, 'android.permission.REQUEST_INSTALL_PACKAGES'] : permissions,
  )
  config = withAndroidStyles(config, (c) => {
    const { resources } = c.modResults
    const name = 'Theme.Timifi.Assist'
    resources.style = (resources.style || []).filter((x) => x.$.name !== name)
    resources.style.push({
      $: { name, parent: 'AppTheme' },
      item: Object.entries(style).map(([key, value]) => ({ $: { name: key }, _: value })),
    })
    return c
  })
  config = withAndroidManifest(config, (c) => {
    const { manifest } = c.modResults
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults)
    const capture = 'ir.timifi.phone.ScreenPhoto'
    app.service = [
      ...(app.service || []).filter((s) => s.$['android:name'] !== capture),
      {
        $: {
          'android:name': capture,
          'android:exported': 'false',
          'android:foregroundServiceType': 'mediaProjection',
        },
      },
    ]
    app.activity = (app.activity || []).filter((a) => a.$['android:name'] !== '.AssistActivity')
    app.activity.push({
      $: {
        'android:name': '.AssistActivity',
        'android:exported': 'true',
        'android:excludeFromRecents': 'true',
        'android:launchMode': 'singleTask',
        'android:taskAffinity': '',
        'android:theme': '@style/Theme.Timifi.Assist',
        'android:windowSoftInputMode': 'adjustResize',
        'android:configChanges':
          'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize|assetsPaths',
      },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': 'android.intent.action.ASSIST' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        },
      ],
    })
    // A request from the web or another device comes through Google Play services. Expo's own
    // receiver would take the same message and does nothing without a Firebase project.
    const receivers = {
      'ir.timifi.phone.FarRequest': {
        $: {
          'android:name': 'ir.timifi.phone.FarRequest',
          'android:exported': 'true',
          'android:permission': 'com.google.android.c2dm.permission.SEND',
        },
        'intent-filter': [
          { action: [{ $: { 'android:name': 'com.google.android.c2dm.intent.RECEIVE' } }] },
        ],
      },
      'ir.timifi.phone.FarRequest$No': {
        $: { 'android:name': 'ir.timifi.phone.FarRequest$No', 'android:exported': 'false' },
      },
      'com.google.firebase.iid.FirebaseInstanceIdReceiver': {
        $: {
          'android:name': 'com.google.firebase.iid.FirebaseInstanceIdReceiver',
          'tools:node': 'remove',
        },
      },
    }
    AndroidConfig.Manifest.ensureToolsAvailable(c.modResults)
    app.receiver = [
      ...(app.receiver || []).filter((r) => !receivers[r.$['android:name']]),
      ...Object.values(receivers),
    ]
    // Calling and SMS are extras. The app still installs on a tablet without a SIM.
    const feature = 'android.hardware.telephony'
    manifest['uses-feature'] = [
      ...(manifest['uses-feature'] || []).filter((f) => f.$['android:name'] !== feature),
      { $: { 'android:name': feature, 'android:required': 'false' } },
    ]
    // Shows the installed apps that have an icon, and no others.
    if (site) {
      const provider = 'ir.timifi.phone.UpdateFiles'
      app.provider = [
        ...(app.provider || []).filter((p) => p.$['android:name'] !== provider),
        {
          $: {
            'android:name': provider,
            'android:authorities': config.android.package + '.updates',
            'android:exported': 'false',
            'android:grantUriPermissions': 'true',
          },
          'meta-data': [
            {
              $: {
                'android:name': 'android.support.FILE_PROVIDER_PATHS',
                'android:resource': '@xml/timifi_updates',
              },
            },
          ],
        },
      ]
    }
    const main = 'android.intent.action.MAIN'
    const tts = 'android.intent.action.TTS_SERVICE'
    const visible = (manifest.queries ||= [{}])
    const google = 'com.google.android.gms'
    visible[0].package = [
      ...(visible[0].package || []).filter((p) => p.$['android:name'] !== google),
      { $: { 'android:name': google } },
    ]
    visible[0].intent = [
      ...(visible[0].intent || []).filter(
        (i) => ![main, tts].includes(i.action?.[0].$['android:name']),
      ),
      { action: [{ $: { 'android:name': tts } }] },
      {
        action: [{ $: { 'android:name': main } }],
        category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
      },
    ]
    return c
  })
  return withDangerousMod(config, [
    'android',
    (c) => {
      const id = c.android.package
      const folder = path.join(
        c.modRequest.platformProjectRoot,
        'app/src/main/java',
        ...id.split('.'),
      )
      fs.mkdirSync(folder, { recursive: true })
      fs.writeFileSync(path.join(folder, 'AssistActivity.kt'), source(id))
      return c
    },
  ])
}
