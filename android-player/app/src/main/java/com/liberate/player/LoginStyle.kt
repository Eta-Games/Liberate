package com.liberate.player

import android.animation.ValueAnimator
import android.app.Activity
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.view.View
import android.view.ViewGroup
import android.view.animation.LinearInterpolator
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

private fun Activity.px(value: Int) = value * resources.displayMetrics.density

private fun Activity.vt323() = Typeface.createFromAsset(assets, "vt323.ttf")

fun Activity.retro(view: View) {
    (view.background as? GradientDrawable)?.cornerRadius = px(2)
    if (view is Button) {
        view.typeface = vt323()
        view.textSize = 21f
    }
}

private fun loop(view: View, millis: Long, step: (Float) -> Unit) {
    val animator = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = millis
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener { step(it.animatedValue as Float) }
    }
    view.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(v: View) = animator.start()
        override fun onViewDetachedFromWindow(v: View) = animator.cancel()
    })
}

private class Lines(private val draw: Canvas.(Float, Float, Paint) -> Unit) : Drawable() {
    private val paint = Paint()
    override fun draw(canvas: Canvas) = canvas.draw(bounds.width().toFloat(), bounds.height().toFloat(), paint)
    override fun setAlpha(alpha: Int) {}
    override fun setColorFilter(filter: ColorFilter?) {}
    @Deprecated("Deprecated in Java")
    override fun getOpacity() = PixelFormat.TRANSLUCENT
}

fun Activity.decorateLogin(scroll: ScrollView, column: LinearLayout) {
    val glow = GradientDrawable().apply {
        gradientType = GradientDrawable.RADIAL_GRADIENT
        gradientRadius = px(420)
        setGradientCenter(.85f, 0f)
        colors = intArrayOf(Color.rgb(74, 14, 24), Color.rgb(8, 7, 10))
    }
    val scanlines = Lines { width, height, paint ->
        paint.color = Color.argb(40, 0, 0, 0)
        var y = 0f
        while (y < height) {
            drawRect(0f, y, width, y + px(1), paint)
            y += px(3)
        }
    }
    scroll.background = LayerDrawable(arrayOf(glow, scanlines))

    var phase = 0f
    val topLine = Lines { width, _, paint ->
        val start = (phase * 2 - 1) * width
        paint.shader = LinearGradient(start, 0f, start + width, 0f,
            intArrayOf(Color.TRANSPARENT, Color.rgb(224, 86, 82), Color.rgb(157, 38, 46), Color.TRANSPARENT),
            null, Shader.TileMode.REPEAT)
        drawRect(0f, 0f, width, px(3), paint)
    }
    val card = GradientDrawable(GradientDrawable.Orientation.TL_BR,
        intArrayOf(Color.rgb(25, 23, 27), Color.rgb(16, 18, 22))).apply {
        setStroke(px(1).toInt(), Color.rgb(97, 64, 71))
        cornerRadius = px(2)
    }
    column.background = LayerDrawable(arrayOf(card, topLine))
    loop(column, 2600) { phase = it; column.invalidate() }

    val font = vt323()
    fun style(view: View) {
        retro(view)
        if (view is TextView && view !is Button && view !is EditText && view.typeface == Typeface.MONOSPACE) {
            view.typeface = font
            view.textSize = view.textSize / resources.displayMetrics.scaledDensity * 1.3f
        }
        if (view is ImageView) loop(view, 5000) { view.imageAlpha = if (it in .92f..< .94f) 90 else 255 }
        if (view is TextView && view.text.toString() == "Entra nella lobby") loop(view, 4500) {
            val glitch = it > .93f
            view.translationX = if (!glitch) 0f else if (it < .96f) -px(4) else px(3)
            view.setShadowLayer(1f, px(if (glitch) 5 else 1), 0f, Color.argb(170, 255, 43, 78))
        }
        if (view is ViewGroup) for (i in 0 until view.childCount) style(view.getChildAt(i))
    }
    style(column)
}
