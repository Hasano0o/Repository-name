package expo.modules.bandlycell

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.graphics.Color
import android.view.View
import android.widget.RemoteViews

/**
 * ويدجت «إشارة راوترك» (البناء ١.١.٣): يعرض آخر قراءة حفظها التطبيق في SharedPreferences
 * (BandlyCell.setWidget — من صفحة الراوتر والمراقبة بالخلفية). الضغط يفتح التطبيق.
 * ما يكلّم الراوتر بنفسه (كلمة المرور بالتطبيق بس).
 */
class SignalWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) manager.updateAppWidget(id, build(context))
  }

  companion object {
    const val PREFS = "bandly_widget"

    fun refresh(context: Context) {
      val m = AppWidgetManager.getInstance(context)
      val ids = m.getAppWidgetIds(ComponentName(context, SignalWidgetProvider::class.java))
      if (ids.isEmpty()) return
      val v = build(context)
      for (id in ids) m.updateAppWidget(id, v)
    }

    fun build(context: Context): RemoteViews {
      val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val v = RemoteViews(context.packageName, R.layout.bandly_widget)
      val empty = !p.contains("rsrp")
      if (empty) {
        v.setTextViewText(R.id.bw_carrier, "")
        v.setTextViewText(R.id.bw_band, "")
        v.setTextViewText(R.id.bw_rsrp, "—")
        v.setViewVisibility(R.id.bw_unit, View.GONE)
        v.setTextViewText(R.id.bw_verdict, "")
        v.setTextViewText(R.id.bw_at, "افتح Bandly مرة عشان تطلع قراءة راوترك هنا")
      } else {
        v.setTextViewText(R.id.bw_carrier, p.getString("carrier", "") ?: "")
        v.setTextViewText(R.id.bw_band, p.getString("band", "") ?: "")
        v.setTextViewText(R.id.bw_rsrp, p.getString("rsrp", "—") ?: "—")
        v.setViewVisibility(R.id.bw_unit, View.VISIBLE)
        v.setTextViewText(R.id.bw_verdict, p.getString("verdict", "") ?: "")
        val colors = arrayOf("#F87171", "#FBBF24", "#34D399", "#22D3EE")
        val lvl = p.getInt("level", 0).coerceIn(0, 3)
        v.setTextColor(R.id.bw_verdict, Color.parseColor(colors[lvl]))
        v.setTextViewText(R.id.bw_at, p.getString("at", "") ?: "")
      }
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { launch ->
        val pi = PendingIntent.getActivity(context, 7101, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        v.setOnClickPendingIntent(R.id.bw_root, pi)
      }
      return v
    }
  }
}
