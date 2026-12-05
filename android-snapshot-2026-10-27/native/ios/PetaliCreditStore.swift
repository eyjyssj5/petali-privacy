import Foundation
import Capacitor
import StoreKit

@objc(PetaliCreditStorePlugin)
public class PetaliCreditStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PetaliCreditStorePlugin"
    public let jsName = "PetaliCreditStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unfinished", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise)
    ]
    private func allowed(_ id: String) -> Bool {
        id.hasPrefix("com.aivevia.petali.") &&
        id != "com.aivevia.petali.fiori2d" && id != "com.aivevia.petali.fiori3d"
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
                    result.append(["id": tx.productID, "transactionId": String(tx.id)])
                }
            }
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
                    call.resolve(["finished": true])
                    return
                }
            }
            call.resolve(["finished": false])
        }
    }
}

@objc(PetaliCreditViewController)
public class PetaliCreditViewController: CAPBridgeViewController {
    public override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(PetaliCreditStorePlugin())
    }
}
