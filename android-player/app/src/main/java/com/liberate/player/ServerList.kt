package com.liberate.player

import android.app.Activity
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import org.json.JSONArray
import java.net.URL
import kotlin.concurrent.thread

private const val REGISTRY_URL = ""

fun Activity.addServerList(column: LinearLayout, link: EditText, join: Button, style: (Button) -> Unit) {
    if (REGISTRY_URL.isEmpty()) return
    val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    fun load() {
        thread {
            val result = runCatching { JSONArray(URL("$REGISTRY_URL/servers").readText()) }
            runOnUiThread {
                list.removeAllViews()
                val servers = result.getOrNull() ?: JSONArray()
                for (i in 0 until servers.length()) {
                    val server = servers.getJSONObject(i)
                    list.addView(Button(this).apply {
                        text = server.getString("name")
                        style(this)
                        setOnClickListener { link.setText(server.getString("link")); join.performClick() }
                    })
                }
            }
        }
    }
    column.addView(Button(this).apply { text = "Aggiorna lista server"; style(this); setOnClickListener { load() } })
    column.addView(list)
    load()
}
