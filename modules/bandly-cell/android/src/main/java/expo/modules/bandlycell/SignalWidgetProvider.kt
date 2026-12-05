package expo.modules.bandlycell

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.net.Uri
import android.os.Bundle
import com.caverock.androidsvg.SVG
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

/**
 * ويدجتات «إشارة راوترك» (البناء ١.١.٣ — تصميم حسن ٥ ديسمبر): ٤ أحجام، كلها تقرا آخر قراءة حفظها التطبيق
 * (BandlyCell.setWidget ← SharedPreferences «data» = JSON من src/utils/widgetProps.ts).
 * ما تكلّم الراوتر بنفسها (كلمة المرور بالتطبيق بس). الضغط يفتح صفحة الراوتر.
 * ⚠️ RemoteViews: عناصر مسموحة بس (FrameLayout/LinearLayout/TextView/ImageView) — <View> يطيّح الويدجت.
 */
open class BaseWidgetProvider(private val kind: String) : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) {
      BandlyWidgets.noteSize(context, manager, id, kind)
      manager.updateAppWidget(id, BandlyWidgets.build(context, kind, manager, id))
    }
  }
  /** العضو كبّر/صغّر الويدجت ← نحفظ المقاس (التطبيق يرسم عليه المرة الجاية) ونعيد الرسم */
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, opts: Bundle) {
    BandlyWidgets.noteSize(context, manager, id, kind)
    manager.updateAppWidget(id, BandlyWidgets.build(context, kind, manager, id))
  }
}

class SignalWidgetProvider : BaseWidgetProvider("hero")
class SlimWidgetProvider : BaseWidgetProvider("slim")
class DuoWidgetProvider : BaseWidgetProvider("duo")
class FullWidgetProvider : BaseWidgetProvider("full")

object BandlyWidgets {
  const val PREFS = "bandly_widget"
  private val LVL = arrayOf("#F87171", "#FBBF24", "#34D399", "#22D3EE")
  /** ألوان أغمق للخلفية الفاتحة (الشريط) */
  private val SLIM_LVL = arrayOf("#DC2626", "#D97706", "#059669", "#0891B2")

  fun refreshAll(context: Context) {
    val m = AppWidgetManager.getInstance(context)
    for ((cls, kind) in listOf(
      SignalWidgetProvider::class.java to "hero", SlimWidgetProvider::class.java to "slim",
      DuoWidgetProvider::class.java to "duo", FullWidgetProvider::class.java to "full",
    )) {
      val ids = m.getAppWidgetIds(ComponentName(context, cls))
      for (id in ids) m.updateAppWidget(id, build(context, kind, m, id))
    }
  }

  /** مقاس الويدجت بالـ dp (الوضع الطولي: أقل عرض × أكبر ارتفاع) */
  private fun sizeOf(m: AppWidgetManager, id: Int): Pair<Int, Int>? = try {
    val o = m.getAppWidgetOptions(id)
    val w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
    val h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
    if (w > 0 && h > 0) w to h else null
  } catch (_: Exception) { null }

  fun noteSize(context: Context, m: AppWidgetManager, id: Int, kind: String) {
    val s = sizeOf(m, id) ?: return
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("size_$kind", "${s.first},${s.second}").apply()
  }

  /** المقاسات المحفوظة («hero» → "320,150") — التطبيق يرسم عليها */
  fun sizes(context: Context): Map<String, String> {
    val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val out = mutableMapOf<String, String>()
    for (k in listOf("hero", "slim", "duo", "full")) p.getString("size_$k", null)?.let { out[k] = it }
    return out
  }

