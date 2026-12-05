package expo.modules.bandlycell

import android.Manifest
import android.net.Uri
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.telephony.CellInfo
import android.telephony.CellInfoLte
import android.telephony.CellInfoNr
import android.telephony.CellIdentityNr
import android.telephony.CellSignalStrengthNr
import android.telephony.TelephonyManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executor
import java.util.concurrent.atomic.AtomicBoolean
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions

/**
 * يقرأ إشارة الشبكة من شريحة الجهاز نفسه (4G/5G) عن طريق TelephonyManager.
 * مفيد للأجهزة اللي تشتغل بنظام أندرويد (هب 5G منزلي، أو الجوال نفسه).
 */
class BandlyCellModule : Module() {
  private val ctx: Context
    get() = appContext.reactContext ?: throw CodedException("NO_CONTEXT", "Context غير متوفر", null)

  private fun tm(): TelephonyManager =
    ctx.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager

  private fun granted(p: String) =
    ctx.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED

  private fun hasLocation() =
    granted(Manifest.permission.ACCESS_FINE_LOCATION) || granted(Manifest.permission.ACCESS_COARSE_LOCATION)

  /** CellInfo.UNAVAILABLE = Integer.MAX_VALUE — نحوّله لـ null */
  private fun v(x: Int): Int? = if (x == Int.MAX_VALUE || x == Int.MIN_VALUE) null else x
  private fun vl(x: Long): Long? = if (x == Long.MAX_VALUE || x == Long.MIN_VALUE) null else x

