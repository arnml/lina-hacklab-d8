package com.arnml.lina

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

// Motion and the fictional bank, matching web/app/motion-parts.jsx and web/app/motion.css.

/** False when the person turned animations off (Developer options or Accessibility "Remove animations"). */
fun motionEnabled() = android.animation.ValueAnimator.areAnimatorsEnabled()

/** Same curve as the web count-up: fast start, soft landing. */
private val CountEasing = CubicBezierEasing(0.16f, 1f, 0.3f, 1f)

/** Gentle spring shared by screen transitions and sheets (web SPRING: stiffness 260, damping 28). */
fun <T> linaSpring() = spring<T>(dampingRatio = 0.85f, stiffness = Spring.StiffnessMediumLow)

/**
 * A number that counts from [from] to [value]. Screen readers read the final value only.
 * [from] null shows [value] directly.
 */
@Composable
fun CountUpText(
    value: Double,
    from: Double?,
    format: (Double) -> String,
    color: Color,
    fontSize: Int,
    modifier: Modifier = Modifier,
    delayMs: Long = 250,
    durationMs: Int = 1100,
) {
    val animated = remember { Animatable((from ?: value).toFloat()) }
    LaunchedEffect(value) {
        if (!motionEnabled() || animated.value == value.toFloat()) {
            animated.snapTo(value.toFloat())
            return@LaunchedEffect
        }
        delay(delayMs)
        animated.animateTo(value.toFloat(), tween(durationMs, easing = CountEasing))
    }
    Text(
        format(animated.value.toDouble()),
        color = color, fontSize = fontSize.sp, lineHeight = (fontSize + 6).sp, fontWeight = FontWeight.Bold,
        modifier = modifier.semantics { contentDescription = format(value) },
    )
}

private val PIX_STEPS = listOf("Pix aguardando", "Pix recebido", "Cotas registradas")
private val StepAmber = Color(0xFF96641D)
private val StepAmberFill = Color(0xFFF6EBCB)
private val StepIdle = Color(0xFF9AABA4)

/** Pix aguardando → Pix recebido → Cotas registradas. [stage] is the step reached (0–2); the newest step animates in. */
@Composable
fun PixStepper(stage: Int) {
    val progress = remember { Animatable(if (motionEnabled()) (stage - 1).coerceAtLeast(0).toFloat() else stage.toFloat()) }
    LaunchedEffect(stage) { progress.animateTo(stage.toFloat(), tween(650, delayMillis = 120, easing = CubicBezierEasing(.65f, 0f, .35f, 1f))) }
    val ping = rememberInfiniteTransition(label = "pixStepPing")
    val pingPhase by ping.animateFloat(0f, 1f, infiniteRepeatable(tween(1600), RepeatMode.Restart), label = "pixStepPingPhase")
    val done = { index: Int -> stage > 0 && index <= stage }
    val current = PIX_STEPS.indices.firstOrNull { !done(it) }
    Box(
        Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 16.dp)
            .semantics { contentDescription = "Situação do pedido: ${PIX_STEPS[stage]}"; liveRegion = LiveRegionMode.Polite },
    ) {
        // Tracks behind the dots: track i joins step i and step i + 1.
        Canvas(Modifier.fillMaxWidth().height(28.dp)) {
            val column = size.width / 3
            val y = size.height / 2
            val gap = 18.dp.toPx()
            for (index in 0..1) {
                val start = column * index + column / 2 + gap
                val end = column * (index + 1) + column / 2 - gap
                drawLine(CardBorder, Offset(start, y), Offset(end, y), 2.dp.toPx())
                val fill = (progress.value - index).coerceIn(0f, 1f)
                if (fill > 0f) drawLine(Green, Offset(start, y), Offset(start + (end - start) * fill, y), 2.dp.toPx())
            }
        }
        Row(Modifier.fillMaxWidth()) {
            PIX_STEPS.forEachIndexed { index, label ->
                val isDone = done(index)
                val isCurrent = index == current
                val fill by animateColorAsState(if (isDone) Green else if (isCurrent) StepAmberFill else Paper, tween(300), label = "pixStepFill")
                val ring by animateColorAsState(if (isDone) Green else if (isCurrent) StepAmber else StepIdle, tween(300), label = "pixStepRing")
                val checkScale = remember { Animatable(if (isDone && (index < stage || !motionEnabled())) 1f else 0f) }
                LaunchedEffect(isDone) {
                    if (isDone) { delay(150L + index * 120L); checkScale.animateTo(1f, spring(dampingRatio = .5f, stiffness = 400f)) } else checkScale.snapTo(0f)
                }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(28.dp), contentAlignment = Alignment.Center) {
                        if (isCurrent && motionEnabled()) {
                            Box(Modifier.size(28.dp).graphicsLayer { scaleX = 1f + pingPhase * .45f; scaleY = 1f + pingPhase * .45f; alpha = 1f - pingPhase }
                                .border(2.dp, StepAmber.copy(alpha = .35f), CircleShape))
                        }
                        Box(Modifier.size(28.dp).background(fill, CircleShape).border(2.dp, ring, CircleShape), contentAlignment = Alignment.Center) {
                            if (isDone) CheckMark(Color.White, Modifier.size(16.dp).scale(checkScale.value))
                        }
                    }
                    Text(label, color = if (isDone || isCurrent) Green else Muted, fontSize = 12.sp, lineHeight = 16.sp,
                        fontWeight = if (isDone || isCurrent) FontWeight.Bold else FontWeight.Medium, textAlign = TextAlign.Center)
                }
            }
        }
    }
}

