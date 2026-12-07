package com.hanvika.speedtest

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.SecureRandom
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs

internal data class NetworkSpeedResult(
    val downloadMbps: Double,
    val uploadMbps: Double,
    val idleLatencyMs: Double?,
    val jitterMs: Double?,
    val httpProbeLossPercent: Double?,
    val edge: String,
)

internal class NetworkSpeedTest {
    private val cancelled = AtomicLong(0)
    private val activeConnections = Collections.newSetFromMap(
        ConcurrentHashMap<HttpURLConnection, Boolean>(),
    )
    private val edge = AtomicReference("Not exposed")

    fun cancel() {
        cancelled.set(1)
        activeConnections.forEach { it.disconnect() }
    }

    fun run(status: (String) -> Unit): NetworkSpeedResult {
        checkCancelled()
        val idle = measureProbes(5, 0, "Idle latency", status)
        if (idle.values.isEmpty()) throw IOException("No latency samples succeeded.")

        status("Measuring download for 10 seconds…")
        val download = measurePhase(upload = false, workerCount = 3, status = status)
        checkCancelled()

        status("Measuring upload for 10 seconds…")
        val upload = measurePhase(upload = true, workerCount = 2, status = status)
        checkCancelled()

        val allProbes = idle.total + download.probes.total + upload.probes.total
        val failedProbes = idle.failed + download.probes.failed + upload.probes.failed
        val jitter = if (idle.values.size > 1) {
            median(idle.values.drop(1).mapIndexed { index, value -> abs(value - idle.values[index]) })
        } else {
            null
        }
        return NetworkSpeedResult(
            downloadMbps = download.bytes * 8.0 / PHASE_SECONDS / 1_000_000.0,
            uploadMbps = upload.bytes * 8.0 / PHASE_SECONDS / 1_000_000.0,
            idleLatencyMs = median(idle.values),
            jitterMs = jitter,
            httpProbeLossPercent = if (allProbes == 0) null else failedProbes * 100.0 / allProbes,
            edge = edge.get(),
        )
    }

    private fun measurePhase(
        upload: Boolean,
        workerCount: Int,
        status: (String) -> Unit,
    ): PhaseResult {
        val bytes = AtomicLong(0)
        val transferFailures = AtomicLong(0)
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(PHASE_SECONDS.toLong())
        val phaseConnections = Collections.newSetFromMap(
            ConcurrentHashMap<HttpURLConnection, Boolean>(),
        )
        val workers = Executors.newFixedThreadPool(workerCount)
        val probeWorker = Executors.newSingleThreadExecutor()
        val done = CountDownLatch(workerCount)
        val workerTasks = mutableListOf<java.util.concurrent.Future<*>>()
        val pings = probeWorker.submit<ProbeResult> {
            measureProbes(5, PHASE_SECONDS, if (upload) "Upload latency" else "Download latency", status)
        }

        repeat(workerCount) {
            workerTasks += workers.submit {
                try {
                    while (!isCancelled() && System.nanoTime() < deadline) {
                        try {
                            val sentOrReceived = if (upload) {
                                uploadChunk(phaseConnections, deadline)
                            } else {
                                downloadChunk(phaseConnections, deadline)
                            }
                            bytes.addAndGet(sentOrReceived)
                        } catch (error: IOException) {
                            if (isCancelled()) break
                            transferFailures.incrementAndGet()
                        }
                    }
                } finally {
                    done.countDown()
                }
            }
        }

        try {
            while (System.nanoTime() < deadline && !isCancelled()) {
                Thread.sleep(100)
            }
            phaseConnections.forEach { it.disconnect() }
            if (isCancelled()) throw InterruptedException("Test cancelled.")
            if (!done.await(6, TimeUnit.SECONDS)) {
                phaseConnections.forEach { it.disconnect() }
                throw IOException("The ${if (upload) "upload" else "download"} test exceeded its timeout.")
            }
            workerTasks.forEach { task ->
                try {
                    task.get()
                } catch (error: ExecutionException) {
                    val cause = error.cause
                    if (cause is IOException) throw cause
                    if (cause is RuntimeException) throw cause
                    throw IOException("A transfer worker failed.", cause)
                }
            }
            val probeResult = pings.get(6, TimeUnit.SECONDS)
            if (bytes.get() <= 0) {
                throw IOException("The ${if (upload) "upload" else "download"} test returned no measurable data.")
            }
            if (transferFailures.get() > 0) {
                status("Some transfer requests failed; results may be lower than the connection can support.")
            }
            return PhaseResult(bytes.get(), probeResult)
        } catch (error: InterruptedException) {
            cancel()
            throw error
        } finally {
            phaseConnections.forEach { it.disconnect() }
            workers.shutdownNow()
            probeWorker.shutdownNow()
        }
    }

    private fun measureProbes(
        count: Int,
        spanSeconds: Int,
        label: String,
        status: (String) -> Unit,
    ): ProbeResult {
        val probeWorkers = Executors.newFixedThreadPool(count)
        try {
            val futures = (0 until count).map { index ->
                probeWorkers.submit<ProbeOutcome> {
                    if (spanSeconds > 0 && index > 0) {
                        Thread.sleep(TimeUnit.SECONDS.toMillis(spanSeconds.toLong()) * index / count)
                    }
                    checkCancelled()
                    status("$label (${index + 1} of $count)…")
                    try {
                        ProbeOutcome(measureProbe())
                    } catch (error: IOException) {
                        if (isCancelled()) throw InterruptedException("Test cancelled.")
                        ProbeOutcome(null)
                    }
                }
            }

            val outcomes = futures.map { future ->
                try {
                    future.get(spanSeconds + REQUEST_TIMEOUT_MS / 1000 + 1L, TimeUnit.SECONDS)
                } catch (error: ExecutionException) {
                    val cause = error.cause
                    if (cause is InterruptedException) throw cause
                    if (cause is RuntimeException) throw cause
                    throw IOException("A latency probe worker failed.", cause)
                } catch (error: TimeoutException) {
                    throw IOException("Latency probe measurement exceeded its timeout.", error)
                }
            }
            val values = outcomes.mapNotNull { it.latencyMs }
            return ProbeResult(
                values = values.toMutableList(),
                total = outcomes.size,
                failed = outcomes.size - values.size,
            )
        } finally {
            probeWorkers.shutdownNow()
        }
    }

