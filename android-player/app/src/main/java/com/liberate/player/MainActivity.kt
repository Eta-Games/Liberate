package com.liberate.player

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.ApplicationInfo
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
    inner class VoiceUiBridge {
        @JavascriptInterface
        fun setCallOverlay(open: Boolean) {
            runOnUiThread { playerHeader?.visibility = if (open) View.GONE else View.VISIBLE }
        }
    }
    private val background = Color.rgb(10, 16, 20)
    private val foreground = Color.rgb(226, 237, 238)
    private val accent = Color.rgb(216, 75, 79)
    private val debug get() = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = background
        window.navigationBarColor = background
        showLogin()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun horrorBanner() = ImageView(this).apply {
        setImageResource(R.drawable.horror_header)
        scaleType = ImageView.ScaleType.CENTER_CROP
        contentDescription = "Illustrazione horror: sagome nella foresta e una figura nell’ombra"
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
        token = ""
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
        text("LIBERATE / PLAYER", 13f, accent).typeface = Typeface.MONOSPACE
        column.addView(horrorBanner(), LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(154)).apply {
            topMargin = dp(8); bottomMargin = dp(8)
        })
        text("Entra nella partita", 30f).typeface = Typeface.DEFAULT_BOLD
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
                        connection.outputStream.use { it.write(JSONObject().put("invite", invite).put("name", nameValue).toString().toByteArray(Charsets.UTF_8)) }
                        if (connection.responseCode != 200) error("Invito non valido o lobby non disponibile.")
                        val joined = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                        Pair(joined.getString("token"), joined.getString("role"))
                    } finally { connection.disconnect() }
                }
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    button.isEnabled = true
                    result.onSuccess { (joinedToken, role) ->
                        getSharedPreferences("player", MODE_PRIVATE).edit().putString("name", nameValue).apply()
                        origin = base; token = joinedToken; playerRole = role; showPlayer()
                    }
                        .onFailure { error.text = it.message ?: "Connessione fallita." }
                }
            }
        }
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
        val local = host in listOf("127.0.0.1", "localhost", "10.0.2.2") || host.endsWith(".local") ||
            host.startsWith("192.168.") || host.startsWith("10.") ||
            (host.startsWith("172.") && host.split('.').getOrNull(1)?.toIntOrNull()?.let { it in 16..31 } == true)
        require(uri.scheme == "https" || (debug && local && uri.scheme == "http")) {
            "Usa HTTPS. In debug HTTP è consentito solo per il server locale."
        }
        return "${uri.scheme}://${uri.rawAuthority}"
    }

    private fun trusted(value: String): Boolean = try {
        val a = URI(value); val b = URI(origin)
        fun port(u: URI) = if (u.port != -1) u.port else if (u.scheme == "https") 443 else 80
        a.scheme == b.scheme && a.host == b.host && port(a) == port(b) && a.userInfo == null
    } catch (_: Exception) { false }

    @SuppressLint("SetJavaScriptEnabled")
    private fun showPlayer() {
        val view = WebView(this)
        web = view
        view.addJavascriptInterface(VoiceUiBridge(), "LiberateNative")
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = true
            setSupportMultipleWindows(false)
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                val url = request.url.toString()
                if (!trusted(url)) return true
                if (request.url.path == "/login" || request.url.path == "/") {
                    v.post { showLogin() }; return true
                }
                return request.url.path != "/player"
            }
            override fun onPageFinished(v: WebView, url: String) {
                if (trusted(url) && URI(url).path == "/player" && token.isNotEmpty())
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
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setBackgroundColor(this@MainActivity.background)
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(12), dp(16), dp(8))
        }
        header.addView(horrorBanner(), LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(110)).apply {
            bottomMargin = dp(12)
        })
        header.addView(TextView(this).apply {
            text = "LIBERATE / " + if (playerRole == "impostor") "IMPOSTORE" else "ESPLORATORE"
            setTextColor(accent); typeface = Typeface.MONOSPACE; textSize = 13f
        })
        statusText = TextView(this).apply {
            text = "Connessione in corso…"; setTextColor(this@MainActivity.foreground); textSize = 16f
        }
        header.addView(statusText)
        val actions = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        fun addAction(label: String, primary: Boolean = false, action: () -> Unit) {
            val button = Button(this).apply { text = label; setOnClickListener { action() } }
            styleButton(button, primary)
            actions.addView(button, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(54)).apply {
                topMargin = dp(5); bottomMargin = dp(5)
            })
        }
        if (playerRole == "explorer") addAction("Richiedi check-in", true) { gameAction("REQUEST_CHECKIN") }
        addAction("Esci dalla base") { gameAction("LEAVE_BASE") }
        addAction("Esci dalla partita") { showLogin() }
        header.addView(actions)
        playerHeader = header
        page.addView(header)
        page.addView(view, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(page)
        handler.post(refreshStatus)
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

    @Deprecated("Use system back navigation")
    override fun onBackPressed() {
        if (web != null) showLogin() else super.onBackPressed()
    }

    override fun onDestroy() {
        handler.removeCallbacks(refreshStatus)
        pendingMic?.deny()
        web?.destroy()
        super.onDestroy()
    }
}
