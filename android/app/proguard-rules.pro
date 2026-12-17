# Capacitor WebView & JS Bridge ProGuard Rules
-keepattributes *Annotation*,JavascriptInterface,Signature
-keep class com.getcapacitor.** { *; }
-keep class com.avengersdoomsday.game.** { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}
