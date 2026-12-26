package com.findos.forwarder

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.widget.CheckBox
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.AppCompatEditText
import androidx.core.content.IntentCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import com.tom_roush.pdfbox.text.TextPosition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.Writer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Zero-permission receipt and statement capture screen.
 *
 * Accepts system Share Sheet items (`ACTION_SEND` for screenshots, PDFs, or text) and files
 * picked directly via MainActivity's in-app Share Receipt button, using offline on-device ML Kit
 * OCR and PdfRenderer to extract single receipts or multi-row UPI statements.
 */
class ShareReceiptActivity : AppCompatActivity() {

    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private val cBg = Color.parseColor("#0B1018")
    private val cCard = Color.parseColor("#131A24")
    private val cRowBg = Color.parseColor("#0F1620")
    private val cBorder = Color.parseColor("#1F2A38")
    private val cInputBorder = Color.parseColor("#243142")
    private val cEmerald = Color.parseColor("#10B981")
    private val cEmeraldDark = Color.parseColor("#052E16")
    private val cEmeraldBadgeBg = Color.parseColor("#0E2E24")
    private val cAmber = Color.parseColor("#F59E0B")
    private val cAmberBg = Color.parseColor("#282112")
    private val cTextPrimary = Color.parseColor("#F8FAFC")
    private val cTextSecondary = Color.parseColor("#94A3B8")
    private val cTextMuted = Color.parseColor("#64748B")
    private val cBtnDark = Color.parseColor("#161E29")
    private val cRedText = Color.parseColor("#F87171")

    private lateinit var sourceBadge: TextView
    private lateinit var statusLine: TextView
    private lateinit var spinner: ProgressBar

    // Single-receipt mode views
    private lateinit var singleContainer: LinearLayout
    private lateinit var amountInput: AppCompatEditText
    private lateinit var partyInput: AppCompatEditText
    private lateinit var dateInput: AppCompatEditText
    private lateinit var refInput: AppCompatEditText
    private lateinit var debitChip: TextView
    private lateinit var creditChip: TextView

    // Multi-row statement mode views
    private lateinit var statementContainer: LinearLayout
    private lateinit var statementSummaryText: TextView
    private lateinit var statementHintText: TextView
    private lateinit var toggleAllBtn: TextView
    private lateinit var statementFilterRow: LinearLayout
    private var nonSelfFilterChip: TextView? = null
    private var selfFilterChip: TextView? = null
    private var creditFilterChip: TextView? = null
    private lateinit var statementRowsLayout: LinearLayout
    private val statementItems = mutableListOf<ReceiptCandidate>()
    private val statementChecked = mutableListOf<Boolean>()

    private lateinit var submitBtn: LinearLayout
    private lateinit var submitText: TextView
    private lateinit var pickAnotherBtn: LinearLayout
    private lateinit var pickAnotherText: TextView
    private lateinit var cancelBtn: LinearLayout

    private var isStatementMode = false
    private var selectedType = "DEBITED"
    private var detectedPackage = "com.google.android.apps.nbu.paisa.user"
    private var detectedDate = todayIst()

    private val pickReceiptLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            processSharedStream(sharedText = "", streamUri = uri)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = cBg
        window.navigationBarColor = cBg
        WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightStatusBars = false

        buildUi()
        handleIncomingIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onDestroy() {
        uiScope.cancel()
        super.onDestroy()
    }

