package com.liberate.player

import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.BluetoothManager
import android.bluetooth.le.*
import android.content.pm.PackageManager
import android.os.*

/** Ogni telefono trasmette il proprio token; quello dell'Impostore cerca quelli vicini. */
@SuppressLint("MissingPermission")
class Ble(private val activity: Activity, private val report: (String, Int) -> Unit) {
    private class Seen(val first: Long, var last: Long, var rssi: Int)
    private val uuid = ParcelUuid.fromString("7b1e0001-5c1a-4f0e-9a57-11be7a7e0001")
    private val handler = Handler(Looper.getMainLooper())
    private val seen = mutableMapOf<String, Seen>()
    private var current = ""
    private var scanning = false
    private var asked = false
    private var advertiser: BluetoothLeAdvertiser? = null
    private var scanner: BluetoothLeScanner? = null
    private val advertising = object : AdvertiseCallback() {
        override fun onStartFailure(errorCode: Int) { current = "" }
    }
    private val results = object : ScanCallback() {
        override fun onScanResult(type: Int, r: ScanResult) {
            val data = r.scanRecord?.getServiceData(uuid) ?: return
            val token = data.joinToString("") { "%02x".format(it) }
            val now = SystemClock.elapsedRealtime()
            if (r.rssi < -65) { seen.remove(token); return }
            val old = seen[token]
            if (old == null || now - old.last > 3000) seen[token] = Seen(now, now, r.rssi)
            else { old.last = now; old.rssi = r.rssi }
        }
        override fun onScanFailed(errorCode: Int) { scanning = false }
    }
    private val tick = object : Runnable {
        override fun run() {
            val now = SystemClock.elapsedRealtime()
            val best = seen.entries.filter { now - it.value.last < 2000 && now - it.value.first >= 3000 }
                .maxByOrNull { it.value.rssi }
            report(best?.key ?: "", best?.value?.rssi ?: 0)
            handler.postDelayed(this, 1000)
        }
    }

    private fun allowed(): Boolean {
        val needed = mutableListOf(android.Manifest.permission.ACCESS_FINE_LOCATION)
        if (Build.VERSION.SDK_INT >= 31) needed += listOf(
            android.Manifest.permission.BLUETOOTH_SCAN, android.Manifest.permission.BLUETOOTH_ADVERTISE)
        val ok = needed.all { activity.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
        if (!ok && !asked) { asked = true; activity.requestPermissions(needed.toTypedArray(), 102) }
        return ok
    }

    fun update(token: String, scan: Boolean) {
        if (!token.matches(Regex("[0-9a-f]{16}"))) { stop(); return }
        if (!allowed()) return
        val adapter = activity.getSystemService(BluetoothManager::class.java)?.adapter
        if (adapter == null || !adapter.isEnabled) { stop(); return }
        if (token != current) {
            advertiser?.stopAdvertising(advertising)
            advertiser = adapter.bluetoothLeAdvertiser
            val bytes = token.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
            advertiser?.startAdvertising(
                AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                    .setConnectable(false).build(),
                AdvertiseData.Builder().addServiceData(uuid, bytes).build(), advertising)
            current = token
        }
        if (scan && !scanning) {
            scanner = adapter.bluetoothLeScanner ?: return
            scanner?.startScan(
                listOf(ScanFilter.Builder().setServiceData(uuid, ByteArray(8), ByteArray(8)).build()),
                ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), results)
            scanning = true
            handler.post(tick)
        }
    }

    fun stop() {
        runCatching { advertiser?.stopAdvertising(advertising) }
        runCatching { scanner?.stopScan(results) }
        handler.removeCallbacks(tick)
        seen.clear(); current = ""; scanning = false
    }
}
