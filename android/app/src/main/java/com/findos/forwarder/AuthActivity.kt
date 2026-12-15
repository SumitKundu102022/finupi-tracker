package com.findos.forwarder

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.text.InputFilter
import android.text.InputType
import android.util.Patterns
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
import androidx.appcompat.widget.AppCompatEditText
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Welcome -> Sign-In flow matching the reference topographic wave aesthetic in FinDos dark emerald.
 * Links to existing web accounts via email+password or 6-char pairing code / QR; account
 * registration stays strictly on the website.
 */
class AuthActivity : AppCompatActivity() {

    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var authJob: Job? = null

    private var showingSignIn = false
    private var usePairingCodeMode = false
    private var passwordVisible = false
    private var rememberMe = true

    // Colors (FinDos dark slate + emerald)
    private val cBg = Color.parseColor("#0B1018")
    private val cCard = Color.parseColor("#131A24")
    private val cIconBox = Color.parseColor("#18212E")
    private val cBorder = Color.parseColor("#243142")
    private val cEmerald = Color.parseColor("#10B981")
    private val cEmeraldDark = Color.parseColor("#052E16")
    private val cTextPrimary = Color.parseColor("#F8FAFC")
    private val cTextSecondary = Color.parseColor("#94A3B8")
    private val cTextMuted = Color.parseColor("#64748B")
    private val cRedText = Color.parseColor("#F87171")
    private val cRedBg = Color.parseColor("#2A161B")
    private val cRedBorder = Color.parseColor("#4C1D24")

    private lateinit var welcomeRoot: LinearLayout
    private lateinit var signInScroll: ScrollView

    private lateinit var signInTitle: TextView
    private lateinit var errorBanner: TextView
    private lateinit var emailInput: AppCompatEditText
    private lateinit var emailUnderline: View
    private lateinit var passwordSection: LinearLayout
    private lateinit var passwordInput: AppCompatEditText
    private lateinit var passwordUnderline: View
    private lateinit var passwordEye: ImageView
    private lateinit var rememberCheckBox: FrameLayout
    private lateinit var rememberCheckMark: TextView
    private lateinit var optionsRow: LinearLayout

    private lateinit var pairingCodeSection: LinearLayout
    private lateinit var codeInput: AppCompatEditText
    private lateinit var codeUnderline: View
    private lateinit var scanQrAltBtn: LinearLayout

    private lateinit var submitBtn: LinearLayout
    private lateinit var submitBtnText: TextView
    private lateinit var modeSwitchText: TextView

