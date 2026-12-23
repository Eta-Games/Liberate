package com.liberate.player

import android.Manifest
import android.annotation.SuppressLint
import android.animation.ObjectAnimator
import android.app.Activity
import android.text.Editable
import android.text.TextWatcher
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.webkit.RenderProcessGoneDetail
import android.os.Build
import android.provider.MediaStore
import android.view.WindowManager
import android.webkit.ValueCallback
import android.webkit.WebResourceError
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import java.util.UUID
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import kotlin.concurrent.thread

class MainActivity : Activity() {
    private var web: WebView? = null
    private var origin = ""
    private var token = ""
    private var playerRole = ""
    private val handler = Handler(Looper.getMainLooper())
    private var statusText: TextView? = null
    private val refreshStatus = object : Runnable {
        override fun run() {
            if (web == null || token.isEmpty()) return
            val base = origin; val secret = token
            thread {
                val status = runCatching {
                    val json = JSONObject(request(base, secret, "/session"))
                    val me = json.getJSONObject("me")
                    val phase = json.getJSONObject("game").getString("phase")
                    phase + " · " + (if (me.optInt("inside_base") == 1) "Dentro la base" else "Fuori base")
                }.getOrElse { "Connessione non disponibile" }
                runOnUiThread { if (token == secret) statusText?.text = status }
            }
            handler.postDelayed(this, 5000)
        }
    }
    private var pendingMic: PermissionRequest? = null
    private var pendingLocation: Pair<String, GeolocationPermissions.Callback>? = null
    private var playerHeader: View? = null
    private val radio by lazy { Ble(this) { t, rssi -> web?.evaluateJavascript("window.onBle&&window.onBle('$t',$rssi)", null) } }
    private var pendingFile: ValueCallback<Array<Uri>>? = null
    private var photoUri: Uri? = null
    inner class VoiceUiBridge {
        @JavascriptInterface
        fun ble(token: String, scan: Boolean) { runOnUiThread { radio.update(token, scan) } }

        @JavascriptInterface
        fun setCallOverlay(open: Boolean) {
            runOnUiThread { playerHeader?.visibility = if (open) View.GONE else View.VISIBLE }
        }
    }
    private val background = Color.rgb(10, 16, 20)
    private val foreground = Color.rgb(226, 237, 238)
    private val accent = Color.rgb(216, 75, 79)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = background
        window.navigationBarColor = background
        // Se Android chiude l'app mentre è aperta la fotocamera, si rientra nella stessa partita.
        val saved = getSharedPreferences("player", MODE_PRIVATE)
        val savedToken = saved.getString("token", "") ?: ""
        if (intent?.data == null && savedToken.isNotEmpty()) {
            origin = saved.getString("origin", "") ?: ""
            playerRole = saved.getString("role", "") ?: ""
            token = savedToken
            showPlayer()
        } else showLogin()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun horrorBanner() = ImageView(this).apply {
        setImageResource(R.drawable.logo_banner)
        scaleType = ImageView.ScaleType.FIT_CENTER
        adjustViewBounds = true
        contentDescription = "Liberate"
        background = GradientDrawable().apply { setColor(Color.rgb(20, 17, 20)); cornerRadius = dp(14).toFloat() }
        clipToOutline = true
    }

    private fun styleField(field: EditText) {
        field.textSize = 16f
        field.setPadding(dp(14), dp(12), dp(14), dp(12))
        field.background = GradientDrawable().apply {
            setColor(Color.rgb(24, 24, 29)); cornerRadius = dp(11).toFloat()
            setStroke(dp(1), Color.rgb(76, 57, 61))
        }
    }

    private fun styleButton(button: Button, primary: Boolean = false) {
        button.isAllCaps = false
        button.textSize = 15f
        button.minHeight = dp(52)
        button.setPadding(dp(16), dp(10), dp(16), dp(10))
        button.setTextColor(if (primary) Color.WHITE else foreground)
        button.background = GradientDrawable().apply {
            setColor(if (primary) Color.rgb(166, 42, 51) else Color.rgb(37, 27, 31))
            cornerRadius = dp(12).toFloat()
            setStroke(dp(1), if (primary) Color.rgb(232, 111, 105) else Color.rgb(104, 60, 64))
        }
    }

    private fun deviceId(): String {
        val prefs = getSharedPreferences("player", MODE_PRIVATE)
        return prefs.getString("device", null) ?: UUID.randomUUID().toString().also { prefs.edit().putString("device", it).apply() }
    }

