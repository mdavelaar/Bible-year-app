import { encryptPushPayload, base64UrlToBytes, bytesToBase64Url } from "../src/webpush";

const PLAINTEXT = "When I grow up, I want to be a watermelon";
const UA_PUBLIC =
  "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const AUTH_SECRET = "BTBZMqHH6r4Tts7J_aSIgg";
const AS_PRIVATE = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
const AS_PUBLIC =
  "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const SALT = "DGv6ra1nlYgDCS1FRnbzlw";
const EXPECTED =
  "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN".replace(
    /\s+/g,
    "",
  );

const encrypted = await encryptPushPayload(
  PLAINTEXT,
  { p256dh: UA_PUBLIC, auth: AUTH_SECRET },
  {
    salt: base64UrlToBytes(SALT),
    asPublic: base64UrlToBytes(AS_PUBLIC),
    asPrivate: base64UrlToBytes(AS_PRIVATE),
  },
);

const actual = bytesToBase64Url(encrypted);
if (actual !== EXPECTED) {
  console.error("RFC 8291 vector mismatch");
  console.error("expected", EXPECTED);
  console.error("actual  ", actual);
  process.exit(1);
}

console.log("RFC 8291 aes128gcm vector matched.");
