package com.findos.forwarder

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import android.view.View

/**
 * Emerald topographic contour wave hero matching the attached Welcome / Sign-In design,
 * tailored to FinDos's dark slate (#0B1018) and emerald (#10B981) palette.
 */
class TopographicHeaderView(context: Context) : View(context) {

    private val wavePath = Path()
    private val contourPath = Path()

    private val wavePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private val contourPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#2EFFFFFF")
        style = Paint.Style.STROKE
        strokeWidth = 1.35f * resources.displayMetrics.density
    }

    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#0B1018")
        style = Paint.Style.FILL
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w <= 0 || h <= 0) return

        val wf = w.toFloat()
        val hf = h.toFloat()

        wavePaint.shader = LinearGradient(
            0f,
            0f,
            wf,
            hf,
            intArrayOf(
                Color.parseColor("#0B7A56"),
                Color.parseColor("#10B981"),
                Color.parseColor("#0D9468"),
            ),
            floatArrayOf(0f, 0.55f, 1f),
            Shader.TileMode.CLAMP,
        )

        wavePath.reset()
        wavePath.moveTo(0f, 0f)
        wavePath.lineTo(wf, 0f)
        wavePath.lineTo(wf, hf * 0.80f)
        wavePath.cubicTo(
            wf * 0.72f, hf * 1.04f,
            wf * 0.36f, hf * 0.62f,
            0f, hf * 0.86f,
        )
        wavePath.close()

        contourPath.reset()
        // Organic topographic contour loops inside the emerald wave area
        addContourLoop(wf * 0.28f, hf * 0.34f, wf * 0.14f, hf * 0.18f, -15f)
        addContourLoop(wf * 0.28f, hf * 0.34f, wf * 0.24f, hf * 0.30f, -10f)
        addContourLoop(wf * 0.28f, hf * 0.34f, wf * 0.36f, hf * 0.44f, -8f)
        addContourLoop(wf * 0.28f, hf * 0.34f, wf * 0.50f, hf * 0.60f, -5f)

        addContourLoop(wf * 0.78f, hf * 0.26f, wf * 0.10f, hf * 0.13f, 20f)
        addContourLoop(wf * 0.78f, hf * 0.26f, wf * 0.20f, hf * 0.24f, 15f)
        addContourLoop(wf * 0.78f, hf * 0.26f, wf * 0.31f, hf * 0.36f, 12f)
        addContourLoop(wf * 0.78f, hf * 0.26f, wf * 0.44f, hf * 0.48f, 8f)

        addContourLoop(wf * 0.56f, hf * 0.72f, wf * 0.18f, hf * 0.16f, 10f)
        addContourLoop(wf * 0.56f, hf * 0.72f, wf * 0.30f, hf * 0.26f, 10f)
    }

    private fun addContourLoop(cx: Float, cy: Float, rx: Float, ry: Float, tiltDeg: Float) {
        val rad = Math.toRadians(tiltDeg.toDouble())
        val cos = Math.cos(rad).toFloat()
        val sin = Math.sin(rad).toFloat()
        val steps = 36
        for (i in 0..steps) {
            val t = (i.toFloat() / steps) * (Math.PI * 2.0)
            // Gentle organic harmonic wobble to mimic real cartographic contour lines
            val wobble = 1.0f + 0.10f * Math.sin(t * 2.0 + 0.6).toFloat() + 0.06f * Math.cos(t * 3.0).toFloat()
            val lx = rx * wobble * Math.cos(t).toFloat()
            val ly = ry * wobble * Math.sin(t).toFloat()
            val x = cx + lx * cos - ly * sin
            val y = cy + lx * sin + ly * cos
            if (i == 0) contourPath.moveTo(x, y) else contourPath.lineTo(x, y)
        }
        contourPath.close()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), bgPaint)
        canvas.save()
        canvas.clipPath(wavePath)
        canvas.drawPath(wavePath, wavePaint)
        canvas.drawPath(contourPath, contourPaint)
        canvas.restore()
    }
}
