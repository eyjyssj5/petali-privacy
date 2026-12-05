import Foundation
import Capacitor
import StoreKit

@objc(PetaliCreditStorePlugin)
public class PetaliCreditStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PetaliCreditStorePlugin"
    public let jsName = "PetaliCreditStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "walletEnvironment", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unfinished", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise)
    ]
    private let pendingKey = "petali.credit.pending.v1"
    private var updatesTask: Task<Void, Never>?
    private func pending() -> [[String: String]] {
        UserDefaults.standard.array(forKey: pendingKey) as? [[String: String]] ?? []
    }
    private func remember(_ tx: StoreKit.Transaction) {
        guard tx.productType == .consumable, allowed(tx.productID),
              let token = tx.appAccountToken, tx.revocationDate == nil else { return }
        var entries = pending()
        let id = String(tx.id)
        if !entries.contains(where: { $0["transactionId"] == id }) {
            entries.append(["transactionId": id, "id": tx.productID,
                            "accountToken": token.uuidString.lowercased()])
            UserDefaults.standard.set(entries, forKey: pendingKey)
        }
    }
    private func forget(_ id: String, _ token: UUID) {
        UserDefaults.standard.set(pending().filter {
            !($0["transactionId"] == id && $0["accountToken"] == token.uuidString.lowercased())
        }, forKey: pendingKey)
    }
    public override func load() {
        updatesTask = Task { @MainActor [weak self] in
            for await result in StoreKit.Transaction.updates {
                guard !Task.isCancelled else { return }
                if case .verified(let transaction) = result { self?.remember(transaction) }
            }
        }
    }
    deinit { updatesTask?.cancel() }
    private func allowed(_ id: String) -> Bool {
        id.hasPrefix("com.aivevia.petali.") &&
        id != "com.aivevia.petali.fiori2d" && id != "com.aivevia.petali.fiori3d"
    }
    @objc func walletEnvironment(_ call: CAPPluginCall) {
        Task { @MainActor in
            // TestFlight and App Review use a sandbox receipt. The server independently checks purchases.
            if Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt" {
                call.resolve(["environment": "Sandbox"]); return
            }
            if #available(iOS 16.0, *) {
                if let result = try? await AppTransaction.shared,
                   case .verified(let transaction) = result {
                    if transaction.environment == .sandbox || transaction.environment == .xcode {
                        call.resolve(["environment": "Sandbox"]); return
                    }
                    if transaction.environment == .production {
                        call.resolve(["environment": "Production"]); return
                    }
                }
            }
            if Bundle.main.appStoreReceiptURL?.lastPathComponent == "receipt" {
                call.resolve(["environment": "Production"]); return
            }
            call.reject("CREDIT_ENVIRONMENT_UNKNOWN")
        }
    }
    @objc func products(_ call: CAPPluginCall) {
        guard let ids = call.getArray("ids", String.self), !ids.isEmpty, ids.count <= 12,
              ids.allSatisfy({ allowed($0) }) else { call.reject("INVALID_PRODUCTS"); return }
        Task { @MainActor in
            do {
                let items = try await Product.products(for: ids)
                call.resolve(["products": items.filter { $0.type == .consumable }.map {
                    ["id": $0.id, "price": $0.displayPrice, "name": $0.displayName]
                }])
            } catch { call.reject("CREDIT_STORE_UNAVAILABLE") }
        }
    }
    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), allowed(id),
              let tokenString = call.getString("accountToken"), let token = UUID(uuidString: tokenString)
        else { call.reject("INVALID_PRODUCT"); return }
        Task { @MainActor in
            do {
                guard let product = try await Product.products(for: [id]).first,
                      product.id == id, product.type == .consumable
                else { call.reject("PRODUCT_UNAVAILABLE"); return }
                let result = try await product.purchase(options: [.appAccountToken(token)])
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        guard transaction.productID == id, transaction.productType == .consumable,
                              transaction.appAccountToken == token, transaction.revocationDate == nil
                        else { call.reject("INVALID_APPLE_TRANSACTION"); return }
                        // The server must acknowledge the credit before the app finishes this transaction.
                        remember(transaction)
                        call.resolve(["status": "verified", "transactionId": String(transaction.id)])
                    case .unverified: call.reject("INVALID_APPLE_TRANSACTION")
                    }
                case .pending: call.resolve(["status": "pending"])
                case .userCancelled: call.resolve(["status": "cancelled"])
                @unknown default: call.reject("CREDIT_STORE_UNAVAILABLE")
                }
            } catch { call.reject("CREDIT_STORE_UNAVAILABLE") }
        }
    }
    @objc func unfinished(_ call: CAPPluginCall) {
        guard let ids = call.getArray("ids", String.self), !ids.isEmpty, ids.count <= 12,
              ids.allSatisfy({ allowed($0) }), let raw = call.getString("accountToken"),
              let token = UUID(uuidString: raw)
        else { call.reject("INVALID_PRODUCT"); return }
        Task { @MainActor in
            var result: [[String: String]] = []
            for await verification in StoreKit.Transaction.unfinished {
                if case .verified(let tx) = verification, tx.productType == .consumable,
                   ids.contains(tx.productID), tx.appAccountToken == token, tx.revocationDate == nil {
                    remember(tx)
                }
            }
            result = pending().filter { $0["accountToken"] == token.uuidString.lowercased() && ids.contains($0["id"] ?? "") }.map { ["id": $0["id"] ?? "", "transactionId": $0["transactionId"] ?? ""] }
            call.resolve(["transactions": result])
        }
    }
    @objc func finish(_ call: CAPPluginCall) {
        guard let id = call.getString("transactionId"), let transactionId = UInt64(id),
              let raw = call.getString("accountToken"), let token = UUID(uuidString: raw)
        else { call.reject("INVALID_APPLE_TRANSACTION"); return }
        Task { @MainActor in
            for await verification in StoreKit.Transaction.unfinished {
                if case .verified(let tx) = verification, tx.id == transactionId,
                   tx.productType == .consumable, allowed(tx.productID), tx.appAccountToken == token {
                    await tx.finish()
                    forget(id, token)
                    call.resolve(["finished": true])
                    return
                }
            }
            forget(id, token)
            call.resolve(["finished": false])
        }
    }
}

@objc(PetaliCreditViewController)
public class PetaliCreditViewController: CAPBridgeViewController {
    public override func capacitorDidLoad() {
        super.capacitorDidLoad()
        if bridge?.plugin(withName: "PetaliCreditStore") == nil {
            bridge?.registerPluginInstance(PetaliCreditStorePlugin())
        }
    }
}
