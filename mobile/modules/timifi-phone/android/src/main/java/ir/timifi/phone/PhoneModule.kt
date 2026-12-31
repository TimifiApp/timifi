package ir.timifi.phone

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PhoneModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val reader = ReadAloud()

  override fun definition() = ModuleDefinition {
    Name("TimifiPhone")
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
