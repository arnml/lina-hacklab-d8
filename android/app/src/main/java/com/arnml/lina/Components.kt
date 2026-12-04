package com.arnml.lina

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.alpha
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Palette shared with the web app (web/app/style.css).
val Green = Color(0xFF174D42)
val Dark = Color(0xFF103D35)
val Mint = Color(0xFFC6E6D6)
val Paper = Color(0xFFFAFAF7)
val Ink = Color(0xFF172A29)
val Muted = Color(0xFF3F5153)
val Amber = Color(0xFFF6E9C8)
val AmberInk = Color(0xFF5C4410)
val AmberDot = Color(0xFF9A6A1A)
val ErrorRed = Color(0xFFA43826)
val CardTint = Color(0xFFE0F1E8)
val CardBorder = Color(0xFFD3E1D9)
val CircleGreen = Color(0xFF1A5348)

enum class ActionStyle { Primary, Outline, Light, LightOutline, Link }

@Composable
fun Heading(value: String, light: Boolean = false) =
    Text(
        value, color = if (light) Color.White else Ink,
        fontSize = if (light) 40.sp else 27.sp, lineHeight = if (light) 46.sp else 33.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.semantics { heading() },
    )

@Composable
fun LinaBrand(trailing: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
        Box(Modifier.size(34.dp).background(Mint, RoundedCornerShape(11.dp))) {
            Box(Modifier.offset(x = 10.dp, y = 7.dp).size(width = 5.dp, height = 19.dp).background(Dark, RoundedCornerShape(3.dp)))
            Box(Modifier.offset(x = 10.dp, y = 22.dp).size(width = 14.dp, height = 5.dp).background(Dark, RoundedCornerShape(3.dp)))
            Box(Modifier.offset(x = 21.dp, y = 10.dp).size(6.dp).background(Dark, CircleShape))
        }
        Text("Lina", color = Mint, fontSize = 30.sp, lineHeight = 38.sp, fontWeight = FontWeight.Bold)
        if (trailing != null) {
            Spacer(Modifier.weight(1f))
            trailing()
        }
    }
}

@Composable
fun Subheading(value: String) = Text(value, color = Ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)

@Composable
fun Intro(value: String) {
    Spacer(Modifier.height(8.dp))
    Text(value, color = Muted, fontSize = 15.sp, lineHeight = 22.sp)
    Spacer(Modifier.height(14.dp))
}

@Composable
fun Detail(label: String, value: String, divider: Boolean = true) {
    Column(Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, color = Muted, fontSize = 14.sp, modifier = Modifier.weight(1f))
            Text(value, color = Ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
        }
        if (divider) Box(Modifier.fillMaxWidth().height(1.dp).background(CardBorder))
    }
}

/** Short pending/error message: calm amber, never alarming red. */
@Composable
fun Banner(text: String) {
    Box(Modifier.fillMaxWidth().background(Amber, RoundedCornerShape(12.dp)).padding(14.dp)) {
        Text(text, color = AmberInk, fontSize = 15.sp, lineHeight = 21.sp)
    }
    Spacer(Modifier.height(12.dp))
}

@Composable
fun Note(text: String) = Text(text, color = Muted, fontSize = 14.sp, lineHeight = 20.sp)

@Composable
fun StatusDot(done: Boolean, current: Boolean = true) {
    Box(
        Modifier.size(14.dp)
            .then(
                when {
                    done -> Modifier.background(Green, CircleShape)
                    current -> Modifier.border(2.dp, AmberDot, CircleShape)
                    else -> Modifier.border(2.dp, CardBorder, CircleShape)
                },
            ),
    )
}

/** Left-aligned text action with a 48dp touch target. */
@Composable
fun LinkButton(label: String, enabled: Boolean = true, compact: Boolean = false, onClick: () -> Unit) {
    PressableButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.heightIn(min = if (compact) 44.dp else 48.dp).padding(horizontal = if (compact) 4.dp else 0.dp),
    ) {
        Text(label, color = Green, fontSize = if (compact) 14.sp else 16.sp, fontWeight = FontWeight.Bold)
    }
}

