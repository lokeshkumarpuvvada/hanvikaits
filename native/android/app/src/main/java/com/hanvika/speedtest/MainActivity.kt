package com.hanvika.speedtest

import android.app.Activity
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.GridLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.io.IOException
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val executor = Executors.newSingleThreadExecutor()
    private val metrics = mutableMapOf<String, TextView>()
    private lateinit var status: TextView
    private lateinit var startButton: Button
    private lateinit var cancelButton: Button
    private var activeTest: NetworkSpeedTest? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = 0xff0c111f.toInt()
        window.navigationBarColor = 0xff0c111f.toInt()
        window.decorView.setBackgroundColor(0xff0c111f.toInt())

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(24))
        }
        val scroll = ScrollView(this).apply {
            addView(content)
        }
        setContentView(scroll)

        content.addView(text("Hanvika Speed Test", 26f, 0xff56f0da.toInt(), true))
        status = text("Ready. Internet access is required to run a test.", 15f)
        content.addView(status, margin(bottom = 16))

        val grid = GridLayout(this).apply {
            columnCount = 2
            rowCount = 3
            useDefaultMargins = false
        }
        val labels = listOf(
            "DOWNLOAD" to "download",
            "UPLOAD" to "upload",
            "IDLE LATENCY" to "latency",
            "JITTER" to "jitter",
            "HTTP PROBE LOSS" to "loss",
            "CLOUDFLARE EDGE" to "edge",
        )
        labels.forEachIndexed { index, (label, key) ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(14), dp(12), dp(14), dp(12))
                setBackgroundColor(0xff192236.toInt())
            }
            card.addView(text(label, 12f, 0xffa0b1cd.toInt(), true))
            val value = text("--", 21f, 0xffeff4ff.toInt(), true)
            card.addView(value)
            metrics[key] = value
            val params = GridLayout.LayoutParams().apply {
                width = 0
                height = dp(104)
                columnSpec = GridLayout.spec(index % 2, 1, 1f)
                rowSpec = GridLayout.spec(index / 2)
                setMargins(0, 0, dp(8), dp(8))
            }
            grid.addView(card, params)
        }
        content.addView(grid, margin(bottom = 12))

        val buttons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.START
        }
        startButton = Button(this).apply {
            text = "Start test"
            setTextColor(0xff08121e.toInt())
            setBackgroundColor(0xff56f0da.toInt())
            setOnClickListener { startTest() }
        }
        cancelButton = Button(this).apply {
            text = "Cancel"
            isEnabled = false
            setOnClickListener { activeTest?.cancel(); status.text = "Cancelling test…" }
        }
        buttons.addView(startButton)
        buttons.addView(cancelButton, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
        ).apply { marginStart = dp(8) })
        content.addView(buttons, margin(bottom = 14))

        content.addView(
            text(
                "Measurements are estimates and vary with your device, Wi-Fi/mobile network, " +
                    "VPN, and route. HTTP probe loss is not a measurement of IP packet loss. " +
                    "The Cloudflare edge code is approximate, not a guaranteed physical server location. " +
                    "Tests send traffic to speed.cloudflare.com; avoid metered connections. " +
                    "Sideloading APKs has security risks: install only from a source you trust, " +
                    "verify the publisher and checksum, and do not ignore Android or Play Protect warnings.",
                13f,
                0xffa0b1cd.toInt(),
            ),
        )
    }

    private fun startTest() {
        val test = NetworkSpeedTest()
        activeTest = test
        startButton.isEnabled = false
        cancelButton.isEnabled = true
        metrics.values.forEach { it.text = "--" }
        status.text = "Starting test…"

        executor.submit {
            try {
                val result = test.run { message ->
                    runOnUiThread { status.text = message }
                }
                runOnUiThread {
                    metrics["download"]?.text = "${"%.2f".format(result.downloadMbps)} Mbps"
                    metrics["upload"]?.text = "${"%.2f".format(result.uploadMbps)} Mbps"
                    metrics["latency"]?.text = result.idleLatencyMs?.let { "${"%.1f".format(it)} ms" } ?: "Unavailable"
                    metrics["jitter"]?.text = result.jitterMs?.let { "${"%.1f".format(it)} ms" } ?: "Unavailable"
                    metrics["loss"]?.text = result.httpProbeLossPercent?.let { "${"%.1f".format(it)}% (HTTP)" } ?: "Unavailable"
                    metrics["edge"]?.text = result.edge
                    status.text = "Test complete. Results are estimates for this device and route."
                    finishTest()
                }
            } catch (error: InterruptedException) {
                runOnUiThread {
                    status.text = "Test cancelled."
                    finishTest()
                }
            } catch (error: IOException) {
                runOnUiThread {
                    status.text = "Test failed: ${error.message ?: "Network request failed."}"
                    finishTest()
                }
            } catch (error: Exception) {
                runOnUiThread {
                    status.text = "Test failed: ${error.message ?: "Unexpected error."}"
                    finishTest()
                }
            }
        }
    }

    private fun finishTest() {
        activeTest = null
        startButton.isEnabled = true
        cancelButton.isEnabled = false
    }

    override fun onDestroy() {
        activeTest?.cancel()
        executor.shutdownNow()
        super.onDestroy()
    }

    private fun text(
        value: String,
        size: Float,
        color: Int = 0xffeff4ff.toInt(),
        bold: Boolean = false,
    ) = TextView(this).apply {
        text = value
        textSize = size
        setTextColor(color)
        if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
        setPadding(0, dp(4), 0, dp(4))
    }

    private fun margin(bottom: Int) = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
    ).apply { bottomMargin = dp(bottom) }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
