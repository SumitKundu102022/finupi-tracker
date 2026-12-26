-keep class com.findos.forwarder.** { *; }
-dontwarn com.google.zxing.**

# PDFBox-Android (exact Unicode PDF text extraction)
-keep class com.tom_roush.pdfbox.** { *; }
-dontwarn com.tom_roush.pdfbox.**
-keep class org.bouncycastle.** { *; }
-dontwarn org.bouncycastle.**
-keep,includedescriptorclasses class org.bouncycastle.** { *; }
-dontwarn org.spongycastle.**
-dontwarn com.gemalto.**
-dontnote sun.java2d.cmm.kcms.KcmsServiceProvider