    private fun showLogin() {
        handler.removeCallbacks(refreshStatus)
        statusText = null
        pendingLocation?.let { it.second.invoke(it.first, false, false) }
        pendingLocation = null
        playerHeader = null
        pendingMic?.deny()
        pendingMic = null
        web?.let { it.stopLoading(); it.destroy() }
        web = null
        radio.stop()
        token = ""
        getSharedPreferences("player", MODE_PRIVATE).edit().remove("token").remove("origin").remove("role").apply()
        val scroll = ScrollView(this).apply { setBackgroundColor(this@MainActivity.background) }
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(44), dp(24), dp(24))
        }
        scroll.addView(column)
        fun text(value: String, size: Float, color: Int = foreground) = TextView(this).apply {
            text = value; textSize = size; setTextColor(color)
            setPadding(0, dp(8), 0, dp(8))
            column.addView(this)
        }
        text("LIBERATE / CENTRAL SYSTEM", 13f, accent).typeface = Typeface.MONOSPACE
        column.addView(horrorBanner(), LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(8); bottomMargin = dp(8)
        })
        text("ACCESSO SESSIONE", 12f, accent).typeface = Typeface.MONOSPACE
        text("Entra nella lobby", 30f).typeface = Typeface.MONOSPACE
        text("Incolla il link di invito ricevuto dal Centralinista.", 15f)
        text("Nome visualizzato", 13f, accent)
        val displayName = EditText(this).apply {
            setSingleLine()
            setTextColor(this@MainActivity.foreground); hint = "Scegli il tuo nome"
            filters = arrayOf(android.text.InputFilter.LengthFilter(24))
            setText(getSharedPreferences("player", MODE_PRIVATE).getString("name", "") ?: "")
        }
        styleField(displayName); column.addView(displayName)
        text("Link di invito", 13f, accent)
        val secret = EditText(this).apply {
            setSingleLine()
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            setTextColor(this@MainActivity.foreground); hint = "https://host/join/…"
            val incoming = intent?.data
            if (incoming?.scheme == "liberate" && incoming.host == "join") {
                setText(incoming.getQueryParameter("link") ?: "")
                intent?.setData(null)
            }
        }
        styleField(secret)
        column.addView(secret)
        val button = Button(this).apply { text = "Entra nella stanza" }
        styleButton(button, true)
        column.addView(button)
        addServerList(column, secret, button) { styleButton(it) }
        val error = text("", 14f, Color.rgb(255, 170, 160))
        button.setOnClickListener {
            val value = secret.text.toString().trim()
            val nameValue = displayName.text.toString().trim()
            if (nameValue.length !in 2..24) { error.text = "Inserisci un nome di 2-24 caratteri."; return@setOnClickListener }
            val link = try { URI(value) } catch (_: Exception) {
                error.text = "Link di invito non valido."; return@setOnClickListener
            }
            val invite = link.rawPath?.let { Regex("^/join/([A-Za-z0-9_-]{32})$").matchEntire(it)?.groupValues?.get(1) }
            if (invite == null || link.rawQuery != null || link.rawFragment != null || link.rawUserInfo != null) {
                error.text = "Link di invito non valido."; return@setOnClickListener
            }
            val base = try { normalizeOrigin("${link.scheme}://${link.rawAuthority}") } catch (e: Exception) {
                error.text = e.message ?: "Indirizzo non valido"; return@setOnClickListener
            }
            button.isEnabled = false
            error.text = "Connessione in corso…"
            thread {
                val result = runCatching {
                    val connection = URL("$base/rooms/join").openConnection() as HttpURLConnection
                    try {
                        connection.connectTimeout = 10000; connection.readTimeout = 10000
                        connection.instanceFollowRedirects = false
                        connection.requestMethod = "POST"; connection.doOutput = true
                        connection.setRequestProperty("Content-Type", "application/json")
                        connection.outputStream.use { it.write(JSONObject().put("invite", invite).put("name", nameValue).put("device", deviceId()).toString().toByteArray(Charsets.UTF_8)) }
                        if (connection.responseCode != 200) error("Invito non valido o lobby non disponibile.")
                        val joined = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                        Pair(joined.getString("token"), joined.getString("role"))
                    } finally { connection.disconnect() }
                }
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    button.isEnabled = true
                    result.onSuccess { (joinedToken, role) ->
                        getSharedPreferences("player", MODE_PRIVATE).edit().putString("name", nameValue)
                            .putString("token", joinedToken).putString("origin", base).putString("role", role).apply()
                        origin = base; token = joinedToken; playerRole = role; showPlayer()
                    }
                        .onFailure { error.text = it.message ?: "Connessione fallita." }
                }
            }
        }
        column.background = GradientDrawable(GradientDrawable.Orientation.TL_BR,
            intArrayOf(Color.rgb(25, 23, 27), Color.rgb(16, 18, 22))).apply { setStroke(dp(1), Color.rgb(97, 64, 71)) }
        column.setPadding(dp(22), dp(26), dp(22), dp(26))
        scroll.setPadding(dp(14), dp(28), dp(14), dp(28)); scroll.clipToPadding = false
        scroll.background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(Color.rgb(48, 10, 18), Color.rgb(8, 7, 10)))
        for (i in 0 until column.childCount) column.getChildAt(i).apply {
            alpha = 0f; translationY = dp(18).toFloat()
            animate().alpha(1f).translationY(0f).setStartDelay(i * 60L).setDuration(400).start()
        }
        button.setOnTouchListener { v, e ->
            if (e.action == MotionEvent.ACTION_DOWN) {
                v.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
                v.animate().scaleX(.96f).scaleY(.96f).setDuration(80).start()
            } else if (e.action == MotionEvent.ACTION_UP || e.action == MotionEvent.ACTION_CANCEL)
                v.animate().scaleX(1f).scaleY(1f).setDuration(120).start()
            false
        }
        error.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun afterTextChanged(s: Editable?) {
                if (s.isNullOrEmpty() || s.toString().startsWith("Connessione in corso")) return
                error.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                ObjectAnimator.ofFloat(column, View.TRANSLATION_X, 0f, -24f, 24f, -16f, 16f, 0f).setDuration(400).start()
            }
        })
        decorateLogin(scroll, column)
        setContentView(scroll)
    }

    private fun request(base: String, secret: String, path: String, body: JSONObject? = null): String {
        val c = URL(base + path).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 10000; c.readTimeout = 10000
            c.instanceFollowRedirects = false
            c.setRequestProperty("Authorization", "Bearer $secret")
            if (body != null) {
                c.requestMethod = "POST"; c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            if (c.responseCode != 200) error("Richiesta rifiutata dal server.")
            return c.inputStream.bufferedReader().use { it.readText() }
        } finally { c.disconnect() }
    }

    private fun gameAction(action: String) {
        val base = origin; val secret = token
        thread {
            val result = runCatching {
                request(base, secret, "/action", JSONObject().apply {
                    put("key", UUID.randomUUID().toString())
                    put("type", action); put("payload", JSONObject())
                })
            }
            runOnUiThread {
                if (token == secret) {
                    statusText?.text = if (result.isSuccess) "Azione inviata" else "Azione rifiutata"
                    handler.removeCallbacks(refreshStatus); handler.postDelayed(refreshStatus, 1500)
                }
            }
        }
    }

    private fun normalizeOrigin(input: String): String {
        val uri = URI(input)
        val host = uri.host ?: throw IllegalArgumentException("Indirizzo non valido.")
        require(uri.userInfo == null && uri.query == null && uri.fragment == null &&
            (uri.path.isNullOrEmpty() || uri.path == "/")) { "Inserisci solo l'origine del server." }
        val octets = host.split('.').mapNotNull { it.toIntOrNull() }
        val privateIpv4 = octets.size == 4 && (
            octets[0] == 10 || octets[0] == 192 && octets[1] == 168 ||
                octets[0] == 172 && octets[1] in 16..31 || octets[0] == 127
            )
        val local = host == "localhost" || host == "10.0.2.2" || host.endsWith(".local") || privateIpv4
        require(uri.scheme == "https" || (local && uri.scheme == "http")) {
            "Usa HTTPS per un server remoto; HTTP è consentito solo nella rete locale."
        }
        return "${uri.scheme}://${uri.rawAuthority}"
    }

    private fun trusted(value: String): Boolean = try {
        val a = URI(value); val b = URI(origin)
        fun port(u: URI) = if (u.port != -1) u.port else if (u.scheme == "https") 443 else 80
        a.scheme == b.scheme && a.host == b.host && port(a) == port(b) && a.userInfo == null
    } catch (_: Exception) { false }

    @SuppressLint("SetJavaScriptEnabled")
    private fun showOffline() {
        web?.destroy(); web = null; radio.stop()
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
            setBackgroundColor(this@MainActivity.background); setPadding(dp(28), dp(28), dp(28), dp(28))
        }
        column.addView(TextView(this).apply { text = "Server non raggiungibile.\nAccendilo sul PC e riprova."; textSize = 20f; setTextColor(Color.WHITE); gravity = Gravity.CENTER })
        column.addView(Button(this).apply { text = "Riprova"; styleButton(this, true); setOnClickListener { showPlayer() } })
        column.addView(Button(this).apply { text = "Esci e cambia server"; styleButton(this); setOnClickListener { showLogin() } })
        setContentView(column)
    }

    private fun showPlayer() {
        val view = WebView(this)
        web = view
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        view.addJavascriptInterface(VoiceUiBridge(), "LiberateNative")
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
            setSupportMultipleWindows(false)
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                val url = request.url.toString()
                if (!trusted(url)) return true
                if (request.url.path == "/login" || request.url.path == "/") {
                    v.post { showLogin() }; return true
                }
                val path = request.url.path ?: ""
                return path != "/player" && path != "/central" && !path.startsWith("/central/")
            }
            // Senza questo, se la pagina finisce la memoria (foto enormi) si chiude tutta l'app.
            override fun onRenderProcessGone(v: WebView, detail: RenderProcessGoneDetail): Boolean {
                pendingFile = null
                if (web === v) {
                    web = null
                    (v.parent as? android.view.ViewGroup)?.removeView(v)
                    v.destroy()
                    showPlayer()
                }
                return true
            }
            // Server spento: schermata nativa, senza perdere la sessione.
            override fun onReceivedError(v: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) v.post { showOffline() }
            }
            override fun onPageFinished(v: WebView, url: String) {
                val path = runCatching { URI(url).path }.getOrNull()
                if (trusted(url) && (path == "/player" || path == "/central" || path?.startsWith("/central/") == true) && token.isNotEmpty())
                    v.evaluateJavascript("window.startSession(${JSONObject.quote(token)})", null)
            }
        }
        view.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(originUrl: String, callback: GeolocationPermissions.Callback) {
                if (!trusted(originUrl)) { callback.invoke(originUrl, false, false); return }
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                    checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(originUrl, true, false)
                } else {
                    pendingLocation?.let { it.second.invoke(it.first, false, false) }
                    pendingLocation = Pair(originUrl, callback)
                    requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), 101)
                }
            }
            override fun onGeolocationPermissionsHidePrompt() {
                pendingLocation?.let { it.second.invoke(it.first, false, false) }
                pendingLocation = null
            }
            override fun onShowFileChooser(v: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                pendingFile?.onReceiveValue(null)
                pendingFile = callback
                photoUri = if (Build.VERSION.SDK_INT >= 29) runCatching {
                    contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, ContentValues().apply {
                        put(MediaStore.Images.Media.DISPLAY_NAME, "liberate-${System.currentTimeMillis()}.jpg")
                        put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                    })
                }.getOrNull() else null
                val intent = photoUri?.let { Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, it) }
                    ?: params.createIntent()
                return runCatching { startActivityForResult(intent, 200); true }
                    .getOrElse { pendingFile = null; false }
            }
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    if (!trusted(request.origin.toString()) ||
                        !request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                        request.deny(); return@runOnUiThread
                    }
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                    } else {
                        pendingMic?.deny()
                        pendingMic = request
                        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 100)
                    }
                }
            }
            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                if (pendingMic === request) pendingMic = null
            }
        }
        playerHeader = null
        statusText = null
        handler.removeCallbacks(refreshStatus)
        setContentView(view)
        view.loadUrl("$origin/player?native=1")
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == 101) {
            val pending = pendingLocation
            pendingLocation = null
            if (pending != null) pending.second.invoke(pending.first,
                results.any { it == PackageManager.PERMISSION_GRANTED } && trusted(pending.first), false)
        }
        if (code == 100) {
            val request = pendingMic
            pendingMic = null
            if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED && request != null)
                request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
            else request?.deny()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        super.onActivityResult(code, result, data)
        if (code != 200) return
        val uri = if (result == RESULT_OK) photoUri ?: data?.data else null
        if (result != RESULT_OK) photoUri?.let { runCatching { contentResolver.delete(it, null, null) } }
        val callback = pendingFile ?: return
        pendingFile = null
        val own = photoUri
        if (uri == null || uri != own) { callback.onReceiveValue(uri?.let { arrayOf(it) }); return }
        val view = web
        thread {
            runCatching { shrinkPhoto(uri) }
            runOnUiThread { if (web === view) callback.onReceiveValue(arrayOf(uri)) }
        }
    }

    // Le fotocamere Samsung salvano anche 50-200 MP: si riduce prima di passare la foto alla pagina.
    private fun shrinkPhoto(uri: Uri) {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 2000) sample *= 2
        if (sample == 1) return
        val rotation = contentResolver.openInputStream(uri)?.use {
            when (ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                else -> 0f
            }
        } ?: 0f
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        val small = contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) } ?: return
        val upright = Bitmap.createBitmap(small, 0, 0, small.width, small.height, Matrix().apply { postRotate(rotation) }, true)
        contentResolver.openOutputStream(uri, "wt")?.use { upright.compress(Bitmap.CompressFormat.JPEG, 85, it) }
    }

    @Deprecated("Use system back navigation")
    override fun onBackPressed() {
        if (web != null) showLogin() else super.onBackPressed()
    }

    override fun onDestroy() {
        handler.removeCallbacks(refreshStatus)
        pendingMic?.deny()
        radio.stop()
        web?.destroy()
        super.onDestroy()
    }
}