  override fun definition() = ModuleDefinition {
    Name("BandlyCell")

    /** النسخة فيها قبول شهادات الراوترات الذاتية على العناوين المحلية (LanTls) — من نوفمبر ٢٠٢٦ */
    Function("lanTls") { true }

    Function("isSupported") {
      ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
    }

    Function("hasPermission") { hasLocation() }

    /**
     * يقرأ النص من صورة (ملصق الراوتر) على الجهاز نفسه — بدون إنترنت ولا رفع.
     * يرجع النص كامل + السطور بترتيب القراءة.
     */
    AsyncFunction("recognizeText") { uri: String, promise: Promise ->
      try {
        val image = InputImage.fromFilePath(ctx, Uri.parse(uri))
        TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
          .process(image)
          .addOnSuccessListener { res ->
            val lines = mutableListOf<String>()
            for (b in res.textBlocks) for (l in b.lines) lines.add(l.text)
            promise.resolve(mapOf("text" to res.text, "lines" to lines))
          }
          .addOnFailureListener { e ->
            promise.reject(CodedException("OCR_FAILED", e.message ?: "تعذّر قراءة النص", e))
          }
      } catch (e: Throwable) {
        promise.reject(CodedException("OCR_FAILED", e.message ?: "تعذّر فتح الصورة", e))
      }
    }

    /**
     * الواي فاي اللي الجوال متصل فيه (٢٣ نوفمبر ٢٠٢٦ — «الواي فاي بالغرف»): القوة dBm · سرعة الربط · التردد (2.4/5/6).
     * ما يحتاج صلاحية الموقع (الاسم SSID ما نقراه). connected=false لو الجوال مو على واي فاي.
     */
    Function("wifiInfo") {
      val wm = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as android.net.wifi.WifiManager
      @Suppress("DEPRECATION")
      val i = wm.connectionInfo
      val ok = i != null && i.networkId != -1 && i.rssi > -127 && i.rssi < 0
      val m = mutableMapOf<String, Any?>("connected" to ok)
      if (ok && i != null) {
        m["rssi"] = i.rssi
        m["linkSpeed"] = if (i.linkSpeed > 0) i.linkSpeed else null
        m["frequency"] = if (i.frequency > 0) i.frequency else null
        if (Build.VERSION.SDK_INT >= 29) {
          m["rxLinkSpeed"] = if (i.rxLinkSpeedMbps > 0) i.rxLinkSpeedMbps else null
          m["txLinkSpeed"] = if (i.txLinkSpeedMbps > 0) i.txLinkSpeedMbps else null
        }
        if (Build.VERSION.SDK_INT >= 30) m["standard"] = i.wifiStandard
      }
      m
    }

    /** ويدجت الشاشة الرئيسية (١.١.٣): نحفظ آخر قراءة ونحدّث الويدجت لو العضو حاطه */
    Function("setWidget") { data: Map<String, Any?> ->
      val c = ctx.applicationContext
      val e = c.getSharedPreferences(BandlyWidgets.PREFS, Context.MODE_PRIVATE).edit()
      for ((k, v) in data) {
        when (v) {
          null -> e.remove(k)
          is Number -> if (k == "level") e.putInt(k, v.toInt()) else e.putString(k, v.toString())
          else -> e.putString(k, v.toString())
        }
      }
      e.apply()
      BandlyWidgets.refreshAll(c)
      true
    }

    /** مقاسات الويدجتات اللي حاطها العضو (dp) — التطبيق يرسم الـ SVG عليها (src/utils/widgetSvg.ts) */
    Function("widgetSizes") { BandlyWidgets.sizes(ctx.applicationContext) }

    Function("deviceInfo") {
      val t = tm()
      mapOf(
        "manufacturer" to Build.MANUFACTURER,
        "model" to Build.MODEL,
        "android" to Build.VERSION.RELEASE,
        "sdk" to Build.VERSION.SDK_INT,
        "operator" to (t.networkOperatorName ?: ""),
        "simOperator" to (t.simOperatorName ?: ""),
        "simState" to t.simState,
      )
    }

    /** حالة الخدمة: المشغّل + عروض النطاقات (عدد النواقل المدموجة) + نص الحالة الخام */
    Function("serviceInfo") {
      val t = tm()
      val out = mutableMapOf<String, Any?>(
        "operator" to (t.networkOperatorName ?: ""),
        "operatorNumeric" to (t.networkOperator ?: ""),
      )
      try {
        if (Build.VERSION.SDK_INT >= 26) {
          val ss = t.serviceState
          if (ss != null) {
            out["state"] = ss.state
            if (Build.VERSION.SDK_INT >= 28) out["bandwidths"] = ss.cellBandwidths.toList()
            out["raw"] = ss.toString()
          }
        }
      } catch (ignored: SecurityException) {
        out["denied"] = true
      } catch (ignored: Throwable) {}
      out
    }

    /** كل الأبراج اللي يشوفها المودم (الحالي + المجاورة) */
    AsyncFunction("getCells") { promise: Promise ->
      if (!hasLocation()) {
        promise.reject(CodedException("NO_PERMISSION", "صلاحية الموقع مطلوبة لقراءة الأبراج", null))
        return@AsyncFunction
      }
      val t = tm()
      val done = AtomicBoolean(false)
      fun finish(list: List<CellInfo>?) {
        if (!done.compareAndSet(false, true)) return
        try {
          val maps = (list ?: emptyList()).mapNotNull { toMap(it) }.toMutableList()
          // كثير أجهزة ما تحط SINR/CQI في قائمة الخلايا، تحطها في كائن SignalStrength
          // المنفصل. نسحبها منه ونكمّل فيها الخلية الحالية (المسجّلة).
          val fb = lteStrengthFallback()
          if (fb.isNotEmpty()) {
            val idx = maps.indexOfFirst { it["tech"] == "LTE" && it["registered"] == true }
            if (idx >= 0) {
              val m = maps[idx].toMutableMap()
              for (k in listOf("rssnr", "cqi", "rsrp", "rsrq")) {
                if (m[k] == null && fb[k] != null) m[k] = fb[k]
              }
              maps[idx] = m
            }
          }
          promise.resolve(maps)
        } catch (e: Throwable) {
          promise.reject(CodedException("READ_FAILED", e.message ?: "تعذر قراءة الأبراج", e))
        }
      }
      try {
        if (Build.VERSION.SDK_INT >= 29) {
          // نطلب قراءة جديدة من المودم، ولو تأخرت نرجع آخر قراءة محفوظة
          val main = Handler(Looper.getMainLooper())
          val exec = Executor { r -> main.post(r) }
          t.requestCellInfoUpdate(exec, object : TelephonyManager.CellInfoCallback() {
            override fun onCellInfo(cellInfo: List<CellInfo>) { finish(cellInfo) }
            override fun onError(errorCode: Int, detail: Throwable?) {
              finish(try { t.allCellInfo } catch (ignored: Throwable) { null })
            }
          })
          main.postDelayed({ finish(try { t.allCellInfo } catch (ignored: Throwable) { null }) }, 2500)
        } else {
          finish(t.allCellInfo)
        }
      } catch (e: SecurityException) {
        if (done.compareAndSet(false, true)) {
          promise.reject(CodedException("NO_PERMISSION", "صلاحية الموقع مطلوبة لقراءة الأبراج", e))
        }
      } catch (e: Throwable) {
        if (done.compareAndSet(false, true)) {
          promise.reject(CodedException("READ_FAILED", e.message ?: "تعذر قراءة الأبراج", e))
        }
      }
    }
  }

