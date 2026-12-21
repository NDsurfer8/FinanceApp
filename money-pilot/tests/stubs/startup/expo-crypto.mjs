import { randomBytes, randomUUID as uuid } from "node:crypto";
export const getRandomBytes = (n) => new Uint8Array(randomBytes(n));
export const randomUUID = () => uuid();
export const digestStringAsync = async () => "0";
export const CryptoDigestAlgorithm = { SHA256: "SHA256" };