  /**
   * الرسمة من التطبيق («art_<kind>» = {v, svg, open, bottom}) ← صورة. أي خطأ ← null والتصميم الأصلي (XML) يكمل.
   * الصورة ما تتعدى ~١.٢ مليون بكسل (حد ذاكرة RemoteViews).
   */
  private fun art(context: Context, kind: String, m: AppWidgetManager?, id: Int): RemoteViews? = try {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("art_$kind", null)
    if (raw.isNullOrEmpty()) null else {
      val a = JSONObject(raw)
      val svg = SVG.getFromString(a.getString("svg"))
      val dens = context.resources.displayMetrics.density
      val sz = (if (m != null) sizeOf(m, id) else null)
      val vb = svg.documentViewBox
      val wDp = sz?.first?.toFloat() ?: vb?.width() ?: 320f
      val hDp = sz?.second?.toFloat() ?: vb?.height() ?: 150f
      var scale = dens
      val px = wDp * hDp * dens * dens
      if (px > 1_200_000f) scale = dens * kotlin.math.sqrt(1_200_000f / px)
      val bw = (wDp * scale).toInt().coerceAtLeast(1)
      val bh = (hDp * scale).toInt().coerceAtLeast(1)
      val bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888)
      svg.setDocumentWidth(bw.toFloat())
      svg.setDocumentHeight(bh.toFloat())
      svg.renderToCanvas(Canvas(bmp))
      val v = RemoteViews(context.packageName, R.layout.bw_svg)
      v.setImageViewBitmap(R.id.bw_art, bmp)
      val req = when (kind) { "slim" -> 7101; "duo" -> 7102; "full" -> 7103; else -> 7100 }
      v.setOnClickPendingIntent(R.id.bw_root, open(context, a.optString("open"), req))
      val bottom = a.optJSONArray("bottom")
      if (bottom != null && bottom.length() >= 3) {
        v.setViewVisibility(R.id.bw_zones, View.VISIBLE)
        val zones = arrayOf(R.id.bw_z1, R.id.bw_z2, R.id.bw_z3)
        for (i in 0 until 3) v.setOnClickPendingIntent(zones[i], open(context, bottom.optString(i), 7201 + i))
      } else v.setViewVisibility(R.id.bw_zones, View.GONE)
      v
    }
  } catch (_: Throwable) { null }

  private fun data(context: Context): JSONObject? = try {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", null)?.let { JSONObject(it) }
  } catch (_: Exception) { null }

  /** شريط الإشارة (أحمر ← سماوي) مع مؤشر أبيض — RemoteViews ما يقدر يحرّك عنصر، فنرسمه صورة */
  private fun bar(pos: Double): Bitmap {
    val w = 600; val h = 40
    val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val c = Canvas(b)
    val track = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      shader = LinearGradient(0f, 0f, w.toFloat(), 0f,
        intArrayOf(Color.parseColor("#F87171"), Color.parseColor("#FB923C"), Color.parseColor("#FACC15"), Color.parseColor("#4ADE80"), Color.parseColor("#22D3EE")),
        null, Shader.TileMode.CLAMP)
    }
    val r = RectF(8f, 12f, w - 8f, h - 12f)
    c.drawRoundRect(r, 8f, 8f, track)
    val x = (8 + (w - 16) * pos.coerceIn(0.0, 1.0)).toFloat()
    val knob = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#33000000"); style = Paint.Style.STROKE; strokeWidth = 3f }
    c.drawCircle(x.coerceIn(18f, w - 18f), h / 2f, 16f, knob)
    c.drawCircle(x.coerceIn(18f, w - 18f), h / 2f, 16f, ring)
    return b
  }

  private fun open(context: Context, path: String, req: Int): PendingIntent {
    val i = Intent(Intent.ACTION_VIEW, Uri.parse("bandly://$path")).setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(context, req, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun verdictBg(level: Int) = when (level.coerceIn(0, 3)) {
    0 -> R.drawable.bw_verdict0; 1 -> R.drawable.bw_verdict1; 2 -> R.drawable.bw_verdict2; else -> R.drawable.bw_verdict3
  }

  private fun q(r: JSONObject): String {
    val parts = mutableListOf<String>()
    if (!r.isNull("sinr")) parts.add("SINR ${r.optInt("sinr")}")
    if (!r.isNull("rsrq")) parts.add("RSRQ ${r.optInt("rsrq")}")
    return if (parts.isEmpty()) "📡" else "📡 " + parts.joinToString(" • ")
  }

  /** بطاقة 4G أو 5G (المتوسط والكبير) */
  private fun card(v: RemoteViews, r: JSONObject?, tech: String, chip: Int, n: Int, u: Int, barId: Int, qid: Int) {
    if (r == null) {
      v.setTextViewText(chip, tech)
      v.setTextViewText(n, "—")
      v.setViewVisibility(u, View.GONE)
      v.setViewVisibility(barId, View.INVISIBLE)
      v.setTextViewText(qid, if (tech == "5G") "5G ما شبك" else "ما فيه قراءة")
      return
    }
    val t = if (tech == "4G" && r.optString("band").contains('+')) "4G+" else tech
    v.setTextViewText(chip, "$t · ${r.optString("band")}".trimEnd(' ', '·'))
    v.setTextViewText(n, r.optInt("rsrp").toString())
    v.setViewVisibility(u, View.VISIBLE)
    v.setViewVisibility(barId, View.VISIBLE)
    v.setImageViewBitmap(barId, bar(r.optDouble("pos", 0.5)))
    v.setTextViewText(qid, q(r))
  }

  fun build(context: Context, kind: String, m: AppWidgetManager? = null, wid: Int = 0): RemoteViews {
    art(context, kind, m, wid)?.let { return it }
    val d = data(context)
    val layout = when (kind) { "slim" -> R.layout.bw_slim; "duo" -> R.layout.bw_duo; "full" -> R.layout.bw_full; else -> R.layout.bw_hero }
    val v = RemoteViews(context.packageName, layout)
    val id = d?.optString("id").orEmpty()
    v.setOnClickPendingIntent(R.id.bw_root, open(context, if (id.isNotEmpty()) "router/$id" else "", when (kind) { "slim" -> 7101; "duo" -> 7102; "full" -> 7103; else -> 7100 }))
    val r4 = d?.optJSONObject("r4")
    val r5 = d?.optJSONObject("r5")
    when (kind) {
      "hero" -> {
        if (d == null) {
          v.setTextViewText(R.id.bw_tech, "Bandly")
          v.setTextViewText(R.id.bw_rsrp, "—")
          v.setViewVisibility(R.id.bw_bar, View.INVISIBLE)
          v.setTextViewText(R.id.bw_verdict, "افتح Bandly مرة")
        } else {
          v.setTextViewText(R.id.bw_tech, "⚡ " + d.optString("tech"))
          v.setTextViewText(R.id.bw_rsrp, d.optString("rsrp"))
          v.setViewVisibility(R.id.bw_bar, View.VISIBLE)
          v.setImageViewBitmap(R.id.bw_bar, bar(d.optDouble("pos", 0.5)))
          v.setTextViewText(R.id.bw_verdict, "✓ " + d.optString("verdict"))
          v.setInt(R.id.bw_verdict, "setBackgroundResource", verdictBg(d.optInt("level")))
        }
      }
      "slim" -> {
        val m = r4 ?: r5
        val tech = if (r4 != null) (if (d?.optString("sub").orEmpty().startsWith("دمج")) "4G+" else "4G") else "5G"
        v.setTextViewText(R.id.bw_s_b4, if (m == null) "Bandly" else "$tech · ${m.optString("band")}".trimEnd(' ', '·'))
        val sub = d?.optString("sub").orEmpty()
        v.setViewVisibility(R.id.bw_s_sub, if (sub.isEmpty()) View.GONE else View.VISIBLE)
        v.setTextViewText(R.id.bw_s_sub, sub)
        if (m == null) {
          v.setTextViewText(R.id.bw_s_n4, "—")
          v.setViewVisibility(R.id.bw_s_u4, View.GONE)
          v.setTextViewText(R.id.bw_s_v4, "افتح Bandly مرة")
        } else {
          val lvl = m.optInt("level").coerceIn(0, 3)
          val col = Color.parseColor(SLIM_LVL[lvl])
          v.setTextViewText(R.id.bw_s_n4, m.optInt("rsrp").toString())
          v.setTextColor(R.id.bw_s_n4, col)
          v.setViewVisibility(R.id.bw_s_u4, View.VISIBLE)
          v.setTextViewText(R.id.bw_s_v4, "● " + m.optString("verdict"))
          v.setTextColor(R.id.bw_s_v4, col)
        }
        if (r4 != null && r5 != null) {
          v.setViewVisibility(R.id.bw_s_n5, View.VISIBLE)
          v.setTextViewText(R.id.bw_s_n5, "5G ${r5.optInt("rsrp")}")
        } else v.setViewVisibility(R.id.bw_s_n5, View.GONE)
      }
      else -> {
        card(v, r5, "5G", R.id.bw_chip5, R.id.bw_n5, R.id.bw_u5, R.id.bw_bar5, R.id.bw_q5)
        card(v, r4, "4G", R.id.bw_chip4, R.id.bw_n4, R.id.bw_u4, R.id.bw_bar4, R.id.bw_q4)
        if (kind == "duo") {
          v.setTextViewText(R.id.bw_at, if (d == null) "افتح Bandly مرة" else "${d.optString("carrier")} · ${d.optString("at")}".trim(' ', '·'))
        } else {
          val on = d?.optBoolean("connected", true) ?: false
          v.setTextViewText(R.id.bw_conn, if (d == null) "افتح Bandly مرة" else if (on) "📶 متصل الآن 🟢" else "📶 منقطع 🔴")
          v.setTextViewText(R.id.bw_name, if (d == null) "" else "${d.optString("name")} · ${d.optString("carrier")} · ${d.optString("at")}")
          val temp = d?.opt("temp")
          v.setTextViewText(R.id.bw_t0_b, if (temp is Number) "${temp.toInt()}°C" else "—")
          val bands = d?.optJSONArray("bands")
          val tiles = arrayOf(Triple(R.id.bw_t1, R.id.bw_t1_a, R.id.bw_t1_b), Triple(R.id.bw_t2, R.id.bw_t2_a, R.id.bw_t2_b), Triple(R.id.bw_t3, R.id.bw_t3_a, R.id.bw_t3_b))
          for ((i, t) in tiles.withIndex()) {
            val b = bands?.optJSONObject(i)
            if (b == null) { v.setViewVisibility(t.first, View.INVISIBLE); continue }
            v.setViewVisibility(t.first, View.VISIBLE)
            v.setTextViewText(t.third, b.optString("label"))
            v.setTextViewText(t.second, when (b.optString("kind")) { "p" -> "الأساسي"; "s" -> "الثانوي"; else -> "5G" })
            v.setInt(t.first, "setBackgroundResource", when (b.optString("kind")) { "p" -> R.drawable.bw_tile_navy; "s" -> R.drawable.bw_tile_orange; else -> R.drawable.bw_tile_purple })
          }
          v.setOnClickPendingIntent(R.id.bw_b_set, open(context, "settings", 7201))
          v.setOnClickPendingIntent(R.id.bw_b_ref, open(context, if (id.isNotEmpty()) "router/$id" else "", 7202))
          v.setOnClickPendingIntent(R.id.bw_b_more, open(context, if (id.isNotEmpty()) "features/$id" else "", 7203))
        }
      }
    }
    return v
  }
}