@Composable
fun CheckMark(color: Color, modifier: Modifier = Modifier, strokeDp: Float = 2.6f, drawn: Float = 1f) {
    Canvas(modifier) {
        val stroke = Stroke(width = strokeDp.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val path = Path().apply {
            moveTo(size.width * 5 / 24, size.height * 12.5f / 24)
            lineTo(size.width * 9.2f / 24, size.height * 16.7f / 24)
            lineTo(size.width * 19 / 24, size.height * 7 / 24)
        }
        if (drawn >= 1f) drawPath(path, color, style = stroke)
        else {
            val measure = androidx.compose.ui.graphics.PathMeasure().apply { setPath(path, false) }
            val partial = Path()
            measure.getSegment(0f, measure.length * drawn, partial, true)
            drawPath(partial, color, style = stroke)
        }
    }
}

/**
 * Simulated fingerprint for the ready-made demo profiles, shown while the server signs (web BiometricSheet).
 * [state] is "scanning", "done" or null (hidden).
 */
@Composable
fun BiometricSheet(state: String?, summary: List<Pair<String, String>>) {
    var shownSummary by remember { mutableStateOf(summary) }
    var shownState by remember { mutableStateOf(state ?: "scanning") }
    if (state != null) { shownSummary = summary; shownState = state }
    AnimatedVisibility(state != null, enter = fadeIn(tween(200)), exit = fadeOut(tween(200))) {
        Box(
            Modifier.fillMaxSize().background(Color(0x66000000))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {},
            contentAlignment = Alignment.BottomCenter,
        ) {
            Column(
                Modifier.animateEnterExit(enter = slideInVertically(linaSpring()) { it }, exit = slideOutVertically(linaSpring()) { it })
                    .fillMaxWidth().background(Color(0xFFF6F8F5), RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp))
                    .navigationBarsPadding()
                    .padding(start = 24.dp, end = 24.dp, top = 12.dp, bottom = 28.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(Modifier.width(40.dp).height(4.dp).background(CardBorder, RoundedCornerShape(2.dp)))
                val done = shownState == "done"
                Text(if (done) "Confirmado" else "Confirme com a digital", color = Ink, fontSize = 21.sp, lineHeight = 27.sp,
                    fontWeight = FontWeight.Bold, modifier = Modifier.semantics { heading() })
                if (shownSummary.isNotEmpty()) {
                    Column(Modifier.fillMaxWidth().background(Color.White, RoundedCornerShape(14.dp)).border(1.dp, CardBorder, RoundedCornerShape(14.dp))
                        .padding(horizontal = 14.dp, vertical = 8.dp)) {
                        shownSummary.forEachIndexed { index, (label, value) ->
                            if (index > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0xFFEEF2EF)))
                            Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(label, color = Muted, fontSize = 14.sp, lineHeight = 19.sp)
                                Text(value, color = Ink, fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.End)
                            }
                        }
                    }
                }
                Fingerprint(done)
                Text(
                    if (done) "Assinatura conferida pela Lina." else "Demonstração: a digital é simulada e a Lina assina por este perfil.",
                    color = Color(0xFF4D5F62), fontSize = 13.sp, lineHeight = 18.sp, textAlign = TextAlign.Center,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
                )
            }
        }
    }
}