/** Round success badge with a check mark, drawn so it needs no icon font. It pops in with a spring. */
@Composable
fun SuccessBadge() {
    val pop = remember { androidx.compose.animation.core.Animatable(if (motionEnabled()) .3f else 1f) }
    androidx.compose.runtime.LaunchedEffect(Unit) { pop.animateTo(1f, androidx.compose.animation.core.spring(dampingRatio = .5f, stiffness = 300f)) }
    androidx.compose.foundation.Canvas(Modifier.size(56.dp).graphicsLayer { scaleX = pop.value; scaleY = pop.value }) {
        drawCircle(Mint)
        val stroke = androidx.compose.ui.graphics.drawscope.Stroke(width = 5.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round)
        val check = androidx.compose.ui.graphics.Path().apply {
            moveTo(size.width * .29f, size.height * .53f)
            lineTo(size.width * .44f, size.height * .67f)
            lineTo(size.width * .72f, size.height * .36f)
        }
        drawPath(check, Dark, style = stroke)
    }
}

/** Bottom bar that keeps the main action in thumb reach. */
@Composable
fun PinnedBar(content: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().background(Paper)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(CardBorder))
        Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 10.dp)) { content() }
    }
}

@Composable
fun Card(tinted: Boolean = false, title: String? = null, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Column(
        Modifier.fillMaxWidth()
            .background(if (tinted) CardTint else Color.White, shape)
            .border(1.dp, if (tinted) Color.Transparent else CardBorder, shape)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (title != null) Text(title, color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
        content()
    }
}

/** Title bar with the same right aligned controls on every wallet screen. */
@Composable
fun TopBar(title: String, trailing: (@Composable () -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 24.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, color = Green, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.semantics { heading() })
        Spacer(Modifier.weight(1f))
        if (trailing != null) {
            trailing()
        }
    }
}

@Composable
fun BackButton(onClick: () -> Unit) {
    PressableButton(onClick = onClick, modifier = Modifier.size(48.dp), contentDescription = "Voltar") {
        androidx.compose.foundation.Canvas(Modifier.size(22.dp)) {
            val stroke = androidx.compose.ui.graphics.drawscope.Stroke(width = 1.8.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round)
            val arrow = androidx.compose.ui.graphics.Path().apply {
                moveTo(size.width * .9f, size.height * .5f)
                lineTo(size.width * .16f, size.height * .5f)
                moveTo(size.width * .16f, size.height * .5f)
                lineTo(size.width * .46f, size.height * .2f)
                moveTo(size.width * .16f, size.height * .5f)
                lineTo(size.width * .46f, size.height * .8f)
            }
            drawPath(arrow, Green, style = stroke)
        }
    }
}

@Composable
fun SignOutButton(enabled: Boolean, onClick: () -> Unit) {
    PressableButton(onClick = onClick, enabled = enabled, modifier = Modifier.size(48.dp)
        .border(1.dp, CardBorder, RoundedCornerShape(14.dp)), contentDescription = "Sair da conta") {
        androidx.compose.foundation.Canvas(Modifier.size(22.dp)) {
            val stroke = androidx.compose.ui.graphics.drawscope.Stroke(width = 1.8.dp.toPx())
            val door = Path().apply {
                moveTo(size.width * .58f, size.height * .17f)
                lineTo(size.width * .83f, size.height * .17f)
                lineTo(size.width * .83f, size.height * .83f)
                lineTo(size.width * .58f, size.height * .83f)
            }
            drawPath(door, Green, style = stroke)
            drawLine(Green, Offset(size.width * .17f, size.height * .5f), Offset(size.width * .68f, size.height * .5f), stroke.width)
            drawLine(Green, Offset(size.width * .45f, size.height * .28f), Offset(size.width * .68f, size.height * .5f), stroke.width)
            drawLine(Green, Offset(size.width * .45f, size.height * .72f), Offset(size.width * .68f, size.height * .5f), stroke.width)
        }
    }
}

