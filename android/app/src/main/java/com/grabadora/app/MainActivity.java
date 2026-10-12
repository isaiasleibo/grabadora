package com.grabadora.app;

import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import com.grabadora.app.nucleo.Canal;
import com.grabadora.app.nucleo.GrabadoraPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GrabadoraPlugin.class);
        super.onCreate(savedInstanceState);
        // Si el proceso del WebView se cae (o Android lo actualiza), por defecto
        // se lleva la app entera. Así solo se rearma la pantalla. La grabación,
        // en su propio proceso, no se entera en ningún caso.
        // Sin el "estirón" de Android al llegar al borde del scroll: arrastra toda
        // la vista, también la barra de abajo, y parece que rebota.
        bridge.getWebView().setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                recreate();
                return true;
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        // Con la app a la vista, si la grabación estaba esperando para retomar, retoma.
        new Thread(() -> {
            try {
                Canal.llamar(this, "retomar");
            } catch (Exception ignorada) {
                // nada que retomar
            }
        }).start();
    }
}
