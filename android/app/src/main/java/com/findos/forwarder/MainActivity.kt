package com.findos.forwarder

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.android.material.button.MaterialButton
import com.google.android.material.card.MaterialCardView
import com.google.android.material.textfield.TextInputEditText
import com.google.android.material.textfield.TextInputLayout
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : AppCompatActivity() {

    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var testJob: Job? = null

    private lateinit var permBadge: TextView
    private lateinit var syncStatusText: TextView
    private lateinit var testResultText: TextView
    private lateinit var urlInput: TextInputEditText
    private lateinit var keyInput: TextInputEditText
    private lateinit var testButton: MaterialButton

    private val qrLauncher = registerForActivityResult(ScanContract()) { result ->
        val contents = result.contents ?: return@registerForActivityResult
        applyPairingPayload(contents)
    }

    private val cameraPermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            launchQrScanner()
        } else {
            Toast.makeText(this, "Camera permission is needed to scan QR codes", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildUi()
        handlePairingIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handlePairingIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
    }

    override fun onDestroy() {
        super.onDestroy()
        uiScope.cancel()
    }

    private fun buildUi() {
        val dp = resources.displayMetrics.density
        val pad = (16 * dp).toInt()
        val gap = (12 * dp).toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
        }

        val title = TextView(this).apply {
            text = "FinDos"
            textSize = 26f
            setTextColor(Color.parseColor("#0F172A"))
        }
        val subtitle = TextView(this).apply {
            text = "Automatic UPI & bank notification forwarder"
            textSize = 14f
            setTextColor(Color.parseColor("#475569"))
            setPadding(0, (4 * dp).toInt(), 0, gap)
        }
        root.addView(title)
        root.addView(subtitle)

        // Status & Permissions Card
        val statusCard = makeCard(dp)
        val statusBody = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
        }
        val permRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val permLabel = TextView(this).apply {
            text = "Notification access"
            textSize = 15f
            setTextColor(Color.parseColor("#0F172A"))
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        permBadge = TextView(this).apply {
            textSize = 12f
            setPadding((10 * dp).toInt(), (4 * dp).toInt(), (10 * dp).toInt(), (4 * dp).toInt())
        }
        permRow.addView(permLabel)
        permRow.addView(permBadge)
        statusBody.addView(permRow)

        syncStatusText = TextView(this).apply {
            textSize = 13f
            setTextColor(Color.parseColor("#475569"))
            setPadding(0, (8 * dp).toInt(), 0, gap)
        }
        statusBody.addView(syncStatusText)

        val accessBtn = MaterialButton(this).apply {
            text = "Grant notification access"
            setOnClickListener { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
        }
        val batteryBtn = MaterialButton(this, null, com.google.android.material.R.attr.materialButtonOutlinedStyle).apply {
            text = "Battery optimization settings"
            setOnClickListener { openBatterySettings() }
        }
        statusBody.addView(accessBtn)
        statusBody.addView(batteryBtn)
        statusCard.addView(statusBody)
        root.addView(statusCard, cardLayoutParams(gap))

        // Pairing & Configuration Card
        val configCard = makeCard(dp)
        val configBody = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
        }
        val pairHeading = TextView(this).apply {
            text = "Server & Device Key"
            textSize = 16f
            setTextColor(Color.parseColor("#0F172A"))
            setPadding(0, 0, 0, (8 * dp).toInt())
        }
        configBody.addView(pairHeading)

        val scanBtn = MaterialButton(this).apply {
            text = "Scan QR Code from Dashboard"
            setOnClickListener { startQrFlow() }
        }
        configBody.addView(scanBtn)

        val urlLayout = TextInputLayout(this).apply {
            hint = "Server URL (e.g. https://your-api.onrender.com)"
            setPadding(0, (8 * dp).toInt(), 0, 0)
        }
        urlInput = TextInputEditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            setText(Config.url(this@MainActivity))
        }
        urlLayout.addView(urlInput)
        configBody.addView(urlLayout)

        val keyLayout = TextInputLayout(this).apply {
            hint = "Device Key (upik_...)"
            endIconMode = TextInputLayout.END_ICON_PASSWORD_TOGGLE
            setPadding(0, (8 * dp).toInt(), 0, (8 * dp).toInt())
        }
        keyInput = TextInputEditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setText(Config.key(this@MainActivity))
        }
        keyLayout.addView(keyInput)
        configBody.addView(keyLayout)

        val btnRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        val saveBtn = MaterialButton(this).apply {
            text = "Save"
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginEnd = (6 * dp).toInt()
            }
            setOnClickListener { saveInputs(showToast = true) }
        }
        testButton = MaterialButton(this, null, com.google.android.material.R.attr.materialButtonOutlinedStyle).apply {
            text = "Test connection"
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = (6 * dp).toInt()
            }
            setOnClickListener { runConnectionTest() }
        }
        btnRow.addView(saveBtn)
        btnRow.addView(testButton)
        configBody.addView(btnRow)

        testResultText = TextView(this).apply {
            textSize = 13f
            setPadding(0, (8 * dp).toInt(), 0, 0)
        }
        configBody.addView(testResultText)

        configCard.addView(configBody)
        root.addView(configCard, cardLayoutParams(gap))

        val footer = TextView(this).apply {
            text = "FinDos filters OTP/PIN alerts on-device before syncing UPI and bank SMS alerts."
            textSize = 12f
            setTextColor(Color.parseColor("#64748B"))
            setPadding((4 * dp).toInt(), 0, (4 * dp).toInt(), pad)
        }
        root.addView(footer)

        setContentView(ScrollView(this).apply { addView(root) })
    }

    private fun makeCard(dp: Float): MaterialCardView = MaterialCardView(this).apply {
        radius = 16 * dp
        cardElevation = 1 * dp
        strokeWidth = (1 * dp).toInt()
        strokeColor = Color.parseColor("#E2E8F0")
        setCardBackgroundColor(Color.WHITE)
    }

    private fun cardLayoutParams(bottomMargin: Int) =
        LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            this.bottomMargin = bottomMargin
        }

    private fun refreshStatus() {
        val granted = NotificationManagerCompat.getEnabledListenerPackages(this).contains(packageName)
        if (granted) {
            permBadge.text = "Granted"
            permBadge.setTextColor(Color.parseColor("#047857"))
            permBadge.setBackgroundColor(Color.parseColor("#D1FAE5"))
        } else {
            permBadge.text = "Not granted"
            permBadge.setTextColor(Color.parseColor("#B91C1C"))
            permBadge.setBackgroundColor(Color.parseColor("#FEE2E2"))
        }
        syncStatusText.text = "Last sync: ${Config.lastSyncStatus(this)}"
    }

    private fun startQrFlow() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            launchQrScanner()
        } else {
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    private fun launchQrScanner() {
        val options = ScanOptions().apply {
            setPrompt("Scan the FinDos QR code from your dashboard")
            setBeepEnabled(false)
            setOrientationLocked(true)
            setDesiredBarcodeFormats(ScanOptions.QR_CODE)
        }
        qrLauncher.launch(options)
    }

    private fun handlePairingIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme == "findos" && data.host == "pair") {
            applyPairingPayload(data.toString())
        }
    }

    private fun applyPairingPayload(raw: String) {
        val parsed = Config.parsePairingData(raw)
        if (parsed == null) {
            Toast.makeText(this, "Invalid FinDos pairing code", Toast.LENGTH_LONG).show()
            return
        }
        val (url, key) = parsed
        urlInput.setText(url)
        keyInput.setText(key)
        Config.save(this, url, key)
        Toast.makeText(this, "Paired! Verifying connection…", Toast.LENGTH_SHORT).show()
        runConnectionTest()
    }

    private fun saveInputs(showToast: Boolean): Pair<String, String>? {
        val url = urlInput.text?.toString().orEmpty().trim().trimEnd('/')
        val key = keyInput.text?.toString().orEmpty().trim()
        if (!url.startsWith("https://") && !url.startsWith("http://")) {
            testResultText.setTextColor(Color.parseColor("#B91C1C"))
            testResultText.text = "Enter a valid Server URL starting with https:// (or http:// in debug)."
            return null
        }
        if (!key.startsWith("upik_")) {
            testResultText.setTextColor(Color.parseColor("#B91C1C"))
            testResultText.text = "Device key must start with upik_"
            return null
        }
        Config.save(this, url, key)
        if (showToast) {
            Toast.makeText(this, "Saved configuration", Toast.LENGTH_SHORT).show()
            testResultText.setTextColor(Color.parseColor("#047857"))
            testResultText.text = "Saved locally."
        }
        return url to key
    }

    private fun runConnectionTest() {
        val pair = saveInputs(showToast = false) ?: return
        val (base, key) = pair

        testJob?.cancel()
        testButton.isEnabled = false
        testResultText.setTextColor(Color.parseColor("#475569"))
        testResultText.text = "Connecting… (Render free tier can take up to 45s to wake up)"

        testJob = uiScope.launch {
            val (ok, message) = withContext(Dispatchers.IO) { pingServer(base, key) }
            testButton.isEnabled = true
            testResultText.setTextColor(Color.parseColor(if (ok) "#047857" else "#B91C1C"))
            testResultText.text = message
            Config.recordSyncStatus(this@MainActivity, ok, message)
            refreshStatus()
        }
    }

    private fun pingServer(base: String, key: String): Pair<Boolean, String> {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL("$base/api/transactions/ping").openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 45_000
                readTimeout = 45_000
                setRequestProperty("Authorization", "Bearer $key")
            }
            val code = conn.responseCode
            when (code) {
                200 -> true to "Connected! Server reachable and device key verified."
                401 -> false to "Server reachable, but device key is invalid or revoked (401)."
                else -> false to "Server responded with HTTP $code."
            }
        } catch (e: Exception) {
            false to "Connection failed: ${e.message ?: e.javaClass.simpleName}"
        } finally {
            conn?.disconnect()
        }
    }

    private fun openBatterySettings() {
        val primary = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        val fallback = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", packageName, null),
        )
        runCatching { startActivity(primary) }.onFailure { startActivity(fallback) }
    }
}