    private fun measureProbe(): Double {
        val started = System.nanoTime()
        val connection = connect(
            "https://speed.cloudflare.com/__down?bytes=1&ping=${System.nanoTime()}",
            "GET",
            null,
            activeConnections,
        )
        try {
            if (connection.responseCode !in 200..299) {
                throw IOException("Latency probe returned HTTP ${connection.responseCode}.")
            }
            readEdge(connection)
            connection.inputStream.use { stream ->
                if (stream.read() < 0) throw IOException("Latency probe returned no response body.")
            }
        } finally {
            activeConnections.remove(connection)
            connection.disconnect()
        }
        return (System.nanoTime() - started) / 1_000_000.0
    }

    private fun downloadChunk(
        phaseConnections: MutableSet<HttpURLConnection>,
        deadline: Long,
    ): Long {
        val connection = connect(
            "https://speed.cloudflare.com/__down?bytes=$DOWNLOAD_CHUNK_BYTES&test=${System.nanoTime()}",
            "GET",
            null,
            phaseConnections,
        )
        var bytes = 0L
        try {
            if (connection.responseCode !in 200..299) {
                throw IOException("Download returned HTTP ${connection.responseCode}.")
            }
            readEdge(connection)
            connection.inputStream.use { stream ->
                val buffer = ByteArray(64 * 1024)
                while (!isCancelled() && System.nanoTime() < deadline) {
                    val read = stream.read(buffer)
                    if (read < 0) break
                    bytes += read
                }
            }
        } finally {
            phaseConnections.remove(connection)
            connection.disconnect()
        }
        return bytes
    }

    private fun uploadChunk(
        phaseConnections: MutableSet<HttpURLConnection>,
        deadline: Long,
    ): Long {
        val connection = connect(
            "https://speed.cloudflare.com/__up?test=${System.nanoTime()}",
            "POST",
            null,
            phaseConnections,
        )
        val payload = ByteArray(UPLOAD_CHUNK_BYTES).also { SecureRandom().nextBytes(it) }
        try {
            connection.doOutput = true
            connection.setFixedLengthStreamingMode(payload.size)
            connection.outputStream.use { stream -> stream.write(payload) }
            if (connection.responseCode !in 200..299) {
                throw IOException("Upload returned HTTP ${connection.responseCode}.")
            }
            readEdge(connection)
            return if (System.nanoTime() <= deadline) payload.size.toLong() else 0L
        } finally {
            phaseConnections.remove(connection)
            connection.disconnect()
        }
    }

    private fun connect(
        address: String,
        method: String,
        body: ByteArray?,
        registry: MutableSet<HttpURLConnection>,
    ): HttpURLConnection {
        checkCancelled()
        val connection = (URL(address).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = REQUEST_TIMEOUT_MS
            readTimeout = REQUEST_TIMEOUT_MS
            useCaches = false
            setRequestProperty("Cache-Control", "no-store")
            setRequestProperty("User-Agent", "Hanvika-Speed-Test-Android/1.0")
            if (body != null) {
                doOutput = true
                setFixedLengthStreamingMode(body.size)
            }
        }
        registry.add(connection)
        activeConnections.add(connection)
        if (body != null) {
            try {
                connection.outputStream.use { it.write(body) }
            } catch (error: IOException) {
                registry.remove(connection)
                activeConnections.remove(connection)
                connection.disconnect()
                throw error
            }
        }
        return connection
    }

    private fun readEdge(connection: HttpURLConnection) {
        val colo = connection.getHeaderField("cf-meta-colo")
        val ray = connection.getHeaderField("cf-ray")?.substringAfterLast('-')
        val value = colo?.takeIf { it.isNotBlank() } ?: ray?.takeIf { it.isNotBlank() }
        if (value != null) edge.set("Cloudflare $value")
    }

    private fun median(values: List<Double>): Double? {
        if (values.isEmpty()) return null
        val sorted = values.sorted()
        val middle = sorted.size / 2
        return if (sorted.size % 2 == 1) sorted[middle] else (sorted[middle - 1] + sorted[middle]) / 2.0
    }

    private fun checkCancelled() {
        if (isCancelled() || Thread.currentThread().isInterrupted) {
            throw InterruptedException("Test cancelled.")
        }
    }

    private fun isCancelled() = cancelled.get() != 0L

    private data class ProbeResult(
        val values: MutableList<Double> = mutableListOf(),
        var total: Int = 0,
        var failed: Int = 0,
    )

    private data class ProbeOutcome(val latencyMs: Double?)

    private data class PhaseResult(
        val bytes: Long,
        val probes: ProbeResult,
    )

    private companion object {
        const val PHASE_SECONDS = 10
        const val DOWNLOAD_CHUNK_BYTES = 5_000_000
        const val UPLOAD_CHUNK_BYTES = 1_000_000
        const val REQUEST_TIMEOUT_MS = 5_000
    }
}
