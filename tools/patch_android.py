#!/usr/bin/env python3
"""يعدّل مشروع الأندرويد المولَّد: شاشة كاملة، أفقي، إبقاء الشاشة مضاءة، وتوقيع ثابت للـ APK."""
import glob, re, os, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(R, 'android')

def rw(path, fn):
    s = open(path, encoding='utf-8').read(); n = fn(s)
    assert n != s or 'ALREADY' in s, 'no change: ' + path
    open(path, 'w', encoding='utf-8').write(n)

# 1) manifest: أفقي
man = os.path.join(A, 'app/src/main/AndroidManifest.xml')
def f1(s):
    if 'screenOrientation' in s: return s
    return s.replace('<activity', '<activity\n            android:screenOrientation="sensorLandscape"', 1)
rw(man, f1)

# 2) MainActivity: ملء الشاشة + إبقاء الشاشة + حافة الكاميرا
ma = glob.glob(os.path.join(A, 'app/src/main/java/**/MainActivity.java'), recursive=True)[0]
pkg = re.search(r'package\s+([\w.]+);', open(ma).read()).group(1)
open(ma, 'w').write('''package %s;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        hideSystemUi();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }
}
''' % pkg)

# 3) توقيع ثابت (نفس المفتاح في كل بناء حتى تتحدّث النسخ فوق بعضها)
bg = os.path.join(A, 'app/build.gradle')
def f3(s):
    if 'signingConfigs.evildark' in s: return s
    sign = """signingConfigs {
        evildark {
            storeFile file('../../tools/evildark.keystore')
            storePassword 'evildark123'
            keyAlias 'evildark'
            keyPassword 'evildark123'
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.evildark"""
    n, c = re.subn(r'buildTypes\s*\{\s*release\s*\{', sign, s, count=1)
    assert c == 1, 'buildTypes.release not found'
    return n
rw(bg, f3)
# 4) رقم النسخة (يجب أن يرتفع في كل بناء حتى يقبل الهاتف التحديث)
ver = os.environ.get('ED_VERSION', '1.0.0'); code = os.environ.get('ED_CODE', '1')
def f4(s):
    s = re.sub(r'versionCode\s+\d+', 'versionCode ' + code, s, count=1)
    return re.sub(r'versionName\s+"[^"]*"', 'versionName "' + ver + '"', s, count=1)
rw(bg, f4)
# 5) أدوات أحدث: بعض المكتبات تتطلب compileSdk 35 (يحتاج Gradle plugin 8.7 و Gradle 8.9)
rw(os.path.join(A, 'variables.gradle'), lambda s: s.replace('compileSdkVersion = 34', 'compileSdkVersion = 35').replace('targetSdkVersion = 34', 'targetSdkVersion = 35').replace('minSdkVersion = 22', 'minSdkVersion = 23'))
rw(os.path.join(A, 'build.gradle'), lambda s: s.replace("com.android.tools.build:gradle:8.2.1", "com.android.tools.build:gradle:8.7.3"))
rw(os.path.join(A, 'gradle/wrapper/gradle-wrapper.properties'), lambda s: s.replace('gradle-8.2.1-all.zip', 'gradle-8.9-all.zip'))
print('android project patched OK, package', pkg, ver, code)
