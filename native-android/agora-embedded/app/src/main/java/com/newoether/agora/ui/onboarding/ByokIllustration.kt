package com.newoether.agora.ui.onboarding

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.newoether.agora.ui.motion.LocalAgoraMotionPolicy
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.sin

/** Page two only. The two keycaps play a demo, with no connection to provider configuration. */
@Composable
internal fun ByokIllustration(active: Boolean, playLabel: String, modifier: Modifier = Modifier) {
    val colors = MaterialTheme.colorScheme
    val motion = LocalAgoraMotionPolicy.current.allowSpatialTransitions
    val art = remember(colors) { ClockworkArt(colors.primary, colors.tertiary, colors.surface, colors.onSurface) }
    val wake = remember { Animatable(0f) }
    val tuck = remember { Animatable(0f) }
    var side by remember { mutableFloatStateOf(-1f) }
    var requested by remember { mutableFloatStateOf(-1f) }
    var replay by remember { mutableIntStateOf(0) }

    // Pager neighbours are precomposed. A new tap interrupts the current motion without
    // queueing work. Change the expression only once the face has folded back to sleep.
    LaunchedEffect(active, motion, replay) {
        if (!active || !motion) {
            wake.snapTo(if (motion) 0f else 1f)
            tuck.snapTo(0f)
            return@LaunchedEffect
        }
        if (wake.value > 0f) tuck.animateTo(1f, tween(180))
        side = requested
        wake.snapTo(0f)
        tuck.snapTo(0f)
        wake.animateTo(1f, tween(1620, easing = LinearEasing))
    }

    BoxWithConstraints(
        modifier.widthIn(max = 408.dp).aspectRatio(340f / 320f),
        contentAlignment = AbsoluteAlignment.TopLeft,
    ) {
        val unit = maxWidth / 340f
        val left = remember { MutableInteractionSource() }
        val right = remember { MutableInteractionSource() }
        val leftDown by left.collectIsPressedAsState()
        val rightDown by right.collectIsPressedAsState()
        val depth = animateFloatAsState(
            if (motion && active && (leftDown || rightDown)) 1f else 0f,
            spring(dampingRatio = 0.8f, stiffness = 900f), label = "key travel",
        )
        // Remember which cap is returning even after the pointer leaves the hit area.
        var lastPress by remember { mutableFloatStateOf(-1f) }
        LaunchedEffect(leftDown, rightDown) {
            if (leftDown || rightDown) lastPress = if (rightDown) 1f else -1f
        }
        Canvas(Modifier.matchParentSize()) {
            with(art) {
                drawClockwork(
                    if (motion) wake.value else 1f, if (motion) side else requested, if (motion) depth.value else 0f,
                    tuck = if (motion) tuck.value else 0f, pressedSide = lastPress,
                )
            }
        }
        val labelSize = with(LocalDensity.current) {
            minOf(15f * unit.value, (unit * 17).toSp().value).sp
        }
        repeat(2) { index ->
            val key = if (index == 0) -1f else 1f
            val hit = if (active) Modifier.clickable(
                interactionSource = if (index == 0) left else right, indication = null,
                role = Role.Button, onClickLabel = playLabel,
            ) {
                requested = key
                if (motion) replay++
            } else Modifier
            val targetHeight = maxOf(48.dp, unit * 54)
            Box(
                Modifier.absoluteOffset(x = unit * (60 + 114 * index), y = unit * 261 - targetHeight / 2)
                    .size(unit * 106, targetHeight).then(hit),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    if (index == 0) "API" else "GGUF",
                    color = colors.onSurface, fontWeight = FontWeight.Bold, fontSize = labelSize,
                    lineHeight = labelSize,
                    maxLines = 1,
                    modifier = Modifier.absoluteOffset(x = unit * 12).graphicsLayer {
                        translationY = if (motion && lastPress == key) depth.value * unit.toPx() * 4f else 0f
                    },
                )
            }
        }
    }
}

