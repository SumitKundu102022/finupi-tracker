package com.findos.forwarder

import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.hardware.Camera
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.MotionEvent
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.google.zxing.BarcodeFormat
import com.google.zxing.DecodeHintType
import com.google.zxing.ResultPoint
import com.journeyapps.barcodescanner.BarcodeCallback
import com.journeyapps.barcodescanner.BarcodeResult
import com.journeyapps.barcodescanner.BarcodeView
import com.journeyapps.barcodescanner.CameraPreview
import com.journeyapps.barcodescanner.DefaultDecoderFactory
import com.journeyapps.barcodescanner.camera.CameraSettings
import com.journeyapps.barcodescanner.camera.CenterCropStrategy
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Custom full-screen QR scanner matching the reference overlay geometry:
 * fast continuous autofocus, aligned decode crop, tap-to-focus, torch toggle,
 * and multi-scale gallery QR image decoding.
 */
@Suppress("DEPRECATION")
class QrScannerActivity : AppCompatActivity() {

    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var rearmJob: Job? = null
    private var galleryJob: Job? = null
    private var torchEnabled = false
    private var handledResult = false

    private lateinit var barcodeView: BarcodeView
    private lateinit var overlayView: QrScannerOverlayView
    private lateinit var topBar: LinearLayout
    private lateinit var bottomFooter: LinearLayout
    private lateinit var torchBtn: FrameLayout
    private lateinit var torchIcon: ImageView

