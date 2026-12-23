package cl.ipss.eventos;

import android.content.res.Configuration;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /**
     * The manifest declares fontScale in configChanges so that changing the system font size does not
     * recreate the activity (which reloaded the WebView and lost unsaved form data). The cost is that
     * Android no longer rebuilds the WebView, so the new text size must be applied by hand.
     */
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.getSettings().setTextZoom(Math.round(newConfig.fontScale * 100));
        }
    }
}
