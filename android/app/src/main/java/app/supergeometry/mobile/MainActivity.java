package app.supergeometry.mobile;

import android.os.Bundle;
import android.view.MotionEvent;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeSavePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getBridge().getWebView().addJavascriptInterface(
            new PenBridge(), "InpwPen"
        );
    }

    private boolean penModeEnabled = false;
    private boolean penButtonDown = false;

    private void sendPenButton(MotionEvent event) {
        WebView web = getBridge().getWebView();

        int[] location = new int[2];
        web.getLocationOnScreen(location);

        float density = getResources()
            .getDisplayMetrics().density;

        float x = (event.getRawX() - location[0]) / density;
        float y = (event.getRawY() - location[1]) / density;

        web.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent(" +
            "'inpw-pen-wheel',{detail:{x:" + x +
            ",y:" + y + "}}));",
            null
        );
    }

    private boolean handlePenButton(MotionEvent event) {
        if (!penModeEnabled || event.getPointerCount() == 0) {
            return false;
        }

        if (event.getToolType(0) != MotionEvent.TOOL_TYPE_STYLUS) {
            return false;
        }

        boolean pressed =
            (event.getButtonState() &
            (MotionEvent.BUTTON_STYLUS_PRIMARY |
             MotionEvent.BUTTON_SECONDARY)) != 0;

        int action = event.getActionMasked();

        if (action == MotionEvent.ACTION_BUTTON_RELEASE) {
            boolean wasDown = penButtonDown;
            penButtonDown = false;
            return wasDown;
        }

        if (pressed && !penButtonDown) {
            penButtonDown = true;

            if (action == MotionEvent.ACTION_BUTTON_PRESS ||
                action == MotionEvent.ACTION_HOVER_MOVE) {
                sendPenButton(event);
                return true;
            }
        }

        if (!pressed) penButtonDown = false;

        return pressed &&
            (action == MotionEvent.ACTION_BUTTON_PRESS ||
             action == MotionEvent.ACTION_HOVER_MOVE);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent event) {
        if (handlePenButton(event)) return true;
        return super.dispatchGenericMotionEvent(event);
    }

    public class PenBridge {
        @android.webkit.JavascriptInterface
        public void setEnabled(boolean enabled) {
            runOnUiThread(() -> {
                penModeEnabled = enabled;
                penButtonDown = false;
            });
        }
    }

    @Override
    protected void onPause() {
        penButtonDown = false;
        super.onPause();
    }

}
