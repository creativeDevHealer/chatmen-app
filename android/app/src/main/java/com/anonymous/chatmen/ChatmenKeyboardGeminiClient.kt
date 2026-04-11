package com.anonymous.chatmen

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

object ChatmenKeyboardGeminiClient {
  private const val DEFAULT_MODEL = "gemini-2.5-flash"
  private const val TARGET_REPLY_COUNT = 8
  private const val MIN_REPLY_COUNT = 6
  private const val MAX_REPLY_COUNT = 10

  fun requestScreenshotReplyOptions(
    imageBase64: String,
    mimeType: String,
    mode: ScreenshotAssistantMode,
    contextText: String?,
    personaLabel: String? = null,
  ): ScreenshotReplyPayload {
    val apiKey = BuildConfig.GEMINI_API_KEY.trim()
    if (apiKey.isEmpty()) {
      throw IllegalStateException("Missing Gemini API key.")
    }

    return requestViaGeminiApi(
      apiKey = apiKey,
      imageBase64 = imageBase64,
      mimeType = mimeType,
      mode = mode,
      contextText = contextText,
      personaLabel = personaLabel,
    )
  }

  private fun requestViaGeminiApi(
    apiKey: String,
    imageBase64: String,
    mimeType: String,
    mode: ScreenshotAssistantMode,
    contextText: String?,
    personaLabel: String?,
  ): ScreenshotReplyPayload {
    val model = BuildConfig.GEMINI_MODEL.trim().ifEmpty { DEFAULT_MODEL }
    val connection =
      (URL("https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent").openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        setRequestProperty("Content-Type", "application/json")
        setRequestProperty("x-goog-api-key", apiKey)
        doOutput = true
        connectTimeout = 15_000
        readTimeout = 35_000
      }

    val body =
      JSONObject()
        .put(
          "system_instruction",
          JSONObject().put(
            "parts",
            JSONArray().put(
              JSONObject().put(
                "text",
                buildSystemInstruction(mode, personaLabel),
              ),
            ),
          ),
        ).put(
          "generationConfig",
          JSONObject()
            .put("responseMimeType", "application/json")
            .put("temperature", 0.8)
            .put("candidateCount", 1),
        ).put(
          "contents",
          JSONArray().put(
            JSONObject()
              .put("role", "user")
              .put(
                "parts",
                JSONArray()
                  .put(JSONObject().put("text", buildUserPrompt(mode, contextText)))
                  .put(
                    JSONObject().put(
                      "inline_data",
                      JSONObject()
                        .put("mime_type", mimeType)
                        .put("data", imageBase64),
                    ),
                  ),
              ),
          ),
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

    if (statusCode !in 200..299) {
      val errorMessage =
        responseJson.optJSONObject("error")?.optString("message")?.trim().takeUnless { it.isNullOrEmpty() }
          ?: responseText.trim().takeIf { it.isNotEmpty() }
          ?: "Gemini request failed."
      throw IllegalStateException("Gemini HTTP $statusCode: $errorMessage")
    }

    if (!responseJson.optJSONArray("candidates").let { it != null && it.length() > 0 }) {
      val errorMessage = responseJson.optJSONObject("error")?.optString("message")
      throw IllegalStateException(errorMessage ?: "Gemini returned no candidates.")
    }

    val parts =
      responseJson
        .optJSONArray("candidates")
        ?.optJSONObject(0)
        ?.optJSONObject("content")
        ?.optJSONArray("parts")
        ?: throw IllegalStateException("Gemini returned no content.")

    val rawText =
      buildString {
        for (index in 0 until parts.length()) {
          append(parts.optJSONObject(index)?.optString("text").orEmpty())
        }
      }.trim()

    if (rawText.isEmpty()) {
      throw IllegalStateException("Gemini returned an empty response.")
    }

    return parseReplyPayload(rawText)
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

  private fun buildSystemInstruction(
    mode: ScreenshotAssistantMode,
    personaLabel: String?,
  ): String {
    val personaInstruction =
      personaLabel
        ?.trim()
        ?.takeIf { it.isNotEmpty() }
        ?.let { label ->
          val style = personaStyleForLabel(label)
          if (style != null) {
            "Adopt the \"$label\" persona. $style Keep replies natural, specific to the screenshot, and text-ready."
          } else {
            "Adopt the \"$label\" persona while keeping replies natural and text-ready."
          }
        }
        ?: "Use the best fitting tone for the conversation shown in the screenshot."

    return listOf(
      "You are Chatmen, a dating and texting keyboard assistant.",
      "Analyze the attached screenshot.",
      "First decide whether it is actually a conversation screenshot, chat thread, DM, texting app, dating app chat, or a profile/social context where reply suggestions make sense.",
      "Return JSON only with exactly this shape: {\"isRelevant\":true,\"message\":\"...\",\"options\":[\"...\",\"...\"]}.",
      "If the screenshot is not a conversation or social context, set isRelevant to false, set message to a short explanation, and return options as an empty array.",
      "If the screenshot is relevant, always return exactly $TARGET_REPLY_COUNT reply options.",
      "Never return fewer than $MIN_REPLY_COUNT options or more than $MAX_REPLY_COUNT options when relevant.",
      "Each option must be concise, natural, text-ready, and under 160 characters.",
      "Base each option on the actual screenshot details, names, tone, topic, timing, and context when visible.",
      "Make the options materially different from each other and avoid generic stock replies.",
      "Do not use markdown. Do not number the choices. Do not add explanations outside the JSON.",
      personaInstruction,
      "IMPORTANT: All reply options and messages must be written entirely in Hebrew.",
      when (mode) {
        ScreenshotAssistantMode.REPHRASE ->
          "Produce polished rewrites that improve the situation while staying natural."
        ScreenshotAssistantMode.SAME_VIBE ->
          "Keep the same overall energy and tone already present in the conversation."
        ScreenshotAssistantMode.ADD_QUESTION ->
          "Each option should move the conversation forward by including one engaging question."
        ScreenshotAssistantMode.LONGER ->
          "Each option can be slightly longer and more complete than usual while still being message-ready."
      },
      "If the screenshot is unclear but still looks like a real conversation, still provide $MIN_REPLY_COUNT safe but useful options.",
      "Never invent reply suggestions for settings screens, keyboards, home screens, blank screens, or unrelated screenshots.",
    ).joinToString(" ")
  }

  private fun personaStyleForLabel(label: String): String? {
    return when (label.trim()) {
      "Balanced" -> "Stay grounded, calm, and easy to reply to without overdoing the vibe."
      "Pickup" -> "Use bold flirt energy, sharper lines, and playful confidence."
      "Freaky" -> "Use riskier, more suggestive chemistry when the screenshot clearly supports it."
      "Alpha" -> "Sound decisive, composed, and confidently in control."
      "Friendly" -> "Keep the tone warm, open, and approachable."
      "Romantic" -> "Lean soft, intimate, and emotionally warm."
      "Utility" -> "Be direct, practical, and clarity-first."
      "Banter" -> "Use jokes, teasing, and quick playful back-and-forth."
      "Smart" -> "Sound clever, polished, and thoughtful without being stiff."
      "Cool" -> "Keep it relaxed, smooth, and socially effortless."
      "Clutch" -> "Rescue awkward moments with confident recovery lines."
      "Keeper" -> "Signal secure, relationship-minded value with thoughtfulness."
      "Subtle" -> "Keep attraction understated and low-pressure."
      "Energy" -> "Be upbeat, lively, and visibly enthusiastic."
      "Intense" -> "Add gravity, tension, and stronger emotional weight."
      "Commander" -> "Take control with firm, structured language."
      "Persuader" -> "Nudge decisions smoothly with compelling phrasing."
      "Collaborator" -> "Sound cooperative, inclusive, and easy to work with."
      "Host" -> "Make the other person feel welcomed and excited to join in."
      "Peacekeeper" -> "De-escalate with tact, reassurance, and calm."
      "Entertainer" -> "Be charismatic, playful, and attention-grabbing."
      "Mentor" -> "Sound experienced, patient, and insightful."
      "Diplomat" -> "Handle sensitive moments with grace, composure, and tact."
      "Strategist" -> "Be calculated, deliberate, and timing-aware."
      "Confidant" -> "Sound safe, trusted, and emotionally intelligent."
      "Socialite" -> "Be polished, socially fluid, and group-savvy."
      "Motivator" -> "Be encouraging, energizing, and momentum-building."
      else -> null
    }
  }

  private fun buildUserPrompt(
    mode: ScreenshotAssistantMode,
    contextText: String?,
  ): String {
    val contextBlock =
      contextText
        ?.trim()
        ?.takeIf { it.isNotEmpty() }
        ?.let { "Use this additional user context if it helps: \"$it\"." }
        .orEmpty()

    return when (mode) {
      ScreenshotAssistantMode.REPHRASE ->
        "Analyze this screenshot and give me $TARGET_REPLY_COUNT strong, screenshot-specific reply options I could send next. $contextBlock".trim()
      ScreenshotAssistantMode.SAME_VIBE ->
        "Analyze this screenshot and give me $TARGET_REPLY_COUNT screenshot-specific replies that keep the same vibe as the current conversation. $contextBlock".trim()
      ScreenshotAssistantMode.ADD_QUESTION ->
        "Analyze this screenshot and give me $TARGET_REPLY_COUNT screenshot-specific replies that each include a strong question to keep momentum going. $contextBlock".trim()
      ScreenshotAssistantMode.LONGER ->
        "Analyze this screenshot and give me $TARGET_REPLY_COUNT screenshot-specific slightly longer replies I could send next. $contextBlock".trim()
    }
  }

  private fun parseReplyPayload(rawText: String): ScreenshotReplyPayload {
    val cleaned = rawText.trim().removePrefix("```json").removePrefix("```").removeSuffix("```").trim()
    val jsonStart = cleaned.indexOf('{')
    val jsonEnd = cleaned.lastIndexOf('}')

    if (jsonStart != -1 && jsonEnd > jsonStart) {
      val json = JSONObject(cleaned.substring(jsonStart, jsonEnd + 1))
      val isRelevant = json.optBoolean("isRelevant", true)
      val message = json.optString("message").trim()
      val options = json.optJSONArray("options")
      val parsed =
        buildList {
          if (options != null) {
            for (index in 0 until options.length()) {
              val value = options.optString(index).trim()
              if (value.isNotEmpty()) {
                add(value)
              }
            }
          }
        }

      if (!isRelevant) {
        return ScreenshotReplyPayload(
          isRelevant = false,
          message = message.ifEmpty { "This screenshot does not look like a conversation I can reply to." },
          options = emptyList(),
        )
      }

      if (parsed.isNotEmpty()) {
        return ScreenshotReplyPayload(
          isRelevant = true,
          message = message,
          options = parsed.take(MAX_REPLY_COUNT),
        )
      }
    }

    val fallbackOptions =
      cleaned
        .lineSequence()
        .map { it.trim().trimStart('-', '•', '1', '2', '3', '.', ')', ' ') }
        .filter { it.isNotEmpty() }
        .distinct()
        .take(MAX_REPLY_COUNT)
        .toList()

    if (fallbackOptions.isEmpty()) {
      throw IllegalStateException("Could not parse Gemini reply options.")
    }

    return ScreenshotReplyPayload(
      isRelevant = true,
      message = "",
      options = fallbackOptions,
    )
  }
}
