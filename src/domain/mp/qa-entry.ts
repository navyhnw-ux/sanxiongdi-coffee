type QaEntryEnvironment = {
  MP_QA_PUBLIC_READ_KEY?: string;
  MP_QA_ENTRY_KEY?: string;
};

const keyFormat = /^[a-f0-9]{64}$/;

export function qaBffAccess(
  env: QaEntryEnvironment,
  provided: string | null,
): "allowed" | "required" | "unavailable" {
  const { MP_QA_PUBLIC_READ_KEY: gatewayKey, MP_QA_ENTRY_KEY: entryKey } = env;
  if (gatewayKey === undefined && entryKey === undefined) return "allowed";
  if (!gatewayKey || !entryKey || !keyFormat.test(gatewayKey) || !keyFormat.test(entryKey) ||
      gatewayKey === entryKey) return "unavailable";
  if (!provided || !keyFormat.test(provided)) return "required";
  let mismatch = 0;
  for (let i = 0; i < entryKey.length; i++) mismatch |= entryKey.charCodeAt(i) ^ provided.charCodeAt(i);
  return mismatch === 0 ? "allowed" : "required";
}
