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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.draw.clip
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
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
val Muted = Color(0xFF4D5F62)
val ErrorRed = Color(0xFFA43826)
val CardTint = Color(0xFFE0F1E8)
val CardBorder = Color(0xFFD3E1D9)
val CircleGreen = Color(0xFF1A5348)

enum class ActionStyle { Primary, Outline, Light }

@Composable
fun Heading(value: String, light: Boolean = false) =
    Text(
        value, color = if (light) Color.White else Ink,
        fontSize = if (light) 44.sp else 32.sp, lineHeight = if (light) 50.sp else 39.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.semantics { heading() },
    )

@Composable
fun LinaBrand() {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
        Box(Modifier.size(34.dp).background(Mint, RoundedCornerShape(11.dp))) {
            Box(Modifier.offset(x = 10.dp, y = 7.dp).size(width = 5.dp, height = 19.dp).background(Dark, RoundedCornerShape(3.dp)))
            Box(Modifier.offset(x = 10.dp, y = 22.dp).size(width = 14.dp, height = 5.dp).background(Dark, RoundedCornerShape(3.dp)))
            Box(Modifier.offset(x = 21.dp, y = 10.dp).size(6.dp).background(Dark, CircleShape))
        }
        Text("Lina", color = Mint, fontSize = 30.sp, lineHeight = 38.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
fun Subheading(value: String) = Text(value, color = Ink, fontSize = 19.sp, fontWeight = FontWeight.Bold)

@Composable
fun Intro(value: String) {
    Spacer(Modifier.height(10.dp))
    Text(value, color = Muted, fontSize = 17.sp, lineHeight = 23.sp)
    Spacer(Modifier.height(24.dp))
}

@Composable
fun Detail(label: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = Muted, modifier = Modifier.weight(1f))
        Text(value, color = Ink, fontWeight = FontWeight.Medium, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
    }
}

@Composable
fun Card(tinted: Boolean = false, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Column(
        Modifier.fillMaxWidth()
            .background(if (tinted) CardTint else Color.White, shape)
            .border(1.dp, if (tinted) Color.Transparent else CardBorder, shape)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) { content() }
}

@Composable
fun PressableButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = RoundedCornerShape(14.dp),
    contentDescription: String? = null,
    content: @Composable () -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) .98f else 1f,
        animationSpec = tween(durationMillis = 100),
        label = "buttonPressScale",
    )
    Box(
        modifier = modifier
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .clip(shape)
            .clickable(
                interactionSource = interactionSource,
                indication = LocalIndication.current,
                enabled = enabled,
                role = Role.Button,
                onClick = onClick,
            )
            .then(if (contentDescription != null) Modifier.semantics { this.contentDescription = contentDescription } else Modifier),
        contentAlignment = Alignment.Center,
    ) { content() }
}

@Composable
fun ActionButton(label: String, enabled: Boolean, style: ActionStyle = ActionStyle.Primary, onClick: () -> Unit) {
    val (activeContainer, activeContent) = when (style) {
        ActionStyle.Light -> Mint to Dark
        ActionStyle.Outline -> Paper to Green
        ActionStyle.Primary -> Green to Color.White
    }
    val container = if (enabled) activeContainer else CardTint
    val content = if (enabled) activeContent else Muted
    PressableButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp).heightIn(min = 54.dp)
            .background(container, RoundedCornerShape(14.dp)),
        shape = RoundedCornerShape(14.dp),
    ) {
        Text(label, color = content, fontSize = 16.sp, lineHeight = 19.sp, maxLines = 3, textAlign = TextAlign.Center, fontWeight = FontWeight.Bold)
    }
}

@Composable
fun QuantityButton(symbol: String, label: String, enabled: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    PressableButton(
        onClick = onClick,
        enabled = enabled,
        contentDescription = label,
        modifier = Modifier.size(48.dp)
            .background(if (enabled) Paper else CardTint, shape)
            .border(1.dp, if (enabled) CardBorder else Color.Transparent, shape),
        shape = shape,
    ) {
        Text(symbol, color = if (enabled) Green else Muted, fontSize = 24.sp, fontWeight = FontWeight.Medium)
    }
}