    private fun buildUi() {
        val screenWidthDp = resources.configuration.screenWidthDp
        val hPad = if (screenWidthDp < 360) dp(14) else dp(18)

        val root = ScrollView(this).apply {
            setBackgroundColor(cBg)
            isFillViewport = true
        }
        val outerCenter = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(hPad, dp(20), hPad, dp(24))
        }
        ViewCompat.setOnApplyWindowInsetsListener(outerCenter) { v, insets ->
            val sys = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(hPad, sys.top + dp(16), hPad, sys.bottom + dp(20))
            insets
        }

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                if (screenWidthDp > 560) dp(540) else LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            )
        }

        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val logoBox = FrameLayout(this).apply {
            background = roundedBox(cEmerald, 12f)
            layoutParams = LinearLayout.LayoutParams(dp(42), dp(42))
            addView(
                ImageView(this@ShareReceiptActivity).apply {
                    setImageResource(R.drawable.ic_rupee)
                    setColorFilter(cEmeraldDark)
                    setPadding(dp(10), dp(10), dp(10), dp(10))
                },
            )
        }
        val titleCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(12)
            }
            addView(
                TextView(this@ShareReceiptActivity).apply {
                    text = "Share Receipt"
                    textSize = 18f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(cTextPrimary)
                },
            )
            addView(
                TextView(this@ShareReceiptActivity).apply {
                    text = "Offline on-device OCR · images & PDF statements"
                    textSize = 12f
                    setTextColor(cTextSecondary)
                },
            )
        }
        headerRow.addView(logoBox)
        headerRow.addView(titleCol)
        content.addSpaced(headerRow, 16)

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBox(cCard, 18f, cBorder)
            setPadding(dp(16), dp(18), dp(16), dp(18))
        }

        val statusRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        spinner = ProgressBar(this).apply {
            layoutParams = LinearLayout.LayoutParams(dp(18), dp(18)).apply { marginEnd = dp(8) }
        }
        statusLine = TextView(this).apply {
            text = "Reading receipt…"
            textSize = 13f
            setTextColor(cTextSecondary)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginEnd = dp(8)
            }
        }
        sourceBadge = TextView(this).apply {
            text = "Receipt"
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cEmerald)
            background = roundedBox(cEmeraldBadgeBg, 99f, Color.parseColor("#164E3B"))
            setPadding(dp(10), dp(5), dp(10), dp(5))
        }
        statusRow.addView(spinner)
        statusRow.addView(statusLine)
        statusRow.addView(sourceBadge)
        card.addSpaced(statusRow, 16)

        // --- Single Receipt Form ---
        singleContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }

        val typeRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        }
        debitChip = TextView(this).apply {
            text = "Money Spent"
            textSize = 12.5f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            minimumHeight = dp(42)
            setPadding(dp(10), dp(10), dp(10), dp(10))
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginEnd = dp(6)
            }
            setOnClickListener {
                selectedType = "DEBITED"
                updateTypeChips()
            }
        }
        creditChip = TextView(this).apply {
            text = "Money Received"
            textSize = 12.5f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            minimumHeight = dp(42)
            setPadding(dp(10), dp(10), dp(10), dp(10))
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(6)
            }
            setOnClickListener {
                selectedType = "CREDITED"
                updateTypeChips()
            }
        }
        typeRow.addView(debitChip)
        typeRow.addView(creditChip)
        singleContainer.addSpaced(typeRow, 14)
        updateTypeChips()

        singleContainer.addView(fieldLabel("AMOUNT (₹)"))
        amountInput = styledInput("e.g. 250.00", InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL)
        singleContainer.addSpaced(amountInput, 12)

        singleContainer.addView(fieldLabel("PAID TO / MERCHANT"))
        partyInput = styledInput("e.g. Swiggy or Rahul Sharma", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS)
        singleContainer.addSpaced(partyInput, 12)

        singleContainer.addView(fieldLabel("DATE (YYYY-MM-DD)"))
        dateInput = styledInput(detectedDate, InputType.TYPE_CLASS_TEXT).apply { setText(detectedDate) }
        singleContainer.addSpaced(dateInput, 12)

        singleContainer.addView(fieldLabel("UPI REF / UTR (OPTIONAL)"))
        refInput = styledInput("12-digit UTR for dedup", InputType.TYPE_CLASS_TEXT)
        singleContainer.addSpaced(refInput, 16)

        card.addView(singleContainer)

        // --- Multi-row Statement Review Container ---
        statementContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
        }
        val stmtHeader = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val stmtInfoCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginEnd = dp(8)
            }
            statementSummaryText = TextView(this@ShareReceiptActivity).apply {
                text = "0 transactions"
                textSize = 13f
                setTypeface(null, Typeface.BOLD)
                setTextColor(cTextPrimary)
            }
            statementHintText = TextView(this@ShareReceiptActivity).apply {
                text = "Tap rows to include or exclude"
                textSize = 11f
                setTextColor(cTextMuted)
                setPadding(0, dp(2), 0, 0)
            }
            addView(statementSummaryText)
            addView(statementHintText)
        }
        toggleAllBtn = TextView(this).apply {
            text = "Toggle all"
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cEmerald)
            background = roundedBox(cEmeraldBadgeBg, 99f, Color.parseColor("#164E3B"))
            setPadding(dp(12), dp(6), dp(12), dp(6))
            setOnClickListener { toggleAllStatementRows() }
        }
        stmtHeader.addView(stmtInfoCol)
        stmtHeader.addView(toggleAllBtn)
        statementContainer.addSpaced(stmtHeader, 10)

        statementFilterRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val statementFilterScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(statementFilterRow)
        }
        statementContainer.addSpaced(statementFilterScroll, 12)

        statementRowsLayout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        statementContainer.addSpaced(statementRowsLayout, 14)
        card.addView(statementContainer)

        // --- Action Buttons (preserving proper height + padding) ---
        submitText = TextView(this).apply {
            text = "Forward to FinDos"
            textSize = 14.5f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cEmeraldDark)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        submitBtn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = roundedBox(cEmerald, 12f)
            minimumHeight = dp(48)
            setPadding(dp(16), dp(13), dp(16), dp(13))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            addView(submitText)
            setOnClickListener { onPrimarySubmit() }
        }
        card.addSpaced(submitBtn, 10)

        pickAnotherText = TextView(this).apply {
            text = "Choose Receipt Image or PDF"
            textSize = 13.5f
            setTypeface(null, Typeface.BOLD)
            setTextColor(cTextPrimary)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        pickAnotherBtn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = roundedBox(cBtnDark, 12f, cInputBorder)
            minimumHeight = dp(46)
            setPadding(dp(14), dp(12), dp(14), dp(12))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            addView(
                ImageView(this@ShareReceiptActivity).apply {
                    setImageResource(R.drawable.ic_upload)
                    setColorFilter(cEmerald)
                    layoutParams = LinearLayout.LayoutParams(dp(16), dp(16)).apply { marginEnd = dp(8) }
                },
            )
            addView(pickAnotherText)
            setOnClickListener { pickReceiptLauncher.launch(arrayOf("image/*", "application/pdf")) }
        }
        card.addSpaced(pickAnotherBtn, 10)

        cancelBtn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = roundedBox(cRowBg, 12f, cBorder)
            minimumHeight = dp(44)
            setPadding(dp(14), dp(11), dp(14), dp(11))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            addView(
                TextView(this@ShareReceiptActivity).apply {
                    text = "Close"
                    textSize = 13.5f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(cTextSecondary)
                },
            )
            setOnClickListener { finish() }
        }
        card.addView(cancelBtn)

        content.addView(card)
        outerCenter.addView(content)
        root.addView(outerCenter)
        setContentView(root)
    }

    private fun handleIncomingIntent(incoming: Intent?) {
        if (!TokenManager.hasLinkedSession(this)) {
            spinner.visibility = View.GONE
            statusLine.setTextColor(cRedText)
            statusLine.text = "Sign in to FinDos first to log receipts or statements."
            submitText.text = "Open FinDos Sign In"
            pickAnotherBtn.visibility = View.GONE
            submitBtn.setOnClickListener {
                startActivity(Intent(this, AuthActivity::class.java))
                finish()
            }
            return
        }

        val pickedUri = IntentCompat.getParcelableExtra(incoming ?: Intent(), EXTRA_RECEIPT_URI, Uri::class.java)
        if (pickedUri != null) {
            processSharedStream(sharedText = "", streamUri = pickedUri)
            return
        }

        if (incoming?.action == Intent.ACTION_SEND) {
            val sharedText = listOfNotNull(
                incoming.getStringExtra(Intent.EXTRA_SUBJECT)?.trim(),
                incoming.getStringExtra(Intent.EXTRA_TEXT)?.trim(),
            ).filter { it.isNotEmpty() }.joinToString("\n")
            val streamUri = IntentCompat.getParcelableExtra(incoming, Intent.EXTRA_STREAM, Uri::class.java)
            if (sharedText.isEmpty() && streamUri == null) {
                spinner.visibility = View.GONE
                statusLine.text = "Pick a payment screenshot or PDF receipt below."
                return
            }
            processSharedStream(sharedText, streamUri)
            return
        }

        spinner.visibility = View.GONE
        statusLine.text = "Pick a payment screenshot or PDF receipt/statement."
        if (incoming?.getBooleanExtra(EXTRA_OPEN_PICKER, false) == true) {
            pickReceiptLauncher.launch(arrayOf("image/*", "application/pdf"))
        }
    }

    private fun processSharedStream(sharedText: String, streamUri: Uri?) {
        spinner.visibility = View.VISIBLE
        statusLine.setTextColor(cTextSecondary)
        statusLine.text = if (streamUri != null && isPdfUri(streamUri)) {
            "Scanning PDF pages locally…"
        } else {
            "Reading shared receipt…"
        }
        submitBtn.isEnabled = false

        uiScope.launch {
            try {
                val lines = mutableListOf<String>()
                val ocrPages = mutableListOf<OcrPage>()
                if (sharedText.isNotEmpty()) {
                    lines.addAll(sharedText.lines().map { it.trim() }.filter { it.isNotEmpty() })
                }
                if (streamUri != null) {
                    val pages = if (isPdfUri(streamUri)) {
                        recognizePdfPages(streamUri)
                    } else {
                        listOf(recognizeImagePage(streamUri))
                    }
                    ocrPages.addAll(pages)
                    for (p in pages) {
                        lines.addAll(ReceiptDocumentParser.reconstructHorizontalLinesForPage(p))
                    }
                }

                submitBtn.isEnabled = true
                spinner.visibility = View.GONE

                if (lines.isEmpty()) {
                    showSingleMode()
                    statusLine.text = "Could not extract text — enter receipt details below."
                    return@launch
                }

                val joined = lines.joinToString("\n")
                if (TransactionParser.looksSensitive(joined)) {
                    showSingleMode()
                    statusLine.setTextColor(cRedText)
                    statusLine.text = "Blocked sensitive OTP/PIN content for your safety."
                    submitBtn.isEnabled = false
                    return@launch
                }

                val result = if (ocrPages.isNotEmpty() && sharedText.isEmpty()) {
                    ReceiptDocumentParser.parseOcrPages(ocrPages)
                } else {
                    ReceiptDocumentParser.parseDocument(lines)
                }
                detectedPackage = result.detectedPackage
                sourceBadge.text = Config.appLabel(detectedPackage)

                if (result.items.isEmpty()) {
                    showSingleMode()
                    val previewAmt = TransactionParser.extractAmount(joined)
                    if (previewAmt != null) {
                        amountInput.setText(String.format(Locale.US, "%.2f", previewAmt))
                    }
                    TransactionParser.extractSmsDate(joined)?.let {
                        detectedDate = it
                        dateInput.setText(it)
                    }
                    TransactionParser.extractRefNo(joined)?.let { refInput.setText(it) }
                    statusLine.setTextColor(cTextSecondary)
                    statusLine.text = "Verify amount and payee below, then tap Forward."
                    return@launch
                }

                if (result.isStatement && result.items.size > 1) {
                    showStatementMode(result.items)
                    statusLine.setTextColor(cEmerald)
                    statusLine.text = "Statement parsed (${result.items.size} entries found)."
                } else {
                    val item = result.items.first()
                    showSingleMode()
                    selectedType = item.transactionType
                    detectedDate = item.date
                    updateTypeChips()
                    amountInput.setText(item.amount)
                    dateInput.setText(item.date)
                    partyInput.setText(if (item.party == "UPI transaction") "" else item.party)
                    refInput.setText(item.refNo.orEmpty())
                    statusLine.setTextColor(cEmerald)
                    statusLine.text = "Receipt details extracted — tap Forward to log."
                }
            } catch (_: Exception) {
                spinner.visibility = View.GONE
                submitBtn.isEnabled = true
                showSingleMode()
                statusLine.setTextColor(cTextSecondary)
                statusLine.text = "Could not scan file automatically — enter details below."
            }
        }
    }

    private fun showSingleMode() {
        isStatementMode = false
        singleContainer.visibility = View.VISIBLE
        statementContainer.visibility = View.GONE
        submitText.text = "Forward to FinDos"
    }

    private fun showStatementMode(items: List<ReceiptCandidate>) {
        isStatementMode = true
        singleContainer.visibility = View.GONE
        statementContainer.visibility = View.VISIBLE
        statementItems.clear()
        statementItems.addAll(items)
        statementChecked.clear()
        val hasNonSelf = items.any { !it.isSelfTransfer }
        for (item in items) {
            statementChecked.add(if (hasNonSelf) !item.isSelfTransfer else true)
        }
        val selfCount = items.count { it.isSelfTransfer }
        statementHintText.text = if (selfCount > 0 && hasNonSelf) {
            "$selfCount self transfer(s) unchecked by default · filter or tap rows"
        } else {
            "Use filters or tap any row to include or exclude"
        }
        setupStatementFilterChips()
        renderStatementRows()
    }

    private fun setupStatementFilterChips() {
        statementFilterRow.removeAllViews()
        nonSelfFilterChip = null
        selfFilterChip = null
        creditFilterChip = null

        val nonSelfCount = statementItems.count { !it.isSelfTransfer }
        val selfCount = statementItems.count { it.isSelfTransfer }
        val creditCount = statementItems.count { it.transactionType == "CREDITED" }

        fun makeChip(onClick: () -> Unit): TextView = TextView(this).apply {
            textSize = 11.5f
            setTypeface(null, Typeface.BOLD)
            maxLines = 1
            setPadding(dp(11), dp(6), dp(11), dp(6))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { marginEnd = dp(8) }
            setOnClickListener { onClick() }
        }

        if (nonSelfCount > 0) {
            nonSelfFilterChip = makeChip { toggleCategorySelection { !it.isSelfTransfer } }
            statementFilterRow.addView(nonSelfFilterChip)
        }
        if (selfCount > 0) {
            selfFilterChip = makeChip { toggleCategorySelection { it.isSelfTransfer } }
            statementFilterRow.addView(selfFilterChip)
        }
        if (creditCount > 0 && creditCount < statementItems.size) {
            creditFilterChip = makeChip { toggleCategorySelection { it.transactionType == "CREDITED" } }
            statementFilterRow.addView(creditFilterChip)
        }
    }

    private fun toggleCategorySelection(predicate: (ReceiptCandidate) -> Boolean) {
        val matchingIndices = statementItems.indices.filter { predicate(statementItems[it]) }
        if (matchingIndices.isEmpty()) return
        val allMatchingChecked = matchingIndices.all { statementChecked.getOrElse(it) { false } }
        val targetState = !allMatchingChecked
        for (idx in matchingIndices) {
            statementChecked[idx] = targetState
        }
        renderStatementRows()
    }

    private fun renderStatementRows() {
        statementRowsLayout.removeAllViews()
        for ((index, item) in statementItems.withIndex()) {
            val checked = statementChecked.getOrElse(index) { true }
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = roundedBox(cRowBg, 12f, if (checked) cBorder else Color.parseColor("#18202C"))
                setPadding(dp(8), dp(10), dp(12), dp(10))
                alpha = if (item.isSelfTransfer && !checked) 0.72f else 1f
            }
            val cb = CheckBox(this).apply {
                isChecked = checked
                setOnCheckedChangeListener { _, isChecked ->
                    statementChecked[index] = isChecked
                    row.alpha = if (item.isSelfTransfer && !isChecked) 0.72f else 1f
                    row.background = roundedBox(cRowBg, 12f, if (isChecked) cBorder else Color.parseColor("#18202C"))
                    updateStatementSummary()
                }
            }
            val info = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                    marginStart = dp(4)
                    marginEnd = dp(10)
                }
                addView(
                    TextView(this@ShareReceiptActivity).apply {
                        text = item.party
                        textSize = 13f
                        setTypeface(null, Typeface.BOLD)
                        setTextColor(cTextPrimary)
                        maxLines = 2
                        ellipsize = TextUtils.TruncateAt.END
                    },
                )
                val sub = buildString {
                    append(item.date)
                    if (!item.refNo.isNullOrBlank()) append(" · Ref ${item.refNo}")
                    if (item.isSelfTransfer) append(" · Self transfer")
                }
                addView(
                    TextView(this@ShareReceiptActivity).apply {
                        text = sub
                        textSize = 11f
                        setTextColor(if (item.isSelfTransfer) cAmber else cTextMuted)
                        maxLines = 2
                        ellipsize = TextUtils.TruncateAt.END
                        setPadding(0, dp(2), 0, 0)
                    },
                )
            }
            val isCredit = item.transactionType == "CREDITED"
            val amtNum = item.amount.toDoubleOrNull() ?: 0.0
            val amtView = TextView(this).apply {
                text = (if (isCredit) "+" else "-") + Config.formatInr(amtNum)
                textSize = 13f
                setTypeface(null, Typeface.BOLD)
                setTextColor(if (isCredit) cEmerald else cRedText)
            }
            row.addView(cb)
            row.addView(info)
            row.addView(amtView)
            row.setOnClickListener { cb.performClick() }
            statementRowsLayout.addSpaced(row, 8)
        }
        updateStatementSummary()
    }

    private fun toggleAllStatementRows() {
        val selectAll = statementChecked.any { !it }
        for (i in statementChecked.indices) statementChecked[i] = selectAll
        renderStatementRows()
    }

    private fun updateStatementSummary() {
        val count = statementChecked.count { it }
        var debitedAmt = 0.0
        var creditedAmt = 0.0
        for ((i, item) in statementItems.withIndex()) {
            if (!statementChecked.getOrElse(i) { false }) continue
            val amt = item.amount.toDoubleOrNull() ?: 0.0
            if (item.transactionType == "CREDITED") creditedAmt += amt else debitedAmt += amt
        }
        val amtText = when {
            count == 0 -> ""
            debitedAmt > 0.0 && creditedAmt > 0.0 -> " · -${Config.formatInr(debitedAmt)} / +${Config.formatInr(creditedAmt)}"
            creditedAmt > 0.0 -> " · +${Config.formatInr(creditedAmt)}"
            else -> " · -${Config.formatInr(debitedAmt)}"
        }
        statementSummaryText.text = "$count of ${statementItems.size} selected$amtText"
        toggleAllBtn.text = if (count == statementItems.size && statementItems.isNotEmpty()) "Deselect all" else "Select all"
        refreshFilterChips()
        submitText.text = if (count > 0) "Forward $count Selected to FinDos" else "Select at least 1 row"
        submitBtn.isEnabled = count > 0
        submitBtn.alpha = if (count > 0) 1f else 0.55f
    }

    private fun refreshFilterChips() {
        fun styleChip(chip: TextView?, label: String, accentColor: Int, activeBg: Int, activeBorder: Int, predicate: (ReceiptCandidate) -> Boolean) {
            if (chip == null) return
            val indices = statementItems.indices.filter { predicate(statementItems[it]) }
            val total = indices.size
            val selected = indices.count { statementChecked.getOrElse(it) { false } }
            val allSelected = total > 0 && selected == total
            chip.text = when {
                allSelected -> "✓ $label ($total)"
                selected in 1 until total -> "$label ($selected/$total)"
                else -> "$label ($total)"
            }
            if (allSelected) {
                chip.setTextColor(accentColor)
                chip.background = roundedBox(activeBg, 99f, activeBorder)
            } else if (selected > 0) {
                chip.setTextColor(cTextPrimary)
                chip.background = roundedBox(cBtnDark, 99f, activeBorder)
            } else {
                chip.setTextColor(cTextSecondary)
                chip.background = roundedBox(cRowBg, 99f, cInputBorder)
            }
        }

        styleChip(nonSelfFilterChip, "Non-self", cEmerald, cEmeraldBadgeBg, Color.parseColor("#164E3B")) { !it.isSelfTransfer }
        styleChip(selfFilterChip, "Self", cAmber, cAmberBg, Color.parseColor("#785212")) { it.isSelfTransfer }
        styleChip(creditFilterChip, "Received", cEmerald, cEmeraldBadgeBg, Color.parseColor("#164E3B")) { it.transactionType == "CREDITED" }
    }

    private fun isPdfUri(uri: Uri): Boolean {
        val mime = runCatching { contentResolver.getType(uri) }.getOrNull().orEmpty()
        return mime.equals("application/pdf", ignoreCase = true) ||
            uri.toString().lowercase(Locale.ROOT).endsWith(".pdf")
    }

    private suspend fun recognizeImagePage(uri: Uri): OcrPage = withContext(Dispatchers.IO) {
        val image = InputImage.fromFilePath(applicationContext, uri)
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        try {
            val result = awaitTextTask(recognizer, image)
            OcrPage(extractOcrLines(result), image.width.coerceAtLeast(1))
        } finally {
            runCatching { recognizer.close() }
        }
    }

    private suspend fun recognizePdfPages(uri: Uri): List<OcrPage> = withContext(Dispatchers.IO) {
        val vectorPages = try {
            extractPdfPagesViaPdfBox(uri)
        } catch (ce: kotlinx.coroutines.CancellationException) {
            throw ce
        } catch (_: Throwable) {
            emptyList()
        }
        if (vectorPages.sumOf { it.lines.size } >= 3) {
            return@withContext vectorPages
        }
        recognizePdfPagesViaOcr(uri)
    }

    private fun extractPdfPagesViaPdfBox(uri: Uri): List<OcrPage> {
        PDFBoxResourceLoader.init(applicationContext)
        val input = contentResolver.openInputStream(uri) ?: return emptyList()
        return input.use { stream ->
            PDDocument.load(stream).use { doc ->
                val maxPages = minOf(doc.numberOfPages, MAX_PDF_PAGES)
                val pages = ArrayList<OcrPage>(maxPages)
                val sinkWriter = object : Writer() {
                    override fun write(cbuf: CharArray, off: Int, len: Int) = Unit
                    override fun flush() = Unit
                    override fun close() = Unit
                }
                for (pageIndex in 0 until maxPages) {
                    val pdPage = doc.getPage(pageIndex)
                    val box = pdPage.cropBox ?: pdPage.mediaBox
                    val rawWidth = if (pdPage.rotation == 90 || pdPage.rotation == 270) {
                        (box?.height ?: 842f).coerceAtLeast(100f)
                    } else {
                        (box?.width ?: 595f).coerceAtLeast(100f)
                    }
                    val targetW = 2160
                    val coordScale = targetW.toFloat() / rawWidth
                    val glyphs = ArrayList<PositionedGlyph>(512)
                    var pendingSpace = false
                    val stripper = object : PDFTextStripper() {
                        override fun writeWordSeparator() {
                            pendingSpace = true
                        }

                        override fun writeLineSeparator() {
                            pendingSpace = true
                        }

                        override fun writeString(text: String?, textPositions: MutableList<TextPosition>?) {
                            if (textPositions == null) return
                            for (pos in textPositions) {
                                val u = pos.unicode ?: continue
                                if (u.isBlank()) {
                                    pendingSpace = true
                                    continue
                                }
                                val rawH = when {
                                    pos.heightDir > 0.5f -> pos.heightDir
                                    pos.fontSizeInPt > 0.5f -> pos.fontSizeInPt * 0.85f
                                    else -> 9f
                                }
                                val rawSpace = minOf(
                                    if (pos.widthOfSpace > 0.5f) pos.widthOfSpace else rawH * 0.3f,
                                    rawH * 0.38f,
                                )
                                glyphs.add(
                                    PositionedGlyph(
                                        text = u,
                                        x = pos.xDirAdj * coordScale,
                                        y = pos.yDirAdj * coordScale,
                                        width = pos.widthDirAdj.coerceAtLeast(0f) * coordScale,
                                        height = rawH * coordScale,
                                        spaceWidth = rawSpace * coordScale,
                                        spaceBefore = pendingSpace,
                                    ),
                                )
                                pendingSpace = false
                            }
                        }
                    }
                    stripper.sortByPosition = true
                    stripper.startPage = pageIndex + 1
                    stripper.endPage = pageIndex + 1
                    stripper.writeText(doc, sinkWriter)
                    val ocrLines = ReceiptDocumentParser.splitGlyphRunsToOcrLines(glyphs)
                    pages.add(OcrPage(ocrLines, targetW))
                }
                pages
            }
        }
    }

    private suspend fun recognizePdfPagesViaOcr(uri: Uri): List<OcrPage> = withContext(Dispatchers.IO) {
        val pfd = contentResolver.openFileDescriptor(uri, "r") ?: return@withContext emptyList()
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        val pages = mutableListOf<OcrPage>()
        pfd.use { fd ->
            PdfRenderer(fd).use { renderer ->
                val maxPages = minOf(renderer.pageCount, MAX_PDF_PAGES)
                for (i in 0 until maxPages) {
                    val page = renderer.openPage(i)
                    val targetW = 2160
                    val scale = targetW.toFloat() / page.width.coerceAtLeast(1)
                    val targetH = (page.height * scale).toInt().coerceIn(200, 3400)
                    val bitmap = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
                    try {
                        Canvas(bitmap).drawColor(Color.WHITE)
                        page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                        val result = awaitTextTask(recognizer, InputImage.fromBitmap(bitmap, 0))
                        pages.add(OcrPage(extractOcrLines(result), targetW))
                    } finally {
                        bitmap.recycle()
                        page.close()
                    }
                }
            }
        }
        runCatching { recognizer.close() }
        pages
    }

    private suspend fun awaitTextTask(
        recognizer: com.google.mlkit.vision.text.TextRecognizer,
        image: InputImage,
    ): Text = suspendCancellableCoroutine { cont ->
        recognizer.process(image)
            .addOnSuccessListener { text -> if (cont.isActive) cont.resume(text) }
            .addOnFailureListener { err -> if (cont.isActive) cont.resumeWithException(err) }
    }

    private fun extractOcrLines(result: Text): List<OcrTextLine> {
        val ocrLines = mutableListOf<OcrTextLine>()
        for (block in result.textBlocks) {
            for (line in block.lines) {
                val box = line.boundingBox
                val t = line.text.trim()
                if (t.isNotEmpty()) {
                    if (box != null) {
                        ocrLines.add(OcrTextLine(t, box.left, box.top, box.right, box.bottom))
                    } else {
                        val y = ocrLines.size * 30
                        ocrLines.add(OcrTextLine(t, 0, y, 500, y + 20))
                    }
                }
            }
        }
        return ocrLines
    }

    private fun onPrimarySubmit() {
        if (isStatementMode) {
            submitStatementRows()
        } else {
            submitSingleReceipt()
        }
    }

    private fun submitStatementRows() {
        val selected = statementItems.filterIndexed { i, _ -> statementChecked.getOrElse(i) { false } }
        if (selected.isEmpty()) return

        submitBtn.isEnabled = false
        submitText.text = "Forwarding ${selected.size} entries…"

        uiScope.launch {
            var created = 0
            var duplicates = 0
            var failed = 0
            var firstError: String? = null

            for (item in selected) {
                val amtNum = item.amount.toDoubleOrNull() ?: continue
                val cleanParty = TransactionParser.redactSensitiveText(item.party).ifBlank { "UPI transaction" }
                val parsed = ParsedTransaction(
                    amount = item.amount,
                    transactionType = item.transactionType,
                    date = item.date,
                    party = cleanParty,
                    refNo = item.refNo,
                    isTransfer = item.isSelfTransfer,
                    isUpiLiteTopUp = false,
                )
                val sanitized = TransactionParser.buildSanitizedPayload(parsed)
                val payload = JSONObject()
                    .put("app_package", item.sourcePackage)
                    .put("title", sanitized.title)
                    .put("body", sanitized.body)
                    .put("received_at", item.receivedAtMs)
                    .put("capture_source", "share_receipt")
                if (!item.refNo.isNullOrBlank()) {
                    payload.put("external_ref", item.refNo)
                }

                try {
                    val resp = withContext(Dispatchers.IO) {
                        ApiClient.authorizedRequest(
                            ctx = applicationContext,
                            path = "/api/transactions/ingest-notification",
                            method = "POST",
                            jsonBody = payload,
                        )
                    }
                    if (resp.isSuccessful) {
                        val status = resp.json?.optString("status", "created") ?: "created"
                        if (status == "duplicate") {
                            duplicates++
                        } else {
                            created++
                            Config.appendForwardLog(
                                ctx = applicationContext,
                                appPackage = item.sourcePackage,
                                displayTitle = cleanParty,
                                amount = amtNum,
                                txnType = item.transactionType,
                                status = status,
                                ok = true,
                            )
                        }
                    } else {
                        failed++
                        if (firstError == null) {
                            firstError = resp.json?.optString("error") ?: "Server error (${resp.code})"
                        }
                    }
                } catch (e: Exception) {
                    failed++
                    if (firstError == null) {
                        firstError = ApiClient.safeNetworkMessage(TokenManager.serverUrl(this@ShareReceiptActivity), e)
                    }
                }
            }

            if (failed == 0) {
                val msg = buildString {
                    append("Forwarded $created")
                    if (duplicates > 0) append(", skipped $duplicates duplicate(s)")
                }
                Toast.makeText(this@ShareReceiptActivity, msg, Toast.LENGTH_LONG).show()
                finish()
            } else {
                submitBtn.isEnabled = true
                updateStatementSummary()
                statusLine.setTextColor(cRedText)
                statusLine.text = "Logged $created, $failed failed: ${firstError.orEmpty()}"
            }
        }
    }

    private fun submitSingleReceipt() {
        val rawAmt = amountInput.text?.toString()?.trim()?.replace(",", "") ?: ""
        val numAmt = rawAmt.toDoubleOrNull()
        if (numAmt == null || !numAmt.isFinite() || numAmt <= 0.0) {
            statusLine.setTextColor(cRedText)
            statusLine.text = "Enter a valid positive amount."
            return
        }
        val formattedAmt = String.format(Locale.US, "%.2f", numAmt)
        val rawParty = partyInput.text?.toString()?.trim().orEmpty().ifBlank { "UPI transaction" }
        val cleanParty = TransactionParser.redactSensitiveText(rawParty).ifBlank { "UPI transaction" }
        val rawDate = dateInput.text?.toString()?.trim().orEmpty()
        val chosenDate = if (Regex("""^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$""").matches(rawDate)) {
            rawDate
        } else {
            detectedDate
        }
        val refNo = refInput.text?.toString()?.trim()?.uppercase(Locale.ROOT)?.takeIf { it.isNotEmpty() }

        if (TransactionParser.looksSensitive("$cleanParty ${refNo.orEmpty()}")) {
            statusLine.setTextColor(cRedText)
            statusLine.text = "Sensitive OTP/PIN terms are not allowed."
            return
        }

        val parsed = ParsedTransaction(
            amount = formattedAmt,
            transactionType = selectedType,
            date = chosenDate,
            party = cleanParty,
            refNo = refNo,
            isTransfer = false,
            isUpiLiteTopUp = false,
        )
        val sanitized = TransactionParser.buildSanitizedPayload(parsed)

        submitBtn.isEnabled = false
        submitText.text = "Forwarding…"

        val singleTimestamp = if (chosenDate == todayIst()) {
            System.currentTimeMillis()
        } else {
            ReceiptDocumentParser.noonEpochMs(chosenDate)
        }

        val payload = JSONObject()
            .put("app_package", detectedPackage)
            .put("title", sanitized.title)
            .put("body", sanitized.body)
            .put("received_at", singleTimestamp)
            .put("capture_source", "share_receipt")
        if (!refNo.isNullOrBlank()) {
            payload.put("external_ref", refNo)
        }

        uiScope.launch {
            try {
                val resp = withContext(Dispatchers.IO) {
                    ApiClient.authorizedRequest(
                        ctx = applicationContext,
                        path = "/api/transactions/ingest-notification",
                        method = "POST",
                        jsonBody = payload,
                    )
                }
                if (resp.isSuccessful) {
                    val status = resp.json?.optString("status", "created") ?: "created"
                    Config.appendForwardLog(
                        ctx = applicationContext,
                        appPackage = detectedPackage,
                        displayTitle = cleanParty,
                        amount = numAmt,
                        txnType = selectedType,
                        status = status,
                        ok = true,
                    )
                    val msg = if (status == "duplicate") "Already logged (duplicate skipped)" else "Logged ₹$formattedAmt to FinDos"
                    Toast.makeText(this@ShareReceiptActivity, msg, Toast.LENGTH_LONG).show()
                    finish()
                } else {
                    submitBtn.isEnabled = true
                    submitText.text = "Forward to FinDos"
                    statusLine.setTextColor(cRedText)
                    statusLine.text = resp.json?.optString("error") ?: "Server error (${resp.code})"
                }
            } catch (e: Exception) {
                submitBtn.isEnabled = true
                submitText.text = "Forward to FinDos"
                statusLine.setTextColor(cRedText)
                statusLine.text = ApiClient.safeNetworkMessage(TokenManager.serverUrl(this@ShareReceiptActivity), e)
            }
        }
    }

    private fun updateTypeChips() {
        val isDebit = selectedType == "DEBITED"
        debitChip.background = roundedBox(if (isDebit) cEmeraldBadgeBg else cRowBg, 10f, if (isDebit) cEmerald else cInputBorder)
        debitChip.setTextColor(if (isDebit) cEmerald else cTextSecondary)
        creditChip.background = roundedBox(if (!isDebit) cEmeraldBadgeBg else cRowBg, 10f, if (!isDebit) cEmerald else cInputBorder)
        creditChip.setTextColor(if (!isDebit) cEmerald else cTextSecondary)
    }

    private fun fieldLabel(text: String) = TextView(this).apply {
        this.text = text
        textSize = 11f
        setTypeface(null, Typeface.BOLD)
        letterSpacing = 0.06f
        setTextColor(cTextMuted)
        setPadding(0, 0, 0, dp(6))
    }

    private fun styledInput(hintText: String, type: Int) = AppCompatEditText(this).apply {
        hint = hintText
        inputType = type
        setHintTextColor(cTextMuted)
        setTextColor(cTextPrimary)
        textSize = 14f
        minimumHeight = dp(46)
        background = roundedBox(cRowBg, 10f, cInputBorder)
        setPadding(dp(14), dp(12), dp(14), dp(12))
        isSingleLine = true
    }

    private fun roundedBox(fill: Int, radiusDp: Float, strokeColor: Int? = null): GradientDrawable =
        GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = radiusDp * resources.displayMetrics.density
            setColor(fill)
            if (strokeColor != null) setStroke(dp(1), strokeColor)
        }

    private fun LinearLayout.addSpaced(child: View, bottomDp: Int) {
        val lp = (child.layoutParams as? LinearLayout.LayoutParams)
            ?: LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        lp.bottomMargin = dp(bottomDp)
        addView(child, lp)
    }

    private fun todayIst(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
        timeZone = TimeZone.getTimeZone("Asia/Kolkata")
    }.format(Date())

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    companion object {
        const val EXTRA_RECEIPT_URI = "extra_receipt_uri"
        const val EXTRA_OPEN_PICKER = "extra_open_picker"
        private const val MAX_PDF_PAGES = 10
    }
}
