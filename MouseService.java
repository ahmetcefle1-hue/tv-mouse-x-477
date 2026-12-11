import android.accessibilityservice.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.view.accessibility.AccessibilityEvent;
import android.widget.ImageView;

public class MouseService extends AccessibilityService {
    public static MouseService instance;
    private WindowManager wm;
    private ImageView cursor;
    private WindowManager.LayoutParams p;

    @Override
    protected void onServiceConnected() {
        instance = this;
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        GradientDrawable dot = new GradientDrawable();
        dot.setShape(GradientDrawable.OVAL);
        dot.setColor(Color.RED);
        cursor = new ImageView(this);
        cursor.setImageDrawable(dot);
        p = new WindowManager.LayoutParams(30, 30,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
              | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
              | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT);
        p.gravity = Gravity.TOP | Gravity.LEFT;
        p.x = 500; p.y = 300;
        wm.addView(cursor, p);
    }

    // استدعِها من الخيط الرئيسي
    public void move(int dx, int dy) {
        p.x = Math.max(0, p.x + dx);
        p.y = Math.max(0, p.y + dy);
        wm.updateViewLayout(cursor, p);
    }

    public void click() {
        Path path = new Path();
        path.moveTo(p.x + 15, p.y + 15);
        dispatchGesture(new GestureDescription.Builder()
            .addStroke(new GestureDescription.StrokeDescription(path, 0, 80))
            .build(), null, null);
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent e) {}
    @Override public void onInterrupt() {}
    @Override public void onDestroy() { instance = null; super.onDestroy(); }
}
