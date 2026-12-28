export interface BlueprintFile {
  id: string;
  filename: string;
  path: string;
  language: string;
  summary: string;
  content: string;
}

export function buildAndroidXrBlueprint(folds: number, seed: number): BlueprintFile[] {
  return [
    {
      id: 'activity',
      filename: 'KaleidoscopeActivity.kt',
      path: 'app/src/main/java/com/aetherscope/xr/KaleidoscopeActivity.kt',
      language: 'kotlin',
      summary: 'Jetpack Compose for XR entry point supporting Home Space, Full Space, and Spatial Orbiter controls.',
      content: `package com.aetherscope.xr

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.xr.compose.platform.LocalSession
import androidx.xr.compose.platform.LocalSpatialCapabilities
import androidx.xr.compose.spatial.Orbiter
import androidx.xr.compose.spatial.OrbiterEdge
import androidx.xr.compose.spatial.Subspace
import androidx.xr.compose.subspace.SpatialPanel
import androidx.xr.compose.subspace.layout.SubspaceModifier
import androidx.xr.compose.subspace.layout.height
import androidx.xr.compose.subspace.layout.width

class KaleidoscopeActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            AetherScopeXrApp(initialFolds = ${folds}, initialSeed = ${seed})
        }
    }
}

@Composable
fun AetherScopeXrApp(initialFolds: Int, initialSeed: Int) {
    val session = LocalSession.current
    val spatialCapabilities = LocalSpatialCapabilities.current
    var folds by remember { mutableIntStateOf(initialFolds) }
    var seed by remember { mutableIntStateOf(initialSeed) }
    var isFullSpace by remember { mutableStateOf(true) }

    if (spatialCapabilities.isSpatialUiEnabled) {
        Subspace {
            SpatialPanel(
                modifier = SubspaceModifier.width(1280.dp).height(760.dp)
            ) {
                KaleidoscopeViewport(folds = folds, seed = seed)
                Orbiter(
                    position = OrbiterEdge.Bottom,
                    offset = 40.dp,
                    alignment = Alignment.CenterHorizontally
                ) {
                    XrControlBar(
                        folds = folds,
                        isFullSpace = isFullSpace,
                        onFoldsChange = { folds = it },
                        onTwist = { seed = (seed * 1664525 + 1013904223) and 0x270F },
                        onToggleSpace = {
                            isFullSpace = !isFullSpace
                            if (isFullSpace) session?.scene?.requestFullSpaceMode()
                            else session?.scene?.requestHomeSpaceMode()
                        }
                    )
                }
            }
        }
    } else {
        // Phone / Tablet Android fallback with full-bleed GPU shader
        Box(modifier = Modifier.fillMaxSize()) {
            KaleidoscopeViewport(folds = folds, seed = seed)
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 24.dp)
            ) {
                XrControlBar(
                    folds = folds,
                    isFullSpace = false,
                    onFoldsChange = { folds = it },
                    onTwist = { seed = (seed * 1664525 + 1013904223) and 0x270F },
                    onToggleSpace = null
                )
            }
        }
    }
}

@Composable
private fun KaleidoscopeViewport(folds: Int, seed: Int) {
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { context -> KaleidoscopeGLSurfaceView(context) },
        update = { view -> view.updateParams(folds = folds, seed = seed) }
    )
}

@Composable
private fun XrControlBar(
    folds: Int,
    isFullSpace: Boolean,
    onFoldsChange: (Int) -> Unit,
    onTwist: () -> Unit,
    onToggleSpace: (() -> Unit)?
) {
    Row(
        modifier = Modifier
            .background(Color(0xD90A0D12), RoundedCornerShape(16.dp))
            .padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        listOf(3, 4, 5, 6, 7, 8, 10, 12, 16, 18).forEach { count ->
            TextButton(onClick = { onFoldsChange(count) }) {
                Text(
                    text = "\${count}x",
                    color = if (folds == count) Color(0xFFE2B857) else Color(0xFFC8CDD6)
                )
            }
        }
        Button(onClick = onTwist) { Text("Twist") }
        if (onToggleSpace != null) {
            OutlinedButton(onClick = onToggleSpace) {
                Text(if (isFullSpace) "Home Space" else "Full Space")
            }
        }
    }
}
`,
    },
    {
      id: 'shader',
      filename: 'KaleidoscopeShader.kt',
      path: 'app/src/main/java/com/aetherscope/xr/KaleidoscopeShader.kt',
      language: 'glsl',
      summary: 'OpenGL ES 3.0 / AGSL infinite kaleidoscope fragment shader tuned for 90 Hz Android XR displays.',
      content: `package com.aetherscope.xr

object KaleidoscopeShader {
    const val VERTEX_GLSL = """
        #version 300 es
        layout(location = 0) in vec2 aPosition;
        out vec2 vUv;
        void main() {
            vUv = aPosition * 0.5 + 0.5;
            gl_Position = vec4(aPosition, 0.0, 1.0);
        }
    """

    const val FRAGMENT_GLSL = """
        #version 300 es
        precision highp float;

        in vec2 vUv;
        out vec4 fragColor;

        uniform vec2 uResolution;
        uniform float uTime;
        uniform float uFolds;
        uniform float uTwist;
        uniform float uDepth;
        uniform float uSeed;
        uniform vec2 uHeadGaze;
        uniform float uBass;
        uniform float uMid;
        uniform float uHigh;

        const float TAU = 6.28318530718;

        vec3 palette(float t) {
            vec3 a = vec3(0.36, 0.42, 0.48);
            vec3 b = vec3(0.42, 0.44, 0.42);
            vec3 c = vec3(1.0, 1.0, 1.0);
            vec3 d = vec3(0.02, 0.24, 0.48);
            return a + b * cos(TAU * (c * t + d));
        }

        vec2 foldPolar(vec2 p, float n) {
            float angle = atan(p.y, p.x);
            float sector = TAU / max(n, 2.0);
            angle = mod(angle + sector * 0.5, sector) - sector * 0.5;
            return vec2(cos(abs(angle)), sin(abs(angle))) * length(p);
        }

        void main() {
            vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
            uv += uHeadGaze * 0.35;

            float r = length(uv);
            float twistAngle = r * (uTwist + uMid * 0.35) * 1.4 + uTime * 0.14;
            float cs = cos(twistAngle);
            float sn = sin(twistAngle);
            uv = mat2(cs, -sn, sn, cs) * uv;

            vec2 k = foldPolar(uv, uFolds);
            vec2 p = vec2(k.x * 1.8, k.y * 1.8);
            vec3 col = vec3(0.02, 0.03, 0.05);

            for (float i = 0.0; i < 4.0; i++) {
                float z = fract(uTime * 0.12 * (uDepth + uBass * 0.25) + i * 0.25);
                float scale = exp(z * 2.1 - 0.8) * (1.0 + uBass * 0.15);
                vec2 q = fract(p * scale * 0.65 + uSeed * 0.013) - 0.5;
                float d = abs(length(q) - 0.28 + 0.08 * sin(uTime * 0.7 + i * 1.9) - uBass * 0.04);
                float facet = exp(-d * (18.0 - min(6.0, uHigh * 4.0))) * sin(z * 3.14159);
                col += palette(d * 1.6 + z + i * 0.21 + uTime * 0.05) * facet * (1.15 + uMid * 0.5);
            }

            // ACES-like filmic rolloff for crisp HDR XR optics
            col = col / (col + vec3(1.0));
            col = pow(max(col, vec3(0.0)), vec3(0.92));
            fragColor = vec4(col, 1.0);
        }
    """
}
`,
    },
    {
      id: 'manifest',
      filename: 'AndroidManifest.xml',
      path: 'app/src/main/AndroidManifest.xml',
      language: 'xml',
      summary: 'Declares Android XR spatial API support while staying installable on standard Android phones.',
      content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-feature android:glEsVersion="0x00030000" android:required="true" />
    <!-- Optional so the app runs on both Android XR headsets and Android phones -->
    <uses-feature android:name="android.software.xr.api.spatial" android:required="false" />
    <uses-feature android:name="android.hardware.sensor.gyroscope" android:required="false" />

    <application
        android:label="AetherScope XR"
        android:theme="@style/Theme.Material3.Dark.NoActionBar"
        android:supportsRtl="true">

        <property
            android:name="android.window.PROPERTY_XR_ACTIVITY_START_MODE"
            android:value="XR_ACTIVITY_START_MODE_FULL_SPACE_MANAGED" />

        <activity
            android:name=".KaleidoscopeActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|screenLayout|keyboardHidden"
            android:screenOrientation="fullUser">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
    },
    {
      id: 'gradle',
      filename: 'build.gradle.kts',
      path: 'app/build.gradle.kts',
      language: 'kotlin',
      summary: 'Jetpack XR Compose, SceneCore, and Material 3 dependencies for Android Studio.',
      content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.aetherscope.xr"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.aetherscope.xr"
        minSdk = 30
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    buildFeatures {
        compose = true
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.04.00"))
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.compose.material3:material3")

    // Android XR SDK
    implementation("androidx.xr.compose:compose:1.0.0-alpha04")
    implementation("androidx.xr.scenecore:scenecore:1.0.0-alpha04")
    implementation("androidx.xr.runtime:runtime:1.0.0-alpha04")
}
`,
    },
  ];
}
