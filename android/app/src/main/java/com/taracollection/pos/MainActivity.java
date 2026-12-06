package com.taracollection.pos;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintJob;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.BridgeActivity;

import java.io.File;
import java.io.FileOutputStream;

public class MainActivity extends BridgeActivity {

    private WebView printWebView; // Hold strong reference to avoid GC during printing

    @Override
    protected void load() {
        super.load();
        setupAndroidPrint();
    }

    @Override
    public void onResume() {
        super.onResume();
        setupAndroidPrint();
    }

    private void setupAndroidPrint() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
                getBridge().getWebView().addJavascriptInterface(new AndroidPrintInterface(this), "AndroidPrint");
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    public class AndroidPrintInterface {
        private final Activity activity;

        public AndroidPrintInterface(Activity activity) {
            this.activity = activity;
        }

        @JavascriptInterface
        public boolean isAvailable() {
            return true;
        }

        @JavascriptInterface
        public boolean requestCameraPermission() {
            if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                return true;
            }
            ActivityCompat.requestPermissions(activity, new String[]{Manifest.permission.CAMERA}, 1001);
            return false;
        }

        @JavascriptInterface
        public boolean isRawBTInstalled() {
            try {
                activity.getPackageManager().getPackageInfo("ru.a402d.rawbtprinter", 0);
                return true;
            } catch (PackageManager.NameNotFoundException e) {
                return false;
            }
        }

        /**
         * Android System Print Spooler (Works with USB OTG, Bluetooth, WiFi, Mopria, & Save as PDF)
         */
        @JavascriptInterface
        public void printHTML(final String html, final String jobName) {
            new Handler(Looper.getMainLooper()).post(new Runnable() {
                @Override
                public void run() {
                    try {
                        printWebView = new WebView(activity);
                        printWebView.getSettings().setJavaScriptEnabled(false);
                        printWebView.setWebViewClient(new WebViewClient() {
                            @Override
                            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                                return false;
                            }

                            @Override
                            public void onPageFinished(WebView view, String url) {
                                try {
                                    PrintManager printManager = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                                    if (printManager != null) {
                                        String name = (jobName != null && !jobName.trim().isEmpty()) ? jobName : "Receipt";
                                        PrintDocumentAdapter printAdapter = printWebView.createPrintDocumentAdapter(name);
                                        PrintAttributes.Builder builder = new PrintAttributes.Builder();
                                        builder.setColorMode(PrintAttributes.COLOR_MODE_MONOCHROME);
                                        printManager.print(name, printAdapter, builder.build());
                                    }
                                } catch (Exception ex) {
                                    ex.printStackTrace();
                                    Toast.makeText(activity, "Print error: " + ex.getMessage(), Toast.LENGTH_SHORT).show();
                                }
                            }
                        });
                        printWebView.loadDataWithBaseURL("file:///android_asset/", html, "text/html", "UTF-8", null);
                    } catch (Exception e) {
                        e.printStackTrace();
                        Toast.makeText(activity, "Print setup error: " + e.getMessage(), Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }

        /**
         * Direct 1-Tap OTG USB / Bluetooth Thermal Print via RawBT
         */
        @JavascriptInterface
        public boolean printRawBT(final String base64Html) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setData(Uri.parse("rawbt:data:text/html;base64," + base64Html));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

                PackageManager pm = activity.getPackageManager();
                if (intent.resolveActivity(pm) != null) {
                    activity.startActivity(intent);
                    return true;
                } else {
                    new Handler(Looper.getMainLooper()).post(new Runnable() {
                        @Override
                        public void run() {
                            Toast.makeText(activity, "OTG Thermal Printer के लिए RawBT ऐप आवश्यक है (Play Store खुल रहा है)...", Toast.LENGTH_LONG).show();
                            try {
                                Intent marketIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=ru.a402d.rawbtprinter"));
                                marketIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                activity.startActivity(marketIntent);
                            } catch (Exception ex) {
                                Intent webIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=ru.a402d.rawbtprinter"));
                                webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                activity.startActivity(webIntent);
                            }
                        }
                    });
                    return false;
                }
            } catch (Exception e) {
                e.printStackTrace();
                return false;
            }
        }

        /**
         * Share generated PDF directly to WhatsApp (or Android Share Sheet) via FileProvider
         */
        @JavascriptInterface
        public boolean sharePDF(final String base64Pdf, final String filename, final String message) {
            try {
                byte[] pdfBytes = Base64.decode(base64Pdf, Base64.DEFAULT);
                String safeName = (filename != null && !filename.trim().isEmpty()) ? filename.trim() : "Bill.pdf";
                File pdfFile = new File(activity.getCacheDir(), safeName);
                try (FileOutputStream fos = new FileOutputStream(pdfFile)) {
                    fos.write(pdfBytes);
                    fos.flush();
                }

                Uri pdfUri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", pdfFile);
                Intent intent = new Intent(Intent.ACTION_SEND);
                intent.setType("application/pdf");
                intent.putExtra(Intent.EXTRA_STREAM, pdfUri);
                if (message != null && !message.isEmpty()) {
                    intent.putExtra(Intent.EXTRA_TEXT, message);
                }
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                PackageManager pm = activity.getPackageManager();
                Intent waIntent = new Intent(intent);
                waIntent.setPackage("com.whatsapp");
                if (waIntent.resolveActivity(pm) != null) {
                    activity.startActivity(waIntent);
                    return true;
                }

                Intent w4bIntent = new Intent(intent);
                w4bIntent.setPackage("com.whatsapp.w4b");
                if (w4bIntent.resolveActivity(pm) != null) {
                    activity.startActivity(w4bIntent);
                    return true;
                }

                activity.startActivity(Intent.createChooser(intent, "Share Bill PDF"));
                return true;
            } catch (Exception e) {
                e.printStackTrace();
                return false;
            }
        }

        /**
         * Save silent auto-backup JSON to app's Documents folder
         */
        @JavascriptInterface
        public boolean saveAutoBackup(final String jsonContent) {
            try {
                File dir = activity.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
                if (dir == null) dir = activity.getFilesDir();
                if (!dir.exists()) dir.mkdirs();
                File out = new File(dir, "tara_pos_autobackup.json");
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    fos.write(jsonContent.getBytes("UTF-8"));
                    fos.flush();
                }
                return true;
            } catch (Exception e) {
                e.printStackTrace();
                return false;
            }
        }
    }
}
