# kotlinx.serialization
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers @kotlinx.serialization.Serializable class app.swade.android.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
# Porcupine uses JNI
-keep class ai.picovoice.** { *; }
