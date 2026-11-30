// The one import point for modules other workers own. Every line below is a stand-in from ./_stubs.
// Integration: point each export at the module named in its comment, then delete ./_stubs.
export { verifyRecord } from "./_stubs/records"; // → "@/lib/records/sign"
export { decryptPhoto, keyFromB64url } from "./_stubs/records"; // → "@/lib/records/crypto"
export { fingerprintClient } from "./_stubs/fingerprint"; // → "@/lib/fingerprint/client"
export { assessQuality } from "./_stubs/fingerprint"; // → "@/lib/fingerprint/quality"
export { getOperator } from "./_stubs/offline"; // → "@/lib/offline"
export { useLocale } from "./_stubs/locale"; // → "@/lib/locale-context"
export { Shell } from "./_stubs/shell"; // → AppShell from "@/components/app-shell" (or a passthrough if (app)/layout renders it)
export { t } from "./_stubs/i18n"; // → "@/lib/i18n" once common.ts and reasons.ts are filled
