# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# Capacitor 8.5.3: retain runtime annotation types under R8 full mode.
-keep @interface com.getcapacitor.** { *; }
-keepattributes RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations,AnnotationDefault

# Native Petali bridge entry points invoked by JavaScript / reflection.
-keep class com.aivevia.petali.PetaliBillingPlugin {
    public <init>();
    @com.getcapacitor.PluginMethod public <methods>;
}
-keep class com.aivevia.petali.PetaliSharePlugin {
    public <init>();
    @com.getcapacitor.PluginMethod public <methods>;
}

# Preserve reflective Capacitor callbacks, including on non-public base classes.
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
}

# Capacitor loads plugin classes by name from capacitor.plugins.json.
# Keep only bridge entry points, not whole advertising/payment SDK packages.
-keep @com.getcapacitor.annotation.CapacitorPlugin class * extends com.getcapacitor.Plugin {
    public <init>();
    @com.getcapacitor.PluginMethod public <methods>;
}
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod public <methods>;
}
