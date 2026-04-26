package com.dply.chatmen

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

enum class ScreenshotAssistantMode(
  val apiLabel: String,
) {
  REPHRASE("rephrase"),
  SAME_VIBE("same_vibe"),
  ADD_QUESTION("add_question"),
  LONGER("longer"),
}

data class ScreenshotReplyPayload(
  val isRelevant: Boolean,
  val message: String,
  val options: List<String>,
)

/**
 * Calls the Supabase `chatmen-reply` Edge Function instead of Gemini directly.
 * The Gemini API key is held server-side; this client only forwards the
 * screenshot bytes plus persona / context, attaches the user's Supabase JWT,
 * and parses the structured response.
 *
 * Class name kept for backwards-compat with ChatmenKeyboardService callers.
 */
object ChatmenKeyboardGeminiClient {
  fun requestScreenshotReplyOptions(
    context: Context,
    imageBase64: String,
    mimeType: String,
    mode: ScreenshotAssistantMode,
    contextText: String?,
    personaLabel: String? = null,
  ): ScreenshotReplyPayload {
    val proxy =
      ChatmenKeyboardPreferences.getProxyConfig(context)
        ?: throw IllegalStateException("יש להתחבר לאפליקציית Chatmen כדי להשתמש בעוזר.")

    val url = URL("${proxy.supabaseUrl.trimEnd('/')}/functions/v1/chatmen-reply")
    val connection =
      (url.openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        setRequestProperty("Content-Type", "application/json")
        setRequestProperty("Authorization", "Bearer ${proxy.accessToken}")
        doOutput = true
        connectTimeout = 15_000
        readTimeout = 60_000
      }

    val body =
      JSONObject()
        .put("mode", "kb-screenshot")
        .put("persona", personaLabel?.takeIf { it.isNotBlank() })
        .put("context", buildContextHint(mode, contextText))
        .put(
          "screenshot",
          JSONObject()
            .put("mimeType", mimeType)
            .put("base64", imageBase64),
        )

    connection.outputStream.use { output ->
      output.write(body.toString().toByteArray(Charsets.UTF_8))
    }

    val statusCode = connection.responseCode
    val responseText = readResponseText(connection)
    val responseJson =
      try {
        JSONObject(responseText)
      } catch (_: Exception) {
        JSONObject()
      }

    if (statusCode == 401) {
      throw IllegalStateException("הסשן פג. פתח את אפליקציית Chatmen כדי להתחבר מחדש.")
    }
    if (statusCode == 402) {
      throw IllegalStateException("מקלדת Chatmen זמינה למנויים בלבד.")
    }
    if (statusCode !in 200..299) {
      val errorMessage =
        responseJson.optString("error").takeIf { it.isNotEmpty() }
          ?: responseText.trim().takeIf { it.isNotEmpty() }
          ?: "Chatmen request failed."
      throw IllegalStateException("Chatmen HTTP $statusCode: $errorMessage")
    }

    val rawText = responseJson.optString("rawText").trim()
    if (rawText.isEmpty()) {
      throw IllegalStateException("Chatmen returned an empty response.")
    }

    return parseReplyPayload(rawText)
  }

  private fun buildContextHint(
    mode: ScreenshotAssistantMode,
    contextText: String?,
  ): String {
    val trimmed = contextText?.trim().orEmpty()
    val modeHint =
      when (mode) {
        ScreenshotAssistantMode.REPHRASE -> "Mode: rephrase — rewrite the same idea differently."
        ScreenshotAssistantMode.SAME_VIBE -> "Mode: same vibe — match the conversation's current tone."
        ScreenshotAssistantMode.ADD_QUESTION -> "Mode: add question — at least one option must be a question."
        ScreenshotAssistantMode.LONGER -> "Mode: longer — give slightly longer, more developed lines."
      }
    return if (trimmed.isEmpty()) modeHint else "$modeHint $trimmed"
  }

  private fun parseReplyPayload(text: String): ScreenshotReplyPayload {
    val withoutFences = text.replace(Regex("```json|```", RegexOption.IGNORE_CASE), "").trim()
    val firstBrace = withoutFences.indexOf('{')
    val lastBrace = withoutFences.lastIndexOf('}')

    val json =
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        try {
          JSONObject(withoutFences.substring(firstBrace, lastBrace + 1))
        } catch (_: Exception) {
          null
        }
      } else {
        null
      }

    if (json == null) {
      val lineOptions =
        withoutFences
          .split('\n')
          .map { it.trim() }
          .filter { it.isNotEmpty() }
      return ScreenshotReplyPayload(
        isRelevant = lineOptions.isNotEmpty(),
        message = "",
        options = lineOptions.take(10),
      )
    }

    val isRelevant = json.optBoolean("isRelevant", true)
    val message = json.optString("message").trim()
    val optionsArray = json.optJSONArray("options") ?: JSONArray()
    val options =
      buildList {
        for (index in 0 until optionsArray.length()) {
          val candidate = optionsArray.optString(index).trim()
          if (candidate.isNotEmpty()) add(candidate)
        }
      }.distinct().take(10)

    return ScreenshotReplyPayload(
      isRelevant = isRelevant && options.isNotEmpty(),
      message = message,
      options = options,
    )
  }

  private fun readResponseText(connection: HttpURLConnection): String {
    return try {
      val stream =
        if (connection.responseCode in 200..299) {
          connection.inputStream
        } else {
          connection.errorStream ?: connection.inputStream
        }

      BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
        reader.readText()
      }
    } finally {
      connection.disconnect()
    }
  }
}