@Composable
private fun Fingerprint(done: Boolean) {
    val background by animateColorAsState(if (done) Green else CardTint, tween(250), label = "bioBackground")
    val scan = rememberInfiniteTransition(label = "bioScan")
    val scanY by scan.animateFloat(0.17f, 0.81f, infiniteRepeatable(tween(1100), RepeatMode.Reverse), label = "bioScanY")
    val check = remember { Animatable(0f) }
    LaunchedEffect(done) { if (done) check.animateTo(1f, tween(300)) else check.snapTo(0f) }
    Box(Modifier.size(84.dp).background(background, CircleShape), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(56.dp)) {
            val ridge = if (done) Color.White.copy(alpha = .18f) else Green
            val stroke = Stroke(width = 2.4.dp.toPx(), cap = StrokeCap.Round)
            val center = Offset(size.width / 2, size.height * .56f)
            // Concentric open arcs read as a fingerprint without an icon font.
            listOf(5f, 10f, 15f, 20f, 25f).forEachIndexed { index, radiusDp ->
                val radius = radiusDp.dp.toPx()
                val sweep = 250f - index * 14f
                drawArc(ridge, startAngle = 90f + (360f - sweep) / 2 + index * 6f, sweepAngle = sweep, useCenter = false,
                    topLeft = Offset(center.x - radius, center.y - radius * 1.15f), size = Size(radius * 2, radius * 2.3f), style = stroke)
            }
        }
        if (done) CheckMark(Color.White, Modifier.size(40.dp), strokeDp = 4f, drawn = check.value)
        else if (motionEnabled()) {
            Canvas(Modifier.size(84.dp)) {
                val y = size.height * scanY
                drawRoundRect(Color(0x552F8F6C), Offset(size.width * .1f, y - 5.dp.toPx()), Size(size.width * .8f, 10.dp.toPx()), CornerRadius(5.dp.toPx()))
                drawRoundRect(Color(0xFF2F8F6C), Offset(size.width * .1f, y - 1.5.dp.toPx()), Size(size.width * .8f, 3.dp.toPx()), CornerRadius(2.dp.toPx()))
            }
        }
    }
}

// ---- Banco Aurora (fictional) --------------------------------------------------------------------------------

val BankScreenBg = Color(0xFF171B26)
private val BankInk = Color(0xFFF3F1EE)
private val BankSoft = Color(0xFFC9C4BD)
private val BankFaint = Color(0xFFA7A29B)
private val BankLabel = Color(0xFF5B5750)
private val Sunrise = listOf(Color(0xFFFFB37A), Color(0xFFFF7A8A))
private val SunriseButton = listOf(Color(0xFFFFB37A), Color(0xFFFF8A8A))

@Composable
private fun BankLogo() {
    Box(Modifier.size(36.dp).background(Brush.linearGradient(Sunrise), RoundedCornerShape(11.dp)), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(24.dp)) {
            val unit = size.width / 32
            val stroke = Stroke(width = 2.2.dp.toPx(), cap = StrokeCap.Round)
            // Half sun on the horizon, with three rays.
            drawArc(BankScreenBg, 180f, 180f, true, Offset(5 * unit, 11 * unit), Size(22 * unit, 22 * unit))
            drawLine(BankScreenBg, Offset(16 * unit, 5 * unit), Offset(16 * unit, 9 * unit), stroke.width, StrokeCap.Round)
            drawLine(BankScreenBg, Offset(6.5f * unit, 9.5f * unit), Offset(9.3f * unit, 12.3f * unit), stroke.width, StrokeCap.Round)
            drawLine(BankScreenBg, Offset(25.5f * unit, 9.5f * unit), Offset(22.7f * unit, 12.3f * unit), stroke.width, StrokeCap.Round)
            drawLine(BankScreenBg, Offset(2 * unit, 22 * unit), Offset(30 * unit, 22 * unit), stroke.width, StrokeCap.Round)
        }
    }
}

@Composable
private fun BankButton(label: String, primary: Boolean, enabled: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    PressableButton(
        onClick = onClick, enabled = enabled, shape = shape,
        modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp).heightIn(min = 56.dp)
            .then(if (primary) Modifier.background(Brush.horizontalGradient(SunriseButton), shape) else Modifier.border(1.dp, Color(0x33FFFFFF), shape))
            .graphicsLayer { alpha = if (enabled) 1f else .6f },
    ) {
        Text(label, color = if (primary) BankScreenBg else BankInk, fontSize = 17.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
    }
}

@Composable
private fun BankRow(label: String, value: String) {
    Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x14000000)))
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = BankLabel, fontSize = 14.sp)
        Spacer(Modifier.width(12.dp))
        Text(value, color = BankScreenBg, fontSize = 14.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.End)
    }
}

