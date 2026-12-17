package com.samge.bitrans.opentalk

import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Bundle
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ProgressBar
import android.widget.Toast
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.samge.bitrans.R
import com.samge.bitrans.core.ModelStore
import android.Manifest

/**
 * Hosts the four-module English learning web app (assets/web) inside a WebView
 * and injects window.NativeASR so speech recognition runs on sherpa-onnx
 * offline (no Google services). TTS stays on the WebView/system speechSynthesis.
 */
class OpenTalkActivity : Activity() {
    private lateinit var web: WebView
    private var bridge: NativeASR? = null
    private var modelDialog: android.app.AlertDialog? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_opentalk)
        web = findViewById(R.id.webview)
        val bar: ProgressBar = findViewById(R.id.progress)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            loadsImagesAutomatically = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_NO_CACHE
        }
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                // nothing; bridge is injected before page load via addJavascriptInterface
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                bar.progress = newProgress
                bar.visibility = if (newProgress >= 100) android.view.View.GONE else android.view.View.VISIBLE
            }
        }

        bridge = NativeASR(web) { promptModelDownload() }
        web.addJavascriptInterface(bridge!!, "NativeASR")

        requestMicThenLoad()
    }

    private fun requestMicThenLoad() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED) {
            loadPage()
        } else {
            ActivityCompat.requestPermissions(
                this, arrayOf(Manifest.permission.RECORD_AUDIO), 1001
            )
        }
    }

    override fun onRequestPermissionsResult(req: Int, perms: Array<out String>, grant: IntArray) {
        super.onRequestPermissionsResult(req, perms, grant)
        loadPage()
    }

    private fun loadPage() {
        web.loadUrl("file:///android_asset/web/index.html")
        if (!ModelStore.asrReady(this)) {
            web.postDelayed({ promptModelDownload() }, 600)
        }
    }

    @SuppressLint("SetTextI18n")
    private fun promptModelDownload() {
        if (modelDialog?.isShowing == true) return
        if (ModelStore.asrReady(this)) return
        val tv = android.widget.TextView(this).apply {
            text = "首次使用需要下载离线语音模型（约 240MB），用于中英文实时识别。\n下载后可完全离线、免费使用，不依赖 Google 服务。"
            setPadding(48, 36, 48, 12)
            textSize = 15f
        }
        val bar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            setPadding(48, 12, 48, 24)
        }
        val box = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            addView(tv); addView(bar)
        }
        modelDialog = android.app.AlertDialog.Builder(this)
            .setTitle("下载离线识别模型")
            .setView(box)
            .setCancelable(false)
            .setPositiveButton("开始下载") { _, _ ->
                Toast.makeText(this, "开始下载，请保持网络畅通", Toast.LENGTH_SHORT).show()
                downloadModels(bar)
            }
            .setNegativeButton("稍后（只能打字）", null)
            .show()
    }

    private fun downloadModels(bar: ProgressBar) {
        Thread {
            val r = ModelStore.downloadAll(this@OpenTalkActivity) { done, total ->
                val pct = if (total > 0) (done * 100 / total).toInt() else 0
                runOnUiThread { bar.progress = pct.coerceIn(0, 100) }
            }
            runOnUiThread {
                if (r.isSuccess) {
                    modelDialog?.dismiss()
                    Toast.makeText(this, "模型就绪，现在可以语音对话了", Toast.LENGTH_LONG).show()
                } else {
                    Toast.makeText(this, "下载失败，请检查网络后重试", Toast.LENGTH_LONG).show()
                }
            }
        }.apply { isDaemon = true; start() }
    }

    override fun onDestroy() {
        bridge?.destroy()
        web.destroy()
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // Let the WebView handle back if it can go back; otherwise exit.
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }
}