/** Wind-up automaton, drawn in a 340 × 320 space. Only the canvas and label layers read frame values. */
internal class ClockworkArt(
    private val primary: Color,
    private val secondary: Color,
    private val surface: Color,
    private val ink: Color,
) {
    private val gold = Color(0xFFFFBA52)
    private val brass = Color(0xFFB56D27)
    private val shell = lerp(primary, Color.White, 0.85f)
    private val rim = lerp(primary, Color(0xFF233354), 0.45f)
    private val enamel = Brush.verticalGradient(listOf(Color.White, shell, lerp(shell, primary, 0.23f)), -54f, 57f)
    private val glass = Brush.verticalGradient(listOf(Color(0xFF283957), Color(0xFF101827)), -40f, 38f)
    private val glow = Brush.radialGradient(
        listOf(lerp(surface, primary, 0.23f), surface), Offset(170f, 147f), 146f,
    )
    private val screenLight = Color(0xFF99F4EB)
    private val line = Stroke(2.5f, cap = StrokeCap.Round)
    private val cloud = Path().apply {
        moveTo(-8f, 7f)
        cubicTo(-15f, 7f, -16f, -4f, -8f, -4f)
        cubicTo(-6f, -14f, 8f, -12f, 8f, -3f)
        cubicTo(15f, -3f, 15f, 7f, 8f, 7f)
        close()
    }
    private val smile = Path().apply {
        moveTo(-8f, 0f)
        cubicTo(-5f, 7f, 5f, 7f, 8f, 0f)
    }
    private val star = Path().apply {
        moveTo(0f, -12f)
        quadraticTo(1.5f, -1.5f, 10f, 0f)
        quadraticTo(1.5f, 1.5f, 0f, 12f)
        quadraticTo(-1.5f, 1.5f, -10f, 0f)
        quadraticTo(-1.5f, -1.5f, 0f, -12f)
        close()
    }

    private fun Float.phase(start: Float, end: Float) = ((this - start) / (end - start)).coerceIn(0f, 1f)
    private fun Float.smooth() = this * this * (3f - 2f * this)

    // Unit step response of an underdamped spring, with zero initial velocity.
    private fun Float.springUp(): Float {
        val t = this * 12f
        return 1f - exp(-0.59f * t) * (cos(t) + 0.59f * sin(t))
    }

    fun DrawScope.drawClockwork(
        progress: Float, side: Float, press: Float, tuck: Float = 0f, pressedSide: Float = side,
    ) {
        val active = 1f - tuck
        val wind = progress.phase(0f, 0.42f).smooth()
        val lift = progress.phase(0.27f, 0.91f).springUp() * active
        val tension = sin(wind * PI).toFloat() * active
        val look = progress.phase(0.47f, 0.79f).smooth() * active
        val blink = sin(progress.phase(0.67f, if (side < 0f) 0.76f else 0.84f) * PI).toFloat()
        val awake = progress.phase(0.26f, 0.43f).smooth() * active
        val y = 156f + tension * 5f - 30f * lift
        val accent = if (side < 0f) primary else secondary
        scale(size.width / 340f, Offset.Zero) {
            drawCircle(glow, 146f, Offset(170f, 147f))
            drawOval(ink, Offset(50f, 282f), Size(240f, 25f), alpha = 0.09f)
            // A fixed collar hides the lower end of the telescopic spring.
            drawRoundRect(rim, Offset(148f, 161f), Size(44f, 69f), CornerRadius(12f))
            repeat(4) { i ->
                val bandY = 218f - (218f - y - 48f) * (i + 1) / 5f
                drawRoundRect(lerp(shell, rim, 0.32f), Offset(145f, bandY - 2f), Size(50f, 4f), CornerRadius(2f))
            }
            drawRoundRect(rim, Offset(122f, 209f), Size(96f, 22f), CornerRadius(11f))
            drawConsole(press, pressedSide)
            translate(170f, y) {
                rotate(3.5f * side * look - 5f * tension, Offset.Zero) {
                    drawKey(wind, tension)
                    drawFace(awake, blink, side * look)
                }
            }

            val signal = progress.phase(0.49f, 0.94f).springUp() * active
            if (signal > 0f) {
                translate(170f + side * 108f, 74f - signal * 14f) {
                    scale(signal, Offset.Zero) {
                        drawCircle(ink, 25f, Offset(0f, 3f), alpha = 0.10f)
                        drawCircle(lerp(surface, accent, 0.14f), 25f, Offset.Zero)
                        drawCircle(accent, 25f, Offset.Zero, alpha = 0.48f, style = Stroke(1.4f))
                        drawSymbol(side, accent)
                    }
                }
                drawCircle(accent, 3.5f * signal, Offset(170f + side * 91f, 92f))
                drawCircle(accent, 2f * signal, Offset(170f + side * 83f, 98f))
                sparkle(170f - side * 101f, 70f, gold, signal)
                sparkle(170f - side * 84f, 47f, secondary, signal * 0.48f)
                sparkle(170f + side * 122f, 170f, primary, signal * 0.56f)
            }
        }
    }

    private fun DrawScope.sparkle(x: Float, y: Float, color: Color, amount: Float) {
        translate(x, y) { scale(amount, Offset.Zero) { drawPath(star, color) } }
    }

    private fun DrawScope.drawKey(wind: Float, tension: Float) {
        drawRoundRect(brass, Offset(-6f, -84f), Size(12f, 38f), CornerRadius(5f))
        drawRoundRect(gold, Offset(-4f, -84f), Size(6f, 38f), CornerRadius(3f))
        drawRoundRect(rim, Offset(-17f, -62f), Size(34f, 14f), CornerRadius(6f))
        // Project the bow onto the screen as it turns about the shaft. Keep the metal's edge visible.
        val width = cos(wind * 2f * PI).toFloat()
        translate(top = -82f + tension * 2f) {
            scale(0.14f + 0.86f * kotlin.math.abs(width), 1f, Offset.Zero) {
                repeat(2) { i ->
                    val center = Offset(if (i == 0) -14f else 14f, 0f)
                    drawCircle(brass, 13f, center + Offset(0f, 2f), style = Stroke(7f))
                    drawCircle(gold, 13f, center, style = Stroke(7f))
                    drawArc(Color(0xFFFFE7AB), 203f, 76f, false, center - Offset(13f, 13f),
                        Size(26f, 26f), style = line)
                }
            }
        }
    }

    private fun DrawScope.drawFace(awake: Float, blink: Float, gaze: Float) {
        val chassis = Size(168f, 110f)
        val corner = CornerRadius(41f)
        drawRoundRect(rim, Offset(-96f, -21f), Size(192f, 48f), CornerRadius(17f))
        drawRoundRect(rim, Offset(-84f, -49f), chassis, corner)
        drawRoundRect(enamel, Offset(-84f, -55f), chassis, corner)
        drawRoundRect(rim, Offset(-84f, -55f), chassis, corner, alpha = 0.24f, style = Stroke(1.3f))
        drawRoundRect(shell, Offset(-70f, -41f), Size(140f, 84f), CornerRadius(31f))
        drawRoundRect(glass, Offset(-69f, -41f), Size(138f, 81f), CornerRadius(30f))
        drawArc(Color.White, 180f, 90f, false, Offset(-62f, -34f), Size(48f, 48f), 0.22f, line)
        drawRoundRect(rim, Offset(-12f, 46f), Size(24f, 4f), CornerRadius(2f))
        drawRoundRect(gold, Offset(-12f, 46f), Size(24f, 4f), CornerRadius(2f), alpha = awake)
        translate(7f * gaze, 4f - 8f * kotlin.math.abs(gaze)) {
            repeat(2) { i ->
                // The local chip earns a wink, the cloud gets a quick blink.
                val open = if (gaze > 0f && i == 0) awake else awake * (1f - blink)
                val x = if (i == 0) -28f else 28f
                val height = 4f + 20f * open
                val width = 20f - 7f * open
                drawCircle(screenLight, 18f, Offset(x, -3f), alpha = 0.08f * open)
                drawRoundRect(
                    lerp(Color(0xFF97A9CB), screenLight, awake), Offset(x - width / 2f, -3f - height / 2f),
                    Size(width, height), CornerRadius(9f),
                )
                drawCircle(Color.White, 2.7f, Offset(x - 1.5f, -9f), alpha = open)
                drawOval(Color(0xFFFFAB99), Offset(x * 1.42f - 7f, 10f), Size(14f, 6f), alpha = awake)
            }
            translate(top = 9f) {
                drawPath(smile, screenLight, alpha = awake, style = Stroke(3.6f, cap = StrokeCap.Round))
                drawCircle(screenLight, 3f, Offset.Zero, alpha = 1f - awake)
            }
        }
    }

    private fun DrawScope.drawConsole(press: Float, pressedSide: Float) {
        drawRoundRect(rim, Offset(47f, 229f), Size(246f, 74f), CornerRadius(26f))
        drawRoundRect(lerp(surface, primary, 0.23f), Offset(47f, 223f), Size(246f, 74f), CornerRadius(26f))
        repeat(2) { index ->
            val side = if (index == 0) -1f else 1f
            val color = if (side < 0) primary else secondary
            val drop = if (pressedSide == side) 4f * press else 0f
            translate(170f + 57f * side, 261f) {
                val corner = CornerRadius(16f)
                val cap = Size(104f, 47f)
                drawRoundRect(lerp(surface, color, 0.68f), Offset(-52f, -18f), cap, corner)
                translate(top = drop) {
                    val tint = if (pressedSide == side) 0.055f + press * 0.1f else 0.055f
                    drawRoundRect(lerp(surface, color, tint), Offset(-52f, -24f), cap, corner)
                    drawRoundRect(color, Offset(-52f, -24f), cap, corner, alpha = 0.32f, style = Stroke(1.3f))
                    translate(left = -27f) { drawSymbol(side, color) }
                }
            }
        }
    }

    private fun DrawScope.drawSymbol(side: Float, color: Color) {
        if (side < 0f) {
            drawPath(cloud, color, style = line)
        } else {
            drawRoundRect(color, Offset(-8f, -8f), Size(16f, 16f), CornerRadius(3f), style = line)
            drawRoundRect(color, Offset(-3.5f, -3.5f), Size(7f, 7f), CornerRadius(1.5f))
            repeat(4) { edge ->
                rotate(90f * edge, Offset.Zero) {
                    for (x in -4..4 step 8) {
                        drawLine(color, Offset(x.toFloat(), -8f), Offset(x.toFloat(), -12f), 2f, StrokeCap.Round)
                    }
                }
            }
        }
    }
}
