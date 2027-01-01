package ir.timifi.phone

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PhoneModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val reader = ReadAloud()
  private var stream: LiveAudio? = null
  private var owner = ""
  @Synchronized private fun stopLive() {
    stream?.stop()
    stream = null
    owner = ""
  }

  override fun definition() = ModuleDefinition {
    Name("TimifiPhone")
    AsyncFunction("googleSignIn") Coroutine { audience: String, nonce: String ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val option = GetSignInWithGoogleOption.Builder(audience).setNonce(nonce).build()
      val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
      try {
        val result = CredentialManager.create(activity).getCredential(activity, request)
        GoogleIdTokenCredential.createFrom(result.credential.data).idToken
      } catch (_: GetCredentialCancellationException) {
        null
      }
    }
    AsyncFunction("screenPhoto") { result: expo.modules.kotlin.Promise ->
      ScreenPhoto.ask(appContext.currentActivity, result)
    }
    AsyncFunction("readAnswer") { text: String, language: String, result: expo.modules.kotlin.Promise ->
      reader.play(context, text, language, result)
    }
    Function("stopAnswer") { reader.stop() }
    Events("onLiveAudio", "onUpdateProgress")
    Function("startLive") { id: String ->
      synchronized(this@PhoneModule) {
        stopLive()
        reader.stop()
        val audio = LiveAudio { data -> sendEvent("onLiveAudio", mapOf("id" to id, "data" to data)) }
        audio.start()
        stream = audio
        owner = id
      }
    }
    Function("stopLive") { id: String -> if (owner == id) stopLive(); Unit }
    Function("muteLive") { id: String, value: Boolean -> if (owner == id) stream?.mute(value); Unit }
    Function("playLive") { id: String, data: String -> if (owner == id) stream?.play(data); Unit }
    Function("cutLive") { id: String -> if (owner == id) stream?.interrupt(); Unit }
    OnActivityEntersBackground { stopLive() }
    OnDestroy { stopLive(); reader.stop() }
    Function("canInstallUpdate") { SiteUpdate.allowed(context) }
    Function("cancelUpdate") { SiteUpdate.cancel() }
    AsyncFunction("updatePermission") Coroutine { ->
      withContext(Dispatchers.Main.immediate) { SiteUpdate.permission(appContext.currentActivity) }
    }
    AsyncFunction("installUpdate") Coroutine { code: Int, sha: String, bytes: Int ->
      SiteUpdate.install(context.applicationContext, { appContext.currentActivity }, ReleaseDownload(code, sha, bytes)) { attempt, percent ->
        sendEvent("onUpdateProgress", mapOf("code" to code, "attempt" to attempt, "percent" to percent))
      }
    }
    // The app never sees more than the answer to one request.
    AsyncFunction("run") { name: String, input: String, allowed: Boolean ->
      Phone(context, appContext.currentActivity).run(name, input, allowed)
    }
    AsyncFunction("who") { ref: String -> Phone(context, appContext.currentActivity).who(ref) }
    Function("isAssistant") { Phone(context, appContext.currentActivity).isAssistant() }
    Function("openApp") { room: String ->
      Phone(context, appContext.currentActivity).openApp(room)
    }
    AsyncFunction("link") { server: String, api: String, words: String, result: expo.modules.kotlin.Promise ->
      val app = context.applicationContext
      Thread {
        try {
          result.resolve(PushLink.link(app, server, api, words))
        } catch (e: Exception) {
          result.reject("E_LINK", e.message, e)
        }
      }.start()
    }
    Function("unlink") {
      val app = context.applicationContext
      Thread { PushLink.unlink(app) }.start()
    }
    Function("tapped") { step: String, go: String -> FarRequest.tapped(context, step, go) }
    Function("dismiss") { job: String -> FarRequest.dismiss(context, job) }
    Function("inPanel") { appContext.currentActivity?.javaClass?.simpleName == "AssistActivity" }
    Function("closePanel") {
      appContext.currentActivity
        ?.takeIf { it.javaClass.simpleName == "AssistActivity" }
        ?.let { it.runOnUiThread { it.finish() } }
      Unit
    }
  }
}