    private val qrLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode != RESULT_OK) return@registerForActivityResult
        val contents = result.data?.getStringExtra(QrScannerActivity.EXTRA_QR_TEXT) ?: return@registerForActivityResult
        handleScannedQr(contents)
    }

    private val cameraPermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            qrLauncher.launch(Intent(this, QrScannerActivity::class.java))
        } else {
            Toast.makeText(this, "Camera permission is needed to scan QR codes", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (TokenManager.hasLinkedSession(this)) {
            openMainDashboard()
            return
        }

        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = cBg
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        rememberMe = TokenManager.isRememberMeEnabled(this)
        val revokedNotice = TokenManager.consumeRevokedNotice(this)
        val startAtSignIn = intent.getBooleanExtra(EXTRA_START_AT_SIGNIN, false) || revokedNotice != null
        showingSignIn = startAtSignIn

        buildUi(revokedNotice)
        prefetchFrontendUrl()
    }

    override fun onDestroy() {
        authJob?.cancel()
        uiScope.cancel()
        super.onDestroy()
    }

    private fun prefetchFrontendUrl() {
        val api = TokenManager.serverUrl(this)
        if (api.startsWith("http")) {
            uiScope.launch(Dispatchers.IO) {
                ApiClient.refreshFrontendUrlBestEffort(applicationContext, api)
            }
        }
    }

    private fun buildUi(initialNotice: String?) {
        val root = FrameLayout(this).apply {
            setBackgroundColor(cBg)
        }

        welcomeRoot = buildWelcomeView()
        signInScroll = buildSignInView()

        root.addView(welcomeRoot)
        root.addView(signInScroll)

        if (!initialNotice.isNullOrBlank()) {
            errorBanner.text = initialNotice
            errorBanner.visibility = View.VISIBLE
        }
        updateStepVisibility(animate = false)
        updateAuthModeUi()

        setContentView(root)
    }

    private fun buildWelcomeView(): LinearLayout {
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(cBg)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }

        val heroWrapper = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1.08f)
        }
        heroWrapper.addView(
            TopographicHeaderView(this).apply {
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT,
                )
            },
        )
        val brandPill = makeBrandPill()
        heroWrapper.addView(brandPill)
        container.addView(heroWrapper)

        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(28), dp(8), dp(28), dp(28))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        }

        body.addView(
            TextView(this).apply {
                text = "Welcome"
                textSize = 32f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextPrimary)
            },
        )

        body.addView(
            TextView(this).apply {
                text = "Sign in with your FinDos website account to automatically sync UPI and bank SMS alerts securely."
                textSize = 14.5f
                setLineSpacing(dp(4).toFloat(), 1f)
                setTextColor(cTextSecondary)
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { topMargin = dp(12) }
            },
        )

        body.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(0, 0, 1f) })

        val continueRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END or Gravity.CENTER_VERTICAL
            setPadding(dp(4), dp(8), 0, dp(4))
            setOnClickListener {
                showingSignIn = true
                updateStepVisibility(animate = true)
            }
        }
        continueRow.addView(
            TextView(this).apply {
                text = "Continue"
                textSize = 15.5f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextSecondary)
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { marginEnd = dp(12) }
            },
        )
        continueRow.addView(
            FrameLayout(this).apply {
                background = roundedBox(cEmerald, 99f)
                layoutParams = LinearLayout.LayoutParams(dp(46), dp(46))
                addView(
                    ImageView(this@AuthActivity).apply {
                        setImageResource(R.drawable.ic_arrow_right)
                        setColorFilter(cEmeraldDark)
                        layoutParams = FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER)
                    },
                )
            },
        )
        body.addView(continueRow)
        container.addView(body)

        ViewCompat.setOnApplyWindowInsetsListener(container) { _, insets ->
            val sys = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            brandPill.layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.START,
            ).apply {
                topMargin = sys.top + dp(14)
                marginStart = dp(20)
            }
            body.setPadding(dp(28), dp(8), dp(28), sys.bottom + dp(28))
            insets
        }

        return container
    }

    private fun buildSignInView(): ScrollView {
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            isVerticalScrollBarEnabled = false
            setBackgroundColor(cBg)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(cBg)
        }

        val heroHeight = (resources.displayMetrics.heightPixels * 0.33f).toInt().coerceIn(dp(220), dp(310))
        val heroWrapper = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, heroHeight)
        }
        heroWrapper.addView(
            TopographicHeaderView(this).apply {
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT,
                )
            },
        )

        val topOverlayRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP,
            )
        }
        val backBtn = FrameLayout(this).apply {
            contentDescription = "Back to welcome"
            background = roundedBox(Color.parseColor("#330B1018"), 99f)
            layoutParams = LinearLayout.LayoutParams(dp(38), dp(38))
            addView(
                ImageView(this@AuthActivity).apply {
                    setImageResource(R.drawable.ic_back)
                    setColorFilter(cTextPrimary)
                    layoutParams = FrameLayout.LayoutParams(dp(20), dp(20), Gravity.CENTER)
                },
            )
            setOnClickListener {
                showingSignIn = false
                updateStepVisibility(animate = true)
            }
        }
        topOverlayRow.addView(backBtn)
        topOverlayRow.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(0, 0, 1f) })
        topOverlayRow.addView(makeBrandPill())
        heroWrapper.addView(topOverlayRow)
        container.addView(heroWrapper)

        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(26), dp(8), dp(26), dp(24))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f,
            )
        }

        signInTitle = TextView(this).apply {
            text = "Sign in"
            textSize = 28f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextPrimary)
        }
        form.addView(signInTitle)

        // Signature emerald underline under "Sign in" matching mockup
        form.addView(
            View(this).apply {
                background = roundedBox(cEmerald, 99f)
                layoutParams = LinearLayout.LayoutParams(dp(50), dp(3)).apply {
                    topMargin = dp(6)
                    bottomMargin = dp(20)
                }
            },
        )

        errorBanner = TextView(this).apply {
            textSize = 12.5f
            setTextColor(cRedText)
            background = roundedBox(cRedBg, 10f, cRedBorder)
            setPadding(dp(12), dp(10), dp(12), dp(10))
            visibility = View.GONE
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { bottomMargin = dp(16) }
        }
        form.addView(errorBanner)

        // Email field
        form.addView(fieldTitle("Email"))
        emailUnderline = View(this)
        emailInput = object : AppCompatEditText(this) {}.apply {
            hint = "Enter your email address"
            setHintTextColor(cTextMuted)
            setTextColor(cTextPrimary)
            textSize = 14.5f
            background = null
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            val savedEmail = if (rememberMe) TokenManager.rememberedEmail(this@AuthActivity) else ""
            if (savedEmail.isNotBlank()) setText(savedEmail)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            setOnFocusChangeListener { _, hasFocus ->
                emailUnderline.setBackgroundColor(if (hasFocus) cEmerald else cBorder)
            }
        }
        form.addView(underlineInputRow(R.drawable.ic_mail, emailInput, null, emailUnderline), spaceBottom(18))

        // Password section
        passwordSection = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        passwordSection.addView(fieldTitle("Password"))
        passwordUnderline = View(this)
        passwordInput = object : AppCompatEditText(this) {}.apply {
            hint = "Enter your password"
            setHintTextColor(cTextMuted)
            setTextColor(cTextPrimary)
            textSize = 14.5f
            background = null
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            typeface = Typeface.DEFAULT
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            setOnFocusChangeListener { _, hasFocus ->
                passwordUnderline.setBackgroundColor(if (hasFocus) cEmerald else cBorder)
            }
        }
        passwordEye = ImageView(this).apply {
            setImageResource(R.drawable.ic_eye)
            setColorFilter(cTextSecondary)
            val p = dp(8)
            setPadding(p, p, p, p)
            layoutParams = LinearLayout.LayoutParams(dp(36), dp(36))
            setOnClickListener { togglePasswordVisibility() }
        }
        passwordSection.addView(underlineInputRow(R.drawable.ic_lock, passwordInput, passwordEye, passwordUnderline), spaceBottom(14))

        // Remember Me + Forgot Password? row
        optionsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { bottomMargin = dp(24) }
        }
        val rememberWrap = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            setOnClickListener {
                rememberMe = !rememberMe
                updateRememberUi()
            }
        }
        rememberCheckMark = TextView(this).apply {
            text = "✓"
            textSize = 11.5f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cEmeraldDark)
            gravity = Gravity.CENTER
        }
        rememberCheckBox = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(dp(19), dp(19)).apply { marginEnd = dp(8) }
            addView(rememberCheckMark)
        }
        updateRememberUi()
        rememberWrap.addView(rememberCheckBox)
        rememberWrap.addView(
            TextView(this).apply {
                text = "Remember Me"
                textSize = 12.5f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextSecondary)
            },
        )
        optionsRow.addView(rememberWrap)

        optionsRow.addView(
            TextView(this).apply {
                text = "Forgot Password?"
                textSize = 12.5f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cEmerald)
                setPadding(dp(6), dp(4), 0, dp(4))
                setOnClickListener { openWebsitePath("/forgot-password") }
            },
        )
        passwordSection.addView(optionsRow)
        form.addView(passwordSection)

        // Pairing Code section (Approach A fallback)
        pairingCodeSection = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
        }
        pairingCodeSection.addView(fieldTitle("6-Char Pairing Code"))
        codeUnderline = View(this)
        codeInput = object : AppCompatEditText(this) {}.apply {
            hint = "6-digit code"
            setHintTextColor(cTextMuted)
            setTextColor(cTextPrimary)
            textSize = 15.5f
            typeface = Typeface.DEFAULT
            background = null
            isSingleLine = true
            filters = arrayOf(InputFilter.AllCaps(), InputFilter.LengthFilter(10))
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            setOnFocusChangeListener { _, hasFocus ->
                codeUnderline.setBackgroundColor(if (hasFocus) cEmerald else cBorder)
            }
        }
        pairingCodeSection.addView(underlineInputRow(R.drawable.ic_key, codeInput, null, codeUnderline), spaceBottom(16))
        form.addView(pairingCodeSection)

        // Responsive spacer anchors CTA buttons + footer toward the bottom without empty dead space
        form.addView(
            View(this).apply {
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(16), 1f)
            },
        )

        scanQrAltBtn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = roundedBox(cCard, 12f, cBorder)
            visibility = View.GONE
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48)).apply {
                bottomMargin = dp(12)
            }
            addView(
                ImageView(this@AuthActivity).apply {
                    setImageResource(R.drawable.ic_qr)
                    setColorFilter(cEmerald)
                    layoutParams = LinearLayout.LayoutParams(dp(18), dp(18)).apply { marginEnd = dp(8) }
                },
            )
            addView(
                TextView(this@AuthActivity).apply {
                    text = "Scan QR"
                    textSize = 14f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(cTextPrimary)
                },
            )
            setOnClickListener { startQrFlow() }
        }
        form.addView(scanQrAltBtn)

        // Primary CTA button ("Sign in" / "Link Device") — exact same width & 48dp height as Scan QR
        submitBtnText = TextView(this).apply {
            text = "Sign in"
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cEmeraldDark)
        }
        submitBtn = LinearLayout(this).apply {
            gravity = Gravity.CENTER
            background = roundedBox(cEmerald, 12f)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48)).apply {
                bottomMargin = dp(14)
            }
            addView(submitBtnText)
            setOnClickListener { submitAuthForm() }
        }
        form.addView(submitBtn)

        // Switch between Password Sign In and Pairing Code / QR
        modeSwitchText = TextView(this).apply {
            textSize = 12.5f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextSecondary)
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(6), dp(8), dp(6))
            setOnClickListener {
                usePairingCodeMode = !usePairingCodeMode
                errorBanner.visibility = View.GONE
                updateAuthModeUi()
            }
        }
        form.addView(modeSwitchText, spaceBottom(14))

        // Footer: "Don't have an Account? Sign up" (opens website externally; zero mobile sign-up!)
        val signUpRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, dp(4), 0, dp(8))
        }
        signUpRow.addView(
            TextView(this).apply {
                text = "Don't have an Account? "
                textSize = 13f
                setTextColor(cTextSecondary)
            },
        )
        signUpRow.addView(
            TextView(this).apply {
                text = "Sign up"
                textSize = 13f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cEmerald)
                setPadding(dp(2), dp(4), dp(4), dp(4))
                setOnClickListener { openWebsitePath("/signup") }
            },
        )
        form.addView(signUpRow)

        container.addView(form)
        scroll.addView(container)

        ViewCompat.setOnApplyWindowInsetsListener(container) { _, insets ->
            val sys = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            topOverlayRow.setPadding(dp(18), sys.top + dp(12), dp(18), dp(8))
            form.setPadding(dp(26), dp(4), dp(26), maxOf(sys.bottom, ime.bottom) + dp(24))
            insets
        }

        return scroll
    }

    private fun makeBrandPill(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        background = roundedBox(Color.parseColor("#440B1018"), 99f, Color.parseColor("#33FFFFFF"))
        setPadding(dp(10), dp(6), dp(12), dp(6))
        addView(
            FrameLayout(this@AuthActivity).apply {
                background = roundedBox(cEmeraldDark, 6f)
                layoutParams = LinearLayout.LayoutParams(dp(20), dp(20)).apply { marginEnd = dp(7) }
                addView(
                    ImageView(this@AuthActivity).apply {
                        setImageResource(R.drawable.ic_rupee)
                        setColorFilter(cEmerald)
                        val p = dp(3)
                        setPadding(p, p, p, p)
                    },
                )
            },
        )
        addView(
            TextView(this@AuthActivity).apply {
                text = "FinDos"
                textSize = 13.5f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextPrimary)
            },
        )
    }

    private fun underlineInputRow(
        iconRes: Int,
        input: AppCompatEditText,
        rightView: View?,
        underline: View,
    ): LinearLayout {
        val wrapper = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(4), 0, dp(6))
        }
        row.addView(
            ImageView(this).apply {
                setImageResource(iconRes)
                setColorFilter(cTextSecondary)
                layoutParams = LinearLayout.LayoutParams(dp(18), dp(18)).apply { marginEnd = dp(10) }
            },
        )
        row.addView(
            View(this).apply {
                setBackgroundColor(cBorder)
                layoutParams = LinearLayout.LayoutParams(dp(1), dp(16)).apply { marginEnd = dp(10) }
            },
        )
        row.addView(input)
        if (rightView != null) row.addView(rightView)
        wrapper.addView(row)

        underline.setBackgroundColor(cBorder)
        underline.layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            (1.5f * resources.displayMetrics.density).toInt().coerceAtLeast(1),
        )
        wrapper.addView(underline)
        return wrapper
    }

    private fun updateStepVisibility(animate: Boolean) {
        if (!animate) {
            welcomeRoot.visibility = if (showingSignIn) View.GONE else View.VISIBLE
            signInScroll.visibility = if (showingSignIn) View.VISIBLE else View.GONE
            return
        }
        if (showingSignIn) {
            signInScroll.alpha = 0f
            signInScroll.visibility = View.VISIBLE
            signInScroll.animate().alpha(1f).setDuration(220L).start()
            welcomeRoot.animate().alpha(0f).setDuration(180L).withEndAction {
                welcomeRoot.visibility = View.GONE
                welcomeRoot.alpha = 1f
            }.start()
        } else {
            welcomeRoot.alpha = 0f
            welcomeRoot.visibility = View.VISIBLE
            welcomeRoot.animate().alpha(1f).setDuration(220L).start()
            signInScroll.animate().alpha(0f).setDuration(180L).withEndAction {
                signInScroll.visibility = View.GONE
                signInScroll.alpha = 1f
            }.start()
        }
    }

    private fun updateAuthModeUi() {
        if (usePairingCodeMode) {
            signInTitle.text = "Pair device"
            passwordSection.visibility = View.GONE
            pairingCodeSection.visibility = View.VISIBLE
            scanQrAltBtn.visibility = View.VISIBLE
            submitBtnText.text = "Link Device"
            modeSwitchText.text = "Sign in with Email & Password instead"
        } else {
            signInTitle.text = "Sign in"
            passwordSection.visibility = View.VISIBLE
            pairingCodeSection.visibility = View.GONE
            scanQrAltBtn.visibility = View.GONE
            submitBtnText.text = "Sign in"
            modeSwitchText.text = "Use 6-char pairing code or Scan QR"
        }
    }

    private fun updateRememberUi() {
        if (rememberMe) {
            rememberCheckBox.background = roundedBox(cEmerald, 5f)
            rememberCheckMark.visibility = View.VISIBLE
        } else {
            rememberCheckBox.background = roundedBox(cIconBox, 5f, cBorder)
            rememberCheckMark.visibility = View.GONE
        }
    }

    private fun togglePasswordVisibility() {
        passwordVisible = !passwordVisible
        val sel = passwordInput.selectionEnd.coerceAtLeast(0)
        passwordInput.inputType = if (passwordVisible) {
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
        } else {
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        passwordInput.typeface = Typeface.DEFAULT
        passwordInput.setSelection(sel.coerceAtMost(passwordInput.text?.length ?: 0))
        passwordEye.setImageResource(if (passwordVisible) R.drawable.ic_eye_off else R.drawable.ic_eye)
    }

    private fun submitAuthForm() {
        errorBanner.visibility = View.GONE
        val email = emailInput.text?.toString().orEmpty().trim()
        val serverUrl = TokenManager.serverUrl(this)

        if (!serverUrl.startsWith("https://") && !serverUrl.startsWith("http://")) {
            showError("Server configuration unavailable. Scan a QR code from the dashboard to pair.")
            return
        }
        if (email.isEmpty() || !Patterns.EMAIL_ADDRESS.matcher(email).matches()) {
            showError("Enter a valid website email address.")
            return
        }

        val granted = DeviceStatusReporter.isNotificationGranted(this)

        if (usePairingCodeMode) {
            val code = codeInput.text?.toString().orEmpty().trim()
            if (code.length < 6) {
                showError("Enter the 6-character pairing code shown on the website.")
                return
            }
            setBusy(true, "Linking device…")
            authJob?.cancel()
            authJob = uiScope.launch {
                val res = withContext(Dispatchers.IO) {
                    ApiClient.pairWithCode(applicationContext, serverUrl, email, code, rememberMe, granted)
                }
                handleAuthResult(res)
            }
        } else {
            val password = passwordInput.text?.toString().orEmpty()
            if (password.length < 8) {
                showError("Password must be at least 8 characters.")
                return
            }
            setBusy(true, "Signing in…")
            authJob?.cancel()
            authJob = uiScope.launch {
                val res = withContext(Dispatchers.IO) {
                    ApiClient.mobileLogin(applicationContext, serverUrl, email, password, rememberMe, granted)
                }
                handleAuthResult(res)
            }
        }
    }

    private fun handleAuthResult(res: AuthResult) {
        setBusy(false, if (usePairingCodeMode) "Link Device" else "Sign in")
        when (res) {
            is AuthResult.Success -> {
                Toast.makeText(this, "Linked to ${res.email}", Toast.LENGTH_SHORT).show()
                openMainDashboard()
            }
            is AuthResult.Failure -> showError(res.message)
        }
    }

    private fun startQrFlow() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            qrLauncher.launch(Intent(this, QrScannerActivity::class.java))
        } else {
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    private fun handleScannedQr(raw: String) {
        val parsed = Config.parsePairingData(raw)
        if (parsed == null) {
            showError("Invalid FinDos pairing QR code.")
            return
        }
        val (url, key) = parsed
        val syncState = if (DeviceStatusReporter.isNotificationGranted(this)) "active" else "paused"
        setBusy(true, "Connecting…")
        authJob?.cancel()
        authJob = uiScope.launch {
            val (ok, msg) = withContext(Dispatchers.IO) {
                ApiClient.verifyAndSavePairingKey(applicationContext, url, key, syncState)
            }
            setBusy(false, if (usePairingCodeMode) "Link Device" else "Sign in")
            if (ok) {
                Toast.makeText(this@AuthActivity, "Paired! Ready to forward notifications.", Toast.LENGTH_SHORT).show()
                openMainDashboard()
            } else {
                showError(msg)
            }
        }
    }

    private fun openWebsitePath(path: String) {
        val front = TokenManager.frontendUrl(this)
        if (!front.startsWith("https://") && !front.startsWith("http://")) {
            Toast.makeText(this, "Website URL unavailable. Check server connection.", Toast.LENGTH_SHORT).show()
            return
        }
        val uri = Uri.parse("${front.trimEnd('/')}$path")
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
            .onFailure { Toast.makeText(this, "No browser found to open $uri", Toast.LENGTH_SHORT).show() }
    }

    private fun setBusy(busy: Boolean, label: String) {
        submitBtn.isEnabled = !busy
        submitBtnText.text = label
        submitBtn.background = roundedBox(if (busy) Color.parseColor("#124E3B") else cEmerald, 12f)
    }

    private fun showError(msg: String) {
        errorBanner.text = msg
        errorBanner.visibility = View.VISIBLE
    }

    private fun openMainDashboard() {
        startActivity(
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
            },
        )
        finish()
    }

    private fun fieldTitle(text: String): TextView = TextView(this).apply {
        this.text = text
        textSize = 13f
        setTypeface(null, Typeface.BOLD)
        setTextColor(cTextPrimary)
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { bottomMargin = dp(2) }
    }

    private fun spaceBottom(dpVal: Int): LinearLayout.LayoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
    ).apply { bottomMargin = dp(dpVal) }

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
        const val EXTRA_START_AT_SIGNIN = "start_at_signin"
    }
}
