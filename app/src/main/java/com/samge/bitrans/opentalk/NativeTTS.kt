package com.samge.bitrans.opentalk

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import java.util.Locale

/**
 * JS Bridge exposed to the WebView as window.NativeTTS.
 *
 * Android System WebView (especially OPPO/ColorOS) does NOT provide
 * window.speechSynthesis, so the web app's Speech.speak() falls back to a
 * "not supported" toast. This bridge uses the platform TextToSpeech engine
 * instead, which is the same mechanism native apps use.
 *
 * JS API:
 *   NativeTTS.speak(text, lang, rate)   -> boolean (queued)
 *   NativeTTS.cancel()
 *   NativeTTS.stop()                    (alias of cancel)
 *   NativeTTS.isSpeaking()              -> boolean
 *   NativeTTS.ready()                   -> boolean  (engine initialised successfully)
 *   NativeTTS.available()               -> boolean  (engine + at least one voice)
 *   NativeTTS.voiceStatus(lang)         -> "ok" | "no-data" | "missing" | "not-ready"
 *
 * Native -> JS callbacks (all on UI thread via WebView.post):
 *   window.onTtsStart(utteranceId)
 *   window.onTtsDone(utteranceId)
 *   window.onTtsError(utteranceId, message)
 */
class NativeTTS(
    private val webView: WebView,
) : TextToSpeech.OnInitListener {

    companion object {
        private const val TAG = "NativeTTS"
    }

    private val ctx: Context = webView.context.applicationContext
    private var tts: TextToSpeech? = null
    private var ready = false
    private var initCode = TextToSpeech.ERROR
    private var seq = 0

    init {
        try {
            tts = TextToSpeech(ctx, this)
        } catch (t: Throwable) {
            Log.e(TAG, "TTS init threw", t)
        }
    }

    override fun onInit(status: Int) {
        initCode = status
        ready = status == TextToSpeech.SUCCESS && tts != null
        Log.i(TAG, "TTS onInit status=$status ready=$ready")
        if (ready) {
            try {
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) { js("window.onTtsStart && window.onTtsStart('$utteranceId')") }
                    override fun onDone(utteranceId: String?) { js("window.onTtsDone && window.onTtsDone('$utteranceId')") }
                    override fun onError(utteranceId: String?) { js("window.onTtsError && window.onTtsError('$utteranceId','speak failed')") }
                    override fun onError(utteranceId: String?, errorCode: Int) {
                        js("window.onTtsError && window.onTtsError('$utteranceId','error $errorCode')")
                    }
                })
            } catch (t: Throwable) {
                Log.w(TAG, "setUtteranceListener failed", t)
            }
        }
    }

    private fun js(call: String) {
        webView.post { webView.evaluateJavascript(call, null) }
    }

    private fun esc(s: String): String = s
        .replace("\\", "\\\\")
        .replace("'", "\\'")
        .replace("\n", " ")
        .replace("\r", "")

    private fun localeOf(lang: String): Locale = when {
        lang.startsWith("zh", true) -> Locale.CHINA
        lang.startsWith("ja", true) -> Locale.JAPAN
        lang.startsWith("ko", true) -> Locale.KOREA
        else -> Locale.US
    }

    @JavascriptInterface
    fun ready(): Boolean = ready

    @JavascriptInterface
    fun available(): Boolean = ready && (tts?.voices?.isNotEmpty() == true || tts?.defaultVoice != null)

    /** "ok" | "no-data" | "missing" | "not-ready" */
    @JavascriptInterface
    fun voiceStatus(lang: String): String {
        if (!ready) return "not-ready"
        val t = tts ?: return "not-ready"
        return try {
            when (t.setLanguage(localeOf(lang))) {
                TextToSpeech.LANG_AVAILABLE, TextToSpeech.LANG_COUNTRY_AVAILABLE,
                TextToSpeech.LANG_COUNTRY_VAR_AVAILABLE -> "ok"
                TextToSpeech.LANG_MISSING_DATA -> "no-data"
                else -> "missing"
            }
        } catch (_: Exception) { "missing" }
    }

    /** Human-readable diagnostic string, surfaced in the app so failures are never silent. */
    @JavascriptInterface
    fun diagnose(): String {
        if (!ready) return "引擎未就绪(初始化码=$initCode)"
        val t = tts ?: return "引擎对象为空"
        return try {
            val vs = t.voices
            val n = vs?.size ?: 0
            val en = vs?.firstOrNull { it.language?.lowercase()?.startsWith("en") == true }
            val zh = vs?.firstOrNull { it.language?.lowercase()?.startsWith("zh") == true }
            "引擎就绪，语音包 $n 个，英文=${en?.name ?: "无"}，中文=${zh?.name ?: "无"}"
        } catch (e: Exception) {
            "诊断异常：${e.message}"
        }
    }

    @JavascriptInterface
    fun speak(text: String, lang: String, rate: Double): Boolean {
        if (!ready || text.isBlank()) return false
        val t = tts ?: return false
        return try {
            val target = localeOf(lang)
            // Explicitly pick a voice matching the requested language. Some OPPO
            // engines report LANG_AVAILABLE but keep a Chinese voice selected,
            // which produces silence (or Chinese pronunciation) for English text.
            val prefix = when {
                lang.startsWith("zh", true) -> "zh"
                lang.startsWith("ja", true) -> "ja"
                lang.startsWith("ko", true) -> "ko"
                else -> "en"
            }
            var picked = false
            try {
                val v = t.voices?.firstOrNull { it.language?.lowercase()?.startsWith(prefix) == true }
                if (v != null) { t.setVoice(v); picked = true }
            } catch (_: Exception) {}
            if (!picked) t.language = target
            val id = "utt_${seq++}"
            val params = android.os.Bundle().apply {
                putFloat("rate", rate.coerceIn(0.1, 3.0).toFloat())
            }
            t.speak(text, TextToSpeech.QUEUE_FLUSH, params, id)
            true
        } catch (t2: Throwable) {
            Log.e(TAG, "speak failed", t2)
            js("window.onTtsError && window.onTtsError('','${esc(t2.message ?: "speak error")}')")
            false
        }
    }

    @JavascriptInterface
    fun cancel() {
        try { tts?.stop() } catch (_: Exception) {}
    }

    @JavascriptInterface
    fun stop() = cancel()

    @JavascriptInterface
    fun isSpeaking(): Boolean = try { tts?.isSpeaking == true } catch (_: Exception) { false }

    fun destroy() {
        try { tts?.stop(); tts?.shutdown() } catch (_: Exception) {}
        tts = null
        ready = false
    }
}