/**
 * The fictional "Banco Aurora" app for the simulated Pix. "pay" shows the Pix to Lina and its confirmation, which
 * calls the same `pay` action as before; "payout" shows the redemption Pix arriving. No money moves.
 */
@Composable
fun BankScreen(
    pay: Boolean,
    amount: Double,
    orderCode: String?,
    balance: Double,
    balanceBefore: Double?,
    payer: String,
    busy: Boolean,
    error: String,
    onConfirm: () -> Unit,
    onBack: () -> Unit,
) {
    val cardOffset = remember { Animatable(if (motionEnabled()) 1f else 0f) }
    LaunchedEffect(Unit) { delay(220); cardOffset.animateTo(0f, linaSpring()) }
    Column(Modifier.fillMaxSize().background(BankScreenBg)) {
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 8.dp)) {
            Row(Modifier.fillMaxWidth().height(52.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                BankLogo()
                Text(Bank.NAME, color = BankInk, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.weight(1f))
                Text("FICTÍCIO", color = BankSoft, fontSize = 11.sp, letterSpacing = 1.sp,
                    modifier = Modifier.border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(999.dp)).padding(horizontal = 8.dp, vertical = 2.dp)
                        .semantics { contentDescription = "Banco fictício" })
            }
            Column(
                Modifier.padding(top = 12.dp).fillMaxWidth()
                    .background(Brush.linearGradient(listOf(Color(0xFF262C3D), Color(0xFF1D2230))), RoundedCornerShape(20.dp))
                    .border(1.dp, Color(0x14FFFFFF), RoundedCornerShape(20.dp)).padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("Saldo em conta", color = BankSoft, fontSize = 14.sp)
                CountUpText(balance, balanceBefore, ::money, Color.White, 30, delayMs = 500, durationMs = 1200)
                Text(payer, color = Color(0xFF9F9A93), fontSize = 13.sp)
            }
            Text(if (pay) "Pix para Lina" else "Pix recebido", color = Color.White, fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(top = 24.dp, bottom = 12.dp).semantics { heading() })
            Column(
                Modifier.fillMaxWidth()
                    .graphicsLayer {
                        translationY = cardOffset.value * (if (pay) 18.dp.toPx() else -24.dp.toPx())
                        alpha = 1f - cardOffset.value.coerceIn(0f, 1f)
                        if (!pay) { scaleX = 1f - cardOffset.value * .04f; scaleY = scaleX }
                    }
                    .background(if (pay) Brush.linearGradient(listOf(BankInk, BankInk)) else Brush.linearGradient(listOf(Color(0xFFFFF3E6), Color(0xFFFFE3E3))), RoundedCornerShape(20.dp))
                    .padding(18.dp),
            ) {
                Text(if (pay) "VALOR" else "ENTRADA", color = BankLabel, fontSize = 13.sp, letterSpacing = 1.sp)
                Text((if (pay) "" else "+ ") + money(amount), color = BankScreenBg, fontSize = 32.sp, lineHeight = 40.sp, fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(top = 4.dp, bottom = 10.dp))
                if (pay) {
                    BankRow("Para", Bank.PAYEE)
                    orderCode?.let { BankRow("Pedido", it) }
                    BankRow("Tipo", "Pix copia e cola")
                } else {
                    BankRow("De", Bank.PAYEE)
                    BankRow("Motivo", "Resgate de cotas")
                }
            }
            if (error.isNotEmpty()) {
                Text(error, color = Color(0xFF6B1F2A), fontSize = 14.sp, lineHeight = 20.sp,
                    modifier = Modifier.padding(top = 12.dp).fillMaxWidth().background(Color(0xFFFFE3E3), RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 10.dp)
                        .semantics { liveRegion = LiveRegionMode.Polite })
            }
            Text(
                if (pay) "Banco fictício. Nenhum dinheiro real é movimentado." else "Banco fictício. Pix simulado; nenhum dinheiro real é movimentado.",
                color = BankFaint, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 14.dp),
            )
        }
        Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 10.dp)) {
            if (pay) {
                BankButton(if (busy) "Enviando Pix…" else "Pagar ${money(amount)}", primary = true, enabled = !busy, onClick = onConfirm)
                BankButton("Voltar para a Lina", primary = false, enabled = !busy, onClick = onBack)
            } else BankButton("Voltar para a Lina", primary = true, enabled = true, onClick = onBack)
        }
    }
}

/** Rounds a share count while it counts up. */
fun sharesCount(value: Double) = shares(value.roundToInt())