  /**
   * يقرأ SINR/CQI/RSRP/RSRQ من كائن SignalStrength (مصدر منفصل عن قائمة الخلايا).
   * نستخدم reflection لأن getLteRssnr/getLteCqi مخفية في أندرويد 9، ونتحمّل غيابها.
   */
  private fun lteStrengthFallback(): Map<String, Int?> {
    if (Build.VERSION.SDK_INT < 28) return emptyMap()
    return try {
      val ss = tm().signalStrength ?: return emptyMap()
      fun refl(name: String): Int? = try {
        val r = ss.javaClass.getMethod(name).invoke(ss) as? Int
        if (r == null || r == Int.MAX_VALUE || r == Int.MIN_VALUE) null else r
      } catch (ignored: Throwable) { null }
      mapOf(
        "rsrp" to refl("getLteRsrp"),
        "rsrq" to refl("getLteRsrq"),
        "rssnr" to refl("getLteRssnr"),
        "cqi" to refl("getLteCqi"),
      )
    } catch (ignored: Throwable) {
      emptyMap()
    }
  }

  private fun toMap(c: CellInfo): Map<String, Any?>? {
    if (c is CellInfoLte) {
      val id = c.cellIdentity
      val sg = c.cellSignalStrength
      val m = mutableMapOf<String, Any?>(
        "tech" to "LTE",
        "registered" to c.isRegistered,
        "ci" to v(id.ci),
        "pci" to v(id.pci),
        "tac" to v(id.tac),
        "earfcn" to v(id.earfcn),
        "rsrp" to v(sg.rsrp),
        "rsrq" to v(sg.rsrq),
        "ta" to v(sg.timingAdvance),
        "dbm" to v(sg.dbm),
        "level" to sg.level,
      )
      if (Build.VERSION.SDK_INT >= 26) {
        m["rssnr"] = v(sg.rssnr)
        m["cqi"] = v(sg.cqi)
      }
      if (Build.VERSION.SDK_INT >= 28) {
        m["bandwidth"] = v(id.bandwidth)
        m["mcc"] = id.mccString
        m["mnc"] = id.mncString
      }
      if (Build.VERSION.SDK_INT >= 29) m["rssi"] = v(sg.rssi)
      if (Build.VERSION.SDK_INT >= 30) m["bands"] = id.bands.toList()
      return m
    }
    if (Build.VERSION.SDK_INT >= 29 && c is CellInfoNr) {
      val id = c.cellIdentity as CellIdentityNr
      val sg = c.cellSignalStrength as CellSignalStrengthNr
      val m = mutableMapOf<String, Any?>(
        "tech" to "NR",
        "registered" to c.isRegistered,
        "nci" to vl(id.nci)?.toString(),
        "pci" to v(id.pci),
        "tac" to v(id.tac),
        "arfcn" to v(id.nrarfcn),
        "rsrp" to v(sg.ssRsrp),
        "rsrq" to v(sg.ssRsrq),
        "sinr" to v(sg.ssSinr),
        "level" to sg.level,
        "mcc" to id.mccString,
        "mnc" to id.mncString,
      )
      if (Build.VERSION.SDK_INT >= 30) m["bands"] = id.bands.toList()
      return m
    }
    return null
  }
}
