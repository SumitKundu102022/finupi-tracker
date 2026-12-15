package com.findos.forwarder

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.view.View
import kotlin.math.roundToInt

/**
 * Full-screen scanner scrim with an unclipped rounded-square camera window and
 * four concentric emerald corner brackets aligned to the same cutout geometry.
 */
class QrScannerOverlayView(context: Context) : View(context) {

    var topInsetPx: Int = 0
        set(value) {
            if (field != value) {
                field = value
                updateGeometry()
                invalidate()
            }
        }

    var bottomInsetPx: Int = 0
        set(value) {
            if (field != value) {
                field = value
                updateGeometry()
                invalidate()
            }
        }

    private val cutoutRect = RectF()
    private val scrimPath = Path().apply { fillType = Path.FillType.EVEN_ODD }
    private val bracketsPath = Path()

    private val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#BA0B1018")
        style = Paint.Style.FILL
    }

    private val cutoutBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#26FFFFFF")
        style = Paint.Style.STROKE
        strokeWidth = dpF(1f)
    }

    private val bracketPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#10B981")
        style = Paint.Style.STROKE
        strokeWidth = dpF(5.5f)
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }

    private val cutoutRadius = dpF(26f)
    private val bracketGap = dpF(11f)
    private val bracketArm = dpF(26f)

    /**
     * Computes the exact visual cutout rect for any container size (used both for
     * drawing and for aligning ZXing's decoder crop rectangle).
     */
    fun computeCutoutRect(viewW: Int, viewH: Int, out: Rect) {
        val r = computeCutoutRectF(viewW, viewH)
        out.set(r.left.roundToInt(), r.top.roundToInt(), r.right.roundToInt(), r.bottom.roundToInt())
    }

    private fun computeCutoutRectF(viewW: Int, viewH: Int): RectF {
        val w = viewW.toFloat()
        val h = viewH.toFloat()
        if (w <= 0f || h <= 0f) return RectF()

        val boxSize = (w * 0.76f).coerceIn(dpF(220f), dpF(330f))
        val left = (w - boxSize) / 2f
        val minCenterY = topInsetPx + dpF(88f) + boxSize / 2f
        val maxCenterY = (h - bottomInsetPx - dpF(126f) - boxSize / 2f).coerceAtLeast(minCenterY)
        val centerY = (h * 0.41f).coerceIn(minCenterY, maxCenterY)
        val top = centerY - boxSize / 2f
        return RectF(left, top, left + boxSize, top + boxSize)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        updateGeometry()
    }

    private fun updateGeometry() {
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return

        cutoutRect.set(computeCutoutRectF(width, height))

        scrimPath.reset()
        scrimPath.addRect(0f, 0f, w, h, Path.Direction.CW)
        scrimPath.addRoundRect(cutoutRect, cutoutRadius, cutoutRadius, Path.Direction.CW)

        val bLeft = cutoutRect.left - bracketGap
        val bTop = cutoutRect.top - bracketGap
        val bRight = cutoutRect.right + bracketGap
        val bBottom = cutoutRect.bottom + bracketGap
        val arcR = cutoutRadius + bracketGap
        val arcD = arcR * 2f

        bracketsPath.reset()

        // Top-left bracket
        bracketsPath.moveTo(bLeft, bTop + arcR + bracketArm)
        bracketsPath.lineTo(bLeft, bTop + arcR)
        bracketsPath.arcTo(bLeft, bTop, bLeft + arcD, bTop + arcD, 180f, 90f, false)
        bracketsPath.lineTo(bLeft + arcR + bracketArm, bTop)

        // Top-right bracket
        bracketsPath.moveTo(bRight - arcR - bracketArm, bTop)
        bracketsPath.lineTo(bRight - arcR, bTop)
        bracketsPath.arcTo(bRight - arcD, bTop, bRight, bTop + arcD, 270f, 90f, false)
        bracketsPath.lineTo(bRight, bTop + arcR + bracketArm)

        // Bottom-left bracket
        bracketsPath.moveTo(bLeft, bBottom - arcR - bracketArm)
        bracketsPath.lineTo(bLeft, bBottom - arcR)
        bracketsPath.arcTo(bLeft, bBottom - arcD, bLeft + arcD, bBottom, 180f, -90f, false)
        bracketsPath.lineTo(bLeft + arcR + bracketArm, bBottom)

        // Bottom-right bracket
        bracketsPath.moveTo(bRight - arcR - bracketArm, bBottom)
        bracketsPath.lineTo(bRight - arcR, bBottom)
        bracketsPath.arcTo(bRight - arcD, bBottom - arcD, bRight, bBottom, 90f, -90f, false)
        bracketsPath.lineTo(bRight, bBottom - arcR - bracketArm)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (cutoutRect.isEmpty) return
        canvas.drawPath(scrimPath, scrimPaint)
        canvas.drawRoundRect(cutoutRect, cutoutRadius, cutoutRadius, cutoutBorderPaint)
        canvas.drawPath(bracketsPath, bracketPaint)
    }

    private fun dpF(v: Float): Float = v * resources.displayMetrics.density
}