/** Microphone button with a 48dp touch target and visible listening/working state. */
@Composable
fun VoiceButton(state: String, onClick: () -> Unit) {
    val listening = state == "listening"
    val label = when (state) {
        "listening" -> "Parar de ouvir"
        "processing" -> "Processando pergunta"
        "speaking" -> "Parar áudio"
        else -> "Perguntar à Lina"
    } + ". Resposta em voz gerada por IA"
    PressableButton(
        onClick = onClick,
        enabled = state != "processing",
        modifier = Modifier.size(48.dp)
            .background(if (listening) Amber else Color.Transparent, RoundedCornerShape(14.dp))
            .border(1.dp, if (listening) AmberDot else CardBorder, RoundedCornerShape(14.dp)),
        contentDescription = label,
    ) {
        Box(Modifier.size(32.dp)) {
        androidx.compose.foundation.Canvas(Modifier.size(23.dp).align(Alignment.Center)) {
            val stroke = androidx.compose.ui.graphics.drawscope.Stroke(width = 2.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round)
            val color = if (listening) ErrorRed else Green
            if (listening) {
                drawRoundRect(color, topLeft = Offset(size.width * .34f, size.height * .34f), size = androidx.compose.ui.geometry.Size(size.width * .32f, size.height * .32f), cornerRadius = androidx.compose.ui.geometry.CornerRadius(2.dp.toPx()))
            } else {
                drawRoundRect(color, topLeft = Offset(size.width * .39f, size.height * .08f), size = androidx.compose.ui.geometry.Size(size.width * .22f, size.height * .52f), cornerRadius = androidx.compose.ui.geometry.CornerRadius(size.width * .11f), style = stroke)
                val arc = Path().apply {
                    moveTo(size.width * .2f, size.height * .45f)
                    cubicTo(size.width * .2f, size.height * .94f, size.width * .8f, size.height * .94f, size.width * .8f, size.height * .45f)
                }
                drawPath(arc, color, style = stroke)
                drawLine(color, Offset(size.width / 2, size.height * .82f), Offset(size.width / 2, size.height * .98f), stroke.width)
                drawLine(color, Offset(size.width * .34f, size.height * .98f), Offset(size.width * .66f, size.height * .98f), stroke.width)
            }
        }
        Text("IA", modifier = Modifier.align(Alignment.TopEnd).offset(x = 4.dp, y = (-2).dp)
            .background(Green, RoundedCornerShape(4.dp)).padding(horizontal = 2.dp),
            color = Color.White, fontSize = 6.sp, lineHeight = 7.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
fun PressableButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = RoundedCornerShape(14.dp),
    contentDescription: String? = null,
    pressFeedback: Boolean = true,
    content: @Composable () -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val haptic = androidx.compose.ui.platform.LocalHapticFeedback.current
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressFeedback && pressed) .95f else 1f,
        animationSpec = tween(durationMillis = 100),
        label = "buttonPressScale",
    )
    Box(
        modifier = modifier
            .graphicsLayer { scaleX = scale; scaleY = scale; alpha = if (pressFeedback && pressed) .88f else 1f }
            .clip(shape)
            .clickable(
                interactionSource = interactionSource,
                indication = if (pressFeedback) LocalIndication.current else null,
                enabled = enabled,
                role = Role.Button,
                onClick = { haptic.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.TextHandleMove); onClick() },
            )
            .then(if (contentDescription != null) Modifier.semantics { this.contentDescription = contentDescription } else Modifier),
        contentAlignment = Alignment.Center,
    ) { content() }
}

