package com.yousuo.newsnook;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.app.Application;
import android.app.DownloadManager;
import android.content.Context;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.PluginCall;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 33)
public class AppUpdateBridgeTest {
    private static final String FULL_URL =
        "https://github.com/wdj2613/newsnook/releases/download/v1.8.8/newsnook-1.8.8-cloud-release.apk";

    @Test
    public void downloadsFullApkFromRepositoryRelease() throws Exception {
        Application context = RuntimeEnvironment.getApplication();
        JSObject options = new JSObject("{\"size\":32308608,\"versionCode\":10811013}");
        options.put("url", FULL_URL);
        options.put("fileName", "new.apk");
        options.put("sha256", "a".repeat(64));
        CountDownLatch finished = new CountDownLatch(1);
        long[] downloadId = new long[1];
        PluginCall call = new PluginCall(null, "AppUpdate", "test", "startDownload", options) {
            @Override public void resolve(JSObject result) {
                downloadId[0] = result.optLong("downloadId");
                finished.countDown();
            }
        };
        AppUpdatePlugin plugin = new AppUpdatePlugin() {
            @Override public Context getContext() { return context; }
            @Override public PermissionState getPermissionState(String alias) {
                return PermissionState.GRANTED;
            }
        };
        try {
            plugin.startDownload(call);
            assertTrue("Download should be enqueued", finished.await(10, TimeUnit.SECONDS));
            DownloadManager manager = context.getSystemService(DownloadManager.class);
            DownloadManager.Request request = Shadows.shadowOf(manager).getRequest(downloadId[0]);
            assertEquals(FULL_URL, Shadows.shadowOf(request).getUri().toString());
        } finally {
            plugin.handleOnDestroy();
        }
    }

    @Test
    public void rejectsHostsOutsideTheAllowedRepositories() throws Exception {
        Application context = RuntimeEnvironment.getApplication();
        JSObject options = new JSObject("{\"size\":32308608,\"versionCode\":10811013}");
        options.put("url", "https://news-update.aizeek.com/newsnook/stable/new.apk");
        options.put("fileName", "new.apk");
        options.put("sha256", "a".repeat(64));
        CountDownLatch rejected = new CountDownLatch(1);
        PluginCall call = new PluginCall(null, "AppUpdate", "test", "startDownload", options) {
            @Override public void reject(String message) { rejected.countDown(); }
            @Override public void resolve(JSObject result) {
                throw new AssertionError("Unexpected host must not start a download");
            }
        };
        AppUpdatePlugin plugin = new AppUpdatePlugin() {
            @Override public Context getContext() { return context; }
            @Override public PermissionState getPermissionState(String alias) {
                return PermissionState.GRANTED;
            }
        };
        try {
            plugin.startDownload(call);
            assertTrue("Unknown host should be rejected", rejected.await(5, TimeUnit.SECONDS));
        } finally {
            plugin.handleOnDestroy();
        }
    }
}
