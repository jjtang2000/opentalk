package com.samge.bitrans.opentalk

import android.annotation.SuppressLint
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.samge.bitrans.core.AsrEngine
import com.samge.bitrans.core.MicListener

/**
 * JS Bridge exposed to the four-module WebView as window.NativeASR.
 * Reuses the verified BiTrans ASR core (SenseVoice + silero VAD) so the
 * web app gets offline, no-Google speech recognition identical to BiTrans.
 *
 * Native -> JS callbacks:
 *   window.onNativePartial(text)  interim text (original display)
 *   window.onNativeStable(text)   VAD-committed chunk (incremental)
 *   window.onNativeFinal(text)    end-of-utterance final
 *   window.onNativeError(msg)
 */
class NativeASR(
    private val webView: WebView,
    private val onNeedModel: () -> Unit,
) {
    private var mic: MicListener? = null
    private val TAG = "NativeASR"

    fun destroy() { stopInternal() }

    private fun js(call: String) {
        webView.post { webView.evaluateJavascript(call, null) }
    }
    private fun esc(s: String): String = s
        .replace("\\", "\\\\")
        .replace("'", "\\'")
        .replace("\n", "\\n")
        .replace("\r", "")

    @JavascriptInterface
    fun ready(): Boolean = AsrEngine.ready(webView.context)

    /** Trigger model download if missing; returns false and asks UI to show download. */
    @JavascriptInterface
    fun ensureModel(): Boolean {
        if (AsrEngine.ready(webView.context)) return true
        webView.post { onNeedModel() }
        return false
    }

    /**
     * Start continuous offline recognition.
     * lang hint is accepted for compatibility; SenseVoice auto-detects zh/en.
     */
    @SuppressLint("MissingPermission")
    @JavascriptInterface
    fun start(lang: String) {
        if (!AsrEngine.ready(webView.context)) {
            webView.post { onNeedModel() }
            js("window.onNativeError && window.onNativeError('模型未就绪，请先下载离线模型')")
            return
        }
        stopInternal()
        val ctx = webView.context
        AsrEngine.warmUp(ctx, "auto")
        try {
            mic = MicListener(
                context = ctx,
                onSegment = { samples, _ ->
                    // Authoritative committed segment -> one stable chunk.
                    // JS side routes to onStable (continuous) or onFinal (single).
                    try {
                        val (text, _) = AsrEngine.decode(ctx, samples, "auto")
                        if (text.isNotBlank()) {
                            js("window.onNativeStable && window.onNativeStable('${esc(text)}')")
                        }
                    } catch (t: Throwable) {
                        js("window.onNativeError && window.onNativeError('识别失败: ${esc(t.message ?: "")}')")
                    }
                },
                onPartial = { samples ->
                    // Growing tail -> decode as interim text for the "正在听" area
                    try {
                        val (text, _) = AsrEngine.decode(ctx, samples, "auto")
                        if (text.isNotBlank()) {
                            js("window.onNativePartial && window.onNativePartial('${esc(text)}')")
                        }
                    } catch (_: Throwable) { }
                },
                onSilenced = {
                    js("window.onNativeError && window.onNativeError('麦克风被系统静音（可能在语音房中），请检查')")
                },
            )
            mic!!.start()
        } catch (t: Throwable) {
            js("window.onNativeError && window.onNativeError('无法启动: ${esc(t.message ?: "")}')")
        }
    }

    @JavascriptInterface
    fun stop() {
        stopInternal()
        // 连续模式收尾：让 JS 用累积文本生成最终完整结果
        js("window.onNativeFinal && window.onNativeFinal()")
    }

    private fun stopInternal() {
        mic?.stop()
        mic = null
    }
}
