// The one import point for shared modules used by the lender screens and the public record page.
export { verifyRecord } from "@/lib/records/sign";
export { decryptPhoto, keyFromB64url } from "@/lib/records/crypto";
export { fingerprintClient } from "@/lib/fingerprint/client";
export { assessQuality } from "@/lib/fingerprint/quality";
export { getOperator, logEvent } from "@/lib/offline/db";
export { useLocale } from "@/lib/locale-context";
export { t } from "@/lib/i18n";
export { reasonText } from "@/lib/i18n/reasons";
