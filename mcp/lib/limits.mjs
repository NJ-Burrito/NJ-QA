// Sizes shared by the bridge and the code that fills it.
/** The largest request body the bridge accepts (mcp/bridge.mjs answers 413 above it). */
export const MAX_BODY = 8 * 1024 * 1024;
/** The largest file a credential row can hold: a file travels as base64 inside a JSON body, so the cap is what still fits after base64 (x4/3) and the JSON around it. */
export const MAX_CRED_FILE = Math.floor((MAX_BODY - 16 * 1024) * 3 / 4);
