package com.aivevia.petali;

import android.util.Log;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.PluginMethod;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * PETALI Android: acquisti una tantum gestiti dal Google Play Store.
 * Nessuna chiave RevenueCat su Android. Non concede diritti a pagamenti PENDING.
 * Gli sblocchi permanenti sono confermati qui; i crediti sono verificati e consumati solo dal server.
 */
@CapacitorPlugin(name = "PetaliBilling")
public class PetaliBillingPlugin extends Plugin implements PurchasesUpdatedListener {
    private static final String TAG = "PetaliBilling";
    private static final String TWO_D = "fiori_2d";
    private static final String THREE_D = "fiori_3d";
    private static boolean isCredit(String id) {
        return "credits100".equals(id) || "credits300".equals(id) || "credits1000".equals(id);
    }
    private static boolean isPermanent(String id) {
        return TWO_D.equals(id) || THREE_D.equals(id);
    }
    private BillingClient client;
    private boolean connecting = false;
    private final List<PluginCall> waitingCalls = new ArrayList<>();
    private final List<Runnable> waitingActions = new ArrayList<>();
    private PluginCall activePurchase;
    private String activeProductId;

    @Override
    public void load() {
        client = BillingClient.newBuilder(getContext())
                .setListener(this)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
    }

    private void connected(PluginCall call, Runnable action) {
        getActivity().runOnUiThread(() -> {
            if (client == null) {
                call.reject("Google Play Billing non inizializzato");
                return;
            }
            if (client.isReady()) {
                action.run();
                return;
            }
            waitingCalls.add(call);
            waitingActions.add(action);
            if (connecting) return;
            connecting = true;
            client.startConnection(new BillingClientStateListener() {
                @Override
                public void onBillingSetupFinished(BillingResult result) {
                    getActivity().runOnUiThread(() -> {
                        connecting = false;
                        List<PluginCall> calls = new ArrayList<>(waitingCalls);
                        List<Runnable> actions = new ArrayList<>(waitingActions);
                        waitingCalls.clear();
                        waitingActions.clear();
                        for (int i = 0; i < calls.size(); i++) {
                            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                                actions.get(i).run();
                            } else {
                                calls.get(i).reject("Google Play non disponibile: " + result.getDebugMessage());
                            }
                        }
                    });
                }

                @Override
                public void onBillingServiceDisconnected() {
                    // La connessione automatica riproverà alle richieste successive.
                    connecting = false;
                }
            });
        });
    }

    @PluginMethod
    public void getPurchases(PluginCall call) {
        connected(call, () -> queryOwned(call));
    }

    private void acknowledge(Purchase purchase) {
        if (purchase.isAcknowledged() || purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED || purchase.getProducts().isEmpty() || !purchase.getProducts().stream().allMatch(PetaliBillingPlugin::isPermanent)) return;
        AcknowledgePurchaseParams params = AcknowledgePurchaseParams.newBuilder()
                .setPurchaseToken(purchase.getPurchaseToken()).build();
        client.acknowledgePurchase(params, result -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                Log.w(TAG, "Impossibile confermare l'acquisto: " + result.getDebugMessage());
            }
        });
    }

    private void queryOwned(PluginCall call) {
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
                .setProductType(BillingClient.ProductType.INAPP).build();
        client.queryPurchasesAsync(params, (result, purchases) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject("Impossibile verificare gli acquisti Google Play: " + result.getDebugMessage());
                return;
            }
            JSArray purchased = new JSArray();
            for (Purchase purchase : purchases) {
                if (purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
                acknowledge(purchase);
                for (String product : purchase.getProducts()) {
                    if (isPermanent(product) && !purchased.toString().contains("\"" + product + "\"")) purchased.put(product);
                }
            }
            call.resolve(new JSObject().put("purchased", purchased));
        });
    }

    @PluginMethod
    public void purchase(PluginCall call) {
        String productId = call.getString("productId", "");
        if (!TWO_D.equals(productId) && !THREE_D.equals(productId)) {
            call.reject("Prodotto Google Play non autorizzato");
            return;
        }
        connected(call, () -> beginPurchase(call, productId, null));
    }

    private void beginPurchase(PluginCall call, String productId, String accountToken) {
        if (activePurchase != null) {
            call.reject("Un acquisto è già in corso");
            return;
        }
        QueryProductDetailsParams.Product item = QueryProductDetailsParams.Product.newBuilder()
                .setProductId(productId).setProductType(BillingClient.ProductType.INAPP).build();
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
                .setProductList(Collections.singletonList(item)).build();
        client.queryProductDetailsAsync(params, (result, detailsResult) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK ||
                    detailsResult.getProductDetailsList().isEmpty()) {
                call.reject("Prodotto " + productId + " non disponibile su Google Play: " + result.getDebugMessage());
                return;
            }
            ProductDetails details = detailsResult.getProductDetailsList().get(0);
            BillingFlowParams.ProductDetailsParams.Builder offer =
                    BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(details);
            List<ProductDetails.OneTimePurchaseOfferDetails> offers = details.getOneTimePurchaseOfferDetailsList();
            if (isCredit(productId)) {
                ProductDetails.OneTimePurchaseOfferDetails selected = creditOffer(details);
                if (selected == null) { call.reject("Pacchetto non disponibile"); return; }
                offer.setOfferToken(selected.getOfferToken());
            } else if (offers != null && !offers.isEmpty()) {
                offer.setOfferToken(offers.get(0).getOfferToken());
            }
            BillingFlowParams.Builder flowBuilder = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(Collections.singletonList(offer.build()));
            if (accountToken != null) flowBuilder.setObfuscatedAccountId(accountToken);
            BillingFlowParams flow = flowBuilder.build();
            getActivity().runOnUiThread(() -> {
                if (activePurchase != null) { call.reject("Un acquisto è già in corso"); return; }
                activePurchase = call;
                activeProductId = productId;
                BillingResult launched = client.launchBillingFlow(getActivity(), flow);
                if (launched.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    activePurchase = null;
                    activeProductId = null;
                    call.reject("Google Play non ha avviato l'acquisto: " + launched.getDebugMessage());
                }
            });
        });
    }

    private ProductDetails.OneTimePurchaseOfferDetails creditOffer(ProductDetails details) {
        List<ProductDetails.OneTimePurchaseOfferDetails> offers = details.getOneTimePurchaseOfferDetailsList();
        if (offers == null) return null;
        for (ProductDetails.OneTimePurchaseOfferDetails offer : offers) {
            if ("acquisto".equals(offer.getPurchaseOptionId()) && offer.getOfferId() == null) return offer;
        }
        return null;
    }

    @PluginMethod
    public void creditProducts(PluginCall call) {
        connected(call, () -> {
            List<QueryProductDetailsParams.Product> items = new ArrayList<>();
            for (String id : new String[]{"credits100","credits300","credits1000"}) {
                items.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id)
                    .setProductType(BillingClient.ProductType.INAPP).build());
            }
            client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(items).build(), (result, details) -> {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    call.reject("Pacchetti Google Play non disponibili"); return;
                }
                JSArray out = new JSArray();
                for (ProductDetails d : details.getProductDetailsList()) {
                    ProductDetails.OneTimePurchaseOfferDetails offer = creditOffer(d);
                    if (isCredit(d.getProductId()) && offer != null)
                        out.put(new JSObject().put("id", d.getProductId()).put("price", offer.getFormattedPrice()));
                }
                call.resolve(new JSObject().put("products", out));
            });
        });
    }

    @PluginMethod
    public void purchaseCredit(PluginCall call) {
        String id = call.getString("id", "");
        String account = call.getString("accountToken", "");
        if (!isCredit(id) || account == null || !account.matches("[a-f0-9]{64}")) {
            call.reject("Pacchetto o account non valido"); return;
        }
        connected(call, () -> beginPurchase(call, id, account));
    }

    @PluginMethod
    public void unfinishedCredits(PluginCall call) {
        String account = call.getString("accountToken", "");
        if (account == null || !account.matches("[a-f0-9]{64}")) {
            call.reject("Account non valido"); return;
        }
        connected(call, () -> client.queryPurchasesAsync(
            QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (result, purchases) -> {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    call.reject("Recupero acquisti non disponibile"); return;
                }
                JSArray out = new JSArray();
                for (Purchase purchase : purchases) {
                    if (purchase.getAccountIdentifiers() == null || !account.equals(purchase.getAccountIdentifiers().getObfuscatedAccountId())) continue;
                    if (purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED || purchase.getProducts().size() != 1) continue;
                    String id = purchase.getProducts().get(0);
                    if (isCredit(id)) out.put(new JSObject().put("id",id).put("transactionId",purchase.getPurchaseToken()));
                }
                call.resolve(new JSObject().put("transactions",out));
            }));
    }

    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        PluginCall pending = activePurchase;
        String productId = activeProductId;
        if (pending == null) return;
        activePurchase = null;
        activeProductId = null;
        int code = result.getResponseCode();
        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            if (isCredit(productId)) pending.resolve(new JSObject().put("status","recovery"));
            else queryOwned(pending);
            return;
        }
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            if (isCredit(productId)) pending.resolve(new JSObject().put("status","cancelled"));
            else pending.reject("Acquisto annullato", "USER_CANCELLED");
            return;
        }
        if (code != BillingClient.BillingResponseCode.OK || purchases == null) {
            pending.reject("Acquisto non completato: " + result.getDebugMessage());
            return;
        }
        for (Purchase purchase : purchases) {
            if (!purchase.getProducts().contains(productId)) continue;
            if (purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) {
                if (isCredit(productId)) pending.resolve(new JSObject().put("status","pending"));
                else pending.reject("Pagamento in attesa di conferma da Google Play");
                return;
            }
            if (purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                if (isCredit(productId)) {
                    pending.resolve(new JSObject().put("status","verified").put("transactionId",purchase.getPurchaseToken()));
                    return;
                }
                acknowledge(purchase);
                queryOwned(pending);
                return;
            }
        }
        pending.reject("Google Play non ha confermato l'acquisto di " + productId);
    }
}
