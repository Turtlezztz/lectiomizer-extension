package dk.lectiomizer.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

/**
 * The one activity: Capacitor's web view with the native shell around it.
 *
 * The shell is two plugins that live in this app rather than in npm packages, so they are
 * registered by hand: NativeChrome (the bars and system back) and WebSession (the in-app browser
 * and the Lectio session). Their contract with the web app is src/mobile/plugins.ts.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Before super: it builds the bridge, and the bridge loads the plugins it knows by then.
        registerPlugin(NativeChromePlugin.class);
        registerPlugin(WebSessionPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
