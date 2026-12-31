package ir.timifi.phone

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
    OnActivityResult { activity, (requestCode, resultCode, intent) ->
      if (requestCode == ScreenPhoto.REQUEST) ScreenPhoto.result(activity, resultCode, intent)
    }
    AsyncFunction("readAnswer") { text: String, language: String, result: expo.modules.kotlin.Promise ->
      reader.play(context, text, language, result)
    }
    Function("stopAnswer") { reader.stop() }
    OnDestroy { reader.stop() }
    AsyncFunction("installUpdate") { code: Int, sha: String, bytes: Int ->
      SiteUpdate.install(context, appContext.currentActivity, code, sha, bytes)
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
    Function("closePanel") {
      appContext.currentActivity
        ?.takeIf { it.javaClass.simpleName == "AssistActivity" }
        ?.let { it.runOnUiThread { it.finish() } }
      Unit
    }
  }
}
