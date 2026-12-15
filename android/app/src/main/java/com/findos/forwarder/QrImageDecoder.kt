package com.findos.forwarder

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.LuminanceSource
import com.google.zxing.MultiFormatReader
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.GlobalHistogramBinarizer
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.multi.qrcode.QRCodeMultiReader
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Multi-scale, multi-crop, quiet-zone-padded QR decoder for gallery photos & screenshots.
 */
object QrImageDecoder {

    private const val MAX_NATIVE_DIM = 2800

    private val decodeHints = mapOf(
        DecodeHintType.TRY_HARDER to true,
        DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE),
        DecodeHintType.CHARACTER_SET to "UTF-8",
    )

    fun decodeFromUri(ctx: Context, uri: Uri): String? {
        val base = loadArgbBitmap(ctx, uri) ?: return null
        return try {
            decodeFromBitmap(base)
        } finally {
            base.recycle()
        }
    }

    private fun loadArgbBitmap(ctx: Context, uri: Uri): Bitmap? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val decoded = runCatching {
                val src = ImageDecoder.createSource(ctx.contentResolver, uri)
                ImageDecoder.decodeBitmap(src) { decoder, info, _ ->
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    decoder.isMutableRequired = false
                    val w = info.size.width
                    val h = info.size.height
                    val longest = max(w, h)
                    if (longest > MAX_NATIVE_DIM && longest > 0) {
                        val scale = MAX_NATIVE_DIM.toFloat() / longest.toFloat()
                        decoder.setTargetSize(
                            (w * scale).roundToInt().coerceAtLeast(1),
                            (h * scale).roundToInt().coerceAtLeast(1),
                        )
                    }
                }
            }.getOrNull()
            if (decoded != null) {
                if (decoded.config == Bitmap.Config.ARGB_8888) return decoded
                val copy = decoded.copy(Bitmap.Config.ARGB_8888, false)
                decoded.recycle()
                return copy
            }
        }

        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        ctx.contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream, null, bounds)
        } ?: return null

        var sampleSize = 1
        while (bounds.outWidth / sampleSize > MAX_NATIVE_DIM || bounds.outHeight / sampleSize > MAX_NATIVE_DIM) {
            sampleSize *= 2
        }

        val opts = BitmapFactory.Options().apply {
            inSampleSize = sampleSize
            inPreferredConfig = Bitmap.Config.ARGB_8888
            inScaled = false
        }
        val raw = ctx.contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream, null, opts)
        } ?: return null

        if (raw.config == Bitmap.Config.ARGB_8888) return raw
        val copy = raw.copy(Bitmap.Config.ARGB_8888, false)
        raw.recycle()
        return copy
    }

    internal fun decodeFromBitmap(src: Bitmap): String? {
        val w = src.width
        val h = src.height
        if (w <= 0 || h <= 0) return null

        // 1. Native resolution first (handles crisp full screenshots immediately).
        tryAllBinarizers(src)?.let { return it }

        // 2. If tiny image/crop (< 480px), upscale with clean quiet-zone margin.
        if (max(w, h) < 480) {
            scaledCopy(src, w * 2, h * 2, filter = false)?.let { up ->
                try {
                    tryAllBinarizers(up)?.let { return it }
                } finally {
                    up.recycle()
                }
            }
        }

        // 3. Smooth bilinear downscales (eliminates LCD pixel moire / camera noise on photos of monitors).
        for (targetMax in intArrayOf(1100, 720, 480)) {
            if (max(w, h) > targetMax + 100) {
                val scale = targetMax.toFloat() / max(w, h).toFloat()
                val tw = (w * scale).roundToInt().coerceAtLeast(1)
                val th = (h * scale).roundToInt().coerceAtLeast(1)
                scaledCopy(src, tw, th, filter = true)?.let { ds ->
                    try {
                        tryAllBinarizers(ds)?.let { return it }
                    } finally {
                        ds.recycle()
                    }
                }
            }
        }

        // 4. Center, upper, lower, and left-column region crops (handles mobile & desktop screenshots).
        val crops = listOf(
            cropFraction(src, 0.15f, 0.15f, 0.85f, 0.85f),
            cropFraction(src, 0.05f, 0.0f, 0.95f, 0.65f),
            cropFraction(src, 0.05f, 0.35f, 0.95f, 1.0f),
            cropFraction(src, 0.0f, 0.10f, 0.60f, 0.90f),
        )
        for (crop in crops) {
            if (crop == null) continue
            try {
                tryAllBinarizers(crop)?.let { return it }
                if (max(crop.width, crop.height) > 950) {
                    val scale = 900f / max(crop.width, crop.height).toFloat()
                    scaledCopy(
                        crop,
                        (crop.width * scale).roundToInt().coerceAtLeast(1),
                        (crop.height * scale).roundToInt().coerceAtLeast(1),
                        filter = true,
                    )?.let { dsCrop ->
                        try {
                            tryAllBinarizers(dsCrop)?.let { return it }
                        } finally {
                            dsCrop.recycle()
                        }
                    }
                }
            } finally {
                crop.recycle()
            }
        }

        return null
    }

    private fun tryAllBinarizers(bitmap: Bitmap): String? {
        val padded = addWhiteQuietZone(bitmap, 24)
        return try {
            val w = padded.width
            val h = padded.height
            val pixels = IntArray(w * h)
            padded.getPixels(pixels, 0, w, 0, 0, w, h)

            val rawSource = RGBLuminanceSource(w, h, pixels)
            decodeSource(rawSource)?.let { return it }

            val boostedSource = buildContrastStretchedSource(w, h, pixels)
            if (boostedSource != null) {
                decodeSource(boostedSource)?.let { return it }
            }
            null
        } finally {
            padded.recycle()
        }
    }

    private fun decodeSource(source: LuminanceSource): String? {
        val multiReader = QRCodeMultiReader()
        val singleReader = MultiFormatReader().apply { setHints(decodeHints) }

        val bitmaps = listOf(
            BinaryBitmap(HybridBinarizer(source)),
            BinaryBitmap(GlobalHistogramBinarizer(source)),
            BinaryBitmap(HybridBinarizer(source.invert())),
            BinaryBitmap(GlobalHistogramBinarizer(source.invert())),
        )

        for (bb in bitmaps) {
            runCatching {
                val results = multiReader.decodeMultiple(bb, decodeHints)
                val texts = results.mapNotNull { it.text?.trim() }.filter { it.isNotEmpty() }
                if (texts.isNotEmpty()) {
                    return texts.firstOrNull { Config.parsePairingData(it) != null } ?: texts.first()
                }
            }
            multiReader.reset()

            runCatching {
                val r = singleReader.decodeWithState(bb)
                val text = r.text?.trim()
                if (!text.isNullOrEmpty()) return text
            }
            singleReader.reset()
        }
        return null
    }

    /**
     * Stretches low-contrast photos (e.g., washed-out laptop display shots) to full 0..255 dynamic range.
     */
    private fun buildContrastStretchedSource(w: Int, h: Int, argb: IntArray): LuminanceSource? {
        val n = w * h
        if (n <= 0) return null
        val lum = IntArray(n)
        var minL = 255
        var maxL = 0
        for (i in 0 until n) {
            val p = argb[i]
            val r = (p ushr 16) and 0xFF
            val g = (p ushr 8) and 0xFF
            val b = p and 0xFF
            val y = (r * 77 + g * 150 + b * 29) ushr 8
            lum[i] = y
            if (y < minL) minL = y
            if (y > maxL) maxL = y
        }
        val span = maxL - minL
        if (span >= 220 || span < 20) return null

        val stretchedPixels = IntArray(n)
        for (i in 0 until n) {
            val v = (((lum[i] - minL) * 255) / span).coerceIn(0, 255)
            stretchedPixels[i] = (0xFF shl 24) or (v shl 16) or (v shl 8) or v
        }
        return RGBLuminanceSource(w, h, stretchedPixels)
    }

    private fun addWhiteQuietZone(src: Bitmap, padPx: Int): Bitmap {
        val out = Bitmap.createBitmap(src.width + padPx * 2, src.height + padPx * 2, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        canvas.drawColor(Color.WHITE)
        canvas.drawBitmap(src, padPx.toFloat(), padPx.toFloat(), null)
        return out
    }

    private fun scaledCopy(src: Bitmap, targetW: Int, targetH: Int, filter: Boolean): Bitmap? {
        return runCatching { Bitmap.createScaledBitmap(src, targetW, targetH, filter) }.getOrNull()
    }

    private fun cropFraction(src: Bitmap, leftF: Float, topF: Float, rightF: Float, bottomF: Float): Bitmap? {
        val l = (src.width * leftF).roundToInt().coerceIn(0, max(0, src.width - 2))
        val t = (src.height * topF).roundToInt().coerceIn(0, max(0, src.height - 2))
        val r = (src.width * rightF).roundToInt().coerceIn(l + 2, src.width)
        val b = (src.height * bottomF).roundToInt().coerceIn(t + 2, src.height)
        val cw = r - l
        val ch = b - t
        if (cw < 40 || ch < 40) return null
        return runCatching { Bitmap.createBitmap(src, l, t, cw, ch) }.getOrNull()
    }
}
