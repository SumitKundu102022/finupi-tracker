package com.findos.forwarder

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.work.WorkManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : AppCompatActivity() {

    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var testJob: Job? = null
    private var activeTab = 0 // 0 = Setup, 1 = Forwarded

    // Palette matching the dark FlutterFlow FinDos design
    private val cBg = Color.parseColor("#0B1018")
    private val cCard = Color.parseColor("#131A24")
    private val cInputBg = Color.parseColor("#0F1620")
    private val cIconBox = Color.parseColor("#18212E")
    private val cBorder = Color.parseColor("#1F2A38")
    private val cInputBorder = Color.parseColor("#243142")
    private val cEmerald = Color.parseColor("#10B981")
    private val cEmeraldMuted = Color.parseColor("#124E3B")
    private val cEmeraldDarkText = Color.parseColor("#052E16")
    private val cEmeraldBadgeBg = Color.parseColor("#0E2E24")
    private val cRed = Color.parseColor("#EF4444")
    private val cRedText = Color.parseColor("#F87171")
    private val cRedBg = Color.parseColor("#2A161B")
    private val cRedBorder = Color.parseColor("#4C1D24")
    private val cAmber = Color.parseColor("#F59E0B")
    private val cAmberBg = Color.parseColor("#282112")
    private val cTextPrimary = Color.parseColor("#F8FAFC")
    private val cTextSecondary = Color.parseColor("#94A3B8")
    private val cTextMuted = Color.parseColor("#64748B")
    private val cBtnDark = Color.parseColor("#161E29")

    // Views updated dynamically
    private lateinit var setupScroll: ScrollView
    private lateinit var forwardedScroll: ScrollView
    private lateinit var forwardedList: LinearLayout
    private lateinit var forwardedEmpty: TextView
    private lateinit var clearHistoryBtn: TextView
    private lateinit var moneyInText: TextView
    private lateinit var moneyOutText: TextView

    private lateinit var actionBadge: TextView
    private lateinit var connDot: View
    private lateinit var connValue: TextView
    private lateinit var lastFwdValue: TextView
    private lateinit var lastFwdSub: TextView
    private lateinit var todayValue: TextView

    private lateinit var bellIconBox: FrameLayout
    private lateinit var bellIconImg: ImageView
    private lateinit var permBadge: TextView
    private lateinit var grantBtn: LinearLayout
    private lateinit var grantBtnText: TextView
    private lateinit var smsIconBox: FrameLayout
    private lateinit var smsIconImg: ImageView
    private lateinit var smsBadge: TextView
    private lateinit var smsActionBtn: LinearLayout
    private lateinit var smsActionBtnText: TextView
    private lateinit var batIconBox: FrameLayout
    private lateinit var batIconImg: ImageView
    private lateinit var batteryConfigureBtn: TextView

    private lateinit var linkedEmailText: TextView
    private lateinit var linkedDeviceText: TextView
    private lateinit var linkedModeBadge: TextView
    private lateinit var testBtn: LinearLayout
    private lateinit var testBtnText: TextView
    private lateinit var testResultText: TextView
    private lateinit var disconnectBtn: LinearLayout
    private lateinit var disconnectBtnText: TextView

    private lateinit var tabSetupIndicator: View
    private lateinit var tabSetupIcon: ImageView
    private lateinit var tabSetupText: TextView
    private lateinit var tabFwdIndicator: View
    private lateinit var tabFwdIcon: ImageView
    private lateinit var tabFwdText: TextView

    private val qrLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode != RESULT_OK) return@registerForActivityResult
        val contents = result.data?.getStringExtra(QrScannerActivity.EXTRA_QR_TEXT) ?: return@registerForActivityResult
        applyPairingPayload(contents)
    }

    private val cameraPermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            launchQrScanner()
        } else {
            Toast.makeText(this, "Camera permission is needed to scan QR codes", Toast.LENGTH_SHORT).show()
        }
    }

    private val smsPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { grants ->
        refreshStatus()
        if (grants[Manifest.permission.READ_SMS] == true) {
            triggerSmsInboxSync(showToast = true)
        } else {
            Toast.makeText(this, "SMS backup stays optional. You can still tap Share Receipt below.", Toast.LENGTH_LONG).show()
        }
    }

    private val receiptPickerLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            startActivity(
                Intent(this, ShareReceiptActivity::class.java).apply {
                    putExtra(ShareReceiptActivity.EXTRA_RECEIPT_URI, uri)
                },
            )
        }
    }

    private val prefsListener = SharedPreferences.OnSharedPreferenceChangeListener { _, _ ->
        runOnUiThread {
            refreshStatus()
            refreshForwardedList()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val hasPairingLink = intent?.data?.let { it.scheme == "findos" && it.host == "pair" } == true
        if (!TokenManager.hasLinkedSession(this) && !hasPairingLink) {
            redirectToAuth(startAtSignIn = false)
            return
        }

        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = cBg
        window.navigationBarColor = cBg
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        buildUi()
        window.setBackgroundDrawable(ColorDrawable(cBg))
        handlePairingIntent(intent)

        uiScope.launch {
            AuthSessionBus.revokedEvents.collect {
                if (!isFinishing && !isDestroyed) {
                    redirectToAuth(startAtSignIn = true)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handlePairingIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        val hasPairingLink = intent?.data?.let { it.scheme == "findos" && it.host == "pair" } == true
        if (!TokenManager.hasLinkedSession(this) && !hasPairingLink) {
            redirectToAuth(startAtSignIn = true)
            return
        }
        getSharedPreferences("findos_forwarder", Context.MODE_PRIVATE)
            .registerOnSharedPreferenceChangeListener(prefsListener)
        refreshStatus()
        DeviceStatusReporter.reportCurrentStateAsync(applicationContext)
        refreshForwardedList()
        if (SmsInboxSync.hasReadSmsPermission(this) && Config.isConfigured(this)) {
            triggerSmsInboxSync(showToast = false)
        }
    }

    override fun onPause() {
        super.onPause()
        getSharedPreferences("findos_forwarder", Context.MODE_PRIVATE)
            .unregisterOnSharedPreferenceChangeListener(prefsListener)
    }

    override fun onDestroy() {
        super.onDestroy()
        uiScope.cancel()
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()
    private fun dpF(v: Float): Float = v * resources.displayMetrics.density

    private fun roundedBox(
        fillColor: Int,
        radiusDp: Float,
        strokeColor: Int? = null,
        strokeDp: Int = 1,
    ): GradientDrawable = GradientDrawable().apply {
        setColor(fillColor)
        cornerRadius = dpF(radiusDp)
        if (strokeColor != null) setStroke(dp(strokeDp), strokeColor)
    }

    private fun buildUi() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(cBg)
        }

        val contentFrame = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f,
            )
        }

        setupScroll = buildSetupTab()
        forwardedScroll = buildForwardedTab().apply { visibility = View.GONE }

        contentFrame.addView(setupScroll)
        contentFrame.addView(forwardedScroll)
        root.addView(contentFrame)

        val navWrapper = buildBottomNav()
        root.addView(navWrapper)

        // Apply safe-area insets so status bar & bottom navigation bar never clip or misalign
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            contentFrame.setPadding(0, bars.top, 0, 0)
            navWrapper.setPadding(0, 0, 0, bars.bottom)
            insets
        }

        setContentView(root)
        updateTabVisuals()
        updateButtonStates()
    }

    private fun buildSetupTab(): ScrollView {
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(24))
        }

        // 1. Header
        container.addView(
            TextView(this).apply {
                text = "FinDos"
                textSize = 22f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextPrimary)
            },
        )

        // 2. Service Banner Row (Rupee brand icon + subtitle + Action needed pill)
        val bannerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(14), 0, dp(14))
        }
        val brandBadge = FrameLayout(this).apply {
            background = roundedBox(cEmerald, 10f)
            layoutParams = LinearLayout.LayoutParams(dp(36), dp(36))
            addView(
                ImageView(this@MainActivity).apply {
                    setImageResource(R.drawable.ic_rupee)
                    setColorFilter(cEmeraldDarkText)
                    val p = dp(7)
                    setPadding(p, p, p, p)
                },
            )
        }
        val bannerLabel = TextView(this).apply {
            text = "UPI & Bank Notification Sync"
            textSize = 13f
            setTextColor(cTextSecondary)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(10)
                marginEnd = dp(8)
            }
        }
        actionBadge = TextView(this).apply {
            text = "Action needed"
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setPadding(dp(10), dp(5), dp(10), dp(5))
        }
        bannerRow.addView(brandBadge)
        bannerRow.addView(bannerLabel)
        bannerRow.addView(actionBadge)
        container.addView(bannerRow)

        // 3. Connection Status Card
        val statusCard = makeCard()
        val metricsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(16), dp(16), dp(16), dp(14))
        }

        val col1 = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.1f)
        }
        col1.addView(mutedLabel("Connection"))
        val connRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(6), 0, 0)
        }
        connDot = View(this).apply {
            layoutParams = LinearLayout.LayoutParams(dp(8), dp(8)).apply { marginEnd = dp(6) }
        }
        connValue = TextView(this).apply {
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextPrimary)
        }
        connRow.addView(connDot)
        connRow.addView(connValue)
        col1.addView(connRow)

        val col2 = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.15f)
        }
        col2.addView(mutedLabel("Last forwarded"))
        lastFwdValue = TextView(this).apply {
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextPrimary)
            setPadding(0, dp(4), 0, 0)
        }
        lastFwdSub = TextView(this).apply {
            textSize = 11f
            setTextColor(cTextMuted)
        }
        col2.addView(lastFwdValue)
        col2.addView(lastFwdSub)

        val col3 = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 0.8f)
        }
        col3.addView(mutedLabel("Today"))
        todayValue = TextView(this).apply {
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextPrimary)
            setPadding(0, dp(4), 0, 0)
        }
        val todaySub = TextView(this).apply {
            text = "forwarded"
            textSize = 11f
            setTextColor(cTextMuted)
        }
        col3.addView(todayValue)
        col3.addView(todaySub)

        metricsRow.addView(col1)
        metricsRow.addView(col2)
        metricsRow.addView(col3)
        statusCard.addView(metricsRow)
        statusCard.addView(hairlineDivider())
        statusCard.addView(
            TextView(this).apply {
                text = "GPay · SuperPay · PhonePe · Bank SMS"
                textSize = 12f
                setTextColor(cTextMuted)
                setPadding(dp(16), dp(11), dp(16), dp(12))
            },
        )
        container.addView(statusCard, spaceBottom(20))

        // 4. Step 1 · Permissions
        container.addView(sectionHeader("1", "Permissions"), spaceBottom(10))

        val permCard = makeCard()
        val notifBlock = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(16), dp(16), dp(16))
        }
        val notifTop = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        bellIconBox = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(dp(38), dp(38))
        }
        bellIconImg = ImageView(this).apply {
            setImageResource(R.drawable.ic_bell)
            val p = dp(9)
            setPadding(p, p, p, p)
        }
        bellIconBox.addView(bellIconImg)

        val notifLabels = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(12)
                marginEnd = dp(8)
            }
        }
        notifLabels.addView(
            TextView(this).apply {
                text = "Notification access"
                textSize = 14f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextPrimary)
            },
        )
        notifLabels.addView(
            TextView(this).apply {
                text = "Lets FinDos read UPI and bank alerts"
                textSize = 12f
                setTextColor(cTextMuted)
            },
        )
        permBadge = TextView(this).apply {
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setPadding(dp(10), dp(4), dp(10), dp(4))
        }
        notifTop.addView(bellIconBox)
        notifTop.addView(notifLabels)
        notifTop.addView(permBadge)
        notifBlock.addView(notifTop)

        grantBtnText = TextView(this).apply {
            text = "Grant access"
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cEmeraldDarkText)
        }
        grantBtn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = roundedBox(cEmerald, 12f)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(46)).apply {
                topMargin = dp(14)
            }
            addView(
                ImageView(this@MainActivity).apply {
                    setImageResource(R.drawable.ic_bell)
                    setColorFilter(cEmeraldDarkText)
                    layoutParams = LinearLayout.LayoutParams(dp(18), dp(18)).apply { marginEnd = dp(8) }
                },
            )
            addView(grantBtnText)
            setOnClickListener { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
        }
        notifBlock.addView(grantBtn)
        permCard.addView(notifBlock)
        permCard.addView(hairlineDivider())

        val smsBlock = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
        }
        val smsTop = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        smsIconBox = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(dp(38), dp(38))
        }
        smsIconImg = ImageView(this).apply {
            setImageResource(R.drawable.ic_sms)
            val p = dp(9)
            setPadding(p, p, p, p)
        }
        smsIconBox.addView(smsIconImg)

        val smsLabels = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(12)
                marginEnd = dp(8)
            }
        }
        smsLabels.addView(
            TextView(this).apply {
                text = "Missed SMS backup"
                textSize = 14f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextPrimary)
            },
        )
        smsLabels.addView(
            TextView(this).apply {
                text = "Catches bank debit SMS if status-bar notifications are muted"
                textSize = 12f
                setTextColor(cTextMuted)
            },
        )
        smsBadge = TextView(this).apply {
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setPadding(dp(10), dp(4), dp(10), dp(4))
        }
        smsTop.addView(smsIconBox)
        smsTop.addView(smsLabels)
        smsTop.addView(smsBadge)
        smsBlock.addView(smsTop)

        smsActionBtnText = TextView(this).apply {
            text = "Enable SMS backup"
            textSize = 13f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextPrimary)
        }
        smsActionBtn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = roundedBox(cBtnDark, 12f, cBorder)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(42)).apply {
                topMargin = dp(12)
            }
            addView(
                ImageView(this@MainActivity).apply {
                    setImageResource(R.drawable.ic_sms)
                    setColorFilter(cEmerald)
                    layoutParams = LinearLayout.LayoutParams(dp(16), dp(16)).apply { marginEnd = dp(8) }
                },
            )
            addView(smsActionBtnText)
            setOnClickListener { handleSmsBackupAction() }
        }
        smsBlock.addView(smsActionBtn)

        permCard.addView(smsBlock)
        permCard.addView(hairlineDivider())

        val receiptBlock = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
        }
        val receiptTop = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val receiptIconBox = FrameLayout(this).apply {
            background = roundedBox(cEmeraldBadgeBg, 10f)
            layoutParams = LinearLayout.LayoutParams(dp(38), dp(38))
            addView(
                ImageView(this@MainActivity).apply {
                    setImageResource(R.drawable.ic_upload)
                    setColorFilter(cEmerald)
                    val p = dp(9)
                    setPadding(p, p, p, p)
                },
            )
        }
        val receiptLabels = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(12)
                marginEnd = dp(8)
            }
            addView(
                TextView(this@MainActivity).apply {
                    text = "Share Receipt"
                    textSize = 14f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(cTextPrimary)
                },
            )
            addView(
                TextView(this@MainActivity).apply {
                    text = "Upload green-tick screenshots or PDF statements (UPI Lite / missed SMS)"
                    textSize = 12f
                    setTextColor(cTextMuted)
                },
            )
        }
        val receiptBadge = TextView(this).apply {
            text = "Offline OCR"
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cEmerald)
            background = roundedBox(cEmeraldBadgeBg, 99f, Color.parseColor("#164E3B"))
            setPadding(dp(10), dp(4), dp(10), dp(4))
        }
        receiptTop.addView(receiptIconBox)
        receiptTop.addView(receiptLabels)
        receiptTop.addView(receiptBadge)
        receiptBlock.addView(receiptTop)

        val shareReceiptBtn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = roundedBox(cEmeraldBadgeBg, 12f, cEmeraldMuted)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(44)).apply {
                topMargin = dp(12)
            }
            addView(
                ImageView(this@MainActivity).apply {
                    setImageResource(R.drawable.ic_upload)
                    setColorFilter(cEmerald)
                    layoutParams = LinearLayout.LayoutParams(dp(17), dp(17)).apply { marginEnd = dp(8) }
                },
            )
            addView(
                TextView(this@MainActivity).apply {
                    text = "Share Receipt"
                    textSize = 13.5f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(cEmerald)
                },
            )
            setOnClickListener { receiptPickerLauncher.launch(arrayOf("image/*", "application/pdf")) }
        }
        receiptBlock.addView(shareReceiptBtn)

        receiptBlock.addView(
            TextView(this).apply {
                text = "Or tap Share -> Log to FinDos directly from GPay, PhonePe, Paytm, or Super.money."
                textSize = 11f
                setTextColor(cTextSecondary)
                setPadding(0, dp(8), 0, 0)
            },
        )

        permCard.addView(receiptBlock)
        permCard.addView(hairlineDivider())

        val batteryRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            setOnClickListener { openBatterySettings() }
        }
        val batIconBox = FrameLayout(this).apply {
            background = roundedBox(cAmberBg, 10f)
            layoutParams = LinearLayout.LayoutParams(dp(38), dp(38))
            batIconImg = ImageView(this@MainActivity).apply {
                setImageResource(R.drawable.ic_battery)
                setColorFilter(cAmber)
                val p = dp(9)
                setPadding(p, p, p, p)
            }
            addView(batIconImg)
        }
        this.batIconBox = batIconBox
        val batLabels = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(12)
                marginEnd = dp(8)
            }
        }
        batLabels.addView(
            TextView(this).apply {
                text = "Battery optimization"
                textSize = 14f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextPrimary)
            },
        )
        batLabels.addView(
            TextView(this).apply {
                text = "Prevents Android from pausing background sync"
                textSize = 12f
                setTextColor(cTextMuted)
            },
        )
        batteryConfigureBtn = TextView(this).apply {
            text = "Configure ›"
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cAmber)
            background = roundedBox(cAmberBg, 99f, Color.parseColor("#523C14"))
            setPadding(dp(10), dp(4), dp(10), dp(4))
            setOnClickListener { openBatterySettings() }
        }
        batteryRow.addView(batIconBox)
        batteryRow.addView(batLabels)
        batteryRow.addView(batteryConfigureBtn)
        permCard.addView(batteryRow)
        container.addView(permCard, spaceBottom(20))

        // 5. Step 2 · Linked Account & Sync Status
        container.addView(sectionHeader("2", "Linked account"), spaceBottom(10))

        val connectCard = makeCard().apply {
            setPadding(dp(16), dp(16), dp(16), dp(16))
        }

        val accountRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val acctIconBox = FrameLayout(this).apply {
            background = roundedBox(cEmeraldBadgeBg, 10f)
            layoutParams = LinearLayout.LayoutParams(dp(38), dp(38))
            addView(
                ImageView(this@MainActivity).apply {
                    setImageResource(R.drawable.ic_mail)
                    setColorFilter(cEmerald)
                    val p = dp(9)
                    setPadding(p, p, p, p)
                },
            )
        }
        val acctLabels = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(12)
                marginEnd = dp(8)
            }
        }
        linkedEmailText = TextView(this).apply {
            text = "Not linked"
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextPrimary)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        linkedDeviceText = TextView(this).apply {
            text = ApiClient.deviceDisplayName()
            textSize = 12f
            setTextColor(cTextMuted)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        acctLabels.addView(linkedEmailText)
        acctLabels.addView(linkedDeviceText)

        linkedModeBadge = TextView(this).apply {
            text = "Linked"
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cEmerald)
            background = roundedBox(cEmeraldBadgeBg, 99f, Color.parseColor("#164E3B"))
            setPadding(dp(10), dp(4), dp(10), dp(4))
        }
        accountRow.addView(acctIconBox)
        accountRow.addView(acctLabels)
        accountRow.addView(linkedModeBadge)
        connectCard.addView(accountRow, spaceBottom(12))

        connectCard.addView(
            TextView(this).apply {
                text = "Device credentials are stored hardware-encrypted via Android Keystore and can be revoked anytime from the web dashboard."
                textSize = 12f
                setTextColor(cTextSecondary)
            },
            spaceBottom(14),
        )

        val btnRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        testBtnText = TextView(this).apply {
            text = "Test connection"
            textSize = 13.5f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextPrimary)
        }
        testBtn = LinearLayout(this).apply {
            gravity = Gravity.CENTER
            background = roundedBox(cBtnDark, 12f, cInputBorder)
            layoutParams = LinearLayout.LayoutParams(0, dp(44), 1f).apply { marginEnd = dp(6) }
            addView(testBtnText)
            setOnClickListener { runConnectionTest() }
        }

        val qrBtn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = roundedBox(cEmerald, 12f)
            layoutParams = LinearLayout.LayoutParams(0, dp(44), 1f).apply { marginStart = dp(6) }
            addView(
                ImageView(this@MainActivity).apply {
                    setImageResource(R.drawable.ic_qr)
                    setColorFilter(cEmeraldDarkText)
                    layoutParams = LinearLayout.LayoutParams(dp(16), dp(16)).apply { marginEnd = dp(6) }
                },
            )
            addView(
                TextView(this@MainActivity).apply {
                    text = "Scan QR"
                    textSize = 13.5f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(cEmeraldDarkText)
                },
            )
            setOnClickListener { startQrFlow() }
        }

        btnRow.addView(testBtn)
        btnRow.addView(qrBtn)
        connectCard.addView(btnRow)

        testResultText = TextView(this).apply {
            textSize = 12.5f
            visibility = View.GONE
            setPadding(0, dp(10), 0, 0)
        }
        connectCard.addView(testResultText)
        container.addView(connectCard, spaceBottom(14))

        // 6. Disconnect / Unlink Account button (above Private by design)
        disconnectBtnText = TextView(this).apply {
            text = "Disconnect / Unlink Account"
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cRedText)
        }
        disconnectBtn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = roundedBox(cRedBg, 12f, cRedBorder)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(46)).apply {
                bottomMargin = dp(14)
            }
            addView(disconnectBtnText)
            setOnClickListener { disconnectDashboard() }
        }
        container.addView(disconnectBtn)

        // 7. Bottom Privacy Notice Card
        val privacyCard = makeCard().apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
        }
        privacyCard.addView(
            ImageView(this).apply {
                setImageResource(R.drawable.ic_shield_check)
                setColorFilter(cEmerald)
                layoutParams = LinearLayout.LayoutParams(dp(20), dp(20)).apply {
                    topMargin = dp(2)
                    marginEnd = dp(12)
                }
            },
        )
        val privBody = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        privBody.addView(
            TextView(this).apply {
                text = "Private by design"
                textSize = 13.5f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextPrimary)
            },
        )
        privBody.addView(
            TextView(this).apply {
                text = "OTP and PIN alerts are filtered on this phone and never forward anywhere. Only UPI and bank transaction alerts are synced."
                textSize = 12f
                setTextColor(cTextSecondary)
                setPadding(0, dp(3), 0, 0)
            },
        )
        privacyCard.addView(privBody)
        container.addView(privacyCard)

        return ScrollView(this).apply {
            isVerticalScrollBarEnabled = false
            addView(container)
        }
    }

    private fun buildForwardedTab(): ScrollView {
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(24))
        }

        // Header
        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, dp(16))
        }
        headerRow.addView(
            TextView(this).apply {
                text = "Forwarded"
                textSize = 20f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextPrimary)
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            },
        )
        clearHistoryBtn = TextView(this).apply {
            text = "Clear"
            textSize = 12.5f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextSecondary)
            setPadding(dp(10), dp(4), dp(4), dp(4))
            visibility = View.GONE
            setOnClickListener {
                Config.clearForwardLogs(this@MainActivity)
                refreshForwardedList()
            }
        }
        headerRow.addView(clearHistoryBtn)
        container.addView(headerRow)

        // Money In | Money Out Summary Card (matches screenshot 2)
        val summaryCard = makeCard().apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
        }

        val inCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        inCol.addView(mutedLabel("Money Received"))
        moneyInText = TextView(this).apply {
            text = "₹0.00"
            textSize = 20f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cEmerald)
            setPadding(0, dp(4), 0, 0)
        }
        inCol.addView(moneyInText)

        val verticalSep = View(this).apply {
            setBackgroundColor(cBorder)
            layoutParams = LinearLayout.LayoutParams(dp(1), dp(40)).apply {
                marginStart = dp(12)
                marginEnd = dp(16)
            }
        }

        val outCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        outCol.addView(mutedLabel("Money Debited"))
        moneyOutText = TextView(this).apply {
            text = "₹0.00"
            textSize = 20f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextPrimary)
            setPadding(0, dp(4), 0, 0)
        }
        outCol.addView(moneyOutText)

        summaryCard.addView(inCol)
        summaryCard.addView(verticalSep)
        summaryCard.addView(outCol)
        container.addView(summaryCard, spaceBottom(10))

        forwardedEmpty = TextView(this).apply {
            text = "No alerts forwarded yet. Once notification access is granted, UPI and bank alerts show up here."
            textSize = 13f
            setTextColor(cTextMuted)
            setPadding(dp(2), dp(8), dp(2), 0)
        }
        container.addView(forwardedEmpty)

        forwardedList = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        container.addView(forwardedList)

        return ScrollView(this).apply {
            isVerticalScrollBarEnabled = false
            addView(container)
        }
    }

    private fun buildBottomNav(): LinearLayout {
        val navWrapper = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(cBg)
        }
        navWrapper.addView(hairlineDivider())

        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(64))
        }

        // Tab 0: Setup (FrameLayout keeps indicator top-aligned & icon+label perfectly centered)
        val tab0 = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f)
            setOnClickListener {
                activeTab = 0
                updateTabVisuals()
            }
        }
        tabSetupIndicator = View(this).apply {
            layoutParams = FrameLayout.LayoutParams(dp(28), dp(3), Gravity.TOP or Gravity.CENTER_HORIZONTAL)
        }
        val tab0Stack = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }
        tabSetupIcon = ImageView(this).apply {
            setImageResource(R.drawable.ic_shield_check)
            layoutParams = LinearLayout.LayoutParams(dp(22), dp(22))
        }
        tabSetupText = TextView(this).apply {
            text = "Setup"
            textSize = 11.5f
            gravity = Gravity.CENTER
            setPadding(0, dp(4), 0, 0)
        }
        tab0Stack.addView(tabSetupIcon)
        tab0Stack.addView(tabSetupText)
        tab0.addView(tabSetupIndicator)
        tab0.addView(tab0Stack)

        // Tab 1: Forwarded
        val tab1 = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f)
            setOnClickListener {
                activeTab = 1
                refreshForwardedList()
                updateTabVisuals()
            }
        }
        tabFwdIndicator = View(this).apply {
            layoutParams = FrameLayout.LayoutParams(dp(28), dp(3), Gravity.TOP or Gravity.CENTER_HORIZONTAL)
        }
        val tab1Stack = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }
        tabFwdIcon = ImageView(this).apply {
            setImageResource(R.drawable.ic_history)
            layoutParams = LinearLayout.LayoutParams(dp(22), dp(22))
        }
        tabFwdText = TextView(this).apply {
            text = "Forwarded"
            textSize = 11.5f
            gravity = Gravity.CENTER
            setPadding(0, dp(4), 0, 0)
        }
        tab1Stack.addView(tabFwdIcon)
        tab1Stack.addView(tabFwdText)
        tab1.addView(tabFwdIndicator)
        tab1.addView(tab1Stack)

        bar.addView(tab0)
        bar.addView(tab1)
        navWrapper.addView(bar)
        return navWrapper
    }

    private fun updateTabVisuals() {
        val setupActive = activeTab == 0
        setupScroll.visibility = if (setupActive) View.VISIBLE else View.GONE
        forwardedScroll.visibility = if (setupActive) View.GONE else View.VISIBLE

        tabSetupIndicator.setBackgroundColor(if (setupActive) cEmerald else Color.TRANSPARENT)
        tabSetupIcon.setColorFilter(if (setupActive) cEmerald else cTextMuted)
        tabSetupText.setTextColor(if (setupActive) cEmerald else cTextMuted)

        tabFwdIndicator.setBackgroundColor(if (!setupActive) cEmerald else Color.TRANSPARENT)
        tabFwdIcon.setColorFilter(if (!setupActive) cEmerald else cTextMuted)
        tabFwdText.setTextColor(if (!setupActive) cEmerald else cTextMuted)
    }

    private fun makeCard(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = roundedBox(cCard, 16f, cBorder)
    }

    private fun hairlineDivider(): View = View(this).apply {
        setBackgroundColor(cBorder)
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1))
    }

    private fun spaceBottom(bottomDp: Int): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(bottomDp)
        }

    private fun mutedLabel(textStr: String): TextView = TextView(this).apply {
        text = textStr
        textSize = 11.5f
        setTextColor(cTextMuted)
    }

    private fun fieldLabel(textStr: String): TextView = TextView(this).apply {
        text = textStr
        textSize = 12.5f
        setTypeface(null, Typeface.BOLD)
        setTextColor(Color.parseColor("#CBD5E1"))
        setPadding(0, 0, 0, dp(6))
    }

    private fun sectionHeader(num: String, label: String): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        addView(
            TextView(this@MainActivity).apply {
                text = num
                textSize = 11f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextSecondary)
                gravity = Gravity.CENTER
                background = roundedBox(Color.parseColor("#1E293B"), 99f)
                layoutParams = LinearLayout.LayoutParams(dp(22), dp(22)).apply { marginEnd = dp(8) }
            },
        )
        addView(
            TextView(this@MainActivity).apply {
                text = label
                textSize = 14f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextPrimary)
            },
        )
    }

    private fun updateButtonStates() {
        val linked = TokenManager.hasLinkedSession(this)
        val accountMode = TokenManager.isAccountLinked(this)
        testBtnText.setTextColor(if (linked) cTextPrimary else cTextMuted)
        disconnectBtn.isEnabled = linked
        disconnectBtn.background = roundedBox(
            if (linked) cRedBg else cBtnDark,
            12f,
            if (linked) cRedBorder else cInputBorder,
        )
        disconnectBtnText.setTextColor(if (linked) cRedText else cTextMuted)
        disconnectBtnText.text = if (accountMode) "Disconnect / Unlink Account" else "Disconnect"
    }

    private fun disconnectDashboard() {
        val prevUrl = TokenManager.serverUrl(this)
        val prevAccess = TokenManager.accessToken(this)
        val prevRefresh = TokenManager.refreshToken(this)
        val prevKey = TokenManager.deviceKey(this)
        val deviceId = TokenManager.deviceId(this)

        testJob?.cancel()
        testJob = null
        testBtn.isEnabled = true
        WorkManager.getInstance(this).cancelAllWork()
        TokenManager.clearSession(this)
        DeviceStatusReporter.markConfigChanged(this)
        DeviceStatusReporter.reportUnlinkAsync(
            ctx = applicationContext,
            prevUrl = prevUrl,
            prevAccess = prevAccess,
            prevRefresh = prevRefresh,
            prevDeviceKey = prevKey,
            deviceId = deviceId,
        )
        Toast.makeText(this, "Account unlinked from this device", Toast.LENGTH_SHORT).show()
        redirectToAuth(startAtSignIn = true)
    }

    private fun redirectToAuth(startAtSignIn: Boolean) {
        startActivity(
            Intent(this, AuthActivity::class.java).apply {
                putExtra(AuthActivity.EXTRA_START_AT_SIGNIN, startAtSignIn)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
            },
        )
        finish()
    }

    private fun refreshStatus() {
        val granted = DeviceStatusReporter.isNotificationGranted(this)
        val smsGranted = SmsInboxSync.hasReadSmsPermission(this)
        val batIgnored = runCatching {
            getSystemService(PowerManager::class.java)?.isIgnoringBatteryOptimizations(packageName) == true
        }.getOrDefault(false)
        val configured = Config.isConfigured(this)
        val active = granted && configured

        if (smsGranted) {
            smsIconBox.background = roundedBox(cEmeraldBadgeBg, 10f)
            smsIconImg.setColorFilter(cEmerald)
            smsBadge.text = "Enabled"
            smsBadge.setTextColor(cEmerald)
            smsBadge.background = roundedBox(cEmeraldBadgeBg, 99f, Color.parseColor("#164E3B"))
            smsActionBtnText.text = "Sync missed SMS (last 24h)"
        } else {
            smsIconBox.background = roundedBox(cAmberBg, 10f)
            smsIconImg.setColorFilter(cAmber)
            smsBadge.text = "Optional"
            smsBadge.setTextColor(cAmber)
            smsBadge.background = roundedBox(cAmberBg, 99f, Color.parseColor("#523C14"))
            smsActionBtnText.text = "Enable SMS backup"
        }

        if (batIgnored) {
            batIconBox.background = roundedBox(cEmeraldBadgeBg, 10f)
            batIconImg.setColorFilter(cEmerald)
            batteryConfigureBtn.setTextColor(cEmerald)
            batteryConfigureBtn.background = roundedBox(cEmeraldBadgeBg, 99f, Color.parseColor("#164E3B"))
        } else {
            batIconBox.background = roundedBox(cAmberBg, 10f)
            batIconImg.setColorFilter(cAmber)
            batteryConfigureBtn.setTextColor(cAmber)
            batteryConfigureBtn.background = roundedBox(cAmberBg, 99f, Color.parseColor("#523C14"))
        }

        if (granted) {
            bellIconBox.background = roundedBox(cEmeraldBadgeBg, 10f)
            bellIconImg.setColorFilter(cEmerald)
            permBadge.text = "Granted"
            permBadge.setTextColor(cEmerald)
            permBadge.background = roundedBox(cEmeraldBadgeBg, 99f, Color.parseColor("#164E3B"))
            grantBtnText.text = "Manage notification access"
        } else {
            bellIconBox.background = roundedBox(cRedBg, 10f)
            bellIconImg.setColorFilter(cRed)
            permBadge.text = "Not granted"
            permBadge.setTextColor(cRedText)
            permBadge.background = roundedBox(cRedBg, 99f, cRedBorder)
            grantBtnText.text = "Grant access"
        }

        if (active) {
            actionBadge.text = "Sync live"
            actionBadge.setTextColor(cEmerald)
            actionBadge.background = roundedBox(cEmeraldBadgeBg, 99f, Color.parseColor("#164E3B"))
            connDot.background = roundedBox(cEmerald, 99f)
            connValue.text = "Active"
        } else {
            actionBadge.text = "Action needed"
            actionBadge.setTextColor(cRedText)
            actionBadge.background = roundedBox(cRedBg, 99f, cRedBorder)
            connDot.background = roundedBox(cAmber, 99f)
            connValue.text = "Paused"
        }

        val email = TokenManager.userEmail(this)
        val name = TokenManager.userName(this)
        if (email.isNotBlank()) {
            linkedEmailText.text = email
            linkedDeviceText.text = if (name.isNotBlank()) "$name · ${ApiClient.deviceDisplayName()}" else ApiClient.deviceDisplayName()
            linkedModeBadge.text = "Linked"
            linkedModeBadge.setTextColor(cEmerald)
            linkedModeBadge.background = roundedBox(cEmeraldBadgeBg, 99f, Color.parseColor("#164E3B"))
        } else if (configured) {
            linkedEmailText.text = "Paired via device key"
            linkedDeviceText.text = ApiClient.deviceDisplayName()
            linkedModeBadge.text = "Key paired"
            linkedModeBadge.setTextColor(cEmerald)
            linkedModeBadge.background = roundedBox(cEmeraldBadgeBg, 99f, Color.parseColor("#164E3B"))
        } else {
            linkedEmailText.text = "Not linked"
            linkedDeviceText.text = ApiClient.deviceDisplayName()
            linkedModeBadge.text = "Unlinked"
            linkedModeBadge.setTextColor(cRedText)
            linkedModeBadge.background = roundedBox(cRedBg, 99f, cRedBorder)
        }

        val (lastRel, lastApp) = Config.lastForwardedSummary(this)
        lastFwdValue.text = lastRel
        lastFwdSub.text = lastApp
        todayValue.text = Config.todayForwardCount(this).toString()
        updateButtonStates()
    }

    private fun refreshForwardedList() {
        val logs = Config.forwardLogs(this)

        var totalIn = 0.0
        var totalOut = 0.0
        for (item in logs) {
            if (item.ok && item.status == "created" && item.amount != null) {
                if (item.txnType == "CREDITED") totalIn += item.amount
                else if (item.txnType == "DEBITED") totalOut += item.amount
            }
        }
        moneyInText.text = Config.formatInr(totalIn)
        moneyOutText.text = Config.formatInr(totalOut)

        forwardedList.removeAllViews()
        if (logs.isEmpty()) {
            forwardedEmpty.visibility = View.VISIBLE
            clearHistoryBtn.visibility = View.GONE
            return
        }
        forwardedEmpty.visibility = View.GONE
        clearHistoryBtn.visibility = View.VISIBLE

        for ((index, item) in logs.withIndex()) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(2), dp(14), dp(2), dp(14))
            }

            // Left icon box (phone for UPI app, message bubble for Bank SMS, shield for Filtered OTP)
            val iconRes = when {
                item.status == "Filtered" -> R.drawable.ic_shield_check
                item.isSms -> R.drawable.ic_sms
                else -> R.drawable.ic_phone
            }
            val iconBox = FrameLayout(this).apply {
                background = roundedBox(cIconBox, 10f, cBorder)
                layoutParams = LinearLayout.LayoutParams(dp(38), dp(38))
                addView(
                    ImageView(this@MainActivity).apply {
                        setImageResource(iconRes)
                        setColorFilter(cTextSecondary)
                        val p = dp(9)
                        setPadding(p, p, p, p)
                    },
                )
            }
            row.addView(iconBox)

            // Middle: Title + "App · Today, 11:43"
            val mid = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                    marginStart = dp(12)
                    marginEnd = dp(10)
                }
            }
            mid.addView(
                TextView(this).apply {
                    text = item.displayTitle
                    textSize = 14.5f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(cTextPrimary)
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                },
            )
            val subText = "${item.appLabel} · ${Config.formatLogTimestamp(item.timestampMs)}"
            mid.addView(
                TextView(this).apply {
                    text = subText
                    textSize = 12f
                    setTextColor(cTextMuted)
                    setPadding(0, dp(2), 0, 0)
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                },
            )
            row.addView(mid)

            // Right: Amount (+₹... / -₹...) + optional Failed / Filtered / Ignored pill
            val right = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.END
            }
            if (item.amount != null) {
                val isCredit = item.txnType == "CREDITED"
                val sign = if (isCredit) "+" else if (item.txnType == "DEBITED") "-" else ""
                right.addView(
                    TextView(this).apply {
                        text = "$sign${Config.formatInr(item.amount)}"
                        textSize = 14.5f
                        setTypeface(null, Typeface.BOLD)
                        setTextColor(if (isCredit) cEmerald else cTextPrimary)
                    },
                )
            }
            if (item.status == "Failed" || item.status == "Filtered" || item.status == "ignored") {
                val isFail = item.status == "Failed"
                val badgeLabel = if (item.status == "ignored") "Ignored" else item.status
                val pill = TextView(this).apply {
                    text = badgeLabel
                    textSize = 10.5f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(if (isFail) cRedText else cTextSecondary)
                    background = roundedBox(
                        if (isFail) cRedBg else cIconBox,
                        99f,
                        if (isFail) cRedBorder else cBorder,
                    )
                    setPadding(dp(9), dp(3), dp(9), dp(3))
                }
                val lp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply {
                    if (item.amount != null) topMargin = dp(4)
                }
                right.addView(pill, lp)
            }
            row.addView(right)

            forwardedList.addView(row)
            if (index < logs.lastIndex) {
                forwardedList.addView(hairlineDivider())
            }
        }
    }

    private fun startQrFlow() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            launchQrScanner()
        } else {
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    private fun launchQrScanner() {
        qrLauncher.launch(Intent(this, QrScannerActivity::class.java))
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
        activeTab = 0
        updateTabVisuals()
        val syncState = if (DeviceStatusReporter.isNotificationGranted(this)) "active" else "paused"

        testJob?.cancel()
        testBtn.isEnabled = false
        testResultText.visibility = View.VISIBLE
        testResultText.setTextColor(cTextSecondary)
        testResultText.text = "Pairing & verifying connection…"

        testJob = uiScope.launch {
            val (ok, message) = withContext(Dispatchers.IO) {
                ApiClient.verifyAndSavePairingKey(applicationContext, url, key, syncState)
            }
            testBtn.isEnabled = true
            testResultText.setTextColor(if (ok) cEmerald else cRedText)
            testResultText.text = message
            Config.recordSyncStatus(this@MainActivity, ok, message)
            updateButtonStates()
            refreshStatus()
        }
    }

    private fun runConnectionTest() {
        if (!TokenManager.hasLinkedSession(this)) {
            redirectToAuth(startAtSignIn = true)
            return
        }
        val syncState = if (DeviceStatusReporter.isNotificationGranted(this)) "active" else "paused"

        testJob?.cancel()
        testBtn.isEnabled = false
        testResultText.visibility = View.VISIBLE
        testResultText.setTextColor(cTextSecondary)
        testResultText.text = "Connecting… (Render free tier can take up to 45s to wake up)"

        testJob = uiScope.launch {
            val (ok, message) = withContext(Dispatchers.IO) {
                try {
                    val resp = ApiClient.authorizedRequest(
                        ctx = applicationContext,
                        path = "/api/transactions/ping?state=$syncState",
                        method = "GET",
                        extraHeaders = mapOf("X-Findos-Sync-State" to syncState),
                    )
                    when {
                        resp.isSuccessful -> {
                            DeviceStatusReporter.markPingReported(
                                this@MainActivity,
                                TokenManager.serverUrl(this@MainActivity),
                                TokenManager.bestAuthCredential(this@MainActivity),
                                syncState,
                            )
                            true to "Connected! Account session & sync verified."
                        }
                        resp.code == 401 -> false to "Session invalid or revoked (401)."
                        else -> false to "Server responded with HTTP ${resp.code}."
                    }
                } catch (e: Exception) {
                    false to ApiClient.safeNetworkMessage(TokenManager.serverUrl(this@MainActivity), e)
                }
            }
            testBtn.isEnabled = true
            testResultText.setTextColor(if (ok) cEmerald else cRedText)
            testResultText.text = message
            Config.recordSyncStatus(this@MainActivity, ok, message)
            refreshStatus()
        }
    }

    private fun handleSmsBackupAction() {
        if (SmsInboxSync.hasReadSmsPermission(this)) {
            triggerSmsInboxSync(showToast = true)
        } else {
            smsPermissionLauncher.launch(
                arrayOf(Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS),
            )
        }
    }

    private fun triggerSmsInboxSync(showToast: Boolean) {
        uiScope.launch {
            val queued = withContext(Dispatchers.IO) {
                SmsInboxSync.syncRecentBankSms(applicationContext, 24L)
            }
            if (showToast) {
                val msg = if (queued > 0) {
                    "Queued $queued missed bank SMS for forwarding"
                } else {
                    "Checked last 24h inbox — no missed bank SMS found"
                }
                Toast.makeText(this@MainActivity, msg, Toast.LENGTH_LONG).show()
            }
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
