package com.liberate.player

import android.app.Activity
import android.graphics.Color
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import java.net.URL
import kotlin.concurrent.thread

private const val REGISTRY_URL = "https://liberate-lobby.eta-games-liberate.workers.dev"

fun Activity.addServerList(column: LinearLayout, link: EditText, join: Button, style: (Button) -> Unit) {
    val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    fun message(value: String) {
        list.removeAllViews()
        list.addView(TextView(this).apply { text = value; setTextColor(Color.rgb(179, 165, 164)) })
    }
    fun load() {
        if (REGISTRY_URL.isEmpty()) return message("Lista non ancora configurata.")
        message("Cerco le lobby...")
        thread {
            val result = runCatching { JSONArray(URL("$REGISTRY_URL/servers").readText()) }
            runOnUiThread {
                val servers = result.getOrNull() ?: return@runOnUiThread message("Lista non raggiungibile.")
                if (servers.length() == 0) return@runOnUiThread message("Nessuna lobby aperta.")
                list.removeAllViews()
                for (i in 0 until servers.length()) {
                    val server = servers.getJSONObject(i)
                    list.addView(Button(this).apply {
                        text = server.getString("name")
                        style(this)
                        retro(this)
                        setOnClickListener { link.setText(server.getString("link")); join.performClick() }
                    })
                }
            }
        }
    }
    column.addView(TextView(this).apply {
        text = "LOBBY APERTE"; textSize = 13f; typeface = android.graphics.Typeface.MONOSPACE
        setTextColor(Color.rgb(216, 75, 79)); setPadding(0, 0, 0, 8)
    })
    column.addView(list)
    column.addView(Button(this).apply { text = "Aggiorna lista"; style(this); setOnClickListener { load() } })
    load()
}