@Composable
fun ActionButton(
    label: String,
    enabled: Boolean,
    style: ActionStyle = ActionStyle.Primary,
    busy: Boolean = false,
    voiceHighlighted: Boolean = false,
    highlighted: Boolean = false,
    pressFeedback: Boolean = true,
    onClick: () -> Unit,
) {
    val (activeContainer, activeContent) = when (style) {
        ActionStyle.Light -> Mint to Dark
        ActionStyle.Outline -> Paper to Green
        ActionStyle.LightOutline, ActionStyle.Link -> Color.Transparent to Mint
        ActionStyle.Primary -> Green to Color.White
    }
    val welcomeButton = style == ActionStyle.Light || style == ActionStyle.LightOutline
    val radius = if (welcomeButton) 16.dp else 14.dp
    val shape = RoundedCornerShape(radius)
    // Like the web app, a button keeps its look while a request runs; only unavailable buttons turn pale.
    val looksActive = enabled || busy
    val container = if (looksActive || welcomeButton || style == ActionStyle.Link) activeContainer else CardTint
    val content = if (looksActive || welcomeButton) activeContent else Muted
    val highlight = if ((voiceHighlighted || highlighted) && enabled && !busy) {
        val shineProgress = if (voiceHighlighted && android.animation.ValueAnimator.areAnimatorsEnabled()) {
            val transition = rememberInfiniteTransition(label = "voiceActionShine")
            transition.animateFloat(
                initialValue = -0.8f,
                targetValue = 1.8f,
                animationSpec = infiniteRepeatable(tween(1250, easing = LinearEasing)),
                label = "voiceActionShineProgress",
            )
        } else null
        Modifier.drawBehind {
            val radiusPx = radius.toPx()
            val strokeWidth = if (shineProgress != null) 3.dp.toPx() else 2.dp.toPx()
            val outset = strokeWidth / 2 + if (shineProgress != null) 0f else 2.dp.toPx()
            drawRoundRect(
                color = if (shineProgress != null) Mint.copy(alpha = 0.65f) else Mint,
                topLeft = Offset(-outset, -outset),
                size = Size(size.width + 2 * outset, size.height + 2 * outset),
                cornerRadius = CornerRadius(radiusPx + outset),
                style = Stroke(strokeWidth),
            )
            shineProgress?.let { progress ->
                val startX = size.width * progress.value
                drawRoundRect(
                    brush = Brush.linearGradient(
                        colors = listOf(Color.Transparent, Color.White.copy(alpha = 0.34f), Color.Transparent),
                        start = Offset(startX, 0f),
                        end = Offset(startX + size.width * 0.6f, size.height),
                    ),
                    cornerRadius = CornerRadius(radiusPx),
                )
            }
        }
    } else Modifier
    PressableButton(
        onClick = onClick,
        enabled = enabled && !busy,
        modifier = Modifier.fillMaxWidth().padding(vertical = if (welcomeButton) 5.dp else 4.dp)
            .heightIn(min = if (welcomeButton) 56.dp else 54.dp)
            .alpha(if (welcomeButton && (!enabled || busy)) .55f else 1f)
            .background(container, shape)
            .then(when {
                welcomeButton -> Modifier.border(1.dp, Mint, shape)
                style == ActionStyle.Outline -> Modifier.border(1.5.dp, if (looksActive) Green.copy(alpha = .55f) else CardBorder, shape)
                else -> Modifier
            })
            .then(highlight),
        shape = shape,
        pressFeedback = pressFeedback,
    ) {
        Row(
            modifier = if (welcomeButton) Modifier.padding(horizontal = 16.dp, vertical = 12.dp) else Modifier,
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (busy && enabled && style == ActionStyle.Primary) Spinner(content, 18.dp)
            Text(label, color = content, fontSize = 16.sp, lineHeight = 19.sp, maxLines = 3, textAlign = TextAlign.Center, fontWeight = FontWeight.Bold)
        }
    }
}

/** Welcome choice with an optional second line (e.g. "Demonstração pronta · sem cadastro"). */
@Composable
fun ProfileOption(title: String, note: String? = null, filled: Boolean, enabled: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    PressableButton(
        onClick = onClick, enabled = enabled, shape = shape,
        modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp).heightIn(min = 56.dp)
            .alpha(if (enabled) 1f else .55f)
            .background(if (filled) Mint else Color.Transparent, shape)
            .border(1.dp, Mint, shape),
    ) {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(title, color = if (filled) Dark else Mint, fontSize = 16.sp, lineHeight = 20.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
            if (note != null) Text(note, color = if (filled) Dark.copy(alpha = .75f) else Mint.copy(alpha = .8f), fontSize = 13.sp, lineHeight = 17.sp, textAlign = TextAlign.Center)
        }
    }
}

