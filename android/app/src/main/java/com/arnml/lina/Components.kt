package com.arnml.lina

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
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
    )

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
fun ActionButton(label: String, enabled: Boolean, style: ActionStyle = ActionStyle.Primary, onClick: () -> Unit) {
    val (container, content) = when (style) {
        ActionStyle.Light -> Mint to Dark
        ActionStyle.Outline -> Paper to Green
        ActionStyle.Primary -> Green to Color.White
    }
    Button(
        onClick = onClick, enabled = enabled,
        modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp).height(54.dp),
        shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(containerColor = container, contentColor = content),
    ) {
        Text(label, fontSize = 16.sp, fontWeight = FontWeight.Bold)
    }
}