    private val galleryPicker = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) decodeQrFromUri(uri)
    }

    private val scanCallback = object : BarcodeCallback {
        override fun barcodeResult(result: BarcodeResult?) {
            val text = result?.text?.trim().orEmpty()
            if (text.isEmpty() || handledResult) return

            if (Config.parsePairingData(text) != null) {
                deliverQrResult(text)
            } else {
                Toast.makeText(
                    this@QrScannerActivity,
                    "Not a FinDos pairing QR code",
                    Toast.LENGTH_SHORT,
                ).show()
                rearmJob?.cancel()
                rearmJob = uiScope.launch {
                    delay(1_200)
                    if (!handledResult && !isFinishing) armScanner()
                }
            }
        }

        override fun possibleResultPoints(resultPoints: MutableList<ResultPoint>?) = Unit
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        buildUi()
        armScanner()
    }

    override fun onResume() {
        super.onResume()
        if (!handledResult) {
            barcodeView.resume()
        }
    }

    override fun onPause() {
        super.onPause()
        rearmJob?.cancel()
        if (torchEnabled) {
            torchEnabled = false
            runCatching { barcodeView.setTorch(false) }
            updateTorchUi()
        }
        barcodeView.pause()
    }

    override fun onDestroy() {
        rearmJob?.cancel()
        galleryJob?.cancel()
        uiScope.cancel()
        super.onDestroy()
    }

    private fun buildUi() {
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B1018"))
        }

        overlayView = QrScannerOverlayView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }

        // 1. Edge-to-edge live camera preview aligned directly with the visual cutout window.
        val scannerHints = mapOf(
            DecodeHintType.TRY_HARDER to true,
            DecodeHintType.CHARACTER_SET to "UTF-8",
        )
        barcodeView = object : BarcodeView(this@QrScannerActivity) {
            override fun calculateFramingRect(container: Rect, surface: Rect): Rect {
                val intersection = Rect(container)
                intersection.intersect(surface)

                val cutout = Rect()
                overlayView.computeCutoutRect(container.width(), container.height(), cutout)
                if (!cutout.isEmpty) {
                    // Pad slightly beyond the visual corners so edge-aligned QR codes never clip.
                    val pad = (cutout.width() * 0.14f).toInt()
                    cutout.inset(-pad, -pad)
                    if (cutout.intersect(intersection)) {
                        return cutout
                    }
                }
                return super.calculateFramingRect(container, surface)
            }
        }.apply {
            cameraSettings = CameraSettings().apply {
                isContinuousFocusEnabled = true
                isAutoFocusEnabled = true
                isBarcodeSceneModeEnabled = true
            }
            // scanType = 2 enables MixedDecoder (alternating normal & dark-mode/inverted QR scans).
            decoderFactory = DefaultDecoderFactory(
                listOf(BarcodeFormat.QR_CODE),
                scannerHints,
                "UTF-8",
                2,
            )
            previewScalingStrategy = CenterCropStrategy()
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            addStateListener(object : CameraPreview.StateListener {
                override fun previewSized() = Unit
                override fun previewStarted() {
                    configureCenterFocusAndMetering()
                }
                override fun previewStopped() = Unit
                override fun cameraClosed() = Unit
                override fun cameraError(error: Exception?) {
                    Toast.makeText(
                        this@QrScannerActivity,
                        "Camera unavailable — tap upload icon above to choose a QR image",
                        Toast.LENGTH_LONG,
                    ).show()
                }
            })
        }
        root.addView(barcodeView)

        // Tap anywhere on viewfinder overlay to trigger instant focus in the scan zone.
        overlayView.setOnTouchListener { _, event ->
            if (event.action == MotionEvent.ACTION_UP) {
                triggerTapFocus()
            }
            true
        }
        root.addView(overlayView)

        // 3. Top action bar: back left, flashlight + upload gallery right
        topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP,
            )
        }

        val backBtn = makeActionIconButton(R.drawable.ic_back, "Back") {
            finish()
        }
        topBar.addView(backBtn)

        topBar.addView(
            android.view.View(this).apply {
                layoutParams = LinearLayout.LayoutParams(0, 0, 1f)
            },
        )

        torchIcon = ImageView(this).apply {
            setImageResource(R.drawable.ic_torch_bulb)
            setColorFilter(Color.parseColor("#F8FAFC"))
            layoutParams = FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER)
        }
        torchBtn = FrameLayout(this).apply {
            contentDescription = "Toggle flashlight"
            layoutParams = LinearLayout.LayoutParams(dp(44), dp(44)).apply { marginEnd = dp(6) }
            addView(torchIcon)
            setOnClickListener { toggleTorch() }
        }
        updateTorchUi()
        topBar.addView(torchBtn)

        val uploadBtn = makeActionIconButton(R.drawable.ic_upload, "Upload QR from gallery") {
            galleryPicker.launch("image/*")
        }
        topBar.addView(uploadBtn)
        root.addView(topBar)

        // 4. Bottom branding + hint section
        bottomFooter = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM,
            )
        }

        val brandRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        brandRow.addView(
            FrameLayout(this).apply {
                background = roundedBox(Color.parseColor("#10B981"), 6f)
                layoutParams = LinearLayout.LayoutParams(dp(20), dp(20)).apply { marginEnd = dp(7) }
                addView(
                    ImageView(this@QrScannerActivity).apply {
                        setImageResource(R.drawable.ic_rupee)
                        setColorFilter(Color.parseColor("#052E16"))
                        val p = dp(3)
                        setPadding(p, p, p, p)
                    },
                )
            },
        )
        brandRow.addView(
            TextView(this).apply {
                text = "FinDos"
                textSize = 15.5f
                setTypeface(null, Typeface.BOLD)
                setTextColor(Color.parseColor("#F8FAFC"))
            },
        )
        brandRow.addView(
            TextView(this).apply {
                text = "SYNC"
                textSize = 9.5f
                setTypeface(null, Typeface.BOLD)
                setTextColor(Color.parseColor("#10B981"))
                background = roundedBox(Color.parseColor("#0E2E24"), 99f, Color.parseColor("#124E3B"))
                setPadding(dp(7), dp(2), dp(7), dp(2))
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { marginStart = dp(8) }
            },
        )
        bottomFooter.addView(brandRow)

        bottomFooter.addView(
            TextView(this).apply {
                text = "Scan your FinDos QR code to connect"
                textSize = 13.5f
                setTextColor(Color.parseColor("#F8FAFC"))
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { topMargin = dp(10) }
            },
        )

        bottomFooter.addView(
            TextView(this).apply {
                text = "GPay  ·  PhonePe  ·  Paytm  ·  Bank SMS"
                textSize = 11.5f
                setTextColor(Color.parseColor("#B8CBD5E1"))
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { topMargin = dp(12) }
            },
        )
        root.addView(bottomFooter)

        setContentView(root)

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val sys = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            overlayView.topInsetPx = sys.top
            overlayView.bottomInsetPx = sys.bottom
            topBar.setPadding(dp(12), sys.top + dp(10), dp(12), dp(8))
            bottomFooter.setPadding(dp(24), dp(8), dp(24), sys.bottom + dp(28))
            barcodeView.requestLayout()
            insets
        }
    }

    private fun configureCenterFocusAndMetering() {
        barcodeView.changeCameraParameters { params ->
            val focusArea = Camera.Area(Rect(-350, -350, 350, 350), 900)
            if (params.maxNumFocusAreas > 0) {
                params.focusAreas = listOf(focusArea)
            }
            if (params.maxNumMeteringAreas > 0) {
                params.meteringAreas = listOf(focusArea)
            }
            val modes = params.supportedFocusModes
            if (modes != null) {
                when {
                    modes.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE) ->
                        params.focusMode = Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE
                    modes.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_VIDEO) ->
                        params.focusMode = Camera.Parameters.FOCUS_MODE_CONTINUOUS_VIDEO
                }
            }
            params
        }
    }

    private fun triggerTapFocus() {
        runCatching { configureCenterFocusAndMetering() }
    }

    private fun makeActionIconButton(iconRes: Int, description: String, onClick: () -> Unit): FrameLayout {
        return FrameLayout(this).apply {
            contentDescription = description
            layoutParams = LinearLayout.LayoutParams(dp(44), dp(44))
            addView(
                ImageView(this@QrScannerActivity).apply {
                    setImageResource(iconRes)
                    setColorFilter(Color.parseColor("#F8FAFC"))
                    layoutParams = FrameLayout.LayoutParams(dp(23), dp(23), Gravity.CENTER)
                },
            )
            setOnClickListener { onClick() }
        }
    }

    private fun armScanner() {
        barcodeView.decodeSingle(scanCallback)
    }

    private fun toggleTorch() {
        if (!packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)) {
            Toast.makeText(this, "Flashlight unavailable on this device", Toast.LENGTH_SHORT).show()
            return
        }
        torchEnabled = !torchEnabled
        barcodeView.setTorch(torchEnabled)
        updateTorchUi()
    }

    private fun updateTorchUi() {
        if (torchEnabled) {
            torchBtn.background = roundedBox(Color.parseColor("#3310B981"), 99f, Color.parseColor("#10B981"))
            torchIcon.setColorFilter(Color.parseColor("#10B981"))
        } else {
            torchBtn.background = null
            torchIcon.setColorFilter(Color.parseColor("#F8FAFC"))
        }
    }

    private fun decodeQrFromUri(uri: Uri) {
        galleryJob?.cancel()
        galleryJob = uiScope.launch {
            val decoded = withContext(Dispatchers.IO) { QrImageDecoder.decodeFromUri(this@QrScannerActivity, uri) }
            if (decoded == null) {
                Toast.makeText(
                    this@QrScannerActivity,
                    "No QR code found in selected image",
                    Toast.LENGTH_SHORT,
                ).show()
                return@launch
            }
            if (Config.parsePairingData(decoded) == null) {
                Toast.makeText(
                    this@QrScannerActivity,
                    "Selected image is not a FinDos pairing QR code",
                    Toast.LENGTH_SHORT,
                ).show()
                return@launch
            }
            deliverQrResult(decoded)
        }
    }

    private fun deliverQrResult(text: String) {
        if (handledResult) return
        handledResult = true
        rearmJob?.cancel()
        if (torchEnabled) {
            torchEnabled = false
            runCatching { barcodeView.setTorch(false) }
        }
        barcodeView.pause()
        setResult(RESULT_OK, Intent().putExtra(EXTRA_QR_TEXT, text))
        finish()
    }

    private fun roundedBox(
        fillColor: Int,
        radiusDp: Float,
        strokeColor: Int? = null,
        strokeDp: Int = 1,
    ): GradientDrawable = GradientDrawable().apply {
        setColor(fillColor)
        cornerRadius = radiusDp * resources.displayMetrics.density
        if (strokeColor != null) setStroke((strokeDp * resources.displayMetrics.density).toInt(), strokeColor)
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    companion object {
        const val EXTRA_QR_TEXT = "extra_qr_text"
    }
}