/** Small indeterminate ring in the brand colors. */
@Composable
fun Spinner(color: Color, size: androidx.compose.ui.unit.Dp = 22.dp) {
    androidx.compose.material3.CircularProgressIndicator(
        modifier = Modifier.size(size),
        color = color,
        trackColor = color.copy(alpha = .25f),
        strokeWidth = 2.5.dp,
    )
}

/** Shown while a slow request runs: same centered spinner, title and detail as the web ActionLoading. */
@Composable
fun LoadingPanel(title: String, detail: String) {
    Column(
        Modifier.fillMaxWidth().heightIn(min = 240.dp).padding(24.dp).semantics { contentDescription = "$title. $detail" },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterVertically),
    ) {
        androidx.compose.material3.CircularProgressIndicator(
            modifier = Modifier.size(38.dp),
            color = Green,
            trackColor = Color(0xFFD7E9DF),
            strokeWidth = 4.dp,
        )
        Text(title, color = Ink, fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        Text(detail, color = Muted, fontSize = 14.sp, lineHeight = 21.sp, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 260.dp))
    }
}

@Composable
fun QuantityButton(symbol: String, label: String, enabled: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    PressableButton(
        onClick = onClick,
        enabled = enabled,
        contentDescription = label,
        modifier = Modifier.size(52.dp)
            .background(if (enabled) Color.White else Color.White.copy(alpha = .5f), shape)
            .border(1.5.dp, if (enabled) Green.copy(alpha = .5f) else CardBorder, shape),
        shape = shape,
    ) {
        Text(symbol, color = if (enabled) Green else Muted.copy(alpha = .45f), fontSize = 26.sp, fontWeight = FontWeight.Medium)
    }
}

/** QR for the demo Pix plus a copy button. The code is built to be unpayable (see web/lib/pix.mjs). */
@Composable
fun PixCodeCard(code: String, value: String) {
    val context = androidx.compose.ui.platform.LocalContext.current
    var copied by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    androidx.compose.runtime.LaunchedEffect(copied) {
        if (copied) { kotlinx.coroutines.delay(2000); copied = false }
    }
    val modules = remember(code) {
        val hints = mapOf(com.google.zxing.EncodeHintType.MARGIN to 0, com.google.zxing.EncodeHintType.ERROR_CORRECTION to com.google.zxing.qrcode.decoder.ErrorCorrectionLevel.M)
        com.google.zxing.qrcode.QRCodeWriter().encode(code, com.google.zxing.BarcodeFormat.QR_CODE, 0, 0, hints)
    }
    Card {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(
                Modifier.size(208.dp).background(Color.White).padding(6.dp)
                    .semantics { contentDescription = "QR Code do Pix de $value" },
            ) {
                androidx.compose.foundation.Canvas(Modifier.fillMaxSize()) {
                    val cell = size.width / modules.width
                    for (y in 0 until modules.height) for (x in 0 until modules.width) {
                        if (modules.get(x, y)) drawRect(Dark, androidx.compose.ui.geometry.Offset(x * cell, y * cell), androidx.compose.ui.geometry.Size(cell + .5f, cell + .5f))
                    }
                }
            }
            Text(value, color = Green, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            Text("Pelo celular: abra o app do banco, escolha Pix e depois Pix copia e cola.", color = Muted, fontSize = 14.sp, lineHeight = 20.sp, textAlign = TextAlign.Center)
            ActionButton(if (copied) "Código copiado ✓" else "Copiar código Pix", enabled = true, style = ActionStyle.Outline) {
                val clipboard = context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Pix copia e cola", code))
                copied = true
            }
        }
    }
}
